const V='puzzle-v15';
const FILES=['./','index.html','jigsaw.html','crystal-blast.html','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys()
    .then(keys=>Promise.all(keys.filter(key=>key!==V).map(key=>caches.delete(key))))
    .then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=new URL(e.request.url);

  // 最新アプリバージョン確認はキャッシュせず、常にネットワークから取得する。
  if(url.origin===self.location.origin && url.pathname.endsWith('/version.json')){
    e.respondWith(fetch(e.request,{cache:'no-store'}));
    return;
  }

  // Firebase認証モジュールは古いキャッシュを使わず、常にネットワークから取得する。
  if(url.origin===self.location.origin && url.pathname.endsWith('/firebase-announcements.js')){
    e.respondWith(fetch(e.request));
    return;
  }

  // HTMLとJavaScriptは更新を優先し、通信できない場合のみキャッシュを使う。
  const isCode=url.origin===self.location.origin &&
    (url.pathname.endsWith('.html') || url.pathname.endsWith('.js'));
  if(isCode){
    e.respondWith(fetch(e.request).then(response=>{
      if(response && response.ok){
        const copy=response.clone();
        caches.open(V).then(cache=>cache.put(e.request,copy));
      }
      return response;
    }).catch(()=>caches.match(e.request)));
    return;
  }

  // 画像などの静的ファイルはキャッシュを優先する。
  e.respondWith(caches.match(e.request).then(hit=>{
    if(hit)return hit;
    return fetch(e.request).then(response=>{
      if(response && (response.ok || response.type==='opaque')){
        const copy=response.clone();
        caches.open(V).then(cache=>cache.put(e.request,copy));
      }
      return response;
    });
  }));
});
