self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',ev=>ev.waitUntil(self.clients.claim()));
// No private views, orders, or wallet material in HTTP or service worker caches.
self.addEventListener('fetch',ev=>{
 if(ev.request.mode==='navigate')ev.respondWith(fetch(ev.request).catch(()=>new Response('cipheX is offline. Reconnect to load the latest state.',{headers:{'Content-Type':'text/plain;charset=utf-8'}})));
});
