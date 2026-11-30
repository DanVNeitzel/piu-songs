'use strict';
(function(root) {
  const profiles = {balanced:{quality:.75,width:1280,bitrate:128},small:{quality:.6,width:960,bitrate:96},tiny:{quality:.45,width:640,bitrate:64}};
  function path(value) {
    if (typeof value !== 'string' || /[\x00-\x1f\\]/.test(value) || /^(?:\/|[a-z]+:)/i.test(value)) throw new Error('Caminho inválido.');
    const parts=[];
    for(const part of value.replace(/^\.\//,'').split('/')) { if(!part||part==='.')continue;if(part==='..'){if(!parts.length)throw new Error('Caminho fora da pasta.');parts.pop();}else parts.push(part); }
    return parts.join('/');
  }
  const ext = value => value.split('.').pop().toLowerCase();
  function type(value) { return /\.(png|jpe?g|webp|bmp)$/i.test(value)?'image':/\.(mp3|ogg|wav)$/i.test(value)?'audio':/\.(ssc|sm)$/i.test(value)?'chart':'other'; }
  function target(source, extension) { return ext(source)===extension?source:source.replace(/\.[^./]+$/,'.'+extension); }
  function decode(bytes) {
    try { return {text:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),encoding:'utf8'}; }
    catch { let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return {text,encoding:'bytes'}; }
  }
  function encode(text, encoding) { return encoding==='bytes'?Uint8Array.from(text,c=>c.charCodeAt(0)):new TextEncoder().encode(text); }
  function rewriteChart(text, chart, source, destination) {
    return text.replace(/(#(?:MUSIC|BANNER|BACKGROUND|CDTITLE|JACKET|PREVIEW)\s*:)([^;]*)(;)/gi,(all,tag,value,end)=>{
      const reference=value.trim();let resolved;
      try { resolved=path(chart.slice(0,chart.lastIndexOf('/')+1)+reference); }catch{return all;}
      if(resolved.toLocaleLowerCase()!==source.toLocaleLowerCase())return all;
      return tag+value.replace(reference,reference.replace(/\.[^./]+$/,'.'+destination.split('.').pop()))+end;
    });
  }
  function rewriteJSON(node, source, destination) {
    if(Array.isArray(node))return node.map(value=>rewriteJSON(value,source,destination));
    if(node && typeof node==='object')return Object.fromEntries(Object.entries(node).map(([key,value])=>[key,rewriteJSON(value,source,destination)]));
    return node===source?destination:node==='./'+source?'./'+destination:node;
  }
  function flatten(tree) {
    const found=new Map();
    function visit(node){
      if(node?.type==='file' && typeof node.path==='string') {
        let relative=node.path;
        if(/^https?:\/\//i.test(relative)){const url=new URL(relative);const start=url.pathname.indexOf('/Songs/');if(start<0)return;relative=decodeURIComponent(url.pathname.slice(start+1));}
        try {relative=path(relative);}catch{return;}
        if(relative.startsWith('Songs/'))found.set(relative,{path:relative,type:type(relative),bytes:typeof node.size==='number'?node.size:null,url:node.path});
      }
      for(const child of node?.children||[])visit(child);
    }
    visit(tree);return [...found.values()].sort((a,b)=>a.path.localeCompare(b.path,'pt-BR'));
  }
  function catalog(records) {
    const songs={name:'Songs',type:'folder',path:'./Songs',children:[]},directories=new Map([['Songs',songs]]);
    function folder(relative){if(directories.has(relative))return directories.get(relative);const parent=relative.slice(0,relative.lastIndexOf('/'));const node={name:relative.split('/').pop(),type:'folder',path:'./'+relative,children:[]};folder(parent).children.push(node);directories.set(relative,node);return node;}
    for(const file of records.filter(f=>f.path.startsWith('Songs/')&&!f.path.split('/').some(p=>p.startsWith('.'))).sort((a,b)=>a.path.localeCompare(b.path,'pt-BR'))){const dir=folder(file.path.slice(0,file.path.lastIndexOf('/')));dir.children.push({name:file.path.split('/').pop(),type:'file',path:'./'+file.path,size:file.bytes??0});if(type(file.path)==='image'&&!dir.banner)dir.banner='./'+file.path;}
    return {name:'Root',type:'folder',path:'.',children:[songs]};
  }
  function summary(records) {return {files:records.length,images:records.filter(f=>type(f.path)==='image').length,audio:records.filter(f=>type(f.path)==='audio').length,bytes:records.reduce((n,f)=>n+(f.bytes||0),0)};}
  async function enumerate(directory,prefix='') {
    const records=[];
    for await(const [name,handle] of directory.entries()) {
      if(name.startsWith('.')||['node_modules','BKP','_site','_CORRUPTED'].includes(name))continue;
      const relative=prefix+name;
      if(handle.kind==='directory')records.push(...await enumerate(handle,relative+'/'));
      else {const file=await handle.getFile();records.push({path:relative,type:type(relative),bytes:file.size,handle,file});}
    }
    return records;
  }
  function fileBytes(record){const source=/^https?:\/\//i.test(record.url||'')?record.url:record.path.split('/').map(encodeURIComponent).join('/');return record.handle?record.handle.getFile().then(f=>f.arrayBuffer()).then(b=>new Uint8Array(b)):record.file?record.file.arrayBuffer().then(b=>new Uint8Array(b)):fetch(source).then(r=>{if(!r.ok)throw new Error(`Não foi possível baixar ${record.path} (HTTP ${r.status}).`);return r.arrayBuffer();}).then(b=>new Uint8Array(b));}
  async function child(rootHandle,relative,create=false) {
    const parts=path(relative).split('/');const name=parts.pop();let dir=rootHandle;
    for(const part of parts)dir=await dir.getDirectoryHandle(part,{create});return {dir,name};
  }
  async function write(rootHandle,relative,data) {
    const {dir,name}=await child(rootHandle,relative,true);const handle=await dir.getFileHandle(name,{create:true});const stream=await handle.createWritable();
    try{await stream.write(data);await stream.close();}catch(e){await stream.abort().catch(()=>{});throw e;}return handle;
  }
  async function exists(rootHandle,relative){try{const {dir,name}=await child(rootHandle,relative);return await dir.getFileHandle(name);}catch(e){if(e.name==='NotFoundError')return null;throw e;}}
  async function remove(rootHandle,relative){const {dir,name}=await child(rootHandle,relative);await dir.removeEntry(name);}
  /** Backups precede all writes; rollback covers completed changes if a write fails. */
  async function transaction(rootHandle,changes) {
    const id=new Date().toISOString().replace(/[:.]/g,'-')+'-'+Math.random().toString(16).slice(2,10);const backup='.piu-admin-backups/'+id;const manifest={id,status:'prepared',files:[]};const originals=new Map();
    for(const change of changes){const handle=await exists(rootHandle,change.path);const original=handle?await handle.getFile():null;originals.set(change.path,original);const saved=original?`${backup}/${manifest.files.length}.bak`:null;if(saved)await write(rootHandle,saved,original);manifest.files.push({path:change.path,backup:saved});}
    await write(rootHandle,backup+'/manifest.json',JSON.stringify(manifest,null,2));
    const completed=[];
    try{for(const change of changes){completed.push(change.path);if(change.data===null)await remove(rootHandle,change.path);else await write(rootHandle,change.path,change.data);}manifest.status='complete';await write(rootHandle,backup+'/manifest.json',JSON.stringify(manifest,null,2));}
    catch(error){for(const relative of completed.reverse()){const original=originals.get(relative);if(original)await write(rootHandle,relative,original);else if(await exists(rootHandle,relative))await remove(rootHandle,relative);}throw error;}
    return id;
  }
  const api={profiles,path,ext,type,target,decode,encode,rewriteChart,rewriteJSON,flatten,catalog,summary,enumerate,fileBytes,child,write,exists,remove,transaction};
  root.PIUAdmin=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
