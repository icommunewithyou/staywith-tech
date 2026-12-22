/* staywith.tech — mind & relationships from social media records, the screen part: consent, the rorlabs/sns folder,
   reading a file on the device, the mind card, and handing the six measures to stage 2. Ported from rorlabs.ai
   (2026-12-21) for U.S. services; English page only. Extends window.RORMind (ror-mind.js).

   What is kept (never the words, never a name):
     ls 'ror-mind-consent'  {sources:{whatsapp:true,…}, at}     ls 'ror-mind-salt'  16 random bytes, base64
     ls 'ror-mind-seen'     ['src|size|mtime', …] folder files already read (no names)
     sealed 'mind'          daily rows (RORMind rows, counts only)
     sealed 'mind-me'       [{conv, src, me}] the chosen me, as a salted hash, per conversation
     sealed 'mind-friends'  [hash] people marked as close friends (a chat with close friends only counts no harsh words)
   Keeping these numbers in step with the person's other devices is ror-mind-sync.js (window.RORMindSync, loaded later):
   this file only asks it to merge when measuring, to upload after a change, and for its switch and its line on the card.
   A file is read in pieces (Blob.slice + TextDecoder stream) into a parser that hands each message over and keeps
   nothing: the first pass learns the names and the first time (the conversation id), the second counts.
   Meta, Snapchat, X, YouTube, TikTok and blog files are read whole (64 MB at most) into conversations (RORMindParse.units); own
   posts are never asked about. An export ZIP is opened with RORZip: only the entries RORMindParse.zipPlan picks are
   inflated, never photos or videos, and each Meta thread is one conversation.
   The lists are written only under the vault key: with no vault the person makes one first, a locked one is opened
   first. Nothing of this is ever kept in clear.
   The folder: the app bridge (window.RORNative.folder) when there is one, else the File System Access API, else a
   plain file upload. Paths for the bridge are relative to the rorlabs folder: 'sns/<source>/<file>'.
   Phone screen time comes from a screenshot of the phone's weekly report (ror-mind-cap.js reads it on this device and
   asks the person to check the numbers); staywith.tech does not collect screen time itself. */
(function(){
  'use strict';
  var R=window.RORLabs,M=window.RORMind,P=window.RORMindParse,Z=window.RORZip||null,doc=document;
  if(!R||!R._||!M||!P||!M.measures||!P.units)return;
  if(/^ko/i.test((doc.documentElement&&doc.documentElement.lang)||''))return;   /* the Korean site has its own */
  var I=R._,state=I.state,ls=I.ls,sealed=I.sealed||null;

  var CONSENT_KEY='ror-mind-consent',SALT_KEY='ror-mind-salt',SEEN_KEY='ror-mind-seen',DIR_KEY='mind-dir',LAST_KEY='ror-mind-last',TAKEOUT_KEY='ror-mind-takeout',BAND_KEY='ror-mind-band';
  var USAGE='screentime',SALT_BYTES=16,HEAD_BYTES=2048,ORDER_BYTES=1<<16,MAX_SEEN=500,MAX_ME=1000,MAX_NAMES=100,MAX_JSON=20<<20,MAX_WHOLE=64<<20;
  var RM=window.RORMindRemind||null,TAKEOUT_URL='https://takeout.google.com/',ICS_NAME='staywith-social-media-reminders.ics';
  var ME=P.ME,WHY_ORDER=['noMe','week','','zip','fail','big','off','unknown'];
  var NEAR=0.05,HELP_AT=0.5,PCT=100;
  var chunk=1<<20;
  /* staywith.tech collects no screen time itself (its app loads this website): screen time is a screenshot of the phone's weekly report */
  var SOURCES=[
    {id:'whatsapp',name:'WhatsApp',how:'In a chat: More > Export chat > Without media',read:true,when:'We remind you every month'},
    {id:'instagram',name:'Instagram · Threads',how:'Accounts Center > Download your information (JSON, without photos or videos). It can take a few days',read:true,when:'We remind you every month'},
    {id:'facebook',name:'Facebook · Messenger',how:'Accounts Center > Download your information (JSON, without photos or videos). It can take a few days',read:true,when:'We remind you every month'},
    {id:'snapchat',name:'Snapchat',how:'Settings > My Data > Chat History, as JSON. Snapchat emails you when it is ready',read:true,when:'We remind you every month'},
    {id:'x',name:'X',how:'Settings > Your account > Download an archive of your data. It can take a day or more',read:true,when:'We remind you every month'},
    {id:'youtube',name:'YouTube',how:'Google Takeout (comments and live chat)',read:true,when:'We remind you every 2 months'},
    {id:'tiktok',name:'TikTok',how:'Settings > Account > Download your data (JSON)',read:true,when:'We remind you every month'},
    {id:'blog',name:'Blog',how:'Save your blog\'s public RSS feed as an .xml file',read:true,when:'We remind you every month'},
    {id:'screentime',name:'Phone screen time',how:'A screenshot of your phone\'s weekly screen time. iPhone: Settings > Screen Time > See All App & Website Activity > Week. Android: Settings > Digital Wellbeing & parental controls',read:true,when:'We remind you every week'}];
  var KEYS=['use','night','harsh','burden','care','width'];
  var LABEL={use:'Use',night:'Late-night use',harsh:'Harsh words',burden:'Strain signals',care:'Attention to others',width:'Circle of contacts'};
  var BASIS={use:'Time a day on social media, or the messages you sent a day.',night:'The part that falls between 11 pm and 5 am.',
    harsh:'The share of your messages with swearing, insults or threats in them. Chats you marked as close friends are not counted.',
    burden:'The share of your words that are "I", "me", "my" or words for difficult feelings.',
    care:'"We" words, questions, starting conversations, how fast you reply and how evenly a chat goes back and forth, together.',width:'People you exchanged messages with more than three times in the last 30 days.'};
  var T={
    eb:'Mind & relationships · My social media',title:'See mind & relationships through your social media',offer:'Use my social media records',
    offerP:'See how your mind and relationships are changing, from chats and posts you export yourself. Files are read on this device and only daily counts are kept.',
    lead:'Turn each service on or off on its own. They all start off.',
    others:'We never read what other people wrote. For their messages we only use when they were sent and how long they were.',
    own:'Worked out from changes in your own records, not from a public statistic',
    ownP:'This moves the mind & relationships area a little. It is worked out from changes in your own records, not from a public statistic. Daily time on social media is also compared with a line of 3 hours a day used in research.',
    keep:'The original files stay in your folder (rorlabs/sns). Turning a service off deletes its numbers straight away. We never touch the files in your folder.',
    reads:'What we read: when messages were sent, how long they were, and the words you wrote',readsUse:'What we read: minutes per social app. From a screenshot, only the time next to each app',
    remindP:'Reminders show as a bar when you open this site. You can also add them to your calendar (.ics). Reminders never include your records.',
    bandP:'Time to add new social media records: ',bandNow:'Add now',bandLater:'Not now',renewWord:'(set up the YouTube schedule again)',
    icsBtn:'Add reminders to my calendar (.ics)',icsDone:'Calendar file downloaded',
    tkT:'Schedule YouTube with Google Takeout',tkOpen:'Open Google Takeout',tkDone:'I scheduled it',
    tkSteps:['In Takeout, select YouTube only.','Set the frequency to every 2 months for 1 year.','Choose "Add to Drive" as the delivery method.','Put each ZIP you get into the rorlabs/sns/youtube folder.'],
    tkSet:function(d){return 'Scheduled on '+d+'. We remind you 2 weeks before the year ends.';},tkSaved:'Saved the day you scheduled it',
    keeps:'What we keep: daily counts only',where:'Originals: rorlabs/sns/',notYet:'We can\'t read files from this service yet',
    agree:'Agree and start',later:'Not now',close:'Close',
    folderT:'Your rorlabs/sns folder',folderP:'Choose a folder once and we create rorlabs/sns/<service> folders inside it. Put exported files there and we look for new ones each time you open the site. Your existing RORLabs records folder stays as it is.',
    folderNo:'This browser can\'t open folders. Add your exported files directly instead. They are read the same way.',
    link:'Choose a folder',relink:'Choose the folder again',scan:'Look for new files',upload:'Add files',change:'Change consent',
    pickT:'Which name in this chat is you?',pickP:'The name you pick is kept on this device only as a value no one can read back. Names and messages are not kept.',
    friendsT:'Mark your close friends',friendsP:'In chats with close friends only, harsh words are not counted. This is optional. People you mark are kept only as values no one can read back.',
    friend:'Close friend',readNow:'Read it',pickNow:'Pick my name',needVault:'Social media records are only kept locked with your vault key. Please set up your vault first.',
    head:'My social media',thisMonth:'This month ',usual:'Usual ',similar:'About the same as usual',fewYet:'Not enough records yet to compare with your usual',
    none:'No records yet',stale:'Nothing in the last 30 days',noMeWhy:'You haven\'t picked which name is you',
    help:'Your strain signals have gone up a lot compared with usual. You don\'t have to carry this alone.',helpAdd:'Add to my list',helpLine:'Call or text 988, the Suicide & Crisis Lifeline',
    helpMore:'You can also text HOME to 741741 to reach the Crisis Text Line.',
    read:function(n){return 'Read '+n+' new '+(n===1?'record':'records');},nothing:'No new records found',
    off:'Files from services you haven\'t turned on were skipped',unknown:'Some files can\'t be read yet',zip:'We can\'t open this ZIP. Please export it again as JSON, without media.',big:'Some very large entries were skipped',partly:'Some chats were read. Others are waiting for you to pick your name',
    fail:'Some files couldn\'t be read',waiting:function(n){return n+(n===1?' chat is':' chats are')+' waiting for you to pick your name';},linkFail:'Couldn\'t open the folder',
    capPend:function(n){return n+(n===1?' screen time screenshot is':' screen time screenshots are')+' waiting for you to check';},capPick:'Check screenshots'};

  var css='.mc-src{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line,#E4E4EA)}.mc-src small{display:block;color:var(--muted);font-size:12px;margin-top:2px}'+
    '.mc-src input{margin-top:4px}.mc-names{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.mc-row{padding:10px 0;border-bottom:1px solid var(--line,#E4E4EA)}'+
    '.mc-row b{display:block}.mc-row span,.mc-row small{display:block;font-size:13px;color:var(--muted)}.mc-row .say{color:inherit;font-size:14px}'+
    '.mc-band{position:fixed;left:12px;right:12px;bottom:12px;z-index:60;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:10px 14px;border-radius:12px;background:var(--surface,#F6F6F9);border:1px solid var(--line,#E4E4EA);font-size:14px}.mc-guide{margin:12px 0;padding:12px;border-radius:12px;background:var(--surface,#F6F6F9)}.mc-guide ol{margin:8px 0 0;padding-left:20px;font-size:14px}.mc-help{margin:12px 0;padding:12px;border-radius:12px;background:var(--surface,#F6F6F9)}.mc-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}'+
    '.mc-cap{align-items:center;flex-wrap:wrap}.mc-cap .mc-chk{flex-basis:100%;text-align:right;margin:0}.mc-cap>span{flex:1}.mc-cap input{width:64px;margin:0;padding:8px;font-size:16px;text-align:right;box-sizing:border-box}.mc-cap select{margin-left:auto}.mc-pic{display:block;max-width:100%;max-height:260px;margin:8px auto;border-radius:12px}';
  var st=doc.createElement('style');st.textContent=css;doc.head.appendChild(st);

  /* ------------------------------------------------------------------ small helpers (text only, never markup) */
  function t(tag,cls,s){var e=doc.createElement(tag);if(cls)e.className=cls;if(s!=null)e.textContent=String(s);return e;}
  function btn(parent,cls,words,act,fn){var b=t('button',cls,words);b.type='button';b.setAttribute('data-act',act);b.onclick=fn;parent.appendChild(b);return b;}
  function clear(n){while(n.firstChild)n.removeChild(n.firstChild);}
  function b64(u8){var s='';for(var i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,Array.prototype.slice.call(u8.subarray(i,i+0x8000)));return btoa(s);}
  function unb64(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;}
  function list(name){return sealed?sealed.read(name):Promise.resolve([]);}
  function change(name,fn){return sealed?sealed.update(name,fn):Promise.resolve();}
  function finite(v){return typeof v==='number'&&isFinite(v);}
  function sync(){var S=window.RORMindSync;return S&&S.merged?S:null;}   /* ror-mind-sync.js, when it is on the page */

  /* ------------------------------------------------------------------ the vault: SNS lists are only kept sealed */
  function haveKey(){return !!(state.vault&&state.key&&!state.locked);}
  function needKey(go){
    if(haveKey()){go();return;}
    var then=function(){if(haveKey())go();};   /* setup can also end with no vault (skipped): then nothing goes on */
    if(state.vault){if(R.openUnlock)R.openUnlock(then);return;}
    if(I.toast)I.toast(T.needVault);
    if(R.openSetup)R.openSetup(then,false);
  }

  /* ------------------------------------------------------------------ consent and salt */
  function sourcesOn(){var c=ls(CONSENT_KEY);return c&&c.sources&&typeof c.sources==='object'?c.sources:{};}
  function isOn(src){return sourcesOn()[src]===true;}
  function anyOn(){var s=sourcesOn();return Object.keys(s).some(function(k){return s[k]===true;});}
  function salt(){var s=ls(SALT_KEY);return typeof s==='string'&&s?s:null;}
  function ensureSalt(){if(!salt()){var u=new Uint8Array(SALT_BYTES);crypto.getRandomValues(u);ls(SALT_KEY,b64(u));}return salt();}
  function seen(){var s=ls(SEEN_KEY);return Array.isArray(s)?s:[];}
  function seenKey(d){return (d.dir||d.src)+'|'+d.size+'|'+d.mtime;}   /* dir: the folder; src may change once the file is read */

  /* the switches as given; a source this page cannot read stays off. Turning one off deletes its numbers now. */
  function setConsent(given){
    if(!haveKey())return Promise.resolve(false);   /* deleting and keeping both need the key */
    var before=sourcesOn(),next={},off=[];
    SOURCES.forEach(function(s){if(s.read&&given&&given[s.id]===true)next[s.id]=true;});
    Object.keys(before).forEach(function(k){if(before[k]===true&&!next[k])off.push(k);});
    var any=Object.keys(next).length>0;
    if(any)ensureSalt();
    ls(CONSENT_KEY,{sources:next,at:Date.now()});
    return dropSources(off).then(function(){
      if(any)return;
      ls(SALT_KEY,null);ls(SEEN_KEY,null);ls(LAST_KEY,null);ls(TAKEOUT_KEY,null);ls(BAND_KEY,null);pending=[];dropBand();   /* everything off: nothing of it stays */
      if(sync())sync().off(false).then(null,function(){});   /* nor this device's slot on the server */
      return Promise.all([change('mind-friends',function(){return [];}),change('mind-me',function(){return [];})]);
    }).then(update).then(function(){tellApp();band();return true;});
  }
  function dropSources(off){
    if(!off.length)return Promise.resolve();
    var gone=function(src){return off.indexOf(src)>-1;};
    ls(SEEN_KEY,seen().filter(function(k){return !gone(k.split('|')[0]);}));
    var lm=lastMap(),keep={};Object.keys(lm).forEach(function(k){if(!gone(k))keep[k]=lm[k];});ls(LAST_KEY,keep);
    if(gone('youtube'))ls(TAKEOUT_KEY,null);
    pending=pending.filter(function(d){return !gone(d.src);});
    return Promise.all([change('mind',function(rows){return rows.filter(function(r){return !gone(r.src);});}),
      change('mind-me',function(rows){return rows.filter(function(r){return !gone(r.src);});})]).then(function(){});
  }

  /* ------------------------------------------------------------------ reading a file in pieces */
  function bytesOf(b){
    if(b.arrayBuffer)return b.arrayBuffer().then(function(ab){return new Uint8Array(ab);});
    return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(new Uint8Array(r.result));};r.onerror=function(){rej(r.error);};r.readAsArrayBuffer(b);});
  }
  function bytesBlob(name,u8){
    return {name:name,size:u8.length,slice:function(a,z){return bytesBlob(name,u8.subarray(a,z===undefined?u8.length:z));},
      arrayBuffer:function(){return Promise.resolve(u8.buffer.slice(u8.byteOffset,u8.byteOffset+u8.length));}};
  }
  function eachText(b,push){
    var dec=new TextDecoder('utf-8'),pos=0,size=b.size||0;
    function step(){
      if(pos>=size){var tail=dec.decode();if(tail)push(tail);return Promise.resolve();}
      var end=Math.min(size,pos+chunk);
      return bytesOf(b.slice(pos,end)).then(function(u8){pos=end;var s=dec.decode(u8,{stream:true});if(s)push(s);return step();});
    }
    return step();
  }
  function headOf(b){return bytesOf(b.slice(0,HEAD_BYTES)).then(function(u8){return new TextDecoder('utf-8').decode(u8);});}
  function textOf(b){var parts=[];return eachText(b,function(s){parts.push(s);}).then(function(){return parts.join('');});}
  function u8Text(u8){return new TextDecoder('utf-8').decode(u8);}
  function inOrder(items,fn){var out=[];return items.reduce(function(p,x){return p.then(function(){return fn(x);}).then(function(r){out.push(r);});},Promise.resolve()).then(function(){return out;});}
  /* one file, many conversations: waiting for a chosen me comes first, then read, then why not */
  function worst(whys){for(var i=0;i<WHY_ORDER.length;i++)if(whys.indexOf(WHY_ORDER[i])>-1)return WHY_ORDER[i];return 'unknown';}
  function parserFor(src,name,onMessage,order){
    return P.createWhatsAppParser(name,{onMessage:onMessage,order:order||undefined});
  }

  /* a conversation is read twice (names, then numbers): pass(onMessage) → Promise<{names}> */
  /* the date order (month or day first) is settled before any line is read, so a day-first export is read right from
     its first message: from the file's head, or, when every date there could be either, from the whole file */
  function orderOf(b){
    if(!P.dateOrder)return Promise.resolve('');
    return bytesOf(b.slice(0,ORDER_BYTES)).then(u8Text).then(function(h){
      var o=P.dateOrder(h);if(o||(b.size||0)<=ORDER_BYTES)return o||'';
      var tail='';return eachText(b,function(s){if(o)return;var lines=(tail+s).split('\n');tail=lines.pop();o=P.dateOrder(lines.join('\n'));}).then(function(){return o||P.dateOrder(tail)||'';});
    });
  }
  function textPass(b,src,name){var order=null;return function(on){
    return (order!==null?Promise.resolve(order):orderOf(b).then(function(o){order=o;return o;}))
      .then(function(o){var p=parserFor(src,name,on,o);return eachText(b,p.push).then(function(){return p.end();});});};}
  function unitPass(u){return function(on){u.messages.forEach(on);return Promise.resolve(u);};}
  /* pass 1: the names and the first message time, which make the conversation id */
  function namesOf(pass){
    var first=null;
    return pass(function(m){if(first===null)first=m.t;}).then(function(out){return {names:out.names,first:first};});
  }
  function convOf(info,s){return M.fingerprint({names:info.names,messages:info.first===null?[]:[{t:info.first}]},s);}

  /* the chosen me of this conversation; else the one name here that was me in another conversation of this source */
  function knownMe(src,conv,names,s){
    return list('mind-me').then(function(mine){
      var byHash={};names.forEach(function(n){byHash[M.nameHash(s,n)]=n;});
      var hit=mine.filter(function(x){return x.conv===conv;})[0];
      if(hit)return byHash[hit.me]||null;
      var same={};mine.forEach(function(x){if(x.src===src&&byHash[x.me])same[x.me]=true;});
      var found=Object.keys(same);
      return found.length===1?rememberMe(src,conv,found[0]).then(function(){return byHash[found[0]];}):null;
    });
  }
  function rememberMe(src,conv,hash){
    return change('mind-me',function(rows){return rows.filter(function(x){return x.conv!==conv;}).concat([{conv:conv,src:src,me:hash}]).slice(-MAX_ME);});
  }

  /* step 1: which name is me. step 2: which of the others are close friends (each one, optional). Names stay on screen only. */
  function askMe(names,isFriend){
    return new Promise(function(res){
      I.open(function(m){
        var body=t('div','ob-body mc');
        function done(v){if(I.close)I.close();res(v);}
        function later(){var ft=t('div','ob-ft');btn(ft,'ob-b gh',T.later,'me-later',function(){done(null);});return ft;}
        function head(q,p){clear(body);body.appendChild(t('div','ob-eb',T.eb));body.appendChild(t('h3','ob-q',q));body.appendChild(t('p','ob-h',p));}
        function friends(me){
          var others=names.filter(function(n){return n!==me;}).slice(0,MAX_NAMES),marks=[];
          head(T.friendsT,T.friendsP);
          others.forEach(function(n){
            var lab=t('label','mc-src'),cb=t('input','');cb.type='checkbox';cb.setAttribute('data-friend',n);cb.checked=isFriend(n);
            lab.appendChild(cb);lab.appendChild(t('span','',n+' · '+T.friend));body.appendChild(lab);marks.push(cb);
          });
          var ft=later();
          btn(ft,'ob-b pri',T.readNow,'me-done',function(){
            done({name:me,friends:marks.filter(function(c){return c.checked;}).map(function(c){return c.getAttribute('data-friend');}),
              others:others});
          });
          body.appendChild(ft);
        }
        head(T.pickT,T.pickP);
        var box=t('div','mc-names');
        names.slice(0,MAX_NAMES).forEach(function(n){btn(box,'ob-b gh sm',n,'me:'+n,function(){friends(n);});});
        body.appendChild(box);body.appendChild(later());
        m.appendChild(body);
      });
    });
  }

  /* a re-export that got a new conversation id takes the id already kept when its days match (RORMind.adoptConv) */
  function keepRows(rows){
    return change('mind',function(old){return M.prune(M.upsert(old,M.adoptConv(old,rows)),Date.now());});
  }
  /* pass 2: the numbers. conv: a fixed id (own posts), else the one the row builder makes. solo: own posts */
  function count(pass,src,me,s,conv,solo){
    return list('mind-friends').then(function(friends){
      var bld=M.createRowBuilder({source:src,room:'',meName:me,salt:s,friends:friends,conv:conv,solo:solo===true});
      return pass(bld.add).then(function(){return keepRows(bld.end());});
    }).then(function(){return '';});
  }
  /* cx: one file's reading {ask: may ask who I am, some: a conversation was read, big: entries were skipped} */
  function readChat(pass,src,cx,s){
    return namesOf(pass).then(function(info){
      if(!info.names.length)return 'unknown';
      var conv=convOf(info,s);
      return Promise.all([knownMe(src,conv,info.names,s),list('mind-friends')]).then(function(r){
        if(r[0])return {name:r[0]};
        var fr=r[1];
        return cx.ask?askMe(info.names,function(n){return fr.indexOf(M.nameHash(s,n))>-1;}):null;
      }).then(function(pick){
        if(!pick)return 'noMe';
        var meHash=M.nameHash(s,pick.name),hash=function(n){return M.nameHash(s,n);};
        return rememberMe(src,conv,meHash).then(function(){
          if(!pick.others)return null;   /* asked: the boxes say who is a close friend among this chat's others */
          var shown=pick.others.map(hash),marked=pick.friends.map(hash);
          return change('mind-friends',function(f){return f.filter(function(h){return shown.indexOf(h)<0;}).concat(marked);});
        }).then(function(){return count(pass,src,pick.name,s);});
      });
    });
  }
  function usageText(text){
    var rows=M.usageRows(JSON.parse(text));
    return rows.length?keepRows(rows).then(function(){return '';}):'unknown';
  }
  function readUsage(b){return b.size>MAX_JSON?Promise.resolve('unknown'):textOf(b).then(usageText);}
  /* one conversation of a whole file. Own posts (YouTube, blog, Threads, TikTok comments) are not asked, keep one id
     per source and blog (a later, shorter export lands on the same rows) and are solo rows (no care, no width).
     Once the person puts off choosing me, the file's other conversations wait without asking again. */
  function readUnit(u,src,cx,s){
    var own=u.names.length===1&&u.names[0]===ME;
    var go=u.me!==ME?readChat(unitPass(u),src,cx,s):count(unitPass(u),src,ME,s,own?M.nameHash(s,src+'|'+(u.room||'')):null,own);
    return go.then(function(why){if(why==='')cx.some=true;if(why==='noMe')cx.ask=false;return why;});
  }
  function readUnits(list,src,cx,s){return inOrder(list,function(u){return readUnit(u,src,cx,s);}).then(worst);}
  function readAs(b,src,name,cx,s){
    if(!src)return Promise.resolve('unknown');
    if(!isOn(src))return Promise.resolve('off');
    if(src===USAGE)return /\.json$/i.test(name||'')?readUsage(b):Promise.resolve('unknown');
    if(src==='whatsapp')return readChat(textPass(b,src,name),src,cx,s);
    if(b.size>MAX_WHOLE)return Promise.resolve('big');
    return textOf(b).then(function(text){return readUnits(P.units(src,[{name:name,text:text}]),src,cx,s);});
  }
  function sourceOf(b,name,hint){return headOf(b).then(function(head){return P.detect(name,head,hint)||hint||null;});}

  /* an export ZIP: only the entries zipPlan picks are inflated (never media); each Meta thread is one conversation */
  function readGroup(d,b,g,cx,s){
    if(g.kind!=='text'&&(!g.src||!isOn(g.src)))return Promise.resolve(g.src?'off':'unknown');
    return inOrder(g.entries,function(e){return Z.read(b,e);}).then(function(parts){
      if(g.kind==='usage')return usageText(u8Text(parts[0]));
      if(g.kind==='whole')return readUnits(P.units(g.src,parts.map(function(u8,i){return {name:g.entries[i].name,text:u8Text(u8)};})),g.src,cx,s);
      var inner=bytesBlob(g.entries[0].name,parts[0]);
      return sourceOf(inner,g.entries[0].name,P.detect(d.name,'',d.src)||d.src).then(function(src){return readAs(inner,src,d.name,cx,s);});
    }).catch(function(e){return e&&e.zip?(e.code==='big'?'big':'zip'):'fail';});
  }
  function readZip(d,b,cx,s){
    if(!Z)return Promise.resolve('zip');
    return Z.list(b).then(function(entries){
      var plan=P.zipPlan(d.name,entries,d.src);
      cx.big=plan.big>0;
      if(!d.src)d.src=(plan.groups.filter(function(g){return g.src;})[0]||{}).src||null;
      return inOrder(plan.groups,function(g){return readGroup(d,b,g,cx,s).then(function(w){if(w===''&&g.src)cx.srcs[g.src]=true;return w;});}).then(function(whys){return whys.length?worst(whys):cx.big?'big':'unknown';});
    },function(){return 'zip';});
  }
  /* a screenshot of the phone's weekly report (ror-mind-cap.js); found by a scan with nobody asked it waits, unread */
  var Cap=typeof window.RORMindCap==='function'?window.RORMindCap({I:I,t:t,btn:btn,eb:T.eb,isOn:function(){return isOn(USAGE);},keepRows:keepRows,
    kept:function(){return list('mind').then(function(rows){return sync()?sync().merged(rows):rows;});}}):null;
  function isCap(d){return !!Cap&&Cap.isCapture(d);}
  function importOne(d,opt){
    var s=ensureSalt(),cx={ask:!!(opt&&opt.ask),some:false,big:false,srcs:{}};
    return d.get().then(function(b){
      if(/\.zip$/i.test(d.name||''))return readZip(d,b,cx,s);
      if(isCap(d)){d.src=USAGE;cx.nth=opt&&opt.nth;cx.of=opt&&opt.of;return Cap.read(b,d,cx);}
      return sourceOf(b,d.name,d.src).then(function(src){d.src=src;return readAs(b,src,d.name,cx,s);});
    }).then(function(why){return {name:d.name,src:d.src||null,srcs:Object.keys(cx.srcs),ok:why==='',why:why,big:cx.big,closed:cx.closed===true,partly:why==='noMe'&&cx.some};},
      function(){return {name:d.name,src:d.src||null,ok:false,why:'fail'};});
  }

  /* files: File objects from an upload, or what folder.scan() found. opt.ask: may ask who I am. */
  var pending=[];
  function asDesc(f){return f&&typeof f.get==='function'?f:{src:null,name:f.name,size:f.size,mtime:f.lastModified,get:function(){return Promise.resolve(f);}};}
  function importFiles(files,opt){
    if(!haveKey()){if(opt&&opt.ask)needKey(function(){importFiles(files,opt);});return Promise.resolve([]);}   /* no key: nothing may be kept, so read nothing */
    var q=Array.prototype.slice.call(files||[]).map(asDesc),out=[],caps=q.filter(isCap).length,nth=0,stop=false;
    function next(){
      var d=q.shift();if(!d)return Promise.resolve();
      return importOne(d,isCap(d)?{ask:!!(opt&&opt.ask)&&!stop,nth:++nth,of:caps}:opt).then(function(r){
        out.push(r);if(r.closed)stop=true;   /* the reading window was closed: the other screenshots wait */
        pending=pending.filter(function(x){return x!==d&&!(x.name===d.name&&x.size===d.size&&x.mtime===d.mtime);});
        if(r.why==='noMe'||r.why==='week')pending.push(d);
        if(r.ok)touch(r.src);(r.srcs||[]).forEach(touch);
        if((r.ok||r.why==='skip')&&d.fromFolder)ls(SEEN_KEY,seen().concat([seenKey(d)]).slice(-MAX_SEEN));
        return next();
      });
    }
    return next().then(function(){if(opt&&opt.ask)say(out);return update();}).then(function(){tellApp();band();return out;});
  }
  function say(out){
    var n=out.filter(function(r){return r.ok;}).length,why={};
    out.forEach(function(r){why[r.why]=true;});
    var big=out.some(function(r){return r.big||r.why==='big';}),partly=out.some(function(r){return r.partly;});
    var notes=(partly?[T.partly]:[]).concat(big?[T.big]:[]);
    if(I.toast)I.toast(n?[T.read(n)].concat(notes).join(' · '):partly?notes.join(' · '):why.zip?T.zip:big?T.big:why.off?T.off:why.unknown?T.unknown:why.fail?T.fail:T.nothing);
  }


  /* ------------------------------------------------------------------ reminders (ror-mind-remind.js holds the rules)
     ror-mind-last {src: epoch ms of the last file read}, ror-mind-takeout epoch ms the YouTube schedule was set up,
     ror-mind-band the day (YYYY-MM-DD) the person said Not now. None of it holds anything personal. */
  function lastMap(){var l=ls(LAST_KEY);return l&&typeof l==='object'&&!Array.isArray(l)?l:{};}
  function touch(src){
    if(!src||!isOn(src))return;
    var m=lastMap(),n={};Object.keys(m).forEach(function(k){n[k]=m[k];});n[src]=Date.now();ls(LAST_KEY,n);
  }
  function takeoutAt(){var v=ls(TAKEOUT_KEY);return finite(v)?v:null;}
  function remindOpt(){return {takeout:takeoutAt(),native:!!(window.RORNative&&window.RORNative.usage)};}
  function dueNow(){return RM&&haveKey()&&anyOn()?RM.due(lastMap(),{sources:sourcesOn()},Date.now(),remindOpt()):[];}
  /* the app schedules its own notices: one entry per source on, {src, every, last} (last null when never read), and
     {src:'youtube', renew:true, at} for the day the one-year schedule needs setting again. */
  function tellApp(){
    var N=window.RORNative;if(!RM||!N||typeof N.remind!=='function')return;
    var on=sourcesOn(),last=lastMap(),o=remindOpt(),plan=[];
    RM.LIST.forEach(function(it){
      if(on[it.id]!==true||(it.id===USAGE&&o.native))return;
      plan.push({src:it.id,every:it.every,last:finite(last[it.id])?last[it.id]:null});
    });
    if(on.youtube===true&&o.takeout!==null)plan.push({src:'youtube',renew:true,at:o.takeout+RM.RENEW_DAY*86400000});
    try{N.remind(plan);}catch(e){}
  }
  function dayKey(ms){var d=new Date(ms);return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);}
  function nameOf(id){for(var i=0;i<SOURCES.length;i++)if(SOURCES[i].id===id)return SOURCES[i].name;return id;}
  var bandEl=null;
  function dropBand(){if(bandEl&&bandEl.parentNode)bandEl.parentNode.removeChild(bandEl);bandEl=null;}
  function band(){
    dropBand();
    var list=dueNow();
    if(!list.length||ls(BAND_KEY)===dayKey(Date.now())||!doc.body)return;
    var names=[],seenSrc={};
    list.forEach(function(x){names.push(nameOf(x.src)+(x.renew?' '+T.renewWord:''));seenSrc[x.src]=true;});
    var el=t('div','mc-band');el.setAttribute('role','status');
    el.appendChild(t('span','',T.bandP+names.join(', ')));
    var acts=t('span','mc-acts');
    btn(acts,'ob-b pri sm',T.bandNow,'band-now',function(){dropBand();folderInit().then(folderScreen);});
    btn(acts,'ob-b gh sm',T.bandLater,'band-later',function(){ls(BAND_KEY,dayKey(Date.now()));dropBand();});
    el.appendChild(acts);doc.body.appendChild(el);bandEl=el;
  }
  function downloadIcs(){
    if(!RM||typeof Blob==='undefined'||!window.URL||!URL.createObjectURL)return false;
    var text=RM.ics({sources:sourcesOn()},Date.now(),remindOpt());
    var url=URL.createObjectURL(new Blob([text],{type:'text/calendar;charset=utf-8'}));
    var a=doc.createElement('a');a.href=url;a.download=ICS_NAME;a.setAttribute('data-act','ics-file');
    doc.body.appendChild(a);a.click();doc.body.removeChild(a);
    setTimeout(function(){URL.revokeObjectURL(url);},1000);
    if(I.toast)I.toast(T.icsDone);
    return true;
  }
  function takeoutGuide(parent){
    var box=t('div','mc-guide');box.appendChild(t('b','',T.tkT));
    var ol=t('ol','');T.tkSteps.forEach(function(x){ol.appendChild(t('li','',x));});box.appendChild(ol);
    var a=t('a','ob-b gh sm',T.tkOpen);a.href=TAKEOUT_URL;a.target='_blank';a.rel='noopener';a.setAttribute('data-act','takeout-open');
    var when=t('small','',takeoutAt()===null?'':T.tkSet(dayKey(takeoutAt())));
    var acts=t('div','mc-acts');acts.appendChild(a);
    btn(acts,'ob-b nv sm',T.tkDone,'takeout-done',function(){
      ls(TAKEOUT_KEY,Date.now());when.textContent=T.tkSet(dayKey(Date.now()));if(I.toast)I.toast(T.tkSaved);tellApp();band();
    });
    box.appendChild(acts);box.appendChild(when);parent.appendChild(box);
  }

  /* ------------------------------------------------------------------ the folder */
  var HAS_FSA=typeof window.showDirectoryPicker==='function',dir=null;
  function nat(){return window.RORNative&&window.RORNative.folder||null;}
  var dirState=nat()||HAS_FSA?'link':'none';   /* none: cannot · link: not chosen · prompt: chosen, needs a yes · granted */
  function idb(){
    if(!window.indexedDB)return Promise.reject(new Error('no indexedDB'));
    return new Promise(function(res,rej){var r=indexedDB.open('ror-fs',1);r.onupgradeneeded=function(){r.result.createObjectStore('h');};r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};});
  }
  function idbGet(k){return idb().then(function(db){return new Promise(function(res){var q=db.transaction('h','readonly').objectStore('h').get(k);q.onsuccess=function(){res(q.result||null);};q.onerror=function(){res(null);};});}).catch(function(){return null;});}
  function idbSet(k,v){return idb().then(function(db){return new Promise(function(res){var tx=db.transaction('h','readwrite');tx.objectStore('h').put(v,k);tx.oncomplete=tx.onerror=function(){res();};});}).catch(function(){});}

  function folderInit(){
    var N=nat();
    if(N)return Promise.resolve(N.status()).then(function(r){dirState=r&&r.ok?'granted':'link';}).catch(function(){dirState='link';});
    if(!HAS_FSA||dir)return Promise.resolve();
    return idbGet(DIR_KEY).then(function(h){
      if(!h||dir)return;
      dir=h;
      return h.queryPermission({mode:'readwrite'}).then(function(p){dirState=p==='granted'?'granted':'prompt';});
    }).catch(function(){});
  }
  function makeTree(parent){
    var root=parent.name==='rorlabs'?Promise.resolve(parent):parent.getDirectoryHandle('rorlabs',{create:true});
    return root.then(function(r){return r.getDirectoryHandle('sns',{create:true});}).then(function(sns){
      return Promise.all(SOURCES.map(function(s){return sns.getDirectoryHandle(s.id,{create:true});})).then(function(){
        dir=sns;dirState='granted';return idbSet(DIR_KEY,sns);
      });
    });
  }
  function link(){
    var N=nat();
    if(N)return Promise.resolve(N.request()).then(function(r){dirState=r&&r.ok?'granted':'link';if(dirState!=='granted')throw new Error('refused');});
    if(!HAS_FSA)return Promise.reject(new Error('no folder'));
    if(dirState==='prompt'&&dir)return dir.requestPermission({mode:'readwrite'}).then(function(p){dirState=p==='granted'?'granted':'prompt';});
    return window.showDirectoryPicker({id:'ror-mind',mode:'readwrite'}).then(makeTree);
  }
  function webList(sub){
    return dir.getDirectoryHandle(sub).then(function(d){
      var it=d.entries(),out=[];
      function step(){
        return it.next().then(function(r){
          if(r.done)return out;
          var name=r.value[0],h=r.value[1];
          if(!h||h.kind!=='file'||/^\.|\.crdownload$|\.part$/i.test(name))return step();
          return h.getFile().then(function(f){out.push({src:sub,dir:sub,name:name,size:f.size,mtime:f.lastModified,fromFolder:true,get:function(){return Promise.resolve(f);}});return step();});
        });
      }
      return step();
    }).catch(function(){return [];});
  }
  function nativeList(N,sub){
    return Promise.resolve(N.list(sub)).then(function(r){
      return (r&&r.ok&&Array.isArray(r.files)?r.files:[]).map(function(f){
        return {src:sub,dir:sub,name:String(f.name||''),size:f.size,mtime:f.mtime,fromFolder:true,get:function(){return nativeRead(N,f.path,String(f.name||''));}};
      });
    }).catch(function(){return [];});
  }
  /* the app hands a file over in pieces of at most 8 MB (one bridge message each), joined here into one file */
  var NATIVE_CHUNK=8<<20;
  function nativeRead(N,path,name){
    var parts=[],off=0;
    function more(){
      return Promise.resolve(N.read(path,off,NATIVE_CHUNK)).then(function(x){
        if(!x||!x.ok||typeof x.base64!=='string')throw new Error('read');
        var u8=unb64(x.base64);parts.push(u8);off+=u8.length;
        if(off>MAX_WHOLE)throw new Error('read');
        return x.eof===true||!u8.length?partsBlob(name,parts):more();
      });
    }
    return more();
  }
  function partsBlob(name,parts){
    if(parts.length===1)return bytesBlob(name,parts[0]);
    if(typeof Blob==='function'&&Blob.prototype&&typeof Blob.prototype.slice==='function'&&typeof Blob.prototype.arrayBuffer==='function'){var b=new Blob(parts);return {name:name,size:b.size,slice:function(a,z){return b.slice(a,z);},arrayBuffer:function(){return b.arrayBuffer();}};}
    var n=0,i;for(i=0;i<parts.length;i++)n+=parts[i].length;
    var u8=new Uint8Array(n);n=0;for(i=0;i<parts.length;i++){u8.set(parts[i],n);n+=parts[i].length;}
    return bytesBlob(name,u8);
  }
  /* new files in the folders of sources that are on */
  function scan(){
    if(dirState!=='granted')return Promise.resolve([]);
    var N=nat(),old=seen(),subs=SOURCES.filter(function(s){return s.read&&isOn(s.id);}).map(function(s){return s.id;}),found=[];
    function next(){
      var sub=subs.shift();if(!sub)return Promise.resolve(found);
      return (N?nativeList(N,sub):webList(sub)).then(function(fs){
        fs.forEach(function(d){if(old.indexOf(seenKey(d))<0)found.push(d);});return next();
      });
    }
    return next();
  }
  function freeName(d,name,n){
    var dot=name.lastIndexOf('.'),cand=n>1?(dot>0?name.slice(0,dot):name)+' ('+n+')'+(dot>0?name.slice(dot):''):name;
    return d.getFileHandle(cand).then(function(){return n<50?freeName(d,name,n+1):d.getFileHandle(cand,{create:true});},function(){return d.getFileHandle(cand,{create:true});});
  }
  /* an original into rorlabs/sns/<sub>/, never over a file already there (the web side); the app writes through its bridge */
  function write(sub,name,b){
    var clean=String(name||'file').replace(/[\\\/:*?"<>|]/g,'_');
    if(SOURCES.every(function(s){return s.id!==sub;}))return Promise.reject(new Error('unknown folder'));
    var N=nat();
    if(N)return bytesOf(b).then(function(u8){return N.write('sns/'+sub+'/'+clean,b64(u8));}).then(function(r){if(!r||!r.ok)throw new Error('write');});
    if(!dir||dirState!=='granted')return Promise.reject(new Error('no folder'));
    return dir.getDirectoryHandle(sub,{create:true}).then(function(d){return freeName(d,clean,1);})
      .then(function(h){return h.createWritable();}).then(function(w){return w.write(b).then(function(){return w.close();});});
  }
  var folder={status:function(){return dirState;},init:folderInit,link:link,scan:scan,write:write};

  /* ------------------------------------------------------------------ measures → stage 2 */
  var last=null,busy=Promise.resolve(),cardBox=null;
  function usable(sns){return KEYS.some(function(k){return sns[k]&&sns[k].enough===true&&finite(sns[k].change);});}
  function apply(m){
    if(!haveKey())return;
    var sns=m?M.forEngine(m):null,next=sns&&usable(sns)?JSON.stringify(sns):null;
    var now=state.s2&&state.s2.sns?JSON.stringify(state.s2.sns):null;
    if(now===next)return;
    var s2=state.s2?JSON.parse(JSON.stringify(state.s2)):{};
    if(next)s2.sns=sns;else delete s2.sns;
    state.s2=Object.keys(s2).length?s2:null;   /* SNS alone is stage-2 input too (spec §6). Not setS2: an open stage-2 form keeps what was typed */
    if(I.recompute)I.recompute();
  }
  function pruned(){
    return list('mind').then(function(rows){
      var kept=M.prune(rows,Date.now());
      if(kept.length===rows.length||!haveKey())return rows;
      return change('mind',function(now){return M.prune(now,Date.now());}).then(function(){return kept;});
    });
  }
  function run(){
    return pruned().then(function(rows){return sync()?sync().merged(rows):rows;}).then(function(rows){   /* with the other devices' numbers */
      var on=sourcesOn(),mine=rows.filter(function(r){return r&&on[r.src]===true;});
      last=anyOn()?M.measures(mine.filter(function(r){return r.src!==USAGE;}),mine.filter(function(r){return r.src===USAGE;}),Date.now()):null;
      apply(last);redraw();
      if(sync())sync().push();   /* this device's numbers go up a few seconds after a change */
    });
  }
  function update(){busy=busy.then(run,run);return busy;}
  function refresh(opt){
    if(!anyOn()||!haveKey())return update();
    return folderInit().then(scan).then(function(found){return found.length?importFiles(found,opt||{}):update();}).then(function(){});
  }

  /* ------------------------------------------------------------------ screens */
  function sourceRow(s,on){
    var lab=t('label','mc-src'),box=t('input','');box.type='checkbox';box.setAttribute('data-src',s.id);box.checked=on[s.id]===true;box.disabled=!s.read;
    var words=t('div','');words.appendChild(t('b','',s.name));
    words.appendChild(t('small','',s.read?(s.id===USAGE?T.readsUse:T.reads)+' · '+T.keeps+' · '+T.where+s.id:T.notYet));
    words.appendChild(t('small','',s.how+' · '+s.when));
    lab.appendChild(box);lab.appendChild(words);return lab;
  }
  function consent(){
    I.open(function(m){
      var on=sourcesOn(),body=t('div','ob-body mc'),rows=[];
      body.appendChild(t('div','ob-eb',T.eb));body.appendChild(t('h3','ob-q',T.title));body.appendChild(t('p','ob-h',T.lead));
      SOURCES.forEach(function(s){var r=sourceRow(s,on);rows.push(r.firstChild);body.appendChild(r);});
      if(sync())sync().row(body);   /* keep in step with my other devices */
      body.appendChild(t('p','ob-note',T.others));body.appendChild(t('p','ob-h',T.ownP));body.appendChild(t('p','ob-h',T.keep));body.appendChild(t('p','ob-h',T.remindP));
      var ft=t('div','ob-ft');
      btn(ft,'ob-b gh',T.later,'mind-later',function(){if(I.close)I.close();});
      btn(ft,'ob-b pri',T.agree,'mind-agree',function(){
        var pick={};rows.forEach(function(b){if(b.checked&&!b.disabled)pick[b.getAttribute('data-src')]=true;});
        function go(){return setConsent(pick).then(function(){if(anyOn())return folderInit().then(folderScreen);if(I.close)I.close();});}
        if(haveKey())return go();
        needKey(go);   /* the vault first; the switches are applied once it exists or is open */
        return Promise.resolve();
      });
      body.appendChild(ft);m.appendChild(body);
    });
  }
  function pickUpload(){
    var inp=doc.createElement('input');inp.type='file';inp.multiple=true;inp.accept='.txt,.json,.js,.zip,.html,.csv,.xml,.rss,.png,.jpg,.jpeg,.webp';
    inp.onchange=function(){if(inp.files&&inp.files.length)importFiles(inp.files,{ask:true});};
    inp.click();
  }
  function linkNow(){
    return link().then(function(){return refresh({ask:true});}).catch(function(e){if(!(e&&e.name==='AbortError')&&I.toast)I.toast(T.linkFail);});
  }
  function folderScreen(){
    I.open(function(m){
      var body=t('div','ob-body mc'),s=dirState;
      body.appendChild(t('div','ob-eb',T.eb));body.appendChild(t('h3','ob-q',T.folderT));
      body.appendChild(t('p','ob-h',s==='none'?T.folderNo:T.folderP));
      if(isOn(USAGE)&&!remindOpt().native&&Cap)Cap.guide(body);
      if(isOn('youtube'))takeoutGuide(body);
      var ft=t('div','ob-ft');
      btn(ft,'ob-b gh',T.close,'mind-close',function(){if(I.close)I.close();});
      if(s!=='none')btn(ft,'ob-b '+(s==='granted'?'gh':'pri'),s==='granted'?T.relink:T.link,'mind-link',linkNow);
      if(s==='granted')btn(ft,'ob-b nv',T.scan,'mind-scan',function(){return refresh({ask:true});});
      btn(ft,'ob-b '+(s==='none'?'pri':'gh'),T.upload,'mind-upload',pickUpload);
      if(RM&&anyOn())btn(ft,'ob-b gh',T.icsBtn,'mind-ics',downloadIcs);
      body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ------------------------------------------------------------------ the card (in the mind & relationships area window) */
  function pct(v){return Math.round(v*PCT*10)/10+'%';}
  function one(v){return String(Math.round(v*10)/10);}
  function fmt(k,v,from){
    if(!finite(v))return '—';
    if(k==='use')return from===USAGE?Math.round(v)+' min a day':one(v)+' messages a day';
    if(k==='burden')return one(v*PCT)+' in 100 words';
    if(k==='width')return one(v)+(Math.round(v*10)===10?' person':' people');
    return pct(v);
  }
  function sentence(k,ch){
    if(!finite(ch))return T.fewYet;
    if(Math.abs(ch)<NEAR)return T.similar;
    return LABEL[k]+' is '+Math.round(Math.abs(ch)*PCT)+'% '+(ch>0?'higher':'lower')+' than usual';
  }
  function measureRow(k,x,pend){
    var r=t('div','mc-row');r.appendChild(t('b','',LABEL[k]));
    var why=x&&x.why||T.none;
    if(!x||!x.enough){r.appendChild(t('span','mc-why',why===T.noMeWhy||(pend&&why===T.none)?T.pickT:why));return r;}
    if(!finite(x.change)&&x.now===null){r.appendChild(t('span','mc-why',x.why||T.stale));return r;}
    if(k!=='care')r.appendChild(t('span','',T.thisMonth+fmt(k,x.now,x.from)+' · '+T.usual+fmt(k,x.base,x.from)));
    r.appendChild(t('span','say',sentence(k,x.change)));
    r.appendChild(t('small','',BASIS[k]));
    return r;
  }
  function helpBlock(){
    var box=t('div','mc-help'),A=window.RORActions,c=A&&A.CHECKS?A.CHECKS.filter(function(x){return x.id==='lifeline988';})[0]:null;
    box.appendChild(t('p','',T.help));
    box.appendChild(t('b','',c?c.en:T.helpLine));
    if(c){
      var a=t('a','',c.org);a.href=c.url;a.target='_blank';a.rel='noopener';box.appendChild(t('div','ra-src','')).appendChild(a);
      btn(box,'ob-b gh sm',T.helpAdd,'chk:lifeline988',function(){A.addItem({id:c.id,kind:'check',title:c.en,area:c.area});});
    }
    box.appendChild(t('p','',T.helpMore));
    return box;
  }
  function draw(box,m,pend){
    clear(box);
    box.appendChild(t('div','rk-h',T.head));
    if(sync())sync().note(box);
    if(pend>0){var w=t('div','ob-note',T.pickT+' · '+T.waiting(pend));box.appendChild(w);btn(box,'ob-b pri sm',T.pickNow,'mind-pick',function(){return importFiles(chats(),{ask:true});});}
    var caps=captures();
    if(caps.length){box.appendChild(t('div','ob-note',T.capPend(caps.length)));btn(box,'ob-b pri sm',T.capPick,'week-pick',pickCaptures);}
    KEYS.forEach(function(k){box.appendChild(measureRow(k,m&&m[k],pend));});
    var b=m&&m.burden;
    if(b&&b.enough===true&&finite(b.change)&&b.change>=HELP_AT)box.appendChild(helpBlock());
    box.appendChild(t('p','ob-h',T.ownP));
    var acts=t('div','mc-acts');
    if(dirState==='granted')btn(acts,'ob-b gh sm',T.scan,'mind-scan',function(){return refresh({ask:true});});
    else if(dirState!=='none')btn(acts,'ob-b gh sm',T.link,'mind-link',linkNow);
    btn(acts,'ob-b gh sm',T.upload,'mind-upload',pickUpload);
    btn(acts,'ob-b gh sm',T.change,'mind-consent',consent);
    box.appendChild(acts);
  }
  function offer(box){
    clear(box);
    box.appendChild(t('div','rk-h',T.head));box.appendChild(t('p','rk-p',T.offerP));
    btn(box,'ob-b pri sm',T.offer,'mind-consent',consent);
  }
  var capRun=null;   /* a second tap while screenshots are being read starts nothing */
  function pickCaptures(){
    if(!capRun)capRun=importFiles(captures(),{ask:true}).then(function(r){capRun=null;return r;},function(){capRun=null;return [];});
    return capRun;
  }
  function captures(){return isOn(USAGE)?pending.filter(isCap):[];}
  function chats(){return pending.filter(function(d){return !isCap(d);});}
  function redraw(){if(!cardBox)return;if(anyOn())draw(cardBox,last,chats().length);else offer(cardBox);}
  function card(el){
    var box=t('div','mc-card');el.appendChild(box);cardBox=box;
    redraw();
    if(anyOn())update();
    if(anyOn()&&sync())sync().pull();   /* the card was opened: the other devices' newest numbers */
    return box;
  }

  /* ------------------------------------------------------------------ wiring */
  M.card=card;M.consent=consent;M.refresh=refresh;M.update=update;M.folder=folder;M.importFiles=importFiles;M.setConsent=setConsent;
  M.dueNow=dueNow;   /* RORMind.due / RORMind.ics themselves (the pure rules) come from ror-mind-remind.js */
  M.pending=function(){return pending.length;};M.measuresNow=function(){return last;};
  M._ui={folderScreen:folderScreen,draw:draw,SOURCES:SOURCES,setChunk:function(n){if(n>0)chunk=n;}};   /* for tools/test/mind-page.test.js */
  doc.addEventListener('ror:score',function(){update();band();});   /* stage 2 was recomputed elsewhere (form, unlock): put SNS back if it fell out */
  /* the app's notices are planned again on every visit (tellApp reads only ls, so a locked vault does not stop it) */
  function tellOnLoad(){if(anyOn())tellApp();}
  folderInit().then(function(){return dirState==='granted'&&anyOn()?refresh():update();}).then(band).catch(function(){}).then(tellOnLoad).catch(function(){});
})();
