import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './trade-test-fixture.mjs';
const row=(id,extra={})=>({id,date:'2026-12-25',type:'expense',wallet:'free',amount:1000,title:id,status:'pending',requestedBy:'Alice',createdAt:'2026-12-25T00:00:00.000Z',...extra});
const seed=async rows=>{const h=await fixture(),led=h.ledger();led.Alice=rows;led.Bob=led.Bob||[];h.sql.prepare("UPDATE family_state SET value_json=? WHERE family_id='f' AND state_key='allowance_ledger'").run(JSON.stringify(led));return h};
const put=(h,who,mut)=>{const before=h.ledger(),next=structuredClone(before);mut(next);return h.call(who,'/state',{key:'allowance_ledger',value:next,expectedJson:JSON.stringify(before)},'PUT')};
const audit=h=>{const r=h.sql.prepare("SELECT value_json FROM family_state WHERE family_id='f' AND state_key='allowance_audit'").get();return r?JSON.parse(r.value_json):[]};
test('child edits own pending request: saved, audit written by the server',async()=>{
 const h=await seed([row('p1')]);
 const r=await put(h,'a',l=>{l.Alice[0]={...l.Alice[0],amount:1500,title:'고침',updatedBy:'Alice',updatedAt:'x'}});
 assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(h.ledger().Alice[0].amount,1500);
 const a=audit(h);assert.equal(a.length,1);assert.equal(a[0].action,'자녀 수정(승인 전)');assert.equal(a[0].actor,'Alice');assert.equal(a[0].before.amount,1000);assert.equal(a[0].after.amount,1500);
});
test('child cancels own pending request with audit',async()=>{
 const h=await seed([row('p1'),row('p2')]);
 assert.equal((await put(h,'a',l=>{l.Alice=l.Alice.filter(x=>x.id!=='p1')})).status,200);
 assert.deepEqual(h.ledger().Alice.map(x=>x.id),['p2']);assert.equal(audit(h)[0].action,'자녀 요청 취소(승인 전)');
});
test('approved rows, self-approval and wallet changes are refused',async()=>{
 const h=await seed([row('ok',{status:'approved',approvedBy:'Parent'}),row('p1')]);
 assert.equal((await put(h,'a',l=>{l.Alice[0].amount=1})).status,403,'edit approved');
 assert.equal((await put(h,'a',l=>{l.Alice=l.Alice.filter(x=>x.id!=='ok')})).status,403,'delete approved');
 assert.equal((await put(h,'a',l=>{l.Alice[1]={...l.Alice[1],status:'approved',approvedBy:'Alice'}})).status,403,'self approve');
 assert.equal((await put(h,'a',l=>{l.Alice[1].wallet='card'})).status,403,'move wallet');
 assert.equal((await put(h,'a',l=>{l.Alice[1].requestedBy='Bob'})).status,403,'change requester');
 assert.equal(audit(h).length,0);
});
test('special pending types are not editable by the child; other children untouched',async()=>{
 const h=await seed([row('r1',{type:'minus_repayment',wallet:'free'}),row('h1',{hiking:{mountain:'x'},type:'income'})]);
 assert.equal((await put(h,'a',l=>{l.Alice[0].amount=5})).status,403);
 assert.equal((await put(h,'a',l=>{l.Alice=l.Alice.filter(x=>x.id!=='h1')})).status,403);
 const g=await seed([row('p1')]);g.ledger().Bob;
 assert.equal((await put(g,'a',l=>{l.Bob.push(row('x',{requestedBy:'Bob'}))})).status,403,'cannot write another child');
});
test('new rows: pending requests and savings moves pass, approved or foreign ones do not',async()=>{
 const h=await seed([]);
 assert.equal((await put(h,'a',l=>{l.Alice.push(row('n1'))})).status,200);
 assert.equal((await put(h,'a',l=>{l.Alice.push(row('n2',{status:'approved',approvedBy:'Alice'}))})).status,403);
 assert.equal((await put(h,'a',l=>{l.Alice.push(row('n3',{requestedBy:'Bob'}))})).status,403);
 assert.equal((await put(h,'a',l=>{l.Alice.push(row('s1',{status:'approved',approvedBy:'Alice',di:{action:'savings_deposit'}}))})).status,200,'savings flow keeps working');
 assert.equal((await put(h,'a',l=>{l.Alice.push(row('s2',{status:'approved',approvedBy:'Alice',di:{action:'daily_chore_reward'}}))})).status,409);
});
test('parent keeps full control; concurrent parent decision aborts the child edit',async()=>{
 const h=await seed([row('p1')]);
 assert.equal((await put(h,'p',l=>{l.Alice[0]={...l.Alice[0],status:'approved',approvedBy:'Parent'}})).status,200);
 assert.equal((await put(h,'a',l=>{l.Alice[0].amount=9})).status,403,'after approval the child cannot edit');
 const g=await seed([row('p1')]);const before=g.ledger(),next=structuredClone(before);next.Alice[0].amount=2;
 g.race(sql=>sql.prepare("UPDATE family_state SET value_json=? WHERE family_id='f' AND state_key='allowance_ledger'").run(JSON.stringify({...before,Alice:[{...before.Alice[0],status:'approved'}]})));
 const r=await g.call('a','/state',{key:'allowance_ledger',value:next,expectedJson:JSON.stringify(before)},'PUT');
 assert.equal(r.status,409);assert.equal(g.ledger().Alice[0].amount,1000);assert.equal(audit(g).length,0);
});
