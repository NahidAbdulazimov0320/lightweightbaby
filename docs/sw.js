const V='lwb-7e778d52ffee',F=["./", "app.css", "app.js", "body.js", "body.v2.bin", "config.js", "exercises.json", "logo/icon-180.png", "logo/icon-192.png", "logo/icon-512.png", "logo/icon.webp", "logo/red.webp", "logo/white.webp", "manifest.webmanifest", "manrope.woff2", "store.js"];
/* a big file with its version in the name (body.v2.bin) never changes, so an update takes it from the old cache instead of downloading it again */
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>Promise.all(F.map(async u=>{const o=/\.v\d+\./.test(u)&&await caches.match(u);return o?c.put(u,o):c.add(new Request(u,{cache:'reload'}))})))));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('lwb-')&&x!=V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('message',e=>{if(e.data=='go')skipWaiting()});
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!='GET'||u.origin!=location.origin)return;
e.respondWith(caches.open(V).then(async c=>(e.request.mode=='navigate'?await c.match('./'):await c.match(e.request,{ignoreSearch:true}))||fetch(e.request)))});
