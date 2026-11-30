// Exercise filtering and rendering without browser dependencies.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
class Element {
  constructor() { this.value = ''; this.checked = false; this.children = []; this.options = []; this.textContent = ''; this.events = {}; this.paused = true; this.currentTime = 0; this.duration = 120; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; this.options = children; }
  add(option) { this.options.push(option); }
  addEventListener(name, callback) { (this.events[name] ||= []).push(callback); }
  emit(name) { for (const callback of this.events[name] || []) callback(); }
  play() { this.paused = false; this.emit('play'); return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.emit('pause'); } }
  load() {}
  removeAttribute(name) { delete this[name]; }
  setAttribute() {}
}
const elements = {};
const context = vm.createContext({
  document: { getElementById: id => elements[id] ||= new Element(), createElement: () => new Element() },
  Option: function(text, value) { this.text = text; this.value = value; },
  fetch: async () => ({ ok: true, json: async () => ({ success: true, xsrf: 'fixture' }) }),
  URLSearchParams, URL, Blob, setTimeout
});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname, '../assets/catalog.js'), 'utf8'), context);
vm.runInContext(`
update({published:false, fingerprint:'fixture', stats:{total_songs:3,total_categories:2,cache_hits:1},
changes:{added:[],removed:[],changed:[]},issues:[],library:[
{title:'<img src=x onerror=alert(1)>',name:'Special !&',artist:'Artist',category:'Test',path:'./Songs/!&',channels:['ALL','Test'],charts:[{mode:'single',level:12},{mode:'double',level:20}],audio:['./Songs/!&/a #1.mp3'],issues:[]},
{title:'Other',name:'Other',artist:'Singer',category:'Test',path:'./Songs/Other',channels:['ALL'],charts:[{mode:'single',level:20}],audio:[],issues:[{message:'Missing audio'}]},
{title:'Third',name:'Third',artist:'Artist',category:'Test',path:'./Songs/Third',channels:['Test'],charts:[],audio:[],issues:[]}
]});`, context);
assert.equal(elements.songs.children.length, 3);
assert.equal(elements.songs.children[0].children[0].textContent, '<img src=x onerror=alert(1)>');
assert.equal(elements.songs.children[0].children[3].children[0].preload, 'none');
assert.equal(elements.songs.children[0].children[3].children[0].src, './Songs/!%26/a%20%231.mp3');
elements.mode.value = 'single'; elements.level.value = '20';
vm.runInContext('filter()', context);
assert.equal(elements.songs.children.length, 1, 'Mode and level must match the same chart');
assert.equal(elements.songs.children[0].children[0].textContent, 'Other');
elements.level.value = ''; elements.mode.value = ''; elements.channel.value = 'Test';
vm.runInContext('filter()', context);
assert.equal(elements.songs.children.length, 2);
elements.onlyIssues.checked = true;
vm.runInContext('filter()', context);
assert.equal(elements.songs.children.length, 0);
elements.channel.value = ''; elements.onlyIssues.checked = false; elements.search.value = 'singer';
vm.runInContext('filter()', context);
assert.equal(elements.songs.children.length, 1);
assert.equal(elements.songs.children[0].children[0].textContent, 'Other');
vm.runInContext(`globalThis.piuMediaMap = {'./Songs/test.mp3': './optimized/' + 'a'.repeat(64) + '.mp3'}`, context);
assert.equal(vm.runInContext("mediaUrl('./Songs/test.mp3')", context), './optimized/' + 'a'.repeat(64) + '.mp3');
vm.runInContext(`preview.media_base_url = 'https://example.com/media/';`, context);
assert.equal(vm.runInContext("mediaUrl('./Songs/test.mp3')", context), 'https://example.com/media/optimized/' + 'a'.repeat(64) + '.mp3');
vm.runInContext(`globalThis.piuMediaMap['./Songs/test.mp3'] = 'javascript:alert(1)'`, context);
assert.equal(vm.runInContext("mediaUrl('./Songs/test.mp3')", context), 'https://example.com/media/Songs/test.mp3');
console.log('PASS: filters, safe rendering, encoded lazy audio, optimized local/external media and unsafe mapping rejection');
(async () => {
  context.testA = new Element(); context.testB = new Element();
  vm.runInContext("createAudioPlayer(testA, './Songs/a.mp3', 'First'); createAudioPlayer(testB, './Songs/b.mp3', 'Second');", context);
  const [audioA, playerA] = context.testA.children, [audioB, playerB] = context.testB.children;
  const [playA, stopA] = playerA.children[0].children, [playB] = playerB.children[0].children;
  assert.equal(audioA.hidden, true);
  assert.equal(stopA.disabled, true);
  await playA.onclick();
  assert.equal(audioA.paused, false); assert.equal(playA.textContent, 'Ⅱ Pausar');
  audioA.currentTime = 32;
  await playA.onclick();
  assert.equal(audioA.paused, true); assert.equal(audioA.currentTime, 32);
  await playA.onclick(); assert.equal(audioA.currentTime, 32, 'Play resumes paused position');
  await playB.onclick(); assert.equal(audioA.paused, true, 'Starting another song pauses the first');
  assert.equal(audioB.paused, false);
  await playA.onclick(); assert.equal(audioB.paused, true);
  const seek = playerA.children[1]; seek.value = '75'; seek.emit('input');
  assert.equal(audioA.currentTime, 75); assert.equal(playerA.children[2].textContent, '1:15 / 2:00');
  stopA.onclick(); assert.equal(audioA.paused, true); assert.equal(audioA.currentTime, 0); assert.equal(playA.textContent, '▶ Play');
  await playA.onclick(); audioA.paused = true; audioA.emit('ended'); assert.equal(audioA.currentTime, 0);
  let rejectPlay;
  audioA.play = () => { audioA.paused = false; audioA.emit('play'); return new Promise((resolve, reject) => { rejectPlay = reject; }); };
  const pending = playA.onclick(); stopA.onclick(); rejectPlay(Object.assign(new Error('cancelled'), {name:'AbortError'})); await pending;
  assert.equal(playA.textContent, '▶ Play'); assert.equal(playerA.children[3].textContent, '');
  await playB.onclick(); vm.runInContext('render()', context);
  assert.equal(audioB.paused, true, 'Changing results stops detached players');
  assert.equal(audioB.src, undefined, 'Detached players release their media source');
  console.log('PASS: visible play/pause/stop, resume, seek/time, exclusive playback, end, pending-play cancellation and page cleanup');
})().catch(error => { console.error(error); process.exitCode = 1; });
