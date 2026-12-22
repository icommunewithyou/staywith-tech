/* StayWith — reading the text in a picture (a screenshot of a provider's page), on this device.
   The reader is tesseract.js 7.0.0, kept on this site under /assets/ocr/ (see SOURCES.md there), so reading a picture
   contacts no other server. It is loaded only when the visitor asks for a picture to be read (about 7 MB, once).
   It reads English only (the one language kept under /assets/ocr/lang/).
   window.ROROcr.toText(blob, langs?) → Promise<string>; it rejects with Error('ocr-size' | 'ocr-load' | 'ocr-read' | 'ocr-timeout'). */
(function(){
  'use strict';
  var BASE='/assets/ocr/';
  var O={
    PATHS:{main:BASE+'tesseract.min.js',worker:BASE+'worker.min.js',core:BASE+'core',lang:BASE+'lang'},   /* core and lang are folders: the reader picks the file */
    MAX_SIDE:2400,             /* our choice: a longer picture is drawn smaller first. The reader does not shrink pictures and does not give memory back. */
    MAX_BYTES:20*1024*1024,
    TIMEOUT_MS:60000
  };
  O.fit=function(w,h){var side=Math.max(w,h);if(!(side>O.MAX_SIDE))return {w:w,h:h};var k=O.MAX_SIDE/side;return {w:Math.round(w*k),h:Math.round(h*k)};};

  var loading=null;
  function load(){
    if(window.Tesseract)return Promise.resolve();
    if(!loading)loading=new Promise(function(res,rej){var s=document.createElement('script');s.src=O.PATHS.main;s.onload=function(){res();};s.onerror=function(){loading=null;rej(new Error('ocr-load'));};document.head.appendChild(s);});
    return loading.then(function(){if(!window.Tesseract)throw new Error('ocr-load');});
  }
  /* a picture too large to read comfortably is redrawn smaller; if that cannot be done here it goes in as it is */
  function shrink(blob){
    if(typeof window.createImageBitmap!=='function')return Promise.resolve(blob);
    return window.createImageBitmap(blob).then(function(bmp){
      var to=O.fit(bmp.width,bmp.height);
      if(to.w===bmp.width&&to.h===bmp.height){if(bmp.close)bmp.close();return blob;}
      var c=document.createElement('canvas');c.width=to.w;c.height=to.h;c.getContext('2d').drawImage(bmp,0,0,to.w,to.h);if(bmp.close)bmp.close();
      return new Promise(function(res){c.toBlob(function(b){res(b||blob);},'image/png');});
    }).catch(function(){return blob;});
  }
  function within(p,ms,fail){return new Promise(function(res,rej){var t=setTimeout(function(){rej(new Error('ocr-timeout'));},ms);p.then(function(v){clearTimeout(t);res(v);},function(){clearTimeout(t);rej(new Error(fail));});});}

  O.LANGS='eng';
  O.toText=function(blob,langs){   /* langs: another choice of reading than O.LANGS, for one picture */
    if(!blob||blob.size>O.MAX_BYTES)return Promise.reject(new Error('ocr-size'));
    return shrink(blob).then(function(pic){
      return load().then(function(){
        /* starting the reader downloads its files: a download that stalls is given up on, like a read that hangs */
        return within(window.Tesseract.createWorker(langs||O.LANGS,1,{workerPath:O.PATHS.worker,corePath:O.PATHS.core,langPath:O.PATHS.lang,workerBlobURL:false}),O.TIMEOUT_MS,'ocr-load');
      }).then(function(worker){
        function end(){return Promise.resolve(worker.terminate()).catch(function(){});}
        return within(worker.recognize(pic),O.TIMEOUT_MS,'ocr-read').then(function(r){return end().then(function(){return String((r&&r.data&&r.data.text)||'');});},function(e){return end().then(function(){throw e;});});
      });
    });
  };
  window.ROROcr=O;
})();
