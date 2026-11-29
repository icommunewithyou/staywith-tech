/* ROR Labs — "내 파일 보관함" (My file vault).
   The user downloads their own records from each institution and drops them here. Files are parsed on the device,
   encrypted with the vault key, and kept in the browser's private storage (OPFS) by default, plus an optional
   user-chosen folder on desktop Chrome/Edge (File System Access API). Nothing here leaves the device. */
(function(){
  'use strict';
  if(!window.RORLabs||!window.RORLabs._){return;}
  var I=window.RORLabs._, state=I.state, el=I.el, open=I.open, close=I.close, toast=I.toast, ls=I.ls;
  var KO=/^ko/i.test(document.documentElement.lang||'')||/[가-힣]/.test((document.querySelector('.hero h1')||{}).textContent||'');
  var CRYPTO=!!(window.crypto&&crypto.subtle);
  var HAS_OPFS=!!(navigator.storage&&navigator.storage.getDirectory);
  var HAS_FSA=typeof window.showDirectoryPicker==='function';

  /* ------------------------------------------------------------------ source catalogue */
  /* feeds: which stage-2 fields a source can fill. types: file kinds the parser understands. */
  var CAT = KO ? {
    groups:[['public','공공기관'],['finance','금융기관'],['private','사설·앱']],
    sources:[
      {id:'hometax_income',g:'public',name:'국세청 홈택스',doc:'소득금액증명 · 근로소득 원천징수영수증',how:'홈택스 → 민원증명 → 소득금액증명 발급 (PDF 저장)',types:['pdf'],feeds:['annualIncome','jobType']},
      {id:'hometax_biz',g:'public',name:'국세청 홈택스 (사업자)',doc:'부가가치세 과세표준증명 · 사업자등록증명',how:'홈택스 → 민원증명 → 과세표준증명 (PDF)',types:['pdf'],feeds:['annualIncome']},
      {id:'nhis_visits',g:'public',name:'국민건강보험공단',doc:'진료받은 내역',how:'건강보험 앱/홈페이지 → 진료받은 내역 → 엑셀·PDF 저장',types:['xlsx','csv','pdf'],feeds:['visits']},
      {id:'nhis_check',g:'public',name:'국민건강보험공단',doc:'건강검진 결과 통보서',how:'건강iN → 검진결과 조회 → PDF 저장',types:['pdf'],feeds:['chronic']},
      {id:'nhis_qual',g:'public',name:'국민건강보험공단',doc:'자격득실확인서 · 보험료 납부확인서',how:'건강보험 앱 → 자격득실확인서 발급 (PDF)',types:['pdf'],feeds:['jobType','tenure']},
      {id:'myhealth',g:'public',name:'보건복지부 나의건강기록',doc:'진료·투약·검진 기록 내보내기',how:'나의건강기록 앱 → 내 기록 내보내기 (PDF/JSON)',types:['pdf','json'],feeds:['visits','chronic']},
      {id:'nps',g:'public',name:'국민연금공단',doc:'가입내역 · 예상연금액',how:'내연금 앱/홈페이지 → 예상연금 조회 → PDF 저장',types:['pdf'],feeds:['pensionMonthly','tenure']},
      {id:'employment24',g:'public',name:'고용24 · 근로복지공단',doc:'고용보험 가입이력 · 피보험자격 확인서',how:'고용24 → 고용보험 → 가입이력 조회 (PDF)',types:['pdf'],feeds:['employmentInsured','tenure']},
      {id:'gov24_property',g:'public',name:'정부24 · 인터넷등기소',doc:'건축물대장 · 부동산 등기사항증명서',how:'정부24 건축물대장 열람 또는 인터넷등기소 등기부 발급 (PDF)',types:['pdf'],feeds:['propertyOwned']},
      {id:'car365',g:'public',name:'국토교통부 자동차365',doc:'자동차 등록원부',how:'자동차365 → 내 차 정보 → 등록원부 (PDF)',types:['pdf'],feeds:[]},
      {id:'police_accident',g:'public',name:'경찰청 · 도로교통공단',doc:'교통사고사실확인원 · 운전경력증명서',how:'경찰민원포털 → 교통사고사실확인원 / 안전운전 통합민원 → 운전경력증명서 (PDF)',types:['pdf'],feeds:['accidents']},
      {id:'kcb_nice',g:'finance',name:'KCB · NICE',doc:'신용점수 조회 결과',how:'올크레딧/NICE지키미 → 신용점수 → PDF 저장 또는 화면 캡처',types:['pdf','png','jpg'],feeds:['credit']},
      {id:'credit4u',g:'finance',name:'한국신용정보원 크레딧포유',doc:'대출·보증·연체 통합조회',how:'크레딧포유 → 내 신용정보 조회 → PDF 저장',types:['pdf'],feeds:['loanBalance','credit']},
      {id:'accountinfo',g:'finance',name:'금융결제원 어카운트인포',doc:'내 계좌 한눈에 (전 금융권 계좌·잔액)',how:'어카운트인포 앱 → 계좌통합조회 → 엑셀 저장',types:['xlsx','csv','pdf'],feeds:['deposits']},
      {id:'bank',g:'finance',name:'은행 앱',doc:'거래내역 · 예금 잔액 · 대출 상환 내역',how:'은행 앱 → 거래내역 조회 → 엑셀·CSV 내보내기',types:['xlsx','csv','pdf'],feeds:['deposits','monthlyRepay','loanBalance']},
      {id:'broker',g:'finance',name:'증권 앱',doc:'잔고 · 평가금액',how:'증권 앱 → 잔고/평가 → 엑셀 내보내기',types:['xlsx','csv','pdf'],feeds:['invest','derivCoin']},
      {id:'card',g:'finance',name:'카드사 앱',doc:'월별 이용내역',how:'카드 앱 → 이용내역 → 엑셀 저장',types:['xlsx','csv','pdf'],feeds:[]},
      {id:'insurance',g:'finance',name:'신용정보원 내보험다보여',doc:'보험 가입내역 통합조회',how:'내보험다보여 → 가입내역 → PDF 저장',types:['pdf'],feeds:['healthIns','carIns']},
      {id:'pension_portal',g:'finance',name:'금융감독원 통합연금포털',doc:'국민·퇴직·개인연금 통합',how:'통합연금포털 → 내 연금 조회 → PDF 저장',types:['pdf'],feeds:['pensionMonthly']},
      {id:'carhistory',g:'finance',name:'보험개발원 카히스토리',doc:'자동차 사고이력',how:'카히스토리 → 사고이력 조회 → PDF 저장',types:['pdf'],feeds:['accidents']},
      {id:'crypto',g:'finance',name:'가상자산 거래소',doc:'보유자산 내역',how:'거래소 앱 → 자산 → CSV 내보내기',types:['csv','xlsx'],feeds:['derivCoin']},
      {id:'tmap',g:'private',name:'티맵 · 카카오내비',doc:'운전점수',how:'내비 앱 → 운전점수 화면 캡처',types:['png','jpg','pdf'],feeds:['drivingScore']},
      {id:'health_app',g:'private',name:'삼성헬스 · 애플 건강',doc:'걸음 수 · 활동 내보내기',how:'건강 앱 → 데이터 내보내기 (CSV)',types:['csv','xlsx','xml'],feeds:['steps']},
      {id:'screentime',g:'private',name:'스크린타임 · 디지털 웰빙',doc:'하루 평균 사용 시간',how:'설정 → 스크린타임/디지털 웰빙 화면 캡처',types:['png','jpg'],feeds:['screenHours']},
      {id:'telecom',g:'private',name:'통신사',doc:'요금 · 기기 정보',how:'통신사 앱 → 요금 명세서 (PDF)',types:['pdf'],feeds:[]},
      {id:'sns',g:'private',name:'SNS 데이터 내보내기',doc:'계정 데이터 (준비 중)',how:'각 SNS 설정 → 내 데이터 내려받기 (ZIP)',types:['zip'],feeds:[]}
    ],
    fields:{credit:'신용점수',annualIncome:'연소득 (만 원)',jobType:'직장 형태',tenure:'재직 기간 (년)',deposits:'예·적금 잔액 (만 원)',invest:'금융투자 평가액 (만 원)',derivCoin:'옵션·선물·코인 (만 원)',loanBalance:'대출 잔액 (만 원)',monthlyRepay:'월 상환액 (만 원)',visits:'최근 1년 진료 횟수',chronic:'만성질환 (0·1·2+)',healthIns:'실손·건강보험 (0/1)',carIns:'자동차·운전자보험 (0/1)',pensionMonthly:'예상 월 연금 (만 원)',employmentInsured:'고용보험 (0/1)',drivingScore:'운전점수',accidents:'사고 건수',steps:'하루 걸음 수',screenHours:'하루 사용 시간',propertyOwned:'거주 주택 소유 (0/1)'},
    t:{title:'내 파일 보관함',lead:'기관에서 인증서로 내려받은 내 파일을 여기에 넣으면 기기 안에서 읽어 점수에 씁니다. 파일과 값은 기기 밖으로 나가지 않고, 서버로는 점수만 가요.',
       cert:'인증서로 가져오기',certLead:'기관 페이지가 새 탭으로 열려요. 거기서 본인 인증서나 간편인증으로 로그인해 파일을 내려받으면, 이 기기 안에서만 읽어 점수에 씁니다.',certOpen:'새 탭에서 열기',certApp:'앱에서 받기',certOpened:'열었어요',certAfter:'내려받은 파일을 아래 「파일 직접 넣기」로 넣어 주세요. 폴더를 연결해 둔 데스크톱은 돌아오면 자동으로 확인해요.',certScan:'받은 파일 확인',
       prev:'이전 기록 이용하기',prevNone:'아직 저장된 기록이 없어요',prevNeed1:'먼저 1단계 질문 8개에 답해 주세요',prevApplied:function(n){return '기록 '+n+'개의 값을 반영했어요';},back:'보관함으로',
       storage:'보관 위치',opfs:'브라우저 전용 저장 공간',opfsOff:'이 브라우저는 전용 저장 공간이 없어 값만 저장돼요',persist:'영구 보관',persistOn:'켜짐',persistOff:'브라우저가 정리할 수 있음',
       folder:'내가 지정한 폴더',folderNone:'연결 안 됨',folderLink:'폴더 연결',folderRelink:'폴더 다시 연결',folderScan:'새 파일 스캔',folderNA:'이 브라우저에서는 폴더 연결이 안 돼요 (데스크톱 크롬·엣지 지원)',folderOk:'폴더에 연결했어요',
       add:'파일 직접 넣기',guide:'어디서 내려받나요?',empty:'아직 넣은 파일이 없어요.',reparse:'다시 읽기',del:'삭제',
       src:'출처',pick:'출처를 고르세요',detected:'파일에서 찾은 값이에요. 틀리면 고쳐 주세요.',none:'파일에서 값을 자동으로 찾지 못했어요. 직접 적어 주세요.',
       save:'보관함에 저장하고 값 반영',saved:'저장했어요',compute:'지금 찐위험 계산',lockNeeded:'파일을 암호화하려면 먼저 내 정보 잠금을 만들어야 해요.',
       reading:'읽는 중…',libFail:'파일 읽기 도구를 불러오지 못했어요. 값을 직접 적어 주세요.',scanNone:'새 파일이 없어요',scanFound:function(n){return '새 파일 '+n+'개를 찾았어요';},
       feedsLbl:'채우는 항목',typesLbl:'파일 형식',unsupported:'이 형식은 자동으로 읽지 못해요. 값을 직접 적어 주세요.'}
  } : {
    groups:[['public','Government agencies'],['finance','Financial'],['private','Apps & services']],
    sources:[
      {id:'tax_income',g:'public',name:'Tax agency',doc:'Income statement (W-2 or equivalent)',how:'Tax portal → income statement (PDF)',types:['pdf'],feeds:['annualIncome','jobType']},
      {id:'health_ins',g:'public',name:'Health insurance',doc:'Visits, checkups, prescriptions',how:'Insurance portal → claims history (CSV/PDF)',types:['csv','xlsx','pdf'],feeds:['visits','chronic']},
      {id:'pension',g:'public',name:'Pension agency',doc:'Contribution history, projected benefit',how:'Pension portal → statement (PDF)',types:['pdf'],feeds:['pensionMonthly','tenure']},
      {id:'employment',g:'public',name:'Unemployment insurance',doc:'Coverage history',how:'Labor portal → coverage record (PDF)',types:['pdf'],feeds:['employmentInsured','tenure']},
      {id:'property',g:'public',name:'Property records',doc:'Title / deed',how:'Records office → copy of title (PDF)',types:['pdf'],feeds:['propertyOwned']},
      {id:'driving',g:'public',name:'DMV / police',doc:'Driving record, accident report',how:'DMV / police portal → record (PDF)',types:['pdf'],feeds:['accidents']},
      {id:'bureau',g:'finance',name:'Credit bureau',doc:'Credit score report',how:'Bureau app → report (PDF or screenshot)',types:['pdf','png','jpg'],feeds:['credit','loanBalance']},
      {id:'bank',g:'finance',name:'Bank',doc:'Statements, balances, loan payments',how:'Bank app → export statement (CSV/XLSX)',types:['xlsx','csv','pdf'],feeds:['deposits','monthlyRepay','loanBalance']},
      {id:'broker',g:'finance',name:'Brokerage',doc:'Holdings and their value',how:'Brokerage app → export holdings (CSV)',types:['xlsx','csv','pdf'],feeds:['invest','derivCoin']},
      {id:'card',g:'finance',name:'Credit card',doc:'Monthly statement',how:'Card app → statement (CSV/PDF)',types:['xlsx','csv','pdf'],feeds:[]},
      {id:'insurance',g:'finance',name:'Insurance aggregator',doc:'Active policies',how:'Aggregator → policy list (PDF)',types:['pdf'],feeds:['healthIns','carIns']},
      {id:'carhistory',g:'finance',name:'Vehicle history',doc:'Accident / claims history',how:'Vehicle history service → report (PDF)',types:['pdf'],feeds:['accidents']},
      {id:'crypto',g:'finance',name:'Crypto exchange',doc:'Holdings',how:'Exchange → export (CSV)',types:['csv','xlsx'],feeds:['derivCoin']},
      {id:'nav',g:'private',name:'Navigation app',doc:'Driving score',how:'App → driving score screenshot',types:['png','jpg','pdf'],feeds:['drivingScore']},
      {id:'health_app',g:'private',name:'Samsung Health · Apple Health',doc:'Steps / activity export',how:'Health app → export data (CSV)',types:['csv','xlsx','xml'],feeds:['steps']},
      {id:'screentime',g:'private',name:'Screen Time · Digital Wellbeing',doc:'Daily average screen time',how:'Settings → screenshot',types:['png','jpg'],feeds:['screenHours']},
      {id:'telecom',g:'private',name:'Phone carrier',doc:'Bill and device info',how:'Carrier app → bill (PDF)',types:['pdf'],feeds:[]},
      {id:'sns',g:'private',name:'Social media export',doc:'Account data (coming soon)',how:'Settings → download your data (ZIP)',types:['zip'],feeds:[]}
    ],
    fields:{credit:'Credit score',annualIncome:'Annual income',jobType:'Employment type',tenure:'Years at current job',deposits:'Bank balances',invest:'Investments',derivCoin:'Options / futures / crypto',loanBalance:'Loan balance',monthlyRepay:'Monthly loan payment',visits:'Doctor visits, past year',chronic:'Chronic conditions (0·1·2+)',healthIns:'Health insurance (0/1)',carIns:'Auto insurance (0/1)',pensionMonthly:'Monthly retirement income',employmentInsured:'Unemployment insurance (0/1)',drivingScore:'Driving score',accidents:'Accidents',steps:'Daily steps',screenHours:'Daily screen hours',propertyOwned:'Own your home (0/1)'},
    t:{title:'My file vault',lead:'Drop in the records you downloaded from each provider with your own login. They’re read on your device and used for your score. Files and values never leave your device. Only the score reaches our server.',
       cert:'Get records with my login',certLead:'The provider’s page opens in a new tab. Sign in there with your own login and download the record. It’s only read on this device.',certOpen:'Open in new tab',certApp:'Use the app',certOpened:'Opened',certAfter:'Now add the downloaded file with “Add files manually.” On a desktop with a linked folder, it’s picked up automatically when you come back.',certScan:'Check for downloads',
       prev:'Use previous records',prevNone:'No saved records yet',prevNeed1:'Answer the 8 stage-1 questions first',prevApplied:function(n){return 'Applied values from '+n+' record(s)';},back:'Back to vault',
       storage:'Where it’s stored',opfs:'Browser private storage',opfsOff:'This browser has no private file storage, so only values are saved',persist:'Persistent',persistOn:'on',persistOff:'browser may clear it',
       folder:'Your chosen folder',folderNone:'not linked',folderLink:'Link a folder',folderRelink:'Relink folder',folderScan:'Scan for new files',folderNA:'Folder linking works on desktop Chrome/Edge only',folderOk:'Folder linked',
       add:'Add files manually',guide:'Where do I download these?',empty:'No files yet.',reparse:'Read again',del:'Delete',
       src:'Source',pick:'Choose a source',detected:'Values found in the file. Fix anything that’s wrong.',none:'No values found automatically. Enter them yourself.',
       save:'Save to vault and apply',saved:'Saved',compute:'Calculate real risk now',lockNeeded:'Create your data lock first so files can be encrypted.',
       reading:'Reading…',libFail:'Couldn’t load the file reader. Enter the values yourself.',scanNone:'No new files',scanFound:function(n){return n+' new file(s) found';},
       feedsLbl:'Fills',typesLbl:'File types',unsupported:'This file type can’t be read automatically. Enter the values yourself.'}
  };
  var T=CAT.t;

  /* ------------------------------------------------------------------ styles */
  var css='.fv-st{display:grid;gap:6px;font-size:13px;background:var(--surface-2,#F6F6F6);border-radius:12px;padding:10px 12px;margin-top:10px}.fv-st div{display:flex;justify-content:space-between;gap:10px;align-items:center}.fv-st b{font-weight:700}.fv-st .ok{color:var(--good,#1C8E5A)}.fv-st .warn{color:var(--warn,#D98A1C)}'+
  '.fv-list{display:grid;gap:8px;margin-top:12px}.fv-item{border:1px solid var(--line,#E4E4EA);border-radius:14px;padding:10px 12px;display:grid;grid-template-columns:1fr auto;gap:6px 10px;align-items:center}.fv-item b{font-size:14px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fv-item small{color:var(--muted,#5C5C66);font-size:12px}.fv-item .acts{display:flex;gap:6px}.fv-item .acts button{border:1px solid var(--line,#E4E4EA);background:transparent;color:var(--ink,#141414);border-radius:999px;padding:5px 10px;font:inherit;font-size:12px;cursor:pointer}'+
  '.fv-chips{display:flex;gap:4px;flex-wrap:wrap;grid-column:1/-1}.fv-chips span{font-size:11px;background:var(--navy-soft,#DAE0FE);color:var(--navy,#3F39FC);border-radius:999px;padding:2px 8px;font-weight:700}'+
  '.fv-guide h4{font-size:13px;margin:14px 0 6px;color:var(--navy,#3F39FC);letter-spacing:.04em;text-transform:uppercase}.fv-src{border:1px solid var(--line,#E4E4EA);border-radius:12px;padding:10px 12px;margin-top:6px;font-size:13px}.fv-src b{display:block;font-size:14px}.fv-src .how{color:var(--muted,#5C5C66);margin-top:2px}.fv-src .meta{margin-top:4px;font-size:12px;color:var(--muted,#5C5C66)}'+
  '.fv-cert{display:flex;align-items:center;justify-content:space-between;gap:10px}.fv-cert>div{min-width:0}.fv-cert .ob-b{flex:none}'+
  '.fv-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}@media(max-width:560px){.fv-fields{grid-template-columns:1fr}.fv-item{grid-template-columns:1fr}}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

  /* ------------------------------------------------------------------ crypto for files (same key as the vault) */
  function needKey(cb){
    if(!CRYPTO){cb();return;}
    if(state.key){cb();return;}
    if(state.locked){window.RORLabs.openUnlock(function(){openVault();});return;}
    toast(T.lockNeeded);window.RORLabs.openSetup(function(){openVault();},false);
  }
  function encBytes(u8){var iv=crypto.getRandomValues(new Uint8Array(12));return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},state.key,u8).then(function(ct){var out=new Uint8Array(12+ct.byteLength);out.set(iv,0);out.set(new Uint8Array(ct),12);return out;});}
  function decBytes(u8){return crypto.subtle.decrypt({name:'AES-GCM',iv:u8.slice(0,12)},state.key,u8.slice(12)).then(function(pt){return new Uint8Array(pt);});}

  /* ------------------------------------------------------------------ OPFS */
  var opfsDir=null;
  function opfs(){if(!HAS_OPFS)return Promise.resolve(null);if(opfsDir)return Promise.resolve(opfsDir);return navigator.storage.getDirectory().then(function(root){return root.getDirectoryHandle('ror',{create:true});}).then(function(d){opfsDir=d;return d;}).catch(function(){return null;});}
  function writeFile(dir,name,u8){return dir.getFileHandle(name,{create:true}).then(function(h){return h.createWritable();}).then(function(w){return w.write(u8).then(function(){return w.close();});});}
  function readFile(dir,name){return dir.getFileHandle(name).then(function(h){return h.getFile();}).then(function(f){return f.arrayBuffer();}).then(function(b){return new Uint8Array(b);});}
  function removeFile(dir,name){return dir.removeEntry(name).catch(function(){});}

  /* manifest: encrypted list of files + extracted values; cached decrypted in memory while unlocked */
  var manifest=null;
  function loadManifest(){
    if(manifest)return Promise.resolve(manifest);
    var raw=ls('ror-files');if(!raw){manifest=[];return Promise.resolve(manifest);}
    if(!CRYPTO||!state.key){manifest=[];return Promise.resolve(manifest);}
    return decBytes(I.unb64(raw)).then(function(pt){manifest=JSON.parse(new TextDecoder().decode(pt))||[];return manifest;}).catch(function(){manifest=[];return manifest;});
  }
  function saveManifest(){var data=new TextEncoder().encode(JSON.stringify(manifest||[]));if(!CRYPTO||!state.key){return Promise.resolve();}return encBytes(data).then(function(u8){ls('ror-files',I.b64(u8));return folderDir().then(function(d){if(d)return writeFile(d,'manifest.enc',u8);}).catch(function(){});});}

  /* ------------------------------------------------------------------ user folder (File System Access API) */
  function idb(){return new Promise(function(res,rej){var r=indexedDB.open('ror-fs',1);r.onupgradeneeded=function(){r.result.createObjectStore('h');};r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};});}
  function idbGet(k){return idb().then(function(db){return new Promise(function(res){var tx=db.transaction('h','readonly');var q=tx.objectStore('h').get(k);q.onsuccess=function(){res(q.result||null);};q.onerror=function(){res(null);};});}).catch(function(){return null;});}
  function idbSet(k,v){return idb().then(function(db){return new Promise(function(res){var tx=db.transaction('h','readwrite');tx.objectStore('h').put(v,k);tx.oncomplete=function(){res();};tx.onerror=function(){res();};});}).catch(function(){});}
  var folderHandle=null,folderState='none'; /* none | prompt | granted */
  function folderInit(){if(!HAS_FSA)return Promise.resolve();return idbGet('dir').then(function(h){if(!h)return;folderHandle=h;return h.queryPermission({mode:'readwrite'}).then(function(p){folderState=p==='granted'?'granted':'prompt';});});}
  function folderDir(){if(folderHandle&&folderState==='granted')return folderHandle.getDirectoryHandle('ROR-vault',{create:true});return Promise.resolve(null);}
  function folderLink(){return window.showDirectoryPicker({id:'ror-vault',mode:'readwrite'}).then(function(h){folderHandle=h;folderState='granted';return idbSet('dir',h);}).then(function(){toast(T.folderOk);});}
  function folderRelink(){if(!folderHandle)return folderLink();return folderHandle.requestPermission({mode:'readwrite'}).then(function(p){folderState=p==='granted'?'granted':'prompt';if(folderState==='granted')toast(T.folderOk);});}
  function folderScan(){ /* list top-level files not yet imported */
    if(!folderHandle||folderState!=='granted')return Promise.resolve([]);
    var out=[];var known={};(manifest||[]).forEach(function(m){known[m.name+'|'+m.size]=1;});
    return (async function(){for await (const [name,h] of folderHandle.entries()){if(h.kind!=='file')continue;var ext=name.split('.').pop().toLowerCase();if(['pdf','xlsx','xls','csv','json','txt','xml','png','jpg','jpeg'].indexOf(ext)<0)continue;var f=await h.getFile();if(!known[f.name+'|'+f.size])out.push(f);}return out;})();
  }

  /* ------------------------------------------------------------------ parsers (loaded on demand from cdnjs) */
  function loadScript(src){return new Promise(function(res,rej){if(document.querySelector('script[src="'+src+'"]')){res();return;}var s=document.createElement('script');s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s);});}
  function pdfText(u8){
    return loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js').then(function(){
      var lib=window.pdfjsLib;lib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      return lib.getDocument({data:u8}).promise.then(function(doc){var ps=[];for(var i=1;i<=Math.min(doc.numPages,30);i++)ps.push(doc.getPage(i).then(function(p){return p.getTextContent();}).then(function(tc){return tc.items.map(function(it){return it.str;}).join(' ');}));return Promise.all(ps).then(function(a){return a.join('\n');});});
    });
  }
  function decodeText(u8){var t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(u8);}catch(e){try{t=new TextDecoder('euc-kr').decode(u8);}catch(e2){t=new TextDecoder().decode(u8);}}return t.replace(/^﻿/,'');}
  function sheetRows(u8,isText){
    return loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js').then(function(){
      var wb;if(isText){var txt=decodeText(u8);wb=window.XLSX.read(txt,{type:'string'});}else{wb=window.XLSX.read(u8,{type:'array'});}var rows=[];wb.SheetNames.forEach(function(n){var r=window.XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true});rows=rows.concat(r);});return rows;
    });
  }
  function toNum(s){return parseFloat(String(s).replace(/[^\d.\-]/g,''))||0;}
  function man(krw){return Math.round(krw/10000);} /* KRW → 만원 */
  function extract(text,rows,src){
    var v={},t=text||'';
    function m(re,i){var x=t.match(re);return x?x[i||1]:null;}
    /* credit score */
    var c=m(/(?:신용\s*점수|KCB|NICE|credit score)[^\d]{0,20}(\d{3,4})\s*점?/i);if(c&&+c>=300&&+c<=(KO?1000:850))v.credit=+c;
    /* income (KRW or USD) */
    var inc=m(/(?:총\s*급여|소득\s*금액|연\s*소득|과세표준|annual income|total pay)[^\d]{0,20}([\d,]{5,})/i);if(inc){var n=toNum(inc);v.annualIncome=KO?man(n):Math.round(n);}
    /* employer type hints */
    if(/직장가입자|정규직|permanent/i.test(t))v.jobType=0;else if(/계약직|contract/i.test(t))v.jobType=1;else if(/사업자|자영업|self-employed/i.test(t))v.jobType=2;
    /* pension */
    var pen=m(/(?:예상\s*(?:월\s*)?연금(?:액)?|월\s*수령(?:액)?|monthly pension)[^\d]{0,20}([\d,]{4,})/i);if(pen){var pn=toNum(pen);v.pensionMonthly=KO?man(pn):Math.round(pn);}
    if(/고용보험[^\n]{0,20}(가입|피보험자)/.test(t)||/unemployment insurance.*(covered|active)/i.test(t))v.employmentInsured=1;
    /* loans */
    var loan=m(/(?:대출\s*잔액|대출잔액|loan balance)[^\d]{0,20}([\d,]{4,})/i);if(loan){var ln=toNum(loan);v.loanBalance=KO?man(ln):Math.round(ln);}
    var rep=m(/(?:월\s*상환(?:액)?|monthly repayment|payment amount)[^\d]{0,20}([\d,]{4,})/i);if(rep){var rp=toNum(rep);v.monthlyRepay=KO?man(rp):Math.round(rp);}
    /* driving & accidents */
    var ds=m(/(?:운전\s*점수|driving score)[^\d]{0,12}(\d{2,3})/i);if(ds&&+ds<=100)v.drivingScore=+ds;
    var ac=m(/(?:사고|accident)[^\d]{0,12}(\d{1,2})\s*(?:건|times|claims)/i);if(ac)v.accidents=+ac;
    /* health */
    if(src&&/nhis|myhealth|health_ins/.test(src.id)){var dates=t.match(/\d{4}[.\-\/]\d{1,2}[.\-\/]\d{1,2}/g);if(dates)v.visits=Math.min(60,new Set(dates).size);}
    var chr=(t.match(/질환\s*의심|유질환|chronic/gi)||[]).length;if(src&&/nhis_check|myhealth/.test(src.id))v.chronic=Math.min(2,chr);
    /* steps, screen time */
    var stp=m(/([\d,]{4,6})\s*(?:걸음|steps)/i);if(stp)v.steps=toNum(stp);
    var sc=m(/(?:하루\s*평균|daily average|screen time)[^\d]{0,16}(\d{1,2}(?:\.\d)?)\s*(?:시간|h)/i);if(sc)v.screenHours=+sc;
    /* insurance */
    if(src&&src.id==='insurance'){if(/실손|건강보험|health/i.test(t))v.healthIns=1;if(/자동차|운전자|auto|motor/i.test(t))v.carIns=1;}
    if(src&&/property|gov24_property/.test(src.id)&&/소유자|owner/i.test(t))v.propertyOwned=1;
    /* spreadsheets: balances by header keyword */
    if(rows&&rows.length){
      var hdr=null,sum={dep:0,inv:0,der:0},found=false;
      rows.forEach(function(r){if(!r||!r.length)return;var line=r.map(function(x){return x==null?'':String(x);});
        if(!hdr&&line.some(function(x){return /잔액|평가금액|balance|valuation|amount/i.test(x);})){hdr=line;return;}
        if(hdr){hdr.forEach(function(h,i){var val=toNum(line[i]);if(!val)return;if(/잔액|balance/i.test(h)){sum.dep=val;found=true;}else if(/평가\s*금액|valuation|market value/i.test(h)){sum.inv+=val;found=true;}});}
      });
      if(found){if(src&&src.id==='broker'){v.invest=KO?man(sum.inv||sum.dep):Math.round(sum.inv||sum.dep);}else if(src&&src.id==='crypto'){v.derivCoin=KO?man(sum.inv||sum.dep):Math.round(sum.inv||sum.dep);}else if(sum.dep){v.deposits=KO?man(sum.dep):Math.round(sum.dep);}}
      if(src&&src.id==='health_app'){var steps=[];rows.forEach(function(r){(r||[]).forEach(function(x){var n=+x;if(n>500&&n<60000&&Number.isInteger(n))steps.push(n);});});if(steps.length)v.steps=Math.round(steps.reduce(function(a,b){return a+b;},0)/steps.length);}
    }
    if(src)Object.keys(v).forEach(function(k){if(src.feeds.length&&src.feeds.indexOf(k)<0)delete v[k];});
    return v;
  }
  function guessSource(name,text){
    var s=(name+' '+(text||'').slice(0,4000)).toLowerCase();
    var rules=[[/소득금액|원천징수|홈택스|hometax/,'hometax_income'],[/과세표준|사업자등록/,'hometax_biz'],[/진료.?내역|진료받은/,'nhis_visits'],[/건강검진|검진결과/,'nhis_check'],[/자격득실|자격확인/,'nhis_qual'],[/나의건강기록/,'myhealth'],[/국민연금|예상연금|내연금/,'nps'],[/고용보험|고용24|피보험/,'employment24'],[/등기사항|건축물대장|등기부/,'gov24_property'],[/자동차등록|등록원부/,'car365'],[/교통사고사실|운전경력/,'police_accident'],[/kcb|nice|올크레딧|지키미|신용점수/,'kcb_nice'],[/크레딧포유|credit4u/,'credit4u'],[/어카운트인포|계좌통합|accountinfo/,'accountinfo'],[/내보험다보여|보험가입내역/,'insurance'],[/통합연금/,'pension_portal'],[/카히스토리|사고이력/,'carhistory'],[/업비트|빗썸|코인원|binance|upbit|bithumb/,'crypto'],[/티맵|tmap|카카오내비|운전점수/,'tmap'],[/걸음|steps|삼성헬스|apple health/,'health_app'],[/스크린타임|디지털 웰빙|screen time/,'screentime'],[/잔고|평가금액|증권/,'broker'],[/거래내역|입출금|은행/,'bank'],[/카드|card/,'card']];
    for(var i=0;i<rules.length;i++){if(rules[i][0].test(s)){var id=rules[i][1];if(CAT.sources.some(function(x){return x.id===id;}))return id;}}
    return null;
  }

  /* ------------------------------------------------------------------ import flow */
  function importFiles(files){
    needKey(function(){
      loadManifest().then(function(){var q=Array.prototype.slice.call(files);(function nextFile(){var f=q.shift();if(!f){openVault();return;}importOne(f,nextFile);})();});
    });
  }
  function importOne(file,done){
    var ext=file.name.split('.').pop().toLowerCase();
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-folder" aria-hidden="true"></i> '+T.title));
      body.appendChild(el('h3','ob-q',I.esc(file.name)));
      var status=el('p','ob-h',T.reading);body.appendChild(status);m.appendChild(body);
      file.arrayBuffer().then(function(buf){
        var u8=new Uint8Array(buf);var p;
        if(ext==='pdf')p=pdfText(u8).then(function(t){return {text:t,rows:null};});
        else if(['xlsx','xls','csv'].indexOf(ext)>-1)p=sheetRows(u8,ext==='csv').then(function(r){return {text:r.map(function(x){return (x||[]).join(' ');}).join('\n'),rows:r};});
        else if(['json','txt','xml'].indexOf(ext)>-1)p=Promise.resolve({text:decodeText(u8),rows:null});
        else p=Promise.resolve({text:'',rows:null,unsupported:true});
        p.catch(function(){return {text:'',rows:null,libFail:true};}).then(function(res){
          var gid=guessSource(file.name,res.text);var src=CAT.sources.filter(function(s){return s.id===gid;})[0]||null;
          var vals=extract(res.text,res.rows,src);
          renderConfirm(m,file,u8,res,src,vals,done);
        });
      });
    });
  }
  function renderConfirm(m,file,u8,res,src,vals,done){
    var body=m.querySelector('.ob-body');body.innerHTML='';
    body.appendChild(el('div','ob-eb','<i class="ph ph-folder" aria-hidden="true"></i> '+T.title));body.appendChild(el('h3','ob-q',I.esc(file.name)));
    body.appendChild(el('div','ob-lbl',T.src));
    var opts=CAT.sources.map(function(s){return [s.id,s.name+' · '+s.doc];});
    var sel=I.mkSel(opts,src?src.id:'',function(v){src=CAT.sources.filter(function(s){return s.id===v;})[0]||null;vals=extract(res.text,res.rows,src);drawFields();},T.pick);
    body.appendChild(sel);
    var note=el('p','ob-h','');body.appendChild(note);
    var grid=el('div','fv-fields');body.appendChild(grid);
    var inputs={};
    function drawFields(){grid.innerHTML='';inputs={};var keys=src&&src.feeds.length?src.feeds:Object.keys(CAT.fields);var any=Object.keys(vals).length>0;note.textContent=res.unsupported?T.unsupported:res.libFail?T.libFail:(any?T.detected:T.none);
      keys.forEach(function(k){var fd=el('div','ob-field');fd.appendChild(el('div','ob-lbl',CAT.fields[k]||k));var n=I.mkNum('',vals[k]!=null?vals[k]:'',function(v){var x=I.num(v);inputs[k]._v=x;});n._v=vals[k]!=null?vals[k]:null;inputs[k]=n;fd.appendChild(n);grid.appendChild(fd);});}
    drawFields();
    var ft=el('div','ob-ft');
    var sk=el('button','ob-b gh',KO?'건너뛰기':'Skip');sk.type='button';sk.onclick=function(){close();done&&done();};
    var sv=el('button','ob-b pri',T.save);sv.type='button';sv.onclick=function(){sv.disabled=true;
      var out={};Object.keys(inputs).forEach(function(k){var v=inputs[k]._v;if(v!=null&&v!=='')out[k]=v;});
      var id='f'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
      var rec={id:id,name:file.name,size:file.size,type:file.type||file.name.split('.').pop(),source:src?src.id:null,at:Date.now(),values:out,stored:false};
      (CRYPTO&&state.key?encBytes(u8):Promise.resolve(null)).then(function(enc){
        if(!enc)return;
        return opfs().then(function(d){if(d)return writeFile(d,id+'.enc',enc).then(function(){rec.stored=true;});}).then(function(){return folderDir().then(function(fd){if(fd)return writeFile(fd,id+'.enc',enc);});}).catch(function(){});
      }).then(function(){
        manifest.push(rec);return saveManifest();
      }).then(function(){
        applyValues(out);toast(T.saved);close();done&&done();
      });
    };
    ft.appendChild(sk);ft.appendChild(sv);body.appendChild(ft);
  }
  function applyValues(vals){
    var s2=state.s2?JSON.parse(JSON.stringify(state.s2)):{};
    Object.keys(vals).forEach(function(k){var v=vals[k];if(['healthIns','carIns','employmentInsured','propertyOwned'].indexOf(k)>-1)v=!!(+v);s2[k]=v;});
    I.setS2(s2);
    if(state.s1)I.persist();
    else if(state.key){/* stage 1 not done yet: still keep s2 in the vault */I.persist();}
  }

  /* ------------------------------------------------------------------ vault screen */
  function openVault(){
    needKey(function(){
      Promise.all([loadManifest(),folderInit(),opfs(),navigator.storage&&navigator.storage.persisted?navigator.storage.persisted():Promise.resolve(false)]).then(function(r){renderVault(r[2],r[3]);});
    });
  }
  function renderVault(dir,persisted){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-folder" aria-hidden="true"></i> '+T.title));body.appendChild(el('p','ob-h',T.lead));
      var stt=el('div','fv-st');
      stt.appendChild(el('div','','<span>'+T.opfs+'</span><b class="'+(dir?'ok':'warn')+'">'+(dir?(KO?'사용 중 (기본)':'in use (default)'):T.opfsOff)+'</b>'));
      var pr=el('div','','<span>'+T.persist+'</span><b class="'+(persisted?'ok':'warn')+'">'+(persisted?T.persistOn:T.persistOff)+'</b>');stt.appendChild(pr);
      if(!persisted&&navigator.storage&&navigator.storage.persist){var pb=el('button','ob-b gh sm',KO?'영구 보관 켜기':'Turn on');pb.type='button';pb.onclick=function(){navigator.storage.persist().then(function(ok){if(ok){pr.querySelector('b').textContent=T.persistOn;pr.querySelector('b').className='ok';pb.remove();}});};pr.appendChild(pb);}
      var fo=el('div','','<span>'+T.folder+'</span><b class="'+(folderState==='granted'?'ok':'warn')+'">'+(HAS_FSA?(folderState==='granted'?(folderHandle.name||'<i class="ph ph-check" aria-hidden="true"></i>'):folderState==='prompt'?(KO?'권한 필요':'needs permission'):T.folderNone):T.folderNA)+'</b>');stt.appendChild(fo);
      if(HAS_FSA){var fb=el('div','');fb.style.justifyContent='flex-end';fb.style.gap='6px';
        var lb=el('button','ob-b gh sm',folderState==='granted'?(KO?'다른 폴더':'Change'):folderState==='prompt'?T.folderRelink:T.folderLink);lb.type='button';lb.onclick=function(){(folderState==='prompt'?folderRelink():folderLink()).then(function(){openVault();}).catch(function(){});};fb.appendChild(lb);
        if(folderState==='granted'){var sb=el('button','ob-b gh sm',T.folderScan);sb.type='button';sb.onclick=function(){folderScan().then(function(fs){if(!fs.length){toast(T.scanNone);return;}toast(T.scanFound(fs.length));importFiles(fs);});};fb.appendChild(sb);}
        stt.appendChild(fb);}
      body.appendChild(stt);
      var list=el('div','fv-list');
      if(!manifest.length)list.appendChild(el('div','ob-note',T.empty));
      manifest.slice().reverse().forEach(function(rec){
        var src=CAT.sources.filter(function(s){return s.id===rec.source;})[0];
        var it=el('div','fv-item');it.appendChild(el('div','','<b>'+I.esc(rec.name)+'</b><small>'+(src?src.name+' · '+src.doc:(KO?'출처 미지정':'no source'))+' · '+new Date(rec.at).toLocaleDateString()+(rec.stored?'':' · '+(KO?'값만 저장됨':'values only'))+'</small>'));
        var acts=el('div','acts');
        if(rec.stored&&dir){var rp=el('button','',T.reparse);rp.type='button';rp.onclick=function(){readFile(dir,rec.id+'.enc').then(decBytes).then(function(u8){var f=new File([u8],rec.name);importOne(f,function(){manifest=manifest.filter(function(x){return x.id!==rec.id;});removeFile(dir,rec.id+'.enc');saveManifest().then(openVault);});}).catch(function(){toast('!');});};acts.appendChild(rp);}
        var dl=el('button','',T.del);dl.type='button';dl.onclick=function(){manifest=manifest.filter(function(x){return x.id!==rec.id;});if(dir)removeFile(dir,rec.id+'.enc');folderDir().then(function(fd){if(fd)removeFile(fd,rec.id+'.enc');});saveManifest().then(openVault);};acts.appendChild(dl);
        it.appendChild(acts);
        var ch=el('div','fv-chips');Object.keys(rec.values||{}).forEach(function(k){ch.appendChild(el('span','',(CAT.fields[k]||k).replace(/\s*\(.*\)$/,'')+' '+rec.values[k]));});it.appendChild(ch);
        list.appendChild(it);
      });
      body.appendChild(list);
      var ft=el('div','ob-ft');
      var gd=el('button','ob-b gh',T.guide);gd.type='button';gd.onclick=openGuide;ft.appendChild(gd);
      var right=el('div','');right.style.cssText='display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end';
      var ct=el('button','ob-b pri',T.cert);ct.type='button';ct.onclick=openCert;right.appendChild(ct);
      if(manifest.length||(state.s2&&Object.keys(state.s2).length)){var pv=el('button','ob-b nv',T.prev);pv.type='button';pv.onclick=function(){usePrevious(m,pv);};right.appendChild(pv);}
      var add=el('button','ob-b gh',T.add);add.type='button';add.onclick=pickFiles;right.appendChild(add);
      ft.appendChild(right);body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ------------------------------------------------------------------ "fetch with my login": the provider page opens in a new tab,
     the user signs in there with their own certificate / simple-auth and downloads the record. Nothing runs on our server:
     the browser cannot log in to another site for the user, so the device-side path is open → download → read here. */
  var URLS={hometax_income:'https://www.hometax.go.kr/',hometax_biz:'https://www.hometax.go.kr/',nhis_visits:'https://www.nhis.or.kr/',nhis_check:'https://hi.nhis.or.kr/',nhis_qual:'https://www.nhis.or.kr/',
    nps:'https://csa.nps.or.kr/',employment24:'https://www.work24.go.kr/',gov24_property:'https://www.gov.kr/',car365:'https://www.car365.go.kr/',police_accident:'https://minwon.police.go.kr/',
    kcb_nice:'https://www.allcredit.co.kr/',credit4u:'https://www.credit4u.or.kr/',accountinfo:'https://www.payinfo.or.kr/',insurance:'https://cont.insure.or.kr/',pension_portal:'https://100lifeplan.fss.or.kr/',carhistory:'https://www.carhistory.or.kr/'};
  var certOpened=false;
  function pickFiles(){var inp=document.createElement('input');inp.type='file';inp.multiple=true;inp.accept='.pdf,.xlsx,.xls,.csv,.json,.txt,.xml,.png,.jpg,.jpeg,.zip';inp.onchange=function(){if(inp.files.length)importFiles(inp.files);};inp.click();}
  function scanNow(){folderScan().then(function(fs){if(!fs.length){toast(T.scanNone);return;}toast(T.scanFound(fs.length));importFiles(fs);});}
  function openCert(){
    needKey(function(){loadManifest().then(function(){open(function(m){
      var body=el('div','ob-body fv-guide');body.appendChild(el('div','ob-eb','<i class="ph ph-lock-key" aria-hidden="true"></i> '+T.cert));body.appendChild(el('p','ob-h',T.certLead));
      var after=el('div','ob-note ok',T.certAfter);after.hidden=!certOpened;
      CAT.groups.forEach(function(g){body.appendChild(el('h4','',g[1]));CAT.sources.filter(function(s){return s.g===g[0];}).forEach(function(s){
        var row=el('div','fv-src fv-cert');row.appendChild(el('div','','<b>'+s.name+' · '+s.doc+'</b><div class="how">'+s.how+'</div>'));
        var u=KO?URLS[s.id]:null;   /* the links are Korean providers: the English list has none yet */var b=el('button','ob-b '+(u?'nv':'gh')+' sm',u?T.certOpen:T.certApp);b.type='button';
        b.onclick=function(){if(u)window.open(u,'_blank','noopener');certOpened=true;b.textContent=T.certOpened;b.className='ob-b gh sm';after.hidden=false;};
        row.appendChild(b);body.appendChild(row);});});
      body.appendChild(after);
      var ft=el('div','ob-ft');var bk=el('button','ob-b gh',T.back);bk.type='button';bk.onclick=openVault;ft.appendChild(bk);
      if(HAS_FSA&&folderState==='granted'){var sc=el('button','ob-b nv',T.certScan);sc.type='button';sc.onclick=scanNow;ft.appendChild(sc);}
      var add=el('button','ob-b pri',T.add);add.type='button';add.onclick=pickFiles;ft.appendChild(add);
      body.appendChild(ft);m.appendChild(body);
    });});});
  }
  /* coming back from the provider tab: on desktop with a linked folder, pick up what was just downloaded */
  document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&certOpened&&folderState==='granted'&&document.querySelector('.ob-ov'))folderScan().then(function(fs){if(fs.length){toast(T.scanFound(fs.length));importFiles(fs);}});});
  /* "use previous records": merge every saved record (newest wins per field) and score it */
  function usePrevious(m,btn){
    loadManifest().then(function(){
      var merged={};(manifest||[]).slice().sort(function(a,b){return a.at-b.at;}).forEach(function(r){Object.keys(r.values||{}).forEach(function(k){merged[k]=r.values[k];});});
      var n=(manifest||[]).length;
      if(!n&&!(state.s2&&Object.keys(state.s2).length)){toast(T.prevNone);return;}
      if(n)applyValues(merged);
      if(!state.s1){toast(T.prevNeed1);return;}
      if(n)toast(T.prevApplied(n));
      I.computeStage2(m,btn);
    });
  }
  function openGuide(){
    open(function(m){
      var body=el('div','ob-body fv-guide');body.appendChild(el('div','ob-eb','<i class="ph ph-folder" aria-hidden="true"></i> '+T.guide));
      CAT.groups.forEach(function(g){body.appendChild(el('h4','',g[1]));CAT.sources.filter(function(s){return s.g===g[0];}).forEach(function(s){body.appendChild(el('div','fv-src','<b>'+s.name+' · '+s.doc+'</b><div class="how">'+s.how+'</div><div class="meta">'+T.typesLbl+': '+s.types.join(', ').toUpperCase()+(s.feeds.length?' · '+T.feedsLbl+': '+s.feeds.map(function(k){return (CAT.fields[k]||k).replace(/\s*\(.*\)$/,'');}).join(', '):'')+'</div>'));});});
      var ft=el('div','ob-ft');ft.style.justifyContent='center';var bk=el('button','ob-b gh',KO?'보관함으로':'Back to vault');bk.type='button';bk.onclick=openVault;ft.appendChild(bk);body.appendChild(ft);m.appendChild(body);
    });
  }

  window.RORFiles={open:openVault,cert:openCert,importFiles:importFiles,guide:openGuide,sources:CAT.sources,extract:extract,guessSource:guessSource,manifest:function(){return manifest;}};
})();
