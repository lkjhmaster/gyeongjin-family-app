const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
const html=fs.readFileSync('index.html','utf8'),server=http.createServer((req,res)=>{res.setHeader('content-type','text/html;charset=utf-8');res.end(html)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:360,height:800},serviceWorkers:'block'}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**',r=>r.abort());await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>typeof family!=='undefined');
 const rows=[{id:'p1',date:'2026-12-25',type:'expense',wallet:'free',amount:1000,title:'다이소',status:'pending',requestedBy:'아이'},{id:'p2',date:'2026-12-25',type:'minus_repayment',wallet:'free',amount:500,title:'변제',status:'pending',requestedBy:'아이'},{id:'ok',date:'2026-12-24',type:'expense',wallet:'free',amount:300,title:'승인됨',status:'approved',requestedBy:'아이'},{id:'m1',date:'2026-12-25',type:'expense',wallet:'minus',amount:700,title:'마이너스요청',status:'pending',requestedBy:'아이'}];
 const open=(admin,wallet='free')=>page.evaluate(({rows,admin,wallet})=>{currentAccount={id:'k',name:'아이',isAdmin:admin};family.members=[{name:'아이',role:'자녀'},{name:'부모',role:'부모'}];localStorage.setItem('gyeongjin_current_member','아이');localStorage.setItem('gyeongjin_allowance_ledger',JSON.stringify({'아이':rows}));localStorage.setItem('gyeongjin_allowance_limits',JSON.stringify({'아이':100000}));window.pushes=0;pushFamilyStateKey=async()=>{pushes++;return true};window.toasts=[];toast=m=>toasts.push(m);window.confirm=()=>true;allowanceOpenView(encodeURIComponent('아이'),wallet)},{rows,admin,wallet});
 await open(false);await page.waitForSelector('text=내 승인 대기');
 let t=await page.locator('main,#main,.page').first().innerText();
 assert.match(t,/내 승인 대기 1건/);assert.match(t,/다이소/);
 assert.equal(await page.getByRole('button',{name:'수정',exact:true}).count(),1);assert.equal(await page.getByRole('button',{name:'요청 취소',exact:true}).count(),1);
 await page.getByRole('button',{name:'수정',exact:true}).click();await page.waitForSelector('#myEditAmount');
 await page.fill('#myEditAmount','1500');await page.fill('#myEditTitle','다이소 고침');await page.getByRole('button',{name:'고친 내용 저장'}).click();await page.waitForSelector('text=내 승인 대기');
 let saved=await page.evaluate(()=>allowanceStore()['아이'].find(x=>x.id==='p1'));assert.equal(saved.amount,1500);assert.equal(saved.title,'다이소 고침');assert.equal(saved.updatedBy,'아이');assert.equal(saved.status,'pending');assert.equal(await page.evaluate(()=>pushes),1);
 assert.match(await page.locator('.page').first().innerText(),/수정됨/);
 await page.getByRole('button',{name:'요청 취소',exact:true}).click();await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>allowanceStore()['아이'].some(x=>x.id==='p1')),false);assert.equal(await page.evaluate(()=>allowanceStore()['아이'].length),3,'only the request was removed');
 // minus wallet: no income choice in the edit form
 await open(false,'minus');await page.waitForSelector('text=내 승인 대기');await page.getByRole('button',{name:'수정',exact:true}).click();await page.waitForSelector('#myEditType');
 assert.deepEqual(await page.locator('#myEditType option').allInnerTexts(),['지출']);
 // an already approved/stale request cannot be edited
 await page.evaluate(()=>{const a=allowanceStore();a['아이'].find(x=>x.id==='m1').status='approved';localStorage.setItem('gyeongjin_allowance_ledger',JSON.stringify(a));editMyAllowance(encodeURIComponent('아이'),'m1','minus')});await page.waitForTimeout(200);
 assert.match((await page.evaluate(()=>toasts)).join(),/승인 대기 중인 내 요청만/);
 // parent: no child edit buttons, edited requests are flagged
 await open(true);await page.waitForSelector('text=승인 대기');assert.equal(await page.getByRole('button',{name:'요청 취소',exact:true}).count(),0);
 await page.evaluate(()=>{const a=allowanceStore();a['아이'].find(x=>x.id==='p2').updatedAt='x';a['아이'].find(x=>x.id==='p2').updatedBy='아이';localStorage.setItem('gyeongjin_allowance_ledger',JSON.stringify(a));allowanceOpenView(encodeURIComponent('아이'),'free')});
 await page.waitForSelector('text=아이가 수정함');
 assert.deepEqual(errors,[]);console.log('PASS pending self edit browser: own pending list, edit, cancel, minus no income, stale refused, parent flag');
}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
