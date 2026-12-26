/* ROR Labs — 내 장소·이동 알림 (places & alerts).
   Phone: learns "frequent places" on the device — while the app is open it samples the district (never coordinates)
   every 10 minutes, and after enough weekday-daytime / night-and-weekend samples proposes work / home for one-tap
   confirmation. PC: reads the phone's places through a 6-digit pairing code (server keeps district names only under a
   random sync id); without a phone it falls back to manual selection. No trip entry: travel is checked from the live location.
   Push alerts: the browser subscribes with the server's VAPID key; the server keeps only the push endpoint,
   district names and opted-in topics. Coordinates never leave the device. */
(function(){
  'use strict';
  if(!window.RORLabs||!window.RORLabs._){return;}
  var I=window.RORLabs._, state=I.state, el=I.el, open=I.open, close=I.close, toast=I.toast, ls=I.ls, E=window.ROREngine;
  var KO=/^ko/i.test(document.documentElement.lang||'')||/[가-힣]/.test((document.querySelector('.hero h1')||{}).textContent||'');
  var API=(window.ROR_API_BASE||'')+'/api';
  var IS_MOBILE=/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(window.matchMedia&&matchMedia('(pointer:coarse)').matches&&innerWidth<900);
  var T=KO?{
    nav:'내 장소·알림', title:'내 장소와 이동 알림',
    leadM:'기기가 자주 있는 동네를 익혀 집과 직장을 알아서 채워요. 위치와 동네 이름은 이 기기에서만 다뤄요.',
    leadP:'휴대폰에서 익힌 집·직장을 먼저 가져오고, 없으면 직접 골라요.',
    home:'집', work:'직장', sido:'시·도', sgg:'시·군·구', none:'아직 안 정함',
    learnTitle:'자주 있는 곳 학습', learnOff:'앱을 열어 둔 동안 10분마다 동네를 기록해요. 좌표가 아니라 동네 이름만 남고, 서버로는 가지 않아요.',
    learnStart:'학습 시작', learnStop:'학습 끄기', learnOn:function(n,d){return '학습 중 · 기록 '+n+'개 · '+d+'일치';}, learnNeed:'위치 권한이 있어야 학습할 수 있어요.',
    suggest:function(sh){return '제안 · 기록의 '+Math.round(sh*100)+'%';}, useIt:'이걸로', hereAs:'지금 여기를', asHome:'집으로', asWork:'직장으로', confirmed:'확정',
    learning:function(n,need){return '아직 기록이 적어요 ('+n+'/'+need+'). 며칠 더 앱을 열면 채워져요.';}, manualOpen:'직접 고르기', manualClose:'직접 고르기 닫기',
    pairTitle:'PC와 연결', pairLead:'PC에서 이 코드를 넣으면 집·직장이 넘어가요. 동네 이름만 서버를 거치고 10분 뒤 코드는 사라져요.', pairBtn:'장소 연결 코드 만들기', pairCode:'장소 연결 코드', pairExp:'10분 안에 PC에 입력하세요', pairLinked:'PC와 연결됨 · 바꾸면 자동으로 넘어가요',
    fetchTitle:'휴대폰 자료 가져오기', fetchLead:'휴대폰 앱의 「PC와 연결」에서 만든 6자리 코드를 넣으세요.', fetchBtn:'가져오기', fetchBad:'코드가 맞지 않거나 시간이 지났어요.', fetchOk:'휴대폰 자료를 가져왔어요',
    fromPhone:function(when,src){return '휴대폰에서 가져옴 · '+when+(src==='learned'?' · 자동 학습':'');}, fromPhoneNone:'휴대폰에 아직 자료가 없어요. 아래에서 직접 고르세요.', editHere:'여기서 직접 고치기', unlink:'휴대폰 연결 끊기',
    cmpTitle:'집과 비교하면', same:'집과 같은 유형의 지역이라 위험 지수 차이가 없어요.', worse:'위험이 올라가요', better:'위험이 내려가요', total:'위험 지수',
    hereBtn:'지금 위치로 확인', hereBusy:'위치 확인 중…', here:'지금 여기', hereDenied:'위치 권한이 없어요. 동네를 직접 골라 주세요.', hereFail:'동네 이름을 찾지 못했어요. 직접 골라 주세요.',
    hereNote:'위치는 기기에서 읽고, 동네 이름을 알아내려고 좌표만 지도 서비스(OpenStreetMap)에 보내요. 우리 서버로는 가지 않아요.',
    srcNote:function(y){return '시·군·구 통계 기준 · 행정안전부 지역안전지수 '+y.grades+'년, 교통사고 '+y.traffic+'년, 화재 '+y.fire+'년 (통계청 KOSIS)';}, srcType:'이 동네는 통계표에 없어 지역 유형(도시·군 등)으로만 비교해요.',
    noS1:'1단계 답변이 없어 기준 인물(40세)로 비교해요. 질문 8개에 답하면 내 기준으로 바뀌어요.',
    alTitle:'알림', alLead:'앱을 열지 않아도 알림을 받으려면 켜 두세요. 서버에는 알림 주소와 동네 이름(시·군·구)만 저장돼요. 이름·좌표·입력값은 안 가요.',
    alOn:'위험 알림 켜기', alOff:'알림 끄기', alOnNow:'알림이 켜졌어요', alOffNow:'알림을 껐어요', alTest:'테스트 알림 보내기', alTestSent:'보냈어요. 잠시 뒤 알림이 와요.',
    alRisk:'내 장소에 기상 경보가 나면 알림 (하루 최대 2번)', alNews:'참여·혜택 소식도 받기 (선택)', alWeek:'이번 주 요약 받기 (월요일 아침)', visTitle:'사고 다발 지점 방문 기록', visNote:'위치는 이 기기에서만 다루고, 지난 지점 이름과 시각만 기기에 남아요. 앱을 열어 둔 동안만 기록돼요.', visSrc:'자료 출처', alNA:'이 브라우저는 알림을 지원하지 않아요.', alIOS:'아이폰은 공유 → 홈 화면에 추가한 뒤 앱에서 켜야 알림이 와요.',
    alDenied:'알림이 차단돼 있어요. 브라우저 설정에서 허용해 주세요.', alErr:'서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    alStatusOn:'켜짐', alStatusOff:'꺼짐', save:'저장', saved:'저장했어요', localAlert:function(n){return '지금 있는 곳은 집보다 위험 지수가 '+n+' 높아요.';}
  }:{
    nav:'Places & alerts', title:'My places and travel alerts',
    leadM:'This device learns the districts you’re in most and fills in home and work for you. Your location and district names stay on this device.',
    leadP:'Home and work come from your phone first. If there’s no phone data, pick them manually.',
    home:'Home', work:'Work', sido:'Region', sgg:'District', none:'not set',
    learnTitle:'Learn my frequent places', learnOff:'While the app is open, it records your district every 10 minutes. Only district names are saved, never coordinates, and nothing goes to the server.',
    learnStart:'Start learning', learnStop:'Stop', learnOn:function(n,d){return 'Learning · '+n+' records · '+d+' day(s)';}, learnNeed:'Allow location access to start learning.',
    suggest:function(sh){return 'Suggested · '+Math.round(sh*100)+'% of records';}, useIt:'Use it', hereAs:'Set this place as', asHome:'home', asWork:'work', confirmed:'set',
    learning:function(n,need){return 'Not enough records yet ('+n+'/'+need+'). Keep opening the app for a few more days.';}, manualOpen:'Pick manually', manualClose:'Hide manual picker',
    pairTitle:'Link a computer', pairLead:'Enter this code on your computer to bring over home and work. Only district names pass through the server, and the code expires in 10 minutes.', pairBtn:'Create a place link code', pairCode:'Place link code', pairExp:'Enter it on your computer within 10 minutes', pairLinked:'Linked to a computer · changes sync automatically',
    fetchTitle:'Get places from my phone', fetchLead:'Enter the 6-digit code from “Link a computer” in the phone app.', fetchBtn:'Get places', fetchBad:'That code is wrong or expired.', fetchOk:'Imported from your phone',
    fromPhone:function(when,src){return 'From your phone · '+when+(src==='learned'?' · learned automatically':'');}, fromPhoneNone:'No phone data yet. Pick your places below.', editHere:'Edit here instead', unlink:'Unlink phone',
    cmpTitle:'Compared with home', same:'Same type of area as home, so the score doesn’t change.', worse:'risk goes up', better:'risk goes down', total:'Risk index',
    hereBtn:'Check my location now', hereBusy:'Locating…', here:'Where you are now', hereDenied:'Location access is off. Pick your district manually.', hereFail:'Couldn’t identify this district. Pick it manually.',
    hereNote:'Your location is read on your device. Only the coordinates go to a map service (OpenStreetMap) to look up the district name. Nothing goes to our server.',
    srcNote:function(y){return 'Korean district statistics · MOIS Regional Safety Index '+y.grades+', traffic accidents '+y.traffic+', fires '+y.fire+' (KOSIS)';}, srcType:'This district isn’t in the statistics table, so only the area type is compared.',
    noS1:'No stage-1 answers yet, so this uses a reference person (age 40). Answer the 8 questions to personalize it.',
    alTitle:'Alerts', alLead:'Turn this on to get alerts without opening the app. The server stores your push address, your area (district names, or the U.S. county found from your ZIP code), your anonymous ID, the alerts you chose and their language. No name, ZIP code, coordinates, or answers.',
    alOn:'Turn on risk alerts', alOff:'Turn off alerts', alOnNow:'Alerts are on', alOffNow:'Alerts are off', alTest:'Send a test alert', alTestSent:'Sent. It should arrive shortly.',
    alRisk:'Air-quality alerts for my places (up to 2 a day)', alNews:'Also send news on ways to participate and offers (optional)', alWeek:'Weekly summary (Monday morning)', visTitle:'Log crash hotspots I pass', visNote:'Your location is handled only on this device; only the hotspot name and time are kept here. Recorded only while the app is open.', visSrc:'Data sources', alNA:'This browser doesn’t support notifications.', alIOS:'On iPhone, add to Home Screen first (Share → Add to Home Screen), then turn alerts on from the app.',
    alDenied:'Notifications are blocked. Allow them in your browser settings.', alErr:'Couldn’t reach the server. Try again later.',
    alStatusOn:'on', alStatusOff:'off', save:'Save', saved:'Saved', localAlert:function(n){return 'Where you are now, your risk index is '+n+' higher than at home.';},
    usLead:'Home is the county found from the ZIP code in your 8 answers. Add a work ZIP code to compare the two and to get alerts for both. The work ZIP code is looked up on this device and is not saved: only its county is.',
    zip:'ZIP code', zipPh:'e.g., 98101', zipSet:'Set', zipClear:'Remove', zipBad:'We couldn’t find that ZIP code.', dataErr:'Couldn’t load the county table. Try again later.',
    fromAnswers:'From the ZIP code in your 8 answers. To change it, answer them again.', needS1:'Answer the 8 questions first: your home county comes from the ZIP code you give there.',
    sameUS:'The index is the same in both counties.', srcUS:'County figures from FEMA, the Bureau of Labor Statistics, CDC, EPA and the FBI, each compared with the U.S. average.',
    hereNoteUS:'Your location is read on this device. Only the coordinates go to a map service (OpenStreetMap) to find the ZIP code; the county is then looked up on this device. Nothing goes to our server.',
    hereDeniedUS:'Location access is off. Enter a ZIP code instead.', hereFailUS:'Couldn’t find a U.S. ZIP code for this location.'
  };
  var US=!KO;if(US)T.same=T.sameUS;
  var css='.pl-grid{display:grid;gap:10px;margin-top:10px}.pl-row{border:1px solid var(--line,#E4E4EA);border-radius:14px;padding:12px 14px}.pl-row .h{display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:14px;margin-bottom:8px;gap:8px}.pl-row .h small{color:var(--muted,#5C5C66);font-weight:600;text-align:right}'+
  '.pl-cmp{display:grid;gap:6px;margin-top:10px}.pl-cmp div{display:flex;justify-content:space-between;background:var(--surface-2,#F6F6F6);border-radius:12px;padding:10px 12px;font-size:14px}.pl-cmp b{font-variant-numeric:tabular-nums}.pl-cmp .dn{color:var(--bad,#C63B3B)}.pl-cmp .up{color:var(--good,#1C8E5A)}'+
  '.pl-here{border:1.5px solid var(--navy,#3F39FC);border-radius:16px;padding:14px;margin-top:12px;background:var(--navy-soft,#DAE0FE)}.pl-here .t,.pl-card .t{font-size:12px;font-weight:700;color:var(--navy,#3F39FC);letter-spacing:.06em;text-transform:uppercase}.pl-here .n{font-size:20px;font-weight:800;margin:4px 0 6px}'+
  '.pl-card{border:1px solid var(--line,#E4E4EA);border-radius:16px;padding:14px;margin-top:12px}.pl-card .st{font-size:13px;color:var(--muted,#5C5C66);margin:6px 0 8px}.pl-sug{display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--surface-2,#F6F6F6);border-radius:12px;padding:8px 10px;font-size:13px;margin-top:6px}.pl-sug b{font-size:14px}.pl-sug small{display:block;color:var(--muted,#5C5C66)}'+
  '.pl-btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.pl-code{font-size:34px;font-weight:800;letter-spacing:.18em;text-align:center;margin:8px 0 2px;font-variant-numeric:tabular-nums}.pl-codein{border:1.5px solid var(--line,#E4E4EA);border-radius:14px;padding:12px 14px;font:inherit;font-size:22px;letter-spacing:.14em;text-align:center;width:100%;background:var(--surface,#fff);color:var(--ink,#141414)}'+
  '.pl-al{display:grid;gap:8px;margin-top:10px}.pl-al label{display:flex;gap:8px;align-items:center;font-size:14px}.pl-al input{width:18px;height:18px}.pl-st{font-size:13px;color:var(--muted,#5C5C66)}.pl-st b.on{color:var(--good,#1C8E5A)}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

  /* ------------------------------------------------------------------ store (vault, or plain storage when the user skipped the lock) */
  function getPlaces(){var p=state.places||(!state.vault?ls('ror-places'):null)||{};if(!p.samples)p.samples=[];return p;}
  function setPlaces(p,quiet){state.places=p;if(state.key){I.persist();}else{ls('ror-places',p);}if(!quiet&&pushOn())syncSub().catch(function(){});}
  /* U.S.: the county found from the ZIP code on this device is the home place for alerts (county code + state only, never the ZIP code) */
  function usHome(){var u=state.s1&&state.s1.us;return u&&/^[0-9]{5}$/.test(u.fips||'')?{role:'home',us:u.fips,st:u.st||null}:null;}
  /* places sent for alerts are U.S. counties only: staywith.tech takes no Korean address (2026-12-08) */
  function placeList(p){var out=[];['home','work'].forEach(function(r){if(p[r]&&p[r].us)out.push({role:r,us:p[r].us,st:p[r].st||null});});var uh=usHome();if(uh){out=out.filter(function(x){return x.role!=='home';});out.unshift(uh);}return out;}
  function label(v){return v&&v.us?(v.name?v.name+', '+v.st:(v.st||v.us)):T.none;}
  function api(path,body,method){return fetch(API+path,{method:method||'POST',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,credentials:'omit'}).then(function(r){if(!r.ok)throw new Error('http '+r.status);return r.json();});}

  /* ------------------------------------------------------------------ compare: same person, another county (usCompare) */
  function cmpBlock(c){
    var box=el('div','pl-cmp');
    if(!c||(!c.total&&!c.rows.length)){box.appendChild(el('div','','<span>'+T.same+'</span>'));return box;}
    c.rows.forEach(function(r){box.appendChild(el('div','','<span>'+(I.T.mods[r.k]||r.k)+'</span><b class="'+(r.d>0?'dn':'up')+'">'+(r.d>0?'+':'')+r.d+'</b>'));});
    box.appendChild(el('div','','<span><strong>'+T.total+'</strong> · '+(c.total>0?T.worse:T.better)+'</span><b class="'+(c.total>0?'dn':'up')+'">'+(c.total>0?'+':'')+c.total+'</b>'));
    var yrs=E.regionYears&&E.regionYears();var note=el('p','ob-h pl-src',c.note?c.note:c.level==='type'||!yrs?T.srcType:T.srcNote(yrs));note.style.margin='6px 0 0';note.style.fontSize='12px';box.appendChild(note);
    return box;
  }

  /* ------------------------------------------------------------------ device location (usLocate turns it into a county) */
  function getPos(){return new Promise(function(res,rej){if(!navigator.geolocation)return rej('na');navigator.geolocation.getCurrentPosition(function(p){res(p.coords);},function(){rej('denied');},{timeout:12000,maximumAge:60000});});}

  /* ------------------------------------------------------------------ push subscription */
  var NP=window.RORNative&&window.RORNative.push; /* native app: push goes through the bridge, same server routes */
  var PUSH_OK=!!NP||(('serviceWorker' in navigator)&&('PushManager' in window)&&('Notification' in window));
  var IOS=/iP(hone|ad|od)/.test(navigator.userAgent)&&!window.MSStream;
  var STANDALONE=!!window.RORNative||(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;
  function pushOn(){var p=ls('ror-push');return !!(p&&p.endpoint);}
  function u8(b64){var s=(b64+'='.repeat((4-b64.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/');var raw=atob(s);var out=new Uint8Array(raw.length);for(var i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out;}
  function syncSub(topics){
    var p=ls('ror-push')||{};topics=topics||p.topics||{risk:true,news:false,week:false};
    if(NP)return NP.sync({token:state.token||null,places:placeList(getPlaces()),topics:topics,lang:KO?'ko':'en'}).then(function(ep){ls('ror-push',{endpoint:ep,topics:topics,at:Date.now()});return true;});
    return navigator.serviceWorker.ready.then(function(reg){return reg.pushManager.getSubscription();}).then(function(sub){
      if(!sub)return false;
      return api('/push/subscribe',{sub:sub.toJSON(),token:state.token||null,places:placeList(getPlaces()),topics:topics,lang:KO?'ko':'en'}).then(function(){ls('ror-push',{endpoint:sub.endpoint,topics:topics,at:Date.now()});return true;});
    });
  }
  function enablePush(topics){
    if(NP)return NP.enable().then(function(){return syncSub(topics);});
    return Notification.requestPermission().then(function(perm){if(perm!=='granted')throw 'denied';return api('/push/key',null,'GET');})
      .then(function(k){return navigator.serviceWorker.ready.then(function(reg){return reg.pushManager.getSubscription().then(function(s){return s||reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(k.key)});});});})
      .then(function(){return syncSub(topics);});
  }
  function disablePush(){
    if(NP){var pr=ls('ror-push');if(pr&&pr.endpoint)api('/push/unsubscribe',{endpoint:pr.endpoint}).catch(function(){});ls('ror-push',null);return NP.disable();}
    return navigator.serviceWorker.ready.then(function(reg){return reg.pushManager.getSubscription();}).then(function(sub){if(sub){api('/push/unsubscribe',{endpoint:sub.endpoint}).catch(function(){});return sub.unsubscribe();}}).then(function(){ls('ror-push',null);});
  }

  /* ------------------------------------------------------------------ screen pieces */
  function alertsBlock(body){
    /* alerts */
    body.appendChild(el('div','ob-lbl','<i class="ph ph-bell" aria-hidden="true"></i> '+T.alTitle));body.appendChild(el('p','ob-h',T.alLead));
    var al=el('div','pl-al');var pushRec=ls('ror-push')||{};var topics={risk:true,news:!!(pushRec.topics&&pushRec.topics.news),week:!!(pushRec.topics&&pushRec.topics.week)};
    var stt=el('div','pl-st','');function drawSt(){stt.innerHTML=(KO?'상태: ':'Status: ')+'<b class="'+(pushOn()?'on':'')+'">'+(pushOn()?T.alStatusOn:T.alStatusOff)+'</b>';}drawSt();
    if(!PUSH_OK){al.appendChild(el('div','ob-note warn',IOS&&!STANDALONE?T.alIOS:T.alNA));}
    else{
      var l1=el('label','');var c1=document.createElement('input');c1.type='checkbox';c1.checked=true;c1.disabled=true;l1.appendChild(c1);l1.appendChild(document.createTextNode(T.alRisk));al.appendChild(l1);
      var l2=el('label','');var c2=document.createElement('input');c2.type='checkbox';c2.checked=topics.news;c2.onchange=function(){topics.news=c2.checked;if(pushOn())syncSub(topics).catch(function(){});};l2.appendChild(c2);l2.appendChild(document.createTextNode(T.alNews));al.appendChild(l2);
      var l3=el('label','');var c3=document.createElement('input');c3.type='checkbox';c3.checked=topics.week;c3.onchange=function(){topics.week=c3.checked;if(pushOn())syncSub(topics).catch(function(){});};l3.appendChild(c3);l3.appendChild(document.createTextNode(T.alWeek));al.appendChild(l3);
      if(IOS&&!STANDALONE)al.appendChild(el('div','ob-note',T.alIOS));
      al.appendChild(stt);
      var row=el('div','ob-ft');row.style.marginTop='6px';
      var on=el('button','ob-b pri',pushOn()?T.alOff:T.alOn);on.type='button';
      on.onclick=function(){on.disabled=true;(pushOn()?disablePush().then(function(){toast(T.alOffNow);}):enablePush(topics).then(function(ok){toast(ok?T.alOnNow:T.alErr);/* someone who agreed to business alerts before turning alerts on is linked now, not at the next visit */if(ok&&window.RORAccount&&window.RORAccount.syncPush)window.RORAccount.syncPush();})).catch(function(e){toast(e==='denied'||(Notification.permission==='denied')?T.alDenied:T.alErr);}).then(function(){on.disabled=false;on.textContent=pushOn()?T.alOff:T.alOn;tb.hidden=!pushOn();drawSt();});};
      var tb=el('button','ob-b gh',T.alTest);tb.type='button';tb.hidden=!pushOn();tb.onclick=function(){var pr=ls('ror-push');if(!pr)return;api('/push/test',{endpoint:pr.endpoint,lang:KO?'ko':'en'},'POST').then(function(){toast(T.alTestSent);}).catch(function(){toast(T.alErr);});};
      row.appendChild(tb);row.appendChild(on);al.appendChild(row);
    }
    body.appendChild(al);
    visitsSwitch(body);
  }
  /* crash-hotspot visit log: off by default; the points file and the readings stay on this device (ror-week.js) */
  function visitsSwitch(body){
    var RW=window.RORWeek;
    if(!RW||!RW.visitsAvailable||!RW.visitsAvailable())return;
    var vl=el('label','pl-vis');vl.style.cssText='display:flex;gap:8px;align-items:center;margin-top:12px;font-weight:700';
    var vc=document.createElement('input');vc.type='checkbox';vc.checked=RW.isVisitsOn();
    vc.onchange=function(){if(vc.checked){vc.disabled=true;Promise.resolve(window.RORWeek.visitsOn()).then(function(ok){vc.checked=!!ok;vc.disabled=false;});}else{window.RORWeek.visitsOff();}};
    document.addEventListener('ror:visits',function sync(){if(!vc.isConnected){document.removeEventListener('ror:visits',sync);return;}vc.checked=RW.isVisitsOn();});   /* the log stopped by itself (location permission revoked) */
    vl.appendChild(vc);vl.appendChild(document.createTextNode(T.visTitle));body.appendChild(vl);
    var note=el('p','ob-h','');note.appendChild(document.createTextNode(T.visNote+' '));
    var src=document.createElement('a');src.href='/privacy.html#data-sources';src.target='_blank';src.rel='noopener';src.textContent=T.visSrc;note.appendChild(src);
    body.appendChild(note);
  }
  /* ------------------------------------------------------------------ U.S. screen: places are counties found from ZIP codes.
     Home is the county of the ZIP code given in the 8 questions; work is a second ZIP code typed here. The ZIP code is looked up
     in the table already on this device (ror-onboard.js usData) and is not kept: a place is {us: county code, st, name}.
     No district learning and no phone link here (both are built on Korean district names); no building check. */
  var LOCATE_MS=10000;
  function usPlaceOf(row){return {us:row.fips,st:row.st||null,name:row.name||null};}
  function usCompare(D,home,there){
    if(!state.s1||!home||!there||!home.us||!there.us)return null;
    var ha=I.usRowFips(D,home.us),hb=I.usRowFips(D,there.us);if(!ha||!hb)return null;
    var at=function(row){var s=JSON.parse(JSON.stringify(state.s1));s.us=row;delete s.regionCat;return E.stage1(s);};
    var a=at(ha),b=at(hb),rows=[];
    Object.keys(a.mi).forEach(function(k){var d=Math.round((b.mi[k]-a.mi[k])*10)/10;if(d)rows.push({k:k,d:d});});
    return {total:Math.round((b.idx-a.idx)*10)/10,rows:rows,note:T.srcUS};
  }
  /* coordinates → ZIP code (OpenStreetMap, as the note on the screen says) → county, looked up on this device */
  function usLocate(D){
    return getPos().then(function(c){
      var ac=window.AbortController?new AbortController():null,tm=setTimeout(function(){if(ac)ac.abort();},LOCATE_MS);
      return fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=en&lat='+c.latitude.toFixed(4)+'&lon='+c.longitude.toFixed(4),{headers:{'Accept':'application/json'},signal:ac?ac.signal:undefined})
        .then(function(r){clearTimeout(tm);if(!r.ok)throw 'nomatch';return r.json();},function(){clearTimeout(tm);throw 'nomatch';});
    }).then(function(j){
      var a=j&&j.address||{},zip=String(a.postcode||'').slice(0,5);
      /* the map names a territory either as part of the U.S. or by its own country code */
      if(['us','pr','gu','vi','as','mp'].indexOf(a.country_code)<0||!/^[0-9]{5}$/.test(zip))throw 'nomatch';
      var row=I.usRow(D,zip);if(!row)throw 'nomatch';
      return usPlaceOf(row);
    });
  }
  function usZipRow(p,onChange){
    var row=el('div','pl-row'),head=el('div','h','<span>'+T.work+'</span><small></small>');row.appendChild(head);
    var line=el('div','pl-btns'),inp=document.createElement('input');
    inp.className='ob-num';inp.type='text';inp.inputMode='numeric';inp.maxLength=5;inp.placeholder=T.zipPh;inp.setAttribute('aria-label',T.work+' '+T.zip);inp.style.maxWidth='140px';
    var set=el('button','ob-b nv sm',T.zipSet);set.type='button';var rm=el('button','ob-b gh sm',T.zipClear);rm.type='button';
    function draw(){head.querySelector('small').textContent=label(p.work);rm.hidden=!(p.work&&p.work.us);}
    function apply(){
      var zip=inp.value.replace(/\D/g,'');if(zip.length!==5){toast(T.zipBad);return;}
      set.disabled=true;rm.disabled=true;
      I.usData().then(function(D){var r=I.usRow(D,zip);if(!r){toast(T.zipBad);return;}p.work=usPlaceOf(r);inp.value='';draw();onChange();})
        .catch(function(){toast(T.dataErr);}).then(function(){set.disabled=false;rm.disabled=false;});
    }
    set.onclick=apply;inp.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();apply();}};
    rm.onclick=function(){delete p.work;draw();onChange();};
    line.appendChild(inp);line.appendChild(set);line.appendChild(rm);row.appendChild(line);draw();
    return row;
  }
  function openPlacesUs(){
    open(function(m){
      var p=JSON.parse(JSON.stringify(getPlaces())),body=el('div','ob-body'),mine=state.s1&&state.s1.us;
      /* home always follows the answers; places saved as Korean districts mean nothing here */
      if(mine&&/^[0-9]{5}$/.test(mine.fips||''))p.home=usPlaceOf(mine);else delete p.home;
      if(p.work&&!p.work.us)delete p.work;
      body.appendChild(el('div','ob-eb','<i class="ph ph-map-pin" aria-hidden="true"></i> '+T.nav));body.appendChild(el('h3','ob-q',T.title));body.appendChild(el('p','ob-h',T.usLead));
      if(!p.home)body.appendChild(el('div','ob-note warn',T.needS1));
      var grid=el('div','pl-grid'),cmpWrap=el('div','');
      var homeRow=el('div','pl-row');homeRow.appendChild(el('div','h','<span>'+T.home+'</span><small></small>'));homeRow.querySelector('small').textContent=label(p.home);
      if(p.home)homeRow.appendChild(el('p','ob-h',T.fromAnswers)).style.margin='6px 0 0';
      function redraw(){
        cmpWrap.innerHTML='';if(!p.home||!p.work||!p.work.us)return;
        var want=p.work.us;
        I.usData().then(function(D){
          if(!p.work||p.work.us!==want)return;                           /* changed again while the table was loading */
          var c=usCompare(D,p.home,p.work);if(!c)return;
          cmpWrap.innerHTML='';cmpWrap.appendChild(el('div','ob-lbl',T.cmpTitle+' · '+T.work+' '+I.esc(label(p.work))));cmpWrap.appendChild(cmpBlock(c));
        }).catch(function(){if(!p.work||p.work.us!==want)return;cmpWrap.innerHTML='';cmpWrap.appendChild(el('div','ob-note warn',T.dataErr));});
      }
      grid.appendChild(homeRow);grid.appendChild(usZipRow(p,redraw));body.appendChild(grid);body.appendChild(cmpWrap);redraw();
      /* here & now */
      var here=el('div','pl-here');here.appendChild(el('div','t',T.here));var hn=el('div','n','—');here.appendChild(hn);var hc=el('div','');here.appendChild(hc);
      var hb=el('button','ob-b nv sm',T.hereBtn);hb.type='button';hb.style.marginTop='8px';
      hb.onclick=function(){
        hb.disabled=true;hb.textContent=T.hereBusy;
        I.usData().then(function(D){return usLocate(D).then(function(d){hn.textContent=label(d);hc.innerHTML='';var c=usCompare(D,p.home,d);if(c)hc.appendChild(cmpBlock(c));});})
          .catch(function(e){hn.textContent='—';hc.innerHTML='';hc.appendChild(el('div','ob-note warn',e==='denied'||e==='na'?T.hereDeniedUS:e==='nomatch'?T.hereFailUS:T.dataErr));})
          .then(function(){hb.disabled=false;hb.textContent=T.hereBtn;});
      };
      here.appendChild(hb);here.appendChild(el('p','ob-h',T.hereNoteUS)).style.margin='8px 0 0';body.appendChild(here);
      alertsBlock(body);
      var ft=el('div','ob-ft');ft.style.justifyContent='flex-end';var sv=el('button','ob-b pri',T.save);sv.type='button';sv.onclick=function(){setPlaces(p);toast(T.saved);close();};ft.appendChild(sv);body.appendChild(ft);
      m.appendChild(body);
    });
  }

  /* ------------------------------------------------------------------ screen */
  function openPlaces(){
    if(state.locked){window.RORLabs.openUnlock(openPlaces);return;}
    openPlacesUs();
  }

  /* nav entry */
  function addNav(){var nav=document.querySelector('.nav .wrap');if(!nav||nav.querySelector('.ob-placebtn'))return;var b=el('button','ob-placebtn','<i class="ph ph-map-pin" aria-hidden="true"></i><span class="lbl"> '+T.nav+'</span>');b.type='button';b.setAttribute('aria-label',T.nav);b.style.cssText='border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:var(--radius-btn,10px);padding:8px 12px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap';b.onclick=openPlaces;var ref=nav.querySelector('.ob-lockbtn,.ob-listbtn,.theme,.lang');nav.insertBefore(b,ref||null);}
  addNav();
  if(PUSH_OK&&pushOn()&&!state.locked){setTimeout(function(){syncSub().catch(function(){});},4000);}
  /* setTopic: used by the weekly summary to switch the Monday push on; the other topics stay as they are */
  function setTopic(name,on){if(state.locked||!pushOn())return Promise.resolve(false);var t=Object.assign({risk:true,news:false,week:false},(ls('ror-push')||{}).topics||{});t[name]=!!on;return syncSub(t);}
  window.RORPlaces={setTopic:setTopic,open:openPlaces,isMobile:IS_MOBILE};
})();
