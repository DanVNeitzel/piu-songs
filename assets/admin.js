'use strict';
const $=id=>document.getElementById(id),A=PIUAdmin;
let records=[],catalog=null,rootHandle=null,songsRoot=false,selected=new Set(),page=0,busy=false,stop=false,results=[],documents=null;
const pageSize=50;
const formatBytes=n=>n===null?'—':n<1048576?`${(n/1024).toLocaleString('pt-BR',{maximumFractionDigits:1})} KB`:`${(n/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})} MB`;
function status(message,error=false){$('status').textContent=message;$('status').className=error?'error':'';}
function localPath(relative){return songsRoot&&relative.startsWith('Songs/')?relative.slice(6):relative;}
function tab(){const id=['library','files','optimize','catalog'].includes(location.hash.slice(1))?location.hash.slice(1):'overview';for(const view of document.querySelectorAll('.view'))view.hidden=view.id!==id;for(const link of document.querySelectorAll('[data-tab]')){if(link.dataset.tab===id)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}$('title').textContent=({overview:'Visão geral',library:'Biblioteca',files:'Gerenciar arquivos',optimize:'Otimizar mídia',catalog:'Catálogo JSON'})[id];const frame=$('libraryFrame');if(id==='library'&&!frame.getAttribute('src'))frame.src=frame.dataset.src;if(id!=='library')try{frame.contentDocument?.querySelectorAll('audio').forEach(audio=>audio.pause());}catch{};}
window.addEventListener('hashchange',tab);tab();
function controls(){
  for(const id of ['openFolder','importFolder','generateCatalog','addFiles','removeFiles','selectVisible','clearSelected','chooseImages','chooseAudio'])$(id).disabled=busy;
  $('generateCatalog').disabled=busy||!records.some(f=>f.file||f.handle);
  $('addFiles').disabled=busy||!rootHandle;$('removeFiles').disabled=busy||!rootHandle||!selected.size;
  $('convert').disabled=busy||!records.some(f=>selected.has(f.path)&&['image','audio'].includes(f.type));
  $('stop').disabled=!busy;$('destination').disabled=busy;$('profileOptions').disabled=busy;
  $('downloadCatalog').disabled=!catalog;$('downloadResults').disabled=!results.length;
  $('destination').querySelector('[value=replace]').disabled=!rootHandle;
  $('importJSON').disabled=busy;
}
function filtered(){const q=$('search').value.toLocaleLowerCase('pt-BR');return records.filter(f=>(!$('type').value||f.type===$('type').value)&&f.path.toLocaleLowerCase('pt-BR').includes(q));}
function cell(row,text){const td=document.createElement('td');td.textContent=text;row.append(td);return td;}
function render(){
  const s=A.summary(records);$('count').textContent=s.files.toLocaleString('pt-BR');$('images').textContent=s.images.toLocaleString('pt-BR');$('audios').textContent=s.audio.toLocaleString('pt-BR');$('totalSize').textContent=records.some(f=>typeof f.bytes==='number')?formatBytes(s.bytes):'—';
  $('selectedCount').textContent=`${records.filter(f=>selected.has(f.path)&&['image','audio'].includes(f.type)).length} mídias selecionadas`;
  const rows=filtered(),pages=Math.max(1,Math.ceil(rows.length/pageSize));page=Math.min(page,pages-1);$('fileRows').replaceChildren();
  for(const f of rows.slice(page*pageSize,(page+1)*pageSize)){
    const row=document.createElement('tr'),check=document.createElement('input');check.type='checkbox';check.checked=selected.has(f.path);check.disabled=busy;check.setAttribute('aria-label',`Selecionar ${f.path}`);check.onchange=()=>{check.checked?selected.add(f.path):selected.delete(f.path);render();};cell(row,'').append(check);
    cell(row,f.path);cell(row,({image:'Imagem',audio:'Áudio',chart:'Chart',other:'Outro'})[f.type]);cell(row,formatBytes(f.bytes));
    const button=document.createElement('button');button.textContent='Baixar';button.disabled=busy;button.onclick=()=>downloadRecord(f);cell(row,'').append(button);$('fileRows').append(row);
  }
  $('pageInfo').textContent=`${rows.length} arquivos · ${selected.size} selecionados · ${page+1}/${pages}`;
  $('previous').disabled=busy||page===0;$('next').disabled=busy||page+1===pages;
  if(catalog){$('catalogInfo').textContent=`${A.flatten(catalog).length} arquivos únicos no catálogo atual. ${rootHandle?'Pasta local conectada.':'Os arquivos do site permanecem inalterados.'}`;$('catalogPreview').textContent=JSON.stringify(catalog,null,2).slice(0,7000)+'\n…';}
  $('resultRows').replaceChildren();
  for(const result of results.slice(-50).reverse()){
    const row=document.createElement('tr');cell(row,result.path);cell(row,`${formatBytes(result.before)} / ${formatBytes(result.after??null)}`);const detail=cell(row,result.error||result.message);if(result.backup){const small=document.createElement('small');small.textContent='Backup: '+result.backup;detail.append(small);}const td=cell(row,'');
    if(result.output||result.blob){const button=document.createElement('button');button.textContent='Baixar';button.onclick=async()=>{try{const blob=result.blob||await (await A.exists(rootHandle,result.output)).getFile();download(blob,result.name);}catch(e){status(e.message,true);}};td.append(button);}$('resultRows').append(row);
  }
  const saved=results.reduce((sum,r)=>sum+(r.error?0:Math.max(0,(r.before||0)-(r.after??r.before))),0);$('savings').textContent=results.length?`${results.length} processados · ${formatBytes(saved)} economizados`:'Nenhuma conversão nesta sessão';controls();
}
function download(blob,name){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
async function downloadRecord(record){try{download(new Blob([await A.fileBytes(record)]),record.path.split('/').pop());}catch(e){status(e.message,true);}}
function jsonDownload(data,name){download(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),name);}
async function loadPublished(){
  try{const response=await fetch('songs.json',{cache:'no-cache'});if(!response.ok||response.headers.get('Content-Type')?.includes('text/html'))throw new Error('Catálogo publicado indisponível. Conecte uma pasta ou importe um JSON.');const data=await response.json();if(rootHandle||records.length)return;catalog=data;records=A.flatten(catalog);if(!catalog.children||!records.length)throw new Error('Catálogo vazio ou formato incompatível. Importe um catálogo PIU Songs.');status('Catálogo carregado. Conecte uma pasta para editar arquivos locais.');}
  catch(e){status(e.message,true);}finally{render();}
}
async function inspectFolder(handle){
  const isSongs=handle.name.toLowerCase()==='songs';let songs;
  try{songs=isSongs?handle:await handle.getDirectoryHandle('Songs');}catch{throw new Error('Selecione a pasta Songs ou a pasta do projeto que contém Songs.');}
  const list=await A.enumerate(songs,'Songs/');
  const docs=[];
  if(!isSongs){for(const file of ['songs.json','base_songs.json','channels.json','library-public.json']){const h=await A.exists(handle,file);if(h){const f=await h.getFile();docs.push({path:file,handle:h,file:f,bytes:f.size,type:'other',reference:true});}}
    try{docs.push(...(await A.enumerate(await handle.getDirectoryHandle('difficulty-zone'),'difficulty-zone/')).filter(f=>f.path.endsWith('.json')).map(f=>({...f,reference:true})));}catch(e){if(e.name!=='NotFoundError')throw e;}}
  return {list,docs,isSongs};
}
let referenceRecords=[];
$('openFolder').onclick=async()=>{
  if(!window.showDirectoryPicker){$('folderInput').click();return;}
  try{const handle=await window.showDirectoryPicker({mode:'readwrite'});busy=true;controls();status('Lendo a pasta local…');const data=await inspectFolder(handle);rootHandle=handle;songsRoot=data.isSongs;records=data.list;referenceRecords=data.docs;documents=null;catalog=A.catalog(records);selected.clear();results=[];page=0;$('source').textContent='Pasta local: '+handle.name;$('mode').textContent='Leitura e escrita autorizadas';status('Pasta conectada. Selecione arquivos para gerenciar ou converter.');}catch(e){if(e.name!=='AbortError')status(e.message,true);}finally{busy=false;render();}
};
$('importFolder').onclick=()=>$('folderInput').click();
$('folderInput').onchange=async event=>{
  const files=[...event.target.files];if(!files.length)return;
  const list=[];
  for(const file of files){const original=file.webkitRelativePath.split('/'),start=original.findIndex(p=>p==='Songs');if(start<0)continue;const relative=A.path(original.slice(start).join('/'));if(relative.split('/').some(p=>p.startsWith('.')))continue;list.push({path:relative,file,bytes:file.size,type:A.type(relative)});}
  if(!list.length){status('A pasta importada precisa conter Songs.',true);return;}
  records=list;rootHandle=null;documents=null;referenceRecords=[];catalog=A.catalog(records);selected.clear();results=[];$('source').textContent='Pasta importada';$('mode').textContent='Consulta e download';$('destination').value='keep';status('Pasta importada sem permissão de escrita. As conversões poderão ser baixadas.');render();
};
$('importJSON').onchange=async event=>{try{const file=event.target.files[0];if(!file)return;const data=JSON.parse(await file.text());const flat=A.flatten(data);if(!Array.isArray(data.children)||!flat.length)throw new Error('Importe um catálogo PIU Songs com arquivos em Songs.');catalog=data;records=flat;rootHandle=null;documents=null;referenceRecords=[];selected.clear();results=[];$('destination').value='keep';$('source').textContent='Catálogo importado: '+file.name;$('mode').textContent='Consulta e download';status('JSON validado e carregado.');render();}catch(e){status(e.message,true);}};
for(const id of ['search','type'])$(id).addEventListener(id==='search'?'input':'change',()=>{page=0;render();});
$('selectVisible').onclick=()=>{filtered().forEach(f=>selected.add(f.path));render();};$('clearSelected').onclick=()=>{selected.clear();render();};$('previous').onclick=()=>{page--;render();};$('next').onclick=()=>{page++;render();};
for(const [id,type] of [['chooseImages','image'],['chooseAudio','audio']])$(id).onclick=()=>{selected=new Set(records.filter(f=>f.type===type).map(f=>f.path));render();};
$('downloadCatalog').onclick=()=>jsonDownload(catalog,'songs.json');
$('generateCatalog').onclick=()=>{catalog=A.catalog(records);status('Catálogo gerado pelas pastas físicas. Clique em Baixar songs.json para exportar.');render();};
$('downloadResults').onclick=()=>jsonDownload(results.map(({blob,...result})=>result),'relatorio-otimizacao.json');
async function referenceDocuments(){
  if(documents)return documents;const loaded=[];
  for(const record of [...records.filter(f=>f.type==='chart'),...referenceRecords]){const decoded=A.decode(await A.fileBytes(record));loaded.push({record,...decoded});}
  documents=loaded;return documents;
}
async function replaceOriginal(record,blob,target){
  const actual=localPath(target),old=localPath(record.path);
  if(target!==record.path&&await A.exists(rootHandle,actual))throw new Error('Já existe um arquivo de destino: '+target);
  const docs=target===record.path?[]:await referenceDocuments();const changes=[],changed=[];
  for(const doc of docs){let next;if(doc.record.type==='chart')next=A.rewriteChart(doc.text,doc.record.path,record.path,target);else{const parsed=JSON.parse(doc.text.replace(/^\uFEFF/,''));const updated=A.rewriteJSON(parsed,record.path,target);next=JSON.stringify(updated)===JSON.stringify(parsed)?doc.text:JSON.stringify(updated,null,2);}if(next!==doc.text){changes.push({path:localPath(doc.record.path),data:A.encode(next,doc.encoding)});changed.push({doc,text:next});}}
  changes.push({path:actual,data:blob});if(target!==record.path)changes.push({path:old,data:null});
  const backup=await A.transaction(rootHandle,changes);
  for(const entry of changed)entry.doc.text=entry.text;
  catalog=A.rewriteJSON(catalog,record.path,target);
  const updateSize=node=>{if(node.path==='./'+target&&node.type==='file')node.size=blob.size;for(const child of node.children||[])updateSize(child);};updateSize(catalog);
  selected.delete(record.path);record.path=target;record.bytes=blob.size;record.handle=await A.exists(rootHandle,actual);record.file=await record.handle.getFile();selected.add(record.path);
  return {output:actual,backup};
}
$('convert').onclick=async()=>{
  const queue=records.filter(f=>selected.has(f.path)&&['image','audio'].includes(f.type));const replace=$('destination').value==='replace';
  if(replace&&!rootHandle){status('Conecte uma pasta com permissão de escrita para substituir arquivos.',true);return;}
  busy=true;stop=false;controls();$('progress').max=queue.length;$('progress').value=0;const settings=A.profiles[document.querySelector('[name=profile]:checked').value];let failed=0,done=0;
  for(const record of queue){if(stop)break;const result={path:record.path,before:record.bytes,name:''};
    try{status(`Convertendo ${done+1}/${queue.length}: ${record.path}`);const blob=await PIUMedia[record.type](record,settings,status);const before=record.bytes??(await A.fileBytes(record)).byteLength;result.before=before;
      if(blob.size>=before){result.after=before;result.message='Original mantido: a conversão não diminuiu o arquivo.';}
      else {const target=A.target(record.path,record.type==='image'?'webp':'mp3');result.name=target.split('/').pop();result.after=blob.size;
        if(replace){Object.assign(result,await replaceOriginal(record,blob,target));result.message='Original substituído com backup.';}
        else if(rootHandle){const output='optimized/'+record.path+'.'+(record.type==='image'?'webp':'mp3');if(await A.exists(rootHandle,output))throw new Error('A cópia já existe: '+output);await A.write(rootHandle,output,blob);result.output=output;result.message='Cópia salva em optimized/.';}
        else {result.blob=blob;result.message='Cópia pronta para baixar. Original preservado.';}}
    }catch(e){result.error=e.message;failed++;}results.push(result);done++;$('progress').value=done;render();
  }
  busy=false;render();status(`${stop?'Pausado':'Concluído'}: ${done}/${queue.length} processados; ${failed} falhas. ${replace?'Baixe o catálogo atualizado antes de publicar.':'Confira e baixe os resultados.'}`,failed>0);
};
$('stop').onclick=()=>{stop=true;$('stop').disabled=true;status('Aguardando o arquivo atual para pausar.');};
$('removeFiles').onclick=async()=>{
  const queue=records.filter(f=>selected.has(f.path));if(!rootHandle||!queue.length)return;
  if(!confirm(`Mover ${queue.length} arquivos selecionados para backup? As referências dos charts não serão removidas.`))return;
  busy=true;controls();try{const id=await A.transaction(rootHandle,queue.map(f=>({path:localPath(f.path),data:null})));records=records.filter(f=>!selected.has(f.path));selected.clear();documents=null;catalog=A.catalog(records);status(`Arquivos movidos para .piu-admin-backups/${id}. Baixe o catálogo atualizado.`);}catch(e){status(e.message,true);}finally{busy=false;render();}
};
$('addFiles').onclick=()=>$('addInput').click();
$('addInput').onchange=async event=>{
  const incoming=[...event.target.files];if(!rootHandle||!incoming.length)return;
  const folder=prompt('Pasta de destino dentro de Songs (ex.: Songs/ORIGINAL/Nome da música):','Songs/');if(folder===null)return;
  busy=true;controls();try{const relative=A.path(folder);if(relative!=='Songs'&&!relative.startsWith('Songs/'))throw new Error('Escolha uma pasta dentro de Songs.');for(const file of incoming){const target=A.path(relative+'/'+file.name);if(await A.exists(rootHandle,localPath(target)))throw new Error('Arquivo já existente: '+target);await A.write(rootHandle,localPath(target),file);}const data=await inspectFolder(rootHandle);records=data.list;referenceRecords=data.docs;documents=null;catalog=A.catalog(records);status('Arquivos adicionados. Baixe o catálogo atualizado.');}catch(e){status(e.message,true);}finally{busy=false;render();}
};
loadPublished();
