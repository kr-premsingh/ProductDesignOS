import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const handlers={};
let added=[];
const cache={addAll:async files=>{added=files;}};
const context={URL,self:{location:{origin:'https://dooniq.com'},addEventListener:(name,handler)=>{handlers[name]=handler;},skipWaiting:async()=>{},clients:{claim:async()=>{}}},caches:{open:async()=>cache,keys:async()=>[],match:async path=>({offline:path}),delete:async()=>true},fetch:async request=>({network:request.url})};
vm.runInNewContext(fs.readFileSync('apps/web/public/sw.js','utf8'),context);
let install;
handlers.install({waitUntil:promise=>{install=promise;}});await install;
assert.deepEqual(Array.from(added),['/offline.html','/brand/app/qubi-192.png','/brand/app/qubi-512.png']);
for(const url of ['https://dooniq.com/core-api/auth/me','https://dooniq.com/core-api/assets/private-id','https://dooniq.com/core-api/admin/image-reviews']){
  let intercepted=false;handlers.fetch({request:{method:'GET',url,mode:'cors'},respondWith:()=>{intercepted=true;}});assert.equal(intercepted,false);
}
let navigation;
handlers.fetch({request:{method:'GET',url:'https://dooniq.com/profile/prem',mode:'navigate'},respondWith:promise=>{navigation=promise;}});
assert.deepEqual(await navigation,{network:'https://dooniq.com/profile/prem'});
context.fetch=async()=>{throw new Error('offline');};
handlers.fetch({request:{method:'GET',url:'https://dooniq.com/profile/prem',mode:'navigate'},respondWith:promise=>{navigation=promise;}});
assert.deepEqual(await navigation,{offline:'/offline.html'});
console.log('PWA caches only public shell assets; API/private data bypass caching and offline navigation uses public fallback');