'use strict';
const $ = id => document.getElementById(id);
let token = '', files = [], selected = new Set(), page = 0, busy = false, stopping = false;
const pageSize = 40;
const bytes = n => new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 1}).format(n / 1024 / 1024) + ' MB';
function status(text, error = false) { $('status').textContent = text; $('status').className = error ? 'error' : ''; }
async function api(data) {
  const response = await fetch('api_optimize_media.php', data ? {method:'POST', headers:{'X-CSRF-Token':token}, body:new URLSearchParams(data)} : {cache:'no-store'});
  if (response.headers?.get('Content-Type')?.includes('text/html')) throw new Error(`A API retornou uma página HTML (HTTP ${response.status}). Entre no gerenciador e abra a otimização no mesmo servidor PHP.`);
  let result;
  try { result = await response.json(); }
  catch { throw new Error(`A API retornou uma resposta inválida (HTTP ${response.status}). Confira os logs do servidor PHP.`); }
  if (!response.ok || !result.success) throw new Error(result.error || 'Falha na API de conversão.');
  return result;
}
function filtered() { const q = $('search').value.toLocaleLowerCase('pt-BR'); return files.filter(f => (!$('type').value || f.type === $('type').value) && f.path.toLocaleLowerCase('pt-BR').includes(q)); }
function controls() {
  for (const id of ['scan','activate','disable','select','clear','previous','next']) $(id).disabled = busy;
  $('convert').disabled = busy || !selected.size;
  $('stop').disabled = !busy;
  $('profiles').disabled = busy;
  $('destination').disabled = busy;
  $('activate').disabled = busy || !files.some(f => f.result?.output);
  $('report').disabled = !files.length;
}
function render() {
  const chosen = files.filter(f => selected.has(f.path));
  const before = chosen.reduce((s,f) => s + f.bytes, 0), after = chosen.reduce((s,f) => s + (f.result?.after ?? f.bytes), 0);
  $('count').textContent = files.length.toLocaleString('pt-BR');
  $('original').textContent = bytes(files.reduce((s,f) => s+f.bytes,0));
  $('after').textContent = bytes(after); $('saved').textContent = `${bytes(before-after)} (${before ? Math.round((before-after)/before*100) : 0}%)`;
  $('selection').textContent = `${selected.size} selecionados`;
  const rows = filtered(), pages = Math.max(1,Math.ceil(rows.length/pageSize)); page = Math.min(page,pages-1);
  $('files').replaceChildren();
  for (const f of rows.slice(page*pageSize,(page+1)*pageSize)) {
    const tr = document.createElement('tr');
    const cell = text => {const td=document.createElement('td');td.textContent=text;tr.append(td);return td;};
    const check = document.createElement('input');check.type='checkbox';check.checked=selected.has(f.path);check.disabled=busy;check.setAttribute('aria-label',`Selecionar ${f.path}`);
    check.onchange=()=>{check.checked?selected.add(f.path):selected.delete(f.path);render();};cell('').append(check);
    cell(f.path);cell(bytes(f.bytes));cell(f.result ? bytes(f.result.after) : '—');
    const result=cell(f.error || (f.result?.status==='skipped'?'Já é menor; original mantido.':f.result?`${f.result.replaced?'Original substituído · ':''}${f.result.profile} · −${Math.round((1-f.result.after/f.bytes)*100)}%`:'Aguardando conversão'));
    if(f.result?.backup_id){const backup=document.createElement('small');backup.textContent=`Backup: ${f.result.backup_id}`;result.append(backup);}
    if(f.result?.output){
      const url=f.result.output.split('/').map(encodeURIComponent).join('/');
      const link=document.createElement('a');link.href=url;link.download='';link.textContent='Baixar versão leve';result.append(link);
      if(f.type==='image'){const img=document.createElement('img');img.src=url;img.loading='lazy';img.alt=`Prévia de ${f.path}`;result.append(img);}
      else {const audio=document.createElement('audio');audio.controls=true;audio.preload='none';audio.src=url;result.append(audio);}
    }
    $('files').append(tr);
  }
  $('page').textContent=`${rows.length} arquivos · ${page+1} / ${pages}`;controls();
  $('previous').disabled=busy || page===0;$('next').disabled=busy || page+1>=pages;
}
async function scan(){busy=true;controls();status('Analisando os arquivos de Songs…');try{const result=await api({action:'scan'});files=result.files;selected=new Set(files.map(f=>f.path));page=0;$('other').textContent=`Outros arquivos: ${bytes(result.other_bytes)}. Charts, vídeos, arquivos animados GIF/AVIF e demais formatos não são convertidos nesta tela.`;status('Análise concluída. Selecione os arquivos e o perfil para começar.');}catch(e){status(e.message,true);}finally{busy=false;render();}}
$('scan').onclick=scan;
$('convert').onclick=async()=>{
  busy=true;stopping=false;const queue=files.filter(f=>selected.has(f.path)),profile=document.querySelector('input[name=profile]:checked').value,replace=$('destination').value==='replace';
  $('progress').max=queue.length;$('progress').value=0;render();let done=0,failed=0;
  for(const f of queue){if(stopping)break;status(`Convertendo ${done+1}/${queue.length}: ${f.path}`);delete f.error;try{f.result=(await api({action:'convert',path:f.path,profile,replace:replace?'1':'0'})).result;if(f.result.replaced){selected.delete(f.path);f.original_path=f.path;f.path=f.result.replacement_path;selected.add(f.path);}}catch(e){f.error=e.message;failed++;if(/Entre no gerenciador|Token de segurança/.test(e.message))stopping=true;}done++;$('progress').value=done;render();}
  busy=false;render();status(`${stopping?'Pausado':'Concluído'}: ${done}/${queue.length} processados; ${failed} falhas. ${replace?'Substituições concluídas possuem backup. Gere novamente o catálogo antes de publicar.':'Confira as prévias e ative as versões leves.'}`,failed>0);
};
$('stop').onclick=()=>{stopping=true;$('stop').disabled=true;status('Aguardando o arquivo atual para pausar.');};
for(const id of ['search','type'])$(id).addEventListener(id==='search'?'input':'change',()=>{page=0;render();});
$('select').onclick=()=>{filtered().forEach(f=>selected.add(f.path));render();};$('clear').onclick=()=>{selected.clear();render();};
$('previous').onclick=()=>{page--;render();};$('next').onclick=()=>{page++;render();};
for(const action of ['activate','disable'])$(action).onclick=async()=>{busy=true;render();try{const r=await api({action});status(action==='activate'?`${r.active} versões leves ativadas. Reabra a biblioteca para carregar as cópias menores.`:'Cópias leves desativadas. A biblioteca usa os arquivos atuais em Songs; substituições não foram desfeitas.');}catch(e){status(e.message,true);}finally{busy=false;render();}};
$('destination').onchange=()=>{$('destinationNote').textContent=$('destination').value==='replace'?'As versões menores substituem os arquivos em Songs. Se a extensão mudar, o catálogo e as tags MUSIC/BANNER/BACKGROUND/CDTITLE/JACKET/PREVIEW dos charts serão atualizados. Um backup privado será mantido; arquivos com nome de destino já existente não serão sobrescritos.':'As cópias ficam em optimized/. Os arquivos em Songs não são alterados.';};
$('report').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(files,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='otimizacao-midias.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('scan').disabled=true;
api().then(r=>{token=r.xsrf;$('scan').disabled=false;}).catch(e=>status(e.message+' Entre pelo gerenciador.',true));
