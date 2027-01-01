const V='lwb-__V__',F=__F__;
/* a big file with its version in the name (body.v1.bin) never changes, so an update takes it from the old cache instead of downloading it again */
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>Promise.all(F.map(async u=>{const o=/\.v\d+\./.test(u)&&await caches.match(u);return o?c.put(u,o):c.add(new Request(u,{cache:'reload'}))})))));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('lwb-')&&x!=V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('message',e=>{if(e.data=='go')skipWaiting()});
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!='GET'||u.origin!=location.origin)return;
e.respondWith(caches.open(V).then(async c=>(e.request.mode=='navigate'?await c.match('./'):await c.match(e.request,{ignoreSearch:true}))||fetch(e.request)))});
