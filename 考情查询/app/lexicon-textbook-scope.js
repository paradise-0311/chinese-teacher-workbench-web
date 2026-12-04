(function(root){'use strict';
 const jobs=new Map();
 async function attach(index,spec){
  if(!jobs.has(spec.path))jobs.set(spec.path,(async()=>{const r=await fetch(new URL(spec.path,document.baseURI),{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('教材篇目索引加载失败，请重试。');const raw=await r.arrayBuffer(),digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',raw))].map(x=>x.toString(16).padStart(2,'0')).join('');if(raw.byteLength!==spec.bytes||digest!==spec.sha256)throw Error('教材篇目索引版本不一致，请刷新重试。');const data=JSON.parse(new TextDecoder().decode(raw));if(data.schema!=='kq-textbook-scope-1')throw Error('教材篇目索引格式不兼容。');return data;})().catch(e=>{jobs.delete(spec.path);throw e;}));
  const data=await jobs.get(spec.path),scope=data.modules[index.schema];if(!scope||scope.dataVersion!==index.dataVersion)throw Error('教材篇目索引与词库版本不一致。');index.textbookScope=scope;return index;
 }
 root.KQTextbookScope={attach,version:'textbook-scope-1'};
})(window);
