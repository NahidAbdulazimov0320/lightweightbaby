// two phones, one account, against the Firebase emulators (auth 9099, firestore 8085)
const {chromium}=require('playwright'),fs=require('fs'),http=require('http'),path=require('path');
const SITE=path.join(__dirname,'../docs/'),SEED=process.env.SEED,OUT=process.env.OUT,PORT=+process.env.PORT||8240,PJ='demo-lwb'+PORT;
const wait=n=>new Promise(r=>setTimeout(r,n)),J=JSON.stringify;let fails=0;const ok=(n,v,x='')=>{if(!v)fails++;console.log(v?'ok  ':'FAIL',n,x)};
const seed={};for(const f of fs.readdirSync(SEED))seed[f.replace('__','/').slice(0,-5)]=JSON.parse(fs.readFileSync(SEED+f));
const bk={app:'lightweightbaby',v:1,sessions:{},days:{},kv:{}};for(const[k,v]of Object.entries(seed)){const[c,i]=k.split('/');if(bk[c])bk[c][i]=v}bk.days={...bk.kv.archive?.days,...bk.days};fs.writeFileSync(OUT+'bk'+PORT+'.json',J(bk));
let bump='';const srv=http.createServer((q,r)=>{let p=q.url.split('?')[0].slice(1)||'index.html';try{let b=fs.readFileSync(SITE+p);if(p=='config.js')b='window.LWB_CONFIG={projectId:"'+PJ+'",apiKey:"k",overlap:1500}';if(p=='sw.js')b=String(b).replace("V='lwb-","V='lwb-"+bump);if(p=='app.css')b=b+(bump?'/*'+bump+'*/body{--bumped:1}':'');r.setHeader('content-type',{html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',webp:'image/webp',png:'image/png',woff2:'font/woff2',webmanifest:'application/manifest+json'}[p.split('.').pop()]);r.end(b)}catch{r.statusCode=404;r.end()}}).listen(PORT);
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
const A=await dev();let a=await A.pg();await a.waitForSelector('.login');
const m=await a.evaluate(()=>{const M=LWB.merge,J=JSON.stringify,r=[];const t=(n,b,x,y,w)=>r.push([n,J(M(b,x,y))==J(w),J(M(b,x,y))]);
const W=(...l)=>({water:l.map(([id,ml])=>({id,ml}))});
t('drink added on both',W(['a',1]),W(['a',1],['b',2]),W(['a',1],['c',3]),W(['a',1],['c',3],['b',2]));
t('drink deleted here, added there',W(['a',1],['b',2]),W(['b',2]),W(['a',1],['b',2],['c',3]),W(['b',2],['c',3]));
t('drink changed there, deleted here is kept',W(['a',1]),W(),W(['a',5]),W(['a',5]));
t('weight here, sleep there',{date:'d'},{date:'d',kg:80},{date:'d',sleep:{bed:'23:00'}},{date:'d',sleep:{bed:'23:00'},kg:80});
t('first drinks on both',{date:'d'},{date:'d',...W(['a',1])},{date:'d',...W(['b',2])},{date:'d',...W(['b',2],['a',1])});
t('deleted here, untouched there',{a:1},null,{a:1},null);t('deleted here, changed there',{a:1},null,{a:2},{a:2});t('only there',null,null,{a:2},{a:2});
const E=(...s)=>({ex:[{x:'p',sets:s}]});t('sets added on both',E({r:5}),E({r:5},{r:6}),E({r:5},{r:7}),E({r:5},{r:7},{r:6}));t('set removed here',E({r:5},{r:6}),E({r:5}),E({r:5},{r:6}),E({r:5}));
t('exercise added there',{ex:[{x:'p'}]},{ex:[{x:'p',n:1}]},{ex:[{x:'p'},{x:'q'}]},{ex:[{x:'p',n:1},{x:'q'}]});return r});m.forEach(([n,v,x])=>ok('merge: '+n,v,v?'':x));
// a very big log arrives in pages
const s=await(await emu('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=k',{method:'POST',body:J({email:mail,password:pw,returnSecureToken:true})})).json(),root=`projects/${PJ}/databases/(default)/documents`,N=750;
for(let k=0;k<N;k+=250){const r=await emu(`http://127.0.0.1:8085/v1/${root}:commit`,{method:'POST',headers:{authorization:'Bearer '+s.idToken},body:J({writes:[...Array(250)].map((_,i)=>({update:{name:`${root}/users/${s.localId}/log/days~x${k+i}`,fields:{j:{stringValue:J({date:'2020-01-01',kg:80})}}},updateTransforms:[{fieldPath:'t',setToServerValue:'REQUEST_TIME'}]}))})});if(!r.ok)console.log(await r.text())}
await A.login(a);await a.waitForSelector('.week',{timeout:15000});ok('big log complete',await count(a)==N,await count(a));await synced(a);
await a.waitForTimeout(1800);await a.evaluate(()=>LWB.sync());await a.waitForTimeout(500);const r0=A.reads;await a.evaluate(()=>LWB.sync());await a.waitForTimeout(400);ok('a quiet check is one small request',A.reads-r0==1,A.reads-r0);
// expired token renews by itself
await a.evaluate(()=>{const x=JSON.parse(localStorage.getItem('lwb-auth'));x.exp=0;localStorage.setItem('lwb-auth',JSON.stringify(x))});await a.close();a=await A.pg();await a.waitForSelector('.week');await a.click('.wq >> text=+500 ml');await a.waitForTimeout(800);await synced(a);ok('sign-in renews by itself',await a.evaluate(()=>JSON.parse(localStorage.getItem('lwb-auth')).exp>Date.now()));
// two tabs on one device
const c=await A.pg();await c.waitForSelector('.week');await a.click('.wq >> text=+250 ml');await a.waitForTimeout(900);await c.click('.wq >> text=+1 L');await c.waitForTimeout(900);await synced(c);ok('two open tabs share the log',await water(c)=='500,250,1000',await water(c));await c.close();
// revoked sign-in: the log stays usable
await a.evaluate(()=>{const x=JSON.parse(localStorage.getItem('lwb-auth'));x.exp=0;x.rt='bad';localStorage.setItem('lwb-auth',JSON.stringify(x))});await a.close();a=await A.pg();await a.waitForSelector('.week');await a.waitForTimeout(1200);await a.click('.wq >> text=+500 ml');await a.waitForTimeout(900);ok('says sign in again, still logs',/Sign in again to sync. 1 change/.test(await a.textContent('.sync.top')),await a.textContent('.sync.top'));
await a.click('nav >> text=More');await a.click('text=Sign in again');await A.login(a);await a.waitForSelector('nav button',{timeout:9000});await synced(a);ok('waiting change is sent after signing in',await water(a)=='500,250,1000,500',await water(a));
// backup file made here
const[d]=await Promise.all([a.waitForEvent('download',{timeout:3000}).catch(()=>null),a.evaluate(()=>{navigator.canShare=()=>false;[...document.querySelectorAll('button')].find(b=>/Back up everything/.test(b.textContent)).click()})]);ok('backup saves a file',d&&/lightweightbaby-.*json/.test(d.suggestedFilename()));
await a.setViewportSize({width:360,height:740});await a.emulateMedia({colorScheme:'dark'});ok('fits 360',await a.evaluate(()=>document.documentElement.scrollWidth)<=360);await a.screenshot({path:OUT+'o4.png'});
for(const[n,x]of[['A',A]]){ok('no errors '+n,!x.errs.length,x.errs.slice(0,3).join(' / ')+(x.last||''))}
console.log(fails?fails+' FAILED':'ALL OK');await b.close();srv.close()})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});
