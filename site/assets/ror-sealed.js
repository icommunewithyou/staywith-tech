/* ROR Labs — sealed on-device store. Keeps lists (index history, visit log, mind numbers) in this browser only:
   plain without a vault, AES-GCM under the vault key with one. Never part of the backup file or the vault blob. */
(function(root,factory){if(typeof module==='object'&&module.exports){module.exports=factory();}else{root.RORSealed=factory();}})(typeof self!=='undefined'?self:this,function(){
  var NAMES=['hist','visits','mind','mind-me','mind-friends','mind-sync','mind-others'];   /* mind*: mind & relationships SNS daily numbers, chosen me hashes, close-friend hashes (ror-mind-ui.js); the sync key and the other devices' numbers (ror-mind-sync.js) */
  var PLAIN='ror-',SEALED='ror-sealed-';
  function b64(u8){var s='';for(var i=0;i<u8.length;i++)s+=String.fromCharCode(u8[i]);return btoa(s);}
  function unb64(str){var b=atob(str),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;}
  function isList(x){return Array.isArray(x);}
  function create(o){
    var ls=o.ls,subtle=o.subtle,getKey=o.getKey,getVault=o.getVault;
    var mem={};
    var queue=Promise.resolve();   /* load, set and reseal run one after another, so none sees a half-loaded list */
    function enqueue(fn){var p=queue.then(fn);queue=p.then(function(){},function(){});return p;}
    NAMES.forEach(function(n){mem[n]=[];});
    function seal(name,arr,key,vault){
      var iv=new Uint8Array(12);
      (typeof crypto!=='undefined'&&crypto.getRandomValues?crypto:require('crypto').webcrypto).getRandomValues(iv);
      var data=new TextEncoder().encode(JSON.stringify(arr));
      return subtle.encrypt({name:'AES-GCM',iv:iv},key,data).then(function(ct){
        ls(SEALED+name,{salt:vault.salt,iv:b64(iv),ct:b64(new Uint8Array(ct))});
        ls(PLAIN+name,null);
      });
    }
    function open(name,key,vault){
      var s=ls(SEALED+name);
      if(!s)return Promise.resolve(undefined);
      var drop=function(){ls(SEALED+name,null);return [];};
      if(!s||typeof s!=='object'||s.salt!==vault.salt)return Promise.resolve(drop());
      return Promise.resolve().then(function(){
        return subtle.decrypt({name:'AES-GCM',iv:unb64(s.iv)},key,unb64(s.ct));
      }).then(function(pt){
        var v=JSON.parse(new TextDecoder().decode(pt));
        return isList(v)?v:drop();
      }).catch(drop);
    }
    function get(name){return mem[name]?mem[name].slice():[];}
    function setNow(name,arr){
      if(!mem[name])return Promise.resolve();
      var vault=getVault(),key=getKey();
      var list=isList(arr)?arr.slice():[];
      if(!vault){mem[name]=list;ls(PLAIN+name,list);return Promise.resolve();}
      if(!key){mem[name]=[];return Promise.resolve();}
      mem[name]=list;
      return seal(name,list,key,vault);
    }
    function set(name,arr){return enqueue(function(){return setNow(name,arr);});}
    function read(name){return enqueue(function(){return get(name);});}   /* get, after whatever load or write is still running */
    function update(name,fn){return enqueue(function(){return setNow(name,fn(get(name)));});}
    function loadOne(name){
      var vault=getVault(),key=getKey();
      if(!vault){var p=ls(PLAIN+name);mem[name]=isList(p)?p:[];return Promise.resolve();}
      if(!key){mem[name]=[];return Promise.resolve();}
      return open(name,key,vault).then(function(v){
        if(!getKey())return;   /* locked while decrypting: keep nothing; a changed key is fine, the queued reseal re-seals it */
        if(v!==undefined){mem[name]=v;return;}
        var plain=ls(PLAIN+name);   /* kept plainly before the vault existed: seal it now */
        mem[name]=isList(plain)?plain:[];
        if(mem[name].length)return seal(name,mem[name],key,vault);
        ls(PLAIN+name,null);
      });
    }
    function loadAll(){
      return enqueue(function(){return Promise.all(NAMES.map(function(n){return loadOne(n).catch(function(){mem[n]=[];});}));}).then(function(){});
    }
    function resealAll(){
      return enqueue(function(){return Promise.all(NAMES.map(function(n){return setNow(n,mem[n]).catch(function(){});})).then(function(){
        if(!getVault())NAMES.forEach(function(n){ls(SEALED+n,null);});
      });}).catch(function(){});
    }
    function clear(){NAMES.forEach(function(n){mem[n]=[];});}
    function wipe(){NAMES.forEach(function(n){mem[n]=[];ls(PLAIN+n,null);ls(SEALED+n,null);});}
    return {get:get,read:read,set:set,update:update,loadAll:loadAll,resealAll:resealAll,clear:clear,wipe:wipe};
  }
  return {create:create};
});
