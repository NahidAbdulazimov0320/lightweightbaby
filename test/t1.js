// two phones, one account, against the Firebase emulators (auth 9099, firestore 8085)
const {chromium}=require('playwright'),fs=require('fs'),http=require('http'),path=require('path');
const SITE=path.join(__dirname,'../docs/'),SEED=process.env.SEED,OUT=process.env.OUT,PORT=+process.env.PORT||8240,PJ='demo-lwb'+PORT;
const wait=n=>new Promise(r=>setTimeout(r,n)),J=JSON.stringify;let fails=0;const ok=(n,v,x='')=>{if(!v)fails++;console.log(v?'ok  ':'FAIL',n,x)};
const seed={};for(const f of fs.readdirSync(SEED))seed[f.replace('__','/').slice(0,-5)]=JSON.parse(fs.readFileSync(SEED+f));
const bk={app:'lightweightbaby',v:1,sessions:{},days:{},kv:{}};for(const[k,v]of Object.entries(seed)){const[c,i]=k.split('/');if(bk[c])bk[c][i]=v}bk.days={...bk.kv.archive?.days,...bk.days};fs.writeFileSync(OUT+'bk'+PORT+'.json',J(bk));
let bump='';const hits={};const srv=http.createServer((q,r)=>{let p=q.url.split('?')[0].slice(1)||'index.html';hits[p]=(hits[p]||0)+1;try{let b=fs.readFileSync(SITE+p);if(p=='config.js')b='window.LWB_CONFIG={projectId:"'+PJ+'",apiKey:"k"}';if(p=='sw.js')b=String(b).replace("V='lwb-","V='lwb-"+bump);if(p=='app.css')b=b+(bump?'/*'+bump+'*/body{--bumped:1}':'');r.setHeader('content-type',{html:'text/html',css:'text/css',js:'text/javascript',bin:'application/octet-stream',json:'application/json',webp:'image/webp',png:'image/png',woff2:'font/woff2',webmanifest:'application/manifest+json'}[p.split('.').pop()]);r.end(b)}catch{r.statusCode=404;r.end()}}).listen(PORT);
const mail='me@example.com',pw='correct horse 9';
const emu=(u,o={})=>fetch(u,{...o,headers:{'content-type':'application/json',...(o.headers||{})}});
(async()=>{
await emu(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=k`,{method:'POST',body:J({email:mail,password:pw,returnSecureToken:true})});
const b=await chromium.launch();
const dev=async()=>{const x=await b.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Baku',hasTouch:true,isMobile:true});x.off=false;x.errs=[];x.reads=0;
 await x.route(/googleapis\.com/,async r=>{if(x.off)return r.abort('internetdisconnected');const u=new URL(r.request().url()),q=r.request(),base=u.host.startsWith('firestore')?'http://127.0.0.1:8085'+u.pathname:'http://127.0.0.1:9099/'+u.host+u.pathname+u.search;
  if(q.method()=='OPTIONS')return r.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
  const h={'content-type':'application/json'};if(q.headers().authorization)h.authorization=q.headers().authorization;x.reads++;let a=await fetch(base,{method:'POST',headers:h,body:q.postData()});const t=await a.text();if(!a.ok&&!/PRECONDITION|ALREADY/.test(t))x.last=t.slice(0,200);r.fulfill({status:a.status,body:t,headers:{'content-type':'application/json','access-control-allow-origin':'*'}}).catch(()=>{})});
 x.net=async on=>{x.off=!on;await x.setOffline(!on)};
 x.pg=async()=>{const p=await x.newPage();p.on('pageerror',e=>x.errs.push(e.message));p.on('console',m=>{if(m.type()=='error'&&!/ERR_INTERNET|ERR_FAILED|status of 4/.test(m.text()))x.errs.push(m.text())});const t=Date.now();await p.goto(`http://localhost:${PORT}/`,{waitUntil:'commit'});p.t0=t;return p};
 x.login=async(p,w=pw)=>{await p.fill('[name=email]',mail);await p.fill('[name=password]',w);await p.click('.login button')};return x};
const synced=p=>p.waitForFunction(()=>LWB.status().t=='All synced',null,{timeout:9000}),today=new Date(Date.now()+4*36e5).toISOString().slice(0,10);
const water=p=>p.evaluate(d=>new Promise(r=>{const q=indexedDB.open('lwb');q.onsuccess=()=>{const g=q.result.transaction('docs').objectStore('docs').get('days/'+d);g.onsuccess=()=>{r((g.result?.v?.water||[]).map(x=>x.ml).join());q.result.close()}}}),today);
const count=p=>p.evaluate(()=>new Promise(r=>{const q=indexedDB.open('lwb');q.onsuccess=()=>{const g=q.result.transaction('docs').objectStore('docs').count();g.onsuccess=()=>{r(g.result);q.result.close()}}}));
const A=await dev(),B=await dev();let a=await A.pg();await a.waitForSelector('.login');await a.waitForTimeout(400);await a.screenshot({path:OUT+'o1.png'});
await A.login(a,'wrong');await a.waitForFunction(()=>document.querySelector('.err').textContent);ok('wrong password explained',/isn’t right/.test(await a.textContent('.err')));
await A.login(a);await a.waitForSelector('.week',{timeout:9000});ok('signed in, empty log offers a restore',await a.locator('text=Restore your log').count()==1);
a.on('dialog',d=>d.accept());const[fc]=await Promise.all([a.waitForEvent('filechooser'),a.click('text=Restore your log')]);await fc.setFiles(OUT+'bk'+PORT+'.json');await a.waitForSelector('[data-a=startR]');await synced(a);const nA=await count(a);ok('backup restored and uploaded',nA>=Object.keys(seed).filter(k=>/^(sessions|days|kv)/.test(k)).length,nA);
ok('no chat button, no steps',await a.locator('.askb').count()==0&&!/steps/i.test(await a.innerText('main')));
let p2=await B.pg();await p2.waitForSelector('.login');await B.login(p2);await p2.waitForSelector('[data-a=startR]',{timeout:9000});ok('second device gets the whole log',await count(p2)==nA);
const w0=await water(a);await a.evaluate(()=>navigator.serviceWorker.ready);await p2.evaluate(()=>navigator.serviceWorker.ready);await a.waitForTimeout(500);await synced(p2);
// airplane mode, closed and opened again
await A.net(false);await a.close();a=await A.pg();await a.waitForSelector('[data-a=startR]');const t=Date.now()-a.t0;ok('opens with no internet',true,t+' ms');
await a.click('nav >> text=Progress');await a.click('main >> text=Muscles');await a.waitForFunction(()=>document.querySelector('#fig canvas')?.width>100,null,{timeout:9000});const fb=await a.locator('#fig canvas').boundingBox();await a.touchscreen.tap(fb.x+fb.width*.27,fb.y+fb.height*.24);ok('3D body without internet, a tap names the muscle',/chest/.test(await a.textContent('#fign')),await a.textContent('#fign'));await a.click('.figf');await a.waitForTimeout(400);const fs=await a.locator('.figc').boundingBox(),vp=a.viewportSize();ok('full screen and back',fs.x==0&&fs.y==0&&fs.width==vp.width&&fs.height==vp.height&&await a.locator('.figs button').count()==2);await a.click('.figf');await a.waitForTimeout(200);await a.click('nav >> text=Today');
await a.click('.wq >> text=+500 ml');await a.waitForTimeout(900);ok('says not synced yet',/Not synced yet: 1 change/.test(await a.textContent('.sync.top')),await a.textContent('.sync.top'));await a.screenshot({path:OUT+'o2.png'});
await a.click('[data-a=startR] >> nth=0');await a.locator('[data-f=w]').first().fill('42.5');await a.locator('[data-f=r]').first().fill('9');await a.keyboard.press('Enter');await a.waitForTimeout(1100);
await a.close();a=await A.pg();await a.waitForSelector('#pgs,.ord');ok('opens on the running workout',true);await a.click('nav >> text=Today');await a.waitForSelector('.hero');ok('offline sets survive closing the app',await a.evaluate(()=>{const s=JSON.parse(localStorage.getItem('lwb-warm')).s,q=Object.values(s).find(x=>x.start&&!x.done).ex[0].sets[0];return q.d&&q.w==42.5&&q.r==9}));ok('pictures, font and library work offline',await a.evaluate(async()=>[...document.images].every(i=>i.naturalWidth>0)&&(await document.fonts.load('16px Manrope')).length>0&&(await fetch('exercises.json')).ok));
// the other device changes the same day meanwhile
await p2.click('.wq >> text=+1 L');await p2.waitForTimeout(700);await synced(p2);
await A.net(true);await synced(a);await a.waitForTimeout(300);const wa=await water(a);await p2.evaluate(()=>LWB.sync());await p2.waitForTimeout(1500);const wb=await water(p2);
ok('both drinks kept on both devices',wa==wb&&['500','1000'].every(x=>wa.split(',').includes(x))&&wa.split(',').length==w0.split(',').filter(Boolean).length+2,wa);ok('workout from the gym reached the other device',await p2.locator('.hero').count()==1);
// both edit the same workout: different sets
await p2.click('text=Continue workout');await a.click('text=Continue workout');await A.net(false);await B.net(false);
const setN=async(p,i,w,r)=>{await p.locator('[data-f=w]').nth(i).fill(w);await p.locator('[data-f=r]').nth(i).fill(r);await p.keyboard.press('Enter');await p.waitForTimeout(900)};await setN(a,1,'45','8');await setN(p2,2,'47.5','7');
await A.net(true);await synced(a);await B.net(true);await synced(p2);await a.evaluate(()=>{document.activeElement.blur();return LWB.sync()});await a.waitForTimeout(1200);
const S=p=>p.evaluate(()=>[0,1,2].map(i=>document.querySelectorAll('[data-f=w]')[i].value+'x'+document.querySelectorAll('[data-f=r]')[i].value).join());const sa=await S(a),sb=await S(p2);ok('sets from both devices kept',sa=='42.5x9,45x8,47.5x7'&&sb==sa,sa+' | '+sb);
// a change arriving right after a tap is not lost
await a.click('nav >> text=Today');await p2.click('nav >> text=Today');await p2.click('.wq >> text=+250 ml');await p2.waitForTimeout(650);await synced(p2);await a.click('.wq >> text=+250 ml');await a.evaluate(()=>{LWB.sync()});await a.waitForTimeout(700);await synced(a);await p2.evaluate(()=>LWB.sync());await p2.waitForTimeout(900);const w1=await water(a);ok('taps at the same moment both count',w1.split(',').filter(x=>x=='250').length>=2&&w1==await water(p2),w1);
// deleting reaches the other device
await a.click('nav >> text=More');await a.waitForTimeout(200);await a.screenshot({path:OUT+'o3.png'});ok('says all synced',(await a.textContent('[data-sync=all]'))=='All synced');
// another account sees nothing
const o=await(await emu(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=k`,{method:'POST',body:J({email:'x'+Date.now()+'@example.com',password:'another one',returnSecureToken:true})})).json();const me=await a.evaluate(()=>JSON.parse(localStorage.getItem('lwb-auth')).uid);
const peek=async h=>(await emu(`http://127.0.0.1:8085/v1/projects/${PJ}/databases/(default)/documents/users/${me}/log`,{headers:h})).status;ok('strangers are refused',await peek({authorization:'Bearer '+o.idToken})==403&&await peek({})==403);
// app update is taken over in the background
const h0={...hits};bump='two-';const r0=A.reads;await a.evaluate(()=>navigator.serviceWorker.getRegistration().then(r=>r.update()));await a.waitForTimeout(1500);await a.close();await wait(300);a=await A.pg();await a.waitForSelector('.week,#wk:not([hidden])');if(!await a.locator('.week').count())await a.click('nav >> text=Today');await a.waitForSelector('.week');await a.waitForTimeout(300);ok('an update is used at the next opening',await a.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--bumped'))=='1');
ok('an update does not download the 3D body again',hits['body.v2.bin']==h0['body.v2.bin']&&hits['app.js']>h0['app.js'],hits['body.v2.bin']+' of '+hits['app.js']+' times');
// sign out clears the device
a.on('dialog',d=>d.accept());await a.click('nav >> text=More');await synced(a);await a.click('text=Sign out');await a.waitForSelector('.login');ok('sign out clears this device',await a.evaluate(()=>!localStorage.getItem('lwb-warm')&&!localStorage.getItem('lwb-auth')));await A.login(a);await a.waitForSelector('nav button',{timeout:9000});await a.click('nav >> text=Today');await a.waitForSelector('[data-a=startR]');ok('signing in brings it all back',await water(a)==w1);
for(const[n,x]of[['A',A],['B',B]]){ok('no errors '+n,!x.errs.length,x.errs.slice(0,3).join(' / ')+(x.last||''))}
console.log(fails?fails+' FAILED':'ALL OK');await b.close();srv.close()})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});
