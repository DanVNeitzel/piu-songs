const assert=require('node:assert/strict');
const A=require('../assets/admin-core.js');
const encoder=new TextEncoder();
assert.equal(A.path('./Songs/Test/../Other/a #1.mp3'),'Songs/Other/a #1.mp3');
for(const bad of ['../../outside','C:/secret','https://host/file','Songs\\file','Songs/\0'])assert.throws(()=>A.path(bad));
assert.equal(A.target('Songs/a.MP3','mp3'),'Songs/a.MP3');
assert.equal(A.target('Songs/a.PNG','webp'),'Songs/a.webp');
const chart='#TITLE:old.PNG;\r\n#MUSIC:../Other/a.MP3;\r\n#BANNER:old.PNG;\r\n';
assert.equal(A.rewriteChart(chart,'Songs/Test/a.ssc','Songs/Test/old.PNG','Songs/Test/old.webp'),'#TITLE:old.PNG;\r\n#MUSIC:../Other/a.MP3;\r\n#BANNER:old.webp;\r\n');
assert(A.rewriteChart(chart,'Songs/Test/a.ssc','Songs/Other/a.MP3','Songs/Other/a.ogg').includes('#MUSIC:../Other/a.ogg;'));
const legacy=Uint8Array.from([35,84,73,84,76,69,58,233,59]);const decoded=A.decode(legacy);assert.deepEqual(A.encode(decoded.text,decoded.encoding),legacy);
const bom=Uint8Array.from([239,187,191,35,65,58,59]);const utf=A.decode(bom);assert.deepEqual(A.encode(utf.text,utf.encoding),bom);
const records=[{path:'Songs/Test/Song !&/a #1.MP3',bytes:100},{path:'Songs/Test/Song !&/title.webp',bytes:50},{path:'Songs/Test/Song !&/chart.ssc',bytes:20}];
const tree=A.catalog(records);assert.equal(A.flatten(tree).length,3);assert.equal(A.summary(A.flatten(tree)).bytes,170);
const virtual=JSON.parse(JSON.stringify(tree));virtual.children.push(tree.children[0]);assert.equal(A.flatten(virtual).length,3);
const rewrite=A.rewriteJSON(tree,records[0].path,'Songs/Test/Song !&/a #1.ogg');assert(A.flatten(rewrite).some(f=>f.path.endsWith('.ogg')));assert(A.flatten(tree).some(f=>f.path.endsWith('.MP3')));

// File System Access-compatible in-memory fixture: test backups and failure recovery.
class Directory {
  constructor(name='',root=null,prefix=''){this.name=name;this.kind='directory';this.nodes=new Map();this.root=root||this;this.prefix=prefix;}
  async getDirectoryHandle(name,{create=false}={}){if(!this.nodes.has(name)){if(!create)throw Object.assign(new Error('Missing'),{name:'NotFoundError'});this.nodes.set(name,new Directory(name,this.root,this.prefix+name+'/'));}return this.nodes.get(name);}
  async getFileHandle(name,{create=false}={}){if(!this.nodes.has(name)){if(!create)throw Object.assign(new Error('Missing'),{name:'NotFoundError'});const owner=this,relative=this.prefix+name;let blob=new Blob();this.nodes.set(name,{kind:'file',name,async getFile(){return blob;},async createWritable(){let pending;return {async write(data){if(owner.root.fail===relative){owner.root.fail=null;throw new Error('Injected write failure');}pending=new Blob([data]);},async close(){blob=pending;},async abort(){}};}});}return this.nodes.get(name);}
  async removeEntry(name){if(!this.nodes.has(name))throw Object.assign(new Error('Missing'),{name:'NotFoundError'});this.nodes.delete(name);}
  async *entries(){yield* this.nodes.entries();}
}
(async()=>{
  const dir=new Directory();await A.write(dir,'Songs/Test/old.png','original');await A.write(dir,'Songs/Test/chart.ssc','#BANNER:old.png;');
  const id=await A.transaction(dir,[{path:'Songs/Test/chart.ssc',data:'#BANNER:old.webp;'},{path:'Songs/Test/old.webp',data:'light'},{path:'Songs/Test/old.png',data:null}]);
  assert.equal(await A.exists(dir,'Songs/Test/old.png'),null);assert.equal(await (await A.exists(dir,'Songs/Test/old.webp')).getFile().then(f=>f.text()),'light');
  const manifest=JSON.parse(await (await A.exists(dir,`.piu-admin-backups/${id}/manifest.json`)).getFile().then(f=>f.text()));
  assert.equal(manifest.status,'complete');assert.equal(await (await A.exists(dir,manifest.files[2].backup)).getFile().then(f=>f.text()),'original');
  dir.fail='Songs/Test/new.webp';
  await assert.rejects(A.transaction(dir,[{path:'Songs/Test/chart.ssc',data:'changed'},{path:'Songs/Test/new.webp',data:'will fail'}]),/Injected/);
  assert.equal(await (await A.exists(dir,'Songs/Test/chart.ssc')).getFile().then(f=>f.text()),'#BANNER:old.webp;');assert.equal(await A.exists(dir,'Songs/Test/new.webp'),null);
  const list=await A.enumerate(dir);assert(list.every(f=>!f.path.includes('.piu-admin-backups')));
  let called;global.fetch=async url=>{called=url;return {ok:true,arrayBuffer:async()=>encoder.encode('bytes').buffer};};
  await A.fileBytes({path:'Songs/Test/a #1.MP3',url:'./Songs/Test/a #1.MP3'});assert.equal(called,'Songs/Test/a%20%231.MP3');
  console.log('PASS: static admin paths, catalog generation/deduplication, exact references, legacy encoding, uppercase extensions, backup transaction, rollback and safe media URLs');
})().catch(error=>{console.error(error);process.exitCode=1;});
