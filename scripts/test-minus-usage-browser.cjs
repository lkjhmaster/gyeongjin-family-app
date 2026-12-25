const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
const html=fs.readFileSync('index.html','utf8'),server=http.createServer((req,res)=>{res.setHeader('content-type','text/html;charset=utf-8');res.end(html)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:360,height:800},serviceWorkers:'block'}),errors=[],toasts=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**',r=>r.abort());await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>typeof family!=='undefined');
 const show=async(rows,limit)=>{await page.evaluate(({rows,limit})=>{currentAccount={id:'a',name:'아이',isAdmin:true};family.members=[{name:'아이',role:'자녀'},{name:'부모',role:'부모'}];localStorage.setItem('gyeongjin_allowance_ledger',JSON.stringify({'아이':rows}));localStorage.setItem('gyeongjin_allowance_limits',JSON.stringify({'아이':limit}));allowanceOpenView(encodeURIComponent('아이'),'minus')},{rows,limit});await page.waitForSelector('.stat')};
 const stat=()=>page.locator('.stat').first().innerText();
 const r=(id,type,amount)=>({id,wallet:'minus',type,amount,status:'approved',date:'2026-12-25',title:id});
 await show([r('a','expense',20000),r('b','income',5000)],100000);
 let t=await stat();assert.match(t,/한도 100,000원 · 사용 15,000원/);assert.doesNotMatch(t,/초과/);assert.match(t,/85,000원/);assert.match(t,/쓸 수 있는 금액/);
 await show([r('a','expense',378000)],300000);
 t=await stat();assert.match(t,/한도 300,000원 · 사용 378,000원 · 78,000원 초과/);assert.match(t,/\b0원/);
 await show([],300000);t=await stat();assert.match(t,/사용 0원/);
 const opts=()=>page.locator('#allowanceType option').allInnerTexts();
 assert.deepEqual(await opts(),['지출','수입 (빚 줄이기)','마이너스 용돈 이동'],'parent can still record debt reductions');
 await page.evaluate(()=>{currentAccount={id:'k',name:'아이',isAdmin:false};localStorage.setItem('gyeongjin_current_member','아이');allowanceOpenView(encodeURIComponent('아이'),'minus')});await page.waitForSelector('#allowanceType');
 assert.deepEqual(await opts(),['지출','마이너스 용돈 이동'],'a child cannot enter income in the minus wallet');
 await page.evaluate(()=>{window.toasts=[];toast=m=>toasts.push(m)});
 await page.evaluate(()=>{$('#allowanceType').insertAdjacentHTML('beforeend','<option value="income">수입</option>');$('#allowanceType').value='income';$('#allowanceDate').value='2026-12-25';$('#allowanceAmount').value='1000';$('#allowanceTitle').value='x';saveAllowance(encodeURIComponent('아이'),'minus')});
 await page.waitForTimeout(200);assert.match((await page.evaluate(()=>toasts)).join(),/지출만 입력/);
 assert.equal(await page.evaluate(()=>(allowanceStore()['아이']||[]).length),0,'nothing saved');
 await page.evaluate(()=>{allowanceOpenView(encodeURIComponent('아이'),'card')});await page.waitForSelector('#allowanceType');assert.ok((await opts()).includes('수입'),'other wallets keep income');
 assert.deepEqual(errors,[]);console.log('PASS minus usage shown beside the limit, overage flagged, available amount kept');
}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
