'use strict';
(function(root){
  let enginePromise;
  async function image(record,profile){
    const bitmap=await createImageBitmap(new Blob([await PIUAdmin.fileBytes(record)]));
    try{const ratio=Math.min(1,profile.width/bitmap.width,profile.width/bitmap.height);const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',profile.quality));if(!blob||blob.type!=='image/webp')throw new Error('Este navegador não oferece conversão WebP.');return blob;}finally{bitmap.close();}
  }
  async function engine(notify){
    if(!enginePromise)enginePromise=(async()=>{
      notify('Preparando o conversor de áudio (aproximadamente 31 MB, somente na primeira utilização)…');
      if(!root.FFmpegWASM)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='assets/vendor/ffmpeg/ffmpeg.js';script.onload=resolve;script.onerror=()=>reject(new Error('Não foi possível carregar o conversor de áudio.'));document.head.append(script);});
      const ffmpeg=new FFmpegWASM.FFmpeg();await ffmpeg.load({coreURL:new URL('assets/vendor/ffmpeg/ffmpeg-core.js',document.baseURI).href,wasmURL:new URL('assets/vendor/ffmpeg/ffmpeg-core.wasm',document.baseURI).href});return ffmpeg;
    })().catch(error=>{enginePromise=null;throw error;});
    return enginePromise;
  }
  async function audio(record,profile,notify){
    const ffmpeg=await engine(notify);const input='input.'+PIUAdmin.ext(record.path),output='output.mp3';
    try{await ffmpeg.writeFile(input,await PIUAdmin.fileBytes(record));const code=await ffmpeg.exec(['-hide_banner','-loglevel','error','-i',input,'-map','0:a:0','-vn','-map_metadata','-1','-c:a','libmp3lame','-b:a',profile.bitrate+'k','-ar','44100','-ac','2',output],180000);if(code!==0)throw new Error('Não foi possível converter o áudio. Verifique o arquivo ou use um lote menor.');const data=await ffmpeg.readFile(output);return new Blob([data],{type:'audio/mpeg'});}finally{await ffmpeg.deleteFile(input).catch(()=>{});await ffmpeg.deleteFile(output).catch(()=>{});}
  }
  root.PIUMedia={image,audio};
})(globalThis);
