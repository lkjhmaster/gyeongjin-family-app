import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './trade-test-fixture.mjs';
const row=(id,type,amount,extra={})=>({id,date:'2026-12-25',type,wallet:'minus',amount,title:id,status:'approved',debtOrigin:'card',...extra});
const put=async(h,child,rows)=>{const before=h.ledger(),next=structuredClone(before);next[child]=rows;return h.call('p','/state',{key:'allowance_ledger',value:next,expectedJson:JSON.stringify(before)},'PUT')};
test('minus spending over the limit is rejected by the server; within limit and repayment pass',async()=>{
 const h=await fixture(); // limit 5000 for Alice
 const base=h.ledger().Alice||[];
 assert.equal((await put(h,'Alice',[...base,row('a','expense',3000)])).status,200);
 const over=await put(h,'Alice',[...h.ledger().Alice,row('b','expense',2500)]);
 assert.equal(over.status,409);assert.match(over.data.error,/마이너스 한도\(5,000원\)/);assert.match(over.data.error,/2,000원/);
 assert.equal(h.ledger().Alice.some(x=>x.id==='b'),false,'nothing was saved');
 assert.equal((await put(h,'Alice',[...h.ledger().Alice,row('c','expense',2000)])).status,200,'exactly the limit is allowed');
 assert.equal((await put(h,'Alice',[...h.ledger().Alice,row('d','expense',1)])).status,409,'full limit blocks even 1 won');
 assert.equal((await put(h,'Alice',[...h.ledger().Alice,row('e','income',1000)])).status,200,'repayment is allowed');
 assert.equal((await put(h,'Alice',[...h.ledger().Alice,row('p','expense',1,{status:'pending'})])).status,200,'a pending request is stored; approval is what counts');
});
test('already over the limit: only reductions are allowed, existing rows are untouched',async()=>{
 const h=await fixture();
 const rows=[...(h.ledger().Alice||[]),row('big','expense',8000)];
 // seed an over-limit state directly (legacy data)
 const led=h.ledger();led.Alice=rows;h.sql.prepare("UPDATE family_state SET value_json=? WHERE family_id='f' AND state_key='allowance_ledger'").run(JSON.stringify(led));
 assert.equal((await put(h,'Alice',[...rows,row('more','expense',100)])).status,409);
 assert.equal((await put(h,'Alice',rows.map(x=>x.id==='big'?{...x,title:'renamed'}:x))).status,200,'editing a title does not raise the debt');
 assert.equal((await put(h,'Alice',[...rows,row('pay','income',4000)])).status,200);
});
test('other wallets and other children are not affected',async()=>{
 const h=await fixture();
 assert.equal((await put(h,'Alice',[...(h.ledger().Alice||[]),{...row('free1','expense',9999),wallet:'free'}])).status,200);
});
