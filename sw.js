// Service worker: network-first (always the newest version when online), cached copy when offline.
// Bump VERSION when you want old caches to be dropped.
const VERSION = '2026-12-16-ice';
const CACHE='canasta-'+VERSION;
const CORE=['./','index.html','style.css','fx.css','layout.css','audio-data.js','game.js','fx.js','pwa.js','manifest.webmanifest','canasta-touch-icon.png','icon-192.png','icon-512.png','vendor/peerjs.min.js'];

self.addEventListener('install',e=>{
 e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
 e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('canasta-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
 const req=e.request;
 if(req.method!=='GET'||req.cache==='no-store'||new URL(req.url).origin!==location.origin)return;
 e.respondWith(
  fetch(req).then(res=>{
   if(res&&res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{})}
   return res;
  }).catch(()=>caches.match(req).then(r=>r||caches.match('index.html')))
 );
});
