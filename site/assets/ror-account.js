/* ROR Labs — account: ID + passphrase + recovery.
   ID (2–20 chars) is the name shown in the feed; it is registered on the server encrypted. No e-mail is stored anywhere:
   for e-mail recovery the user types the address at that moment and the server uses it once. The passphrase (6–20 chars) locks the vault on this device and never reaches the server in normal use.
   Recovery seal: the passphrase encrypted five times, once per security answer (key = PBKDF2-SHA256 250k over the
   normalised answer + question index). Any ONE correct answer opens its seal. The seal is kept on the device (first
   choice: recover here, no server involved) and on the server (fallback: answers → server opens the seal → e-mails
   the passphrase to the registered address). This module takes over openSetup / openUnlock / openChangePass. */
(function(){
  'use strict';
  if(!window.RORLabs||!window.RORLabs._||!(window.crypto&&crypto.subtle))return;
  var I=window.RORLabs._, state=I.state, el=I.el, open=I.open, close=I.close, toast=I.toast, ls=I.ls, T0=I.T;
  var KO=/^ko/i.test(document.documentElement.lang||'')||/[가-힣]/.test((document.querySelector('.hero h1')||{}).textContent||'');
  var enc=new TextEncoder(), dec=new TextDecoder();
  var T=KO?{
    title:'가입하고 내 정보 잠그기', lead:'아이디는 피드에서 보이는 이름이에요. 비밀구절은 이 기기의 내 정보를 잠급니다. 아이디는 서버에 암호화해 두고, 비밀구절과 이메일은 서버에 없어요.',
    id:'아이디', email:'받을 이메일', idHint:'아이디 2~20자(한글·영문·숫자·_). 이메일은 받지 않아요.',
    idBad:'아이디는 2~20자, 한글·영문·숫자·_만 돼요', emailBad:'이메일 주소를 확인해 주세요', idTaken:'이미 쓰는 아이디예요',
    passHint:'비밀구절은 6자 이상 20자 이내. 한글, 영문, 숫자, 기호 다 돼요. 확인 칸은 눈 모양으로 보이게 할 수 있어요.',
    qTitle:'비밀구절을 잊었을 때를 위한 질문 5개', qHint:'하나만 맞아도 찾을 수 있어요. 답은 기기와 서버에 잠겨 있고 서버는 잠긴 답을 읽을 수 없어요. 이메일로 찾기를 요청하면 확인을 위해 답이 한 번 전송되고 저장되지 않아요. 띄어쓰기와 대소문자는 구분하지 않아요. 아이디는 꼭 기억해 두세요.',
    questions:['태어난 곳(도시)은?','가장 좋아하는 태양계 행성은?','첫 반려동물 이름이나 어릴 적 별명은?','가장 좋아하는 음식은?','처음 다닌 학교 이름은?'],
    ansBad:'질문 5개에 모두 답해 주세요', regFail:'서버에 아이디를 등록하지 못했어요. 기기에는 저장됐고, 다음 접속 때 다시 시도해요.',
    forgotPass:'비밀구절을 잊었어요',
    rpTitle:'비밀구절 찾기', rpLead:'가입 때 답한 질문 중 하나만 맞히면 돼요. 먼저 이 기기에서 찾고, 안 되면 적어 주신 이메일로 보내 드려요. 이메일 주소는 보내고 나서 남기지 않아요.', rpFind:'이 기기에서 찾기', rpMail:'이메일로 받기',
    rpNoLocal:'이 기기에는 찾을 자료가 없어요. 이메일로 받기를 이용해 주세요.', rpOk:'비밀구절을 찾아 열었어요. 새 비밀구절로 바꿔 주세요.', rpBad:'답이 맞지 않아요', rpSent:'등록한 이메일로 보냈어요', rpRate:'시도가 너무 많아요. 한 시간 뒤 다시 해 주세요.', rpNeedId:'아이디를 먼저 적어 주세요', rpNeedMail:'받을 이메일 주소를 적어 주세요',
    mailNotSet:'이메일 발송이 아직 준비되지 않았어요. 기기에서 찾기를 이용해 주세요.', netErr:'서버에 연결하지 못했어요',
    cpTitle:'비밀구절 변경', cpLead:'새 비밀구절과 함께 질문 5개의 답을 다시 적어 주세요. 찾기용 봉인을 새로 만들어요.', cpDone:'비밀구절을 바꿨어요',
    eaTitle:'아이디 만들기', eaLead:'피드에서 쓸 아이디와, 비밀구절을 잊었을 때를 위한 질문 5개를 정해요.', later:'나중에', make:'만들기',
    idLbl:'아이디'
  }:{
    title:'Sign up and lock my data', lead:'Your ID is the name shown in the feed. The passphrase locks your data on this device. Your ID is stored encrypted on the server. Your passphrase and email never are.',
    id:'ID', email:'Email to send it to', idHint:'ID: 2–20 characters (letters, numbers, _). We don’t collect your email.',
    idBad:'ID must be 2–20 letters, numbers, or _', emailBad:'Check the email address', idTaken:'That ID is taken',
    passHint:'Passphrase: 6–20 characters. Letters, numbers, and symbols all work. Tap the eye to show the second box.',
    qTitle:'Five questions in case you forget your passphrase', qHint:'One correct answer is enough. Answers are sealed on your device and the server, and the server can’t read the sealed copy. If you ask for a recovery email, your answers are sent once to check them and are not kept. Spacing and capitalization don’t matter. Be sure to remember your ID.',
    questions:['What city were you born in?','What’s your favorite planet in the solar system?','What was your first pet’s name or childhood nickname?','What’s your favorite food?','What was the first school you attended?'],
    ansBad:'Answer all five questions', regFail:'Couldn’t register your ID on the server. It’s saved on this device, and we’ll try again next time.',
    forgotPass:'Forgot my passphrase',
    rpTitle:'Recover passphrase', rpLead:'One correct answer is enough. We check this device first. If that doesn’t work, we’ll email it to the address you enter here and won’t keep the address.', rpFind:'Find on this device', rpMail:'Send by email',
    rpNoLocal:'Nothing to recover on this device. Use email recovery.', rpOk:'Passphrase recovered and unlocked. Please set a new one.', rpBad:'None of the answers matched', rpSent:'Sent to your email', rpRate:'Too many attempts. Try again in an hour.', rpNeedId:'Enter your ID first', rpNeedMail:'Enter the email address to send it to',
    mailNotSet:'Email sending isn’t set up yet. Use on-device recovery.', netErr:'Couldn’t reach the server',
    cpTitle:'Change passphrase', cpLead:'Enter the new passphrase and answer the five questions again to rebuild the recovery seal.', cpDone:'Passphrase changed',
    eaTitle:'Create an ID', eaLead:'Pick an ID for the feed and answer five questions for passphrase recovery.', later:'Later', make:'Create',
    idLbl:'ID'
  };
  var css='.ac-q{display:grid;gap:8px;margin-top:6px}.ac-id{display:flex;justify-content:space-between;gap:10px;background:var(--surface-2,#F6F6F6);border-radius:12px;padding:10px 12px;margin-bottom:10px;font-size:14px}.ac-links{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

  var Q=T.questions, ID_RE=/^[가-힣A-Za-z0-9_]{2,20}$/, EMAIL_RE=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function norm(s){return String(s||'').normalize('NFC').toLowerCase().replace(/\s+/g,'');}
  function nfc(s){return s.normalize?s.normalize('NFC'):s;}
  function validPass(p){return p.length>=6&&p.length<=20;}
  function ansKey(answer,i,salt){return crypto.subtle.importKey('raw',enc.encode(norm(answer)+'\n'+i),'PBKDF2',false,['deriveKey']).then(function(km){return crypto.subtle.deriveKey({name:'PBKDF2',salt:salt,iterations:250000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);});}
  function sealPass(pass,answers){var salt=crypto.getRandomValues(new Uint8Array(16)),p=enc.encode(nfc(pass));
    return Promise.all(answers.map(function(a,i){var iv=crypto.getRandomValues(new Uint8Array(12));return ansKey(a,i,salt).then(function(k){return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},k,p);}).then(function(ct){return {iv:I.b64(iv),ct:I.b64(new Uint8Array(ct))};});}))
      .then(function(seals){return {salt:I.b64(salt),seals:seals};});}
  function unsealPass(rec,answers){var salt=I.unb64(rec.salt);var i=-1;
    function next(){i++;if(i>=5)return Promise.reject('answers');if(!norm(answers[i]))return next();
      return ansKey(answers[i],i,salt).then(function(k){return crypto.subtle.decrypt({name:'AES-GCM',iv:I.unb64(rec.seals[i].iv)},k,I.unb64(rec.seals[i].ct));}).then(function(pt){return dec.decode(pt);},function(){return next();});}
    return next();}
  function account(){return ls('ror-account')||null;}
  function id(){var a=account();return a&&a.id||null;}
  function newToken(){return I.b64(crypto.getRandomValues(new Uint8Array(30))).replace(/[^A-Za-z0-9]/g,'').slice(0,32);}
  function field(ph,type){var i=document.createElement('input');i.type=type||'text';i.className='ob-num';i.style.fontSize='16px';i.placeholder=ph;i.autocomplete='off';i.autocapitalize='off';i.spellcheck=false;i.setAttribute('aria-label',ph);return i;}
  function questions(body){var wrap=el('div','ac-q');var inputs=[];Q.forEach(function(q,i){var fd=el('div','ob-field');fd.appendChild(el('div','ob-lbl',(i+1)+'. '+q));var inp=field('');inputs.push(inp);fd.appendChild(inp);wrap.appendChild(fd);});body.appendChild(wrap);return inputs;}
  function answersOf(inputs){return inputs.map(function(i){return i.value.trim();});}
  function fail(err,go,msg){err.textContent=msg;err.hidden=false;if(go)go.disabled=false;}
  function registerNow(idv,rec,tok){return I.api('/account/register',{id:idv,rec:rec,token:tok}).then(function(r){if(r&&r.error==='taken')throw 'taken';var acc=ls('ror-account')||{};acc.registered=true;ls('ror-account',acc);return true;});}

  /* ---- sign-up: replaces the old passphrase-only setup ---- */
  function setup(cb,migrating){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-lock" aria-hidden="true"></i> '+T.title));body.appendChild(el('p','ob-h',(migrating||state.needsMigration?T0.vMigrate+' ':'')+T.lead));
      var idI=field(T.id);body.appendChild(idI);body.appendChild(el('p','ob-h ob-pwh',T.idHint));
      var p1=I.passField(T0.vPass,'text'),p2=I.passField(T0.vPass2,'eye');var row=el('div','ob-row');row.appendChild(p1.box);row.appendChild(p2.box);body.appendChild(row);body.appendChild(el('p','ob-h ob-pwh',T.passHint));
      body.appendChild(el('div','ob-lbl',T.qTitle));body.appendChild(el('p','ob-h ob-pwh',T.qHint));var qs=questions(body);
      var err=el('div','ob-note warn','');err.hidden=true;body.appendChild(err);
      var ft=el('div','ob-ft');var go=el('button','ob-b pri',T0.vCreate);go.type='button';
      function submit(){var idv=idI.value.trim(),a=p1.value,b=p2.value,ans=answersOf(qs);
        if(!ID_RE.test(idv))return fail(err,go,T.idBad);if(!validPass(a))return fail(err,go,T0.vShort);if(a!==b)return fail(err,go,T0.vMismatch);if(!ans.every(Boolean))return fail(err,go,T.ansBad);
        go.disabled=true;err.hidden=true;var tok=newToken(),rec;
        I.api('/account/check',{id:idv}).then(function(r){if(r&&r.available===false)throw 'taken';},function(e){if(e==='taken')throw e;/* offline: register later */})
          .then(function(){return sealPass(a,ans);}).then(function(r){rec=r;var salt=crypto.getRandomValues(new Uint8Array(16));return I.deriveKey(a,salt).then(function(k){state.key=k;state.vault={salt:I.b64(salt)};state.locked=false;return I.vaultWrite();});})
          .then(function(){ls('ror-recover',rec);ls('ror-account',{id:idv,token:tok,at:Date.now(),registered:false});return registerNow(idv,rec,tok).catch(function(e){if(e==='taken')throw e;toast(T.regFail);});})
          .then(function(){I.updateLockBadge();toast(T0.vSaved);close();cb&&cb();})
          .catch(function(e){if(e==='taken'){state.key=null;state.vault=null;state.locked=false;ls('ror-vault',null);ls('ror-account',null);ls('ror-recover',null);return fail(err,go,T.idTaken);}fail(err,go,T0.vNoCrypto);});}
      go.onclick=submit;
      var sk=el('button','ob-b gh sm',T0.vSkip);sk.type='button';sk.onclick=function(){state.skipVault=true;ls('ror-s1',state.s1);ls('ror-s2',state.s2);state.plain=true;state.needsMigration=false;close();cb&&cb();};
      ft.appendChild(sk);ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ---- existing vault without an account: create the ID with the passphrase just used ---- */
  function ensureAccount(pass,cb){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-identification-card" aria-hidden="true"></i> '+T.eaTitle));body.appendChild(el('p','ob-h',T.eaLead));
      var idI=field(T.id);body.appendChild(idI);body.appendChild(el('p','ob-h ob-pwh',T.idHint));
      body.appendChild(el('div','ob-lbl',T.qTitle));body.appendChild(el('p','ob-h ob-pwh',T.qHint));var qs=questions(body);
      var err=el('div','ob-note warn','');err.hidden=true;body.appendChild(err);
      var ft=el('div','ob-ft');var later=el('button','ob-b gh sm',T.later);later.type='button';later.onclick=function(){close();cb&&cb();};
      var go=el('button','ob-b pri',T.make);go.type='button';
      go.onclick=function(){var idv=idI.value.trim(),ans=answersOf(qs);
        if(!ID_RE.test(idv))return fail(err,go,T.idBad);if(!ans.every(Boolean))return fail(err,go,T.ansBad);
        go.disabled=true;var tok=newToken();
        sealPass(pass,ans).then(function(rec){ls('ror-recover',rec);ls('ror-account',{id:idv,token:tok,at:Date.now(),registered:false});return registerNow(idv,rec,tok);})
          .then(function(){toast(T0.vSaved);close();cb&&cb();})
          .catch(function(e){if(e==='taken'){ls('ror-account',null);ls('ror-recover',null);return fail(err,go,T.idTaken);}toast(T.regFail);close();cb&&cb();});};
      ft.appendChild(later);ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ---- unlock ---- */
  function unlock(cb){
    open(function(m){
      var acc=account();var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-lock" aria-hidden="true"></i> '+T0.vUnlockTitle));body.appendChild(el('p','ob-h',T0.vUnlockLead));
      if(acc&&acc.id)body.appendChild(el('div','ac-id','<span>'+T.idLbl+'</span><b>'+I.esc(acc.id)+'</b>'));
      var p1=I.passField(T0.vPass,'eye');body.appendChild(p1.box);var err=el('div','ob-note warn',T0.vWrong);err.hidden=true;body.appendChild(err);
      var ft=el('div','ob-ft');var go=el('button','ob-b pri',T0.vUnlock);go.type='button';
      function submit(){if(!p1.value)return;go.disabled=true;var pv=p1.value;I.vaultOpen(pv).then(function(){I.updateLockBadge();I.applyToPage(I.cur());toast(T0.vUnlocked);close();if(!account())ensureAccount(pv,cb);else cb&&cb();}).catch(function(){go.disabled=false;err.hidden=false;p1.select();});}
      go.onclick=submit;p1.addEventListener('keydown',function(e){if(e.key==='Enter')submit();});
      var links=el('div','ac-links');
      var fp=el('button','ob-b gh sm',T.forgotPass);fp.type='button';fp.onclick=function(){recoverPass(cb);};
      links.appendChild(fp);body.appendChild(links);
      ft.style.justifyContent='flex-end';ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ---- forgot passphrase: device first, e-mail second ---- */
  function recoverPass(cb){
    open(function(m){
      var acc=account(),rec=ls('ror-recover');var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-key" aria-hidden="true"></i> '+T.rpTitle));body.appendChild(el('p','ob-h',T.rpLead));
      var idI=null;if(!acc||!acc.id){idI=field(T.id);body.appendChild(idI);}
      var qs=questions(body);var emI=field(T.email,'email');emI.style.marginTop='8px';body.appendChild(emI);var err=el('div','ob-note warn','');err.hidden=true;body.appendChild(err);
      if(!rec)body.appendChild(el('div','ob-note',T.rpNoLocal));
      var ft=el('div','ob-ft');
      var local=el('button','ob-b pri',T.rpFind);local.type='button';local.disabled=!rec;
      local.onclick=function(){var ans=answersOf(qs);if(!ans.some(Boolean))return fail(err,null,T.ansBad);local.disabled=true;err.hidden=true;
        unsealPass(rec,ans).then(function(pass){return I.vaultOpen(pass).then(function(){I.updateLockBadge();I.applyToPage(I.cur());toast(T.rpOk);close();changePass(cb);});})
          .catch(function(){fail(err,local,T.rpBad);});};
      var mailB=el('button','ob-b nv',T.rpMail);mailB.type='button';
      mailB.onclick=function(){var ans=answersOf(qs),idv=acc&&acc.id||(idI&&idI.value.trim()),em=emI.value.trim();if(!idv)return fail(err,null,T.rpNeedId);if(!ans.some(Boolean))return fail(err,null,T.ansBad);if(!EMAIL_RE.test(em))return fail(err,null,T.rpNeedMail);mailB.disabled=true;err.hidden=true;
        I.api('/account/recover-pass',{id:idv,answers:ans,email:em,lang:KO?'ko':'en'}).then(function(r){mailB.disabled=false;if(r.error==='rate')return fail(err,null,T.rpRate);if(r.error)return fail(err,null,T.rpBad);if(!r.configured)return fail(err,null,T.mailNotSet);toast(T.rpSent);close();cb&&unlock(cb);})
          .catch(function(){fail(err,mailB,T.netErr);});};
      ft.appendChild(mailB);ft.appendChild(local);body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ---- change passphrase (rebuilds the seal; needs the five answers again) ---- */
  function changePass(cb){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-lock" aria-hidden="true"></i> '+T.cpTitle));body.appendChild(el('p','ob-h',T.cpLead));
      var p1=I.passField(T0.vPass,'text'),p2=I.passField(T0.vPass2,'eye');var row=el('div','ob-row');row.appendChild(p1.box);row.appendChild(p2.box);body.appendChild(row);body.appendChild(el('p','ob-h ob-pwh',T.passHint));
      body.appendChild(el('div','ob-lbl',T.qTitle));var qs=questions(body);
      var err=el('div','ob-note warn','');err.hidden=true;body.appendChild(err);
      var ft=el('div','ob-ft');ft.style.justifyContent='flex-end';var go=el('button','ob-b pri',T.cpTitle);go.type='button';
      go.onclick=function(){var a=p1.value,b=p2.value,ans=answersOf(qs);if(!validPass(a))return fail(err,null,T0.vShort);if(a!==b)return fail(err,null,T0.vMismatch);if(!ans.every(Boolean))return fail(err,null,T.ansBad);go.disabled=true;
        var salt=crypto.getRandomValues(new Uint8Array(16));
        I.deriveKey(a,salt).then(function(k){state.key=k;state.vault.salt=I.b64(salt);return I.vaultWrite();}).then(function(){return sealPass(a,ans);})
          .then(function(rec){ls('ror-recover',rec);var acc=account();if(acc&&acc.registered)return I.api('/account/recovery',{id:acc.id,token:acc.token,rec:rec},'PUT').catch(function(){});})
          .then(function(){toast(T.cpDone);close();cb&&cb();}).catch(function(){fail(err,go,T0.vNoCrypto);});};
      ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });
  }

  /* retry a registration that failed offline */
  var acc0=account();if(acc0&&acc0.id&&!acc0.registered&&ls('ror-recover')){setTimeout(function(){registerNow(acc0.id,ls('ror-recover'),acc0.token).catch(function(){});},3000);}

  window.RORAccount={setup:setup,unlock:unlock,changePass:changePass,recoverPass:recoverPass,ensureAccount:ensureAccount,id:id,account:account,sealPass:sealPass,unsealPass:unsealPass};
})();
