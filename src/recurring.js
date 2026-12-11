// The monthly run claim and every affected ledger commit together. A stale
// snapshot aborts the whole D1 batch so retries cannot lose or double-post money.
// Due periods for one item: this month once its billing day has arrived, plus last month
// as a catch-up when that run is missing (e.g. a failed cron). A period is never due
// before the item existed, so new items do not back-pay. Dates are Korean time.
export function duePeriods(r,nowMs=Date.now()){
 const today=new Date(nowMs+32400000).toISOString().slice(0,10),[ty,tm]=today.split('-').map(Number);
 const createdKst=r.created_at?new Date(Date.parse(String(r.created_at).replace(' ','T')+(/[zZ]|[+-]\d\d:?\d\d$/.test(String(r.created_at))?'':'Z'))+32400000).toISOString().slice(0,10):'0000-00-00';
 const out=[];
 for(const back of [1,0]){
  const y=tm-back<1?ty-1:ty,m=tm-back<1?12:tm-back,last=new Date(Date.UTC(y,m,0)).getUTCDate(),day=Math.min(Number(r.billing_day),last);
  const period=y+'-'+String(m).padStart(2,'0'),date=period+'-'+String(day).padStart(2,'0');
  if(date>today||date<createdKst)continue;
  out.push({period,date});
 }
 return out;
}

export async function processRecurringAtomic(env,nowMs=Date.now()){
 const DB=env.DB,q=(sql,...args)=>DB.prepare(sql).bind(...args);
 const recurring=(await q('SELECT * FROM recurring_expenses WHERE active=1').all()).results||[];
 const failures=[];
 // One broken item (e.g. a recipient that no longer exists) must not stop the others.
 for(const r of recurring)for(const {period,date} of duePeriods(r,nowMs)){try{
  for(let attempt=0;attempt<5;attempt++){
   if(await q('SELECT 1 AS found FROM recurring_expense_runs WHERE recurring_id=? AND period=?',r.id,period).first())break;
   const states=(await q("SELECT state_key,value_json FROM family_state WHERE family_id=? AND state_key IN ('household_ledger','allowance_ledger','allowance_audit') ORDER BY state_key",r.family_id).all()).results||[],map=Object.fromEntries(states.map(s=>[s.state_key,JSON.parse(s.value_json)])),now=new Date().toISOString();
   const household=map.household_ledger||[];const recipient=r.allowance_member_name||null;const member=recipient?await q('SELECT id,name FROM members WHERE family_id=? AND name=?',r.family_id,recipient).first():null;if(r.kind==='allowance'&&!member)throw new Error('고정지출 수령인 회원 확인 실패: '+r.id);const recipientId=member?.id||null;const shouldCredit=r.kind==='allowance'&&!!recipient;if(r.kind==='allowance'&&!recipient)throw new Error('고정지출 지급 대상 누락: '+r.id);household.push({id:crypto.randomUUID(),date,type:'fixed',amount:Number(r.amount),fixedKind:r.kind,title:r.title,createdBy:'시스템',createdAt:now,recurringId:r.id,period,allowanceMemberName:recipient,allowanceMemberId:recipientId,allowanceWallet:shouldCredit?'card':null,paymentStatus:shouldCredit?'credited':'expense_only'});
   const values={household_ledger:household};
   if(shouldCredit){
    const ledger=map.allowance_ledger||{},rows=ledger[r.allowance_member_name]||[];
    const tx={id:crypto.randomUUID(),date,type:'income',wallet:'card',amount:Number(r.amount),title:r.title,status:'approved',requestedBy:'시스템',approvedBy:'시스템',createdAt:now,approvedAt:now,recurringId:r.id,period,memberId:recipientId,memberNameAtTime:recipient};
    ledger[r.allowance_member_name]=[...rows,tx];values.allowance_ledger=ledger;
    values.allowance_audit=[{id:crypto.randomUUID(),action:'고정지출 자동 용돈',child:r.allowance_member_name,childId:recipientId,childNameAtTime:recipient,memberId:recipientId,actor:'시스템',actorId:null,transactionId:tx.id,recurringId:r.id,period,at:now,before:null,after:tx},...(map.allowance_audit||[])];
   }
   const guard=crypto.randomUUID(),predicate="(SELECT json_group_array(json_object('state_key',state_key,'value_json',value_json)) FROM (SELECT state_key,value_json FROM family_state WHERE family_id=? AND state_key IN ('household_ledger','allowance_ledger','allowance_audit') ORDER BY state_key))=?";
   try{await DB.batch([
    q('INSERT INTO child_trade_guards(id,valid) SELECT ?,CASE WHEN '+predicate+' THEN 1 ELSE 0 END',guard,r.family_id,JSON.stringify(states)),
    q('INSERT INTO recurring_expense_runs(recurring_id,period) VALUES(?,?)',r.id,period),
    ...Object.entries(values).map(([key,value])=>q('INSERT INTO family_state(family_id,state_key,value_json) VALUES(?,?,?) ON CONFLICT(family_id,state_key) DO UPDATE SET value_json=excluded.value_json,updated_at=CURRENT_TIMESTAMP',r.family_id,key,JSON.stringify(value))),
    q('DELETE FROM child_trade_guards WHERE id=?',guard)
   ]);break}catch(e){if(attempt===4)throw e;}
  }
 }catch(e){failures.push((r.title||r.id)+' '+period+': '+(e?.message||e));console.error('recurring failed',r.id,period,e)}}
 if(failures.length)throw new Error('고정지출 일부 처리 실패: '+failures.join(' / '));
}
