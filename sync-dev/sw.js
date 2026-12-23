// Offline shell only; no Supabase API/auth or personal data responses are cached.
const cacheName='moneycal-sync-dev-shell-v1';
const files=['./index.html','./cloud-ui.bundle.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('moneycal-sync-dev-shell-')&&k!==cacheName).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url),scope=new URL(self.registration.scope);
  if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
  if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>caches.match(new URL('index.html',scope).href)));
  else if(files.some(f=>u.href===new URL(f,scope).href))e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});
