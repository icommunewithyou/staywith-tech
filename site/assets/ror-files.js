/* ROR Labs — "내 파일 보관함" (My file vault).
   The visitor downloads their own records from each provider, or copies what a provider's page shows, and hands it over here
   as a file, as pasted text, or as a picture. It is read on the device. The visitor checks every value before it is used.
   What this site keeps: the confirmed numbers and the file name, encrypted with the vault key, in this browser.
   The original stays where the visitor keeps it: in a folder they choose (desktop Chrome/Edge, Android Chrome), or wherever they saved it.
   Nothing here leaves the device. */
(function(){
  'use strict';
  if(!window.RORLabs||!window.RORLabs._){return;}
  var I=window.RORLabs._, state=I.state, el=I.el, open=I.open, close=I.close, toast=I.toast, ls=I.ls;
  var KO=/^ko/i.test(document.documentElement.lang||'')||/[가-힣]/.test((document.querySelector('.hero h1')||{}).textContent||'');
  var RR=window.RORRead||null;   /* reading rules for U.S. records (ror-read.js) */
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
       cert:'기관에서 내려받기',certLead:'기관 페이지가 새 탭으로 열려요. 거기서 본인 인증서나 간편인증으로 로그인해 파일을 내려받으면, 이 기기 안에서만 읽어 점수에 씁니다.',certOpen:'새 탭에서 열기',certApp:'앱에서 받기',certOpened:'열었어요',certAfter:'내려받은 파일을 아래 「파일 직접 넣기」로 넣어 주세요. 폴더를 연결해 둔 데스크톱은 돌아오면 자동으로 확인해요.',certScan:'받은 파일 확인',
       prev:'이전 기록 이용하기',prevNone:'아직 저장된 기록이 없어요',prevNeed1:'먼저 1단계 질문 8개에 답해 주세요',prevApplied:function(n){return '기록 '+n+'개의 값을 반영했어요';},back:'보관함으로',
       storage:'보관 위치',opfs:'브라우저 전용 저장 공간',opfsOff:'이 브라우저는 전용 저장 공간이 없어 값만 저장돼요',persist:'영구 보관',persistOn:'켜짐',persistOff:'브라우저가 정리할 수 있음',
       folder:'내가 지정한 폴더',folderNone:'연결 안 됨',folderLink:'폴더 연결',folderRelink:'폴더 다시 연결',folderScan:'새 파일 스캔',folderNA:'이 브라우저에서는 폴더 연결이 안 돼요 (데스크톱 크롬·엣지 지원)',folderOk:'폴더에 연결했어요',
       add:'파일 직접 넣기',guide:'어디서 내려받나요?',empty:'아직 넣은 파일이 없어요.',reparse:'다시 읽기',del:'삭제',
       src:'출처',pick:'출처를 고르세요',detected:'파일에서 찾은 값이에요. 틀리면 고쳐 주세요.',none:'파일에서 값을 자동으로 찾지 못했어요. 직접 적어 주세요.',
       save:'보관함에 저장하고 값 반영',saved:'저장했어요',compute:'지금 찐위험 계산',lockNeeded:'파일을 암호화하려면 먼저 내 정보 잠금을 만들어야 해요.',
       reading:'읽는 중…',libFail:'파일 읽기 도구를 불러오지 못했어요. 값을 직접 적어 주세요.',scanNone:'새 파일이 없어요',scanFound:function(n){return '새 파일 '+n+'개를 찾았어요';},
       feedsLbl:'채우는 항목',typesLbl:'파일 형식',unsupported:'이 형식은 자동으로 읽지 못해요. 값을 직접 적어 주세요.'}
  } : {
    groups:[['public','Public & health records'],['finance','Financial'],['private','Apps & services']],
    sources:(RR?RR.sources:[]).map(function(s){return {id:s.id,g:s.g,name:s.name,doc:s.doc,how:s.how,types:s.types,feeds:s.fills,url:s.url};}),
    fields:RR?RR.fields:{},
    t:{title:'My file vault',lead:'Your records stay in your own folder. We read them on this device and keep only the numbers you confirm.',
       cert:'Download from the provider',certLead:'The provider’s page opens in a new tab. Sign in there with your own login and download the record. It’s only read on this device.',certOpen:'Open in new tab',certApp:'Use the app',certOpened:'Opened',certAfter:'Now add the downloaded file with “Add a file.” On a device with a linked folder, it’s picked up when you come back.',certScan:'Check for downloads',
       prev:'Use previous records',prevNone:'No saved records yet',prevNeed1:'Answer the 8 stage-1 questions first',back:'Back to vault',
       storage:'Where it’s stored',
       folder:'Your records folder',folderNone:'not linked',folderLink:'Link a folder',folderRelink:'Relink folder',folderScan:'Scan for new files',folderNA:'This browser can’t open a folder for the site',folderOk:'Folder linked',
       add:'Add a file',guide:'Where do I download these?',empty:'No records yet.',reparse:'Read again',del:'Delete',
       src:'Source',pick:'Choose a source',detected:'Values found. Check each one and fix anything that’s wrong.',none:'No values found automatically. Enter them yourself.',
       save:'Apply to Stage 2',saved:'Saved',lockNeeded:'Create your data lock first so your numbers can be encrypted.',
       reading:'Reading…',libFail:'Couldn’t load the file reader. Enter the values yourself.',scanNone:'No new files',scanFound:function(n){return n+' new file(s) found';},
       feedsLbl:'Fills',typesLbl:'File types',unsupported:'This file type can’t be read automatically. Enter the values yourself.'}
  };
  var T=CAT.t;
  /* wording added with the three ways in and the confirm screen */
  var X = KO ? {
    folderName:'RORLabs records',paste:'글자 붙여넣기',shot:'화면 캡처 넣기',pasteLead:'숫자가 보이는 부분을 복사해 여기에 붙여넣으세요. 글자는 이 기기에서만 읽고 남기지 않아요.',pasteGo:'읽기',pasteName:'붙여넣은 글자',pastePh:'여기에 붙여넣기',
    imgAsk:'이 이미지 읽기',imgLead:'이미지는 이 기기에서만 읽어요.',imgFirst:'이미지를 읽으려면 이 사이트에서 약 7MB를 한 번 내려받아야 해요.',imgReading:'이미지를 읽는 중…',imgFail:'이 이미지를 읽지 못했어요. 글자를 붙여넣거나 숫자를 직접 적어 주세요.',
    pdfNoText:'이 PDF에서 글자를 찾지 못했어요. 그 화면을 캡처해서 넣어 보세요.',readFrom:'읽은 곳:',chkImage:'이미지에서 읽었어요. 숫자를 하나씩 확인해 주세요.',chkGuess:'문서를 보고 짐작한 값이에요. 확인해 주세요.',yes:'네, 맞아요',
    now:function(v){return '지금 '+v;},replace:'바꾸기',addTo:'더하기',wait:'1단계를 먼저 답해 주세요',select:'선택',hint:function(w){return '이 문서에서 찾은 낱말: '+w+'. 치료받는 질환 수를 세어 골라 주세요.';},hintNone:'기록을 보고 골라 주세요.',
    skip:'건너뛰기',copyAsk:'이 파일을 내 기록 폴더에도 복사하기',keepNote:'이 사이트는 확인한 숫자와 파일 이름만 가져요. 원본은 이 기기에서 편한 곳에 두세요.',delNote:'여기서 지우면 숫자만 지워져요. 폴더의 원본 파일은 지우지 않아요.',excel:'엑셀 파일은 여기서 읽지 못해요. CSV로 저장해서 넣거나 글자를 붙여넣어 주세요.',
    older:function(n){return '예전에 이 브라우저에 보관한 사본: '+n+'개';},folderHow:'위치를 고르면(예: 문서) 그 안에 기록 폴더를 만들어요. 내려받은 파일을 거기에 저장하세요.',needPerm:'권한 필요',change:'다른 폴더',noSrc:'출처 미지정',link:'공식 사이트'
  } : {
    folderName:'StayWith records',paste:'Paste text',shot:'Add a screenshot',pasteLead:'Copy the part of the page that shows the number, then paste it here. The text is read on this device and is not kept.',pasteGo:'Read it',pasteName:'Pasted text',pastePh:'Paste here',
    imgAsk:'Read this image',imgLead:'The picture is read on this device.',imgFirst:'Reading images needs a one-time download of about 7 MB from this site.',imgReading:'Reading the image…',imgFail:'Couldn’t read this image. Paste the text or enter the numbers yourself.',
    pdfNoText:'No text found in this PDF. Try a screenshot of the page instead.',readFrom:'Read from:',chkImage:'Read from an image. Check each digit.',chkGuess:'Our best guess from the document. Please confirm.',yes:'Yes, that’s right',
    now:function(v){return 'Now '+v;},replace:'Replace',addTo:'Add to it',wait:'Answer Stage 1 first',select:'Select',hint:function(w){return 'Words found in this document that are on the list the statistic uses: '+w+'. Count the conditions you are being treated for and choose.';},hintNone:'Look at your record and choose.',
    skip:'Skip',copyAsk:'Also copy this file into your records folder',keepNote:'This site keeps only the numbers you confirm and the file name. Keep the original wherever you like on this device.',delNote:'Deleting a record takes it off this list. Numbers already applied stay in Stage 2 until you change them there. The original file in your folder is not deleted.',tooBig:'This file is too large to read here. Enter the values yourself, or add a screenshot of the page with the number.',excel:'Excel files can’t be read here. Save the sheet as CSV and add that file, or paste the text.',
    older:function(n){return 'Older copies kept in this browser: '+n;},folderHow:'Pick or make a folder for your records, for example a new folder inside Documents. Some browsers do not open Documents, Desktop or Downloads themselves. A “StayWith records” folder is made in the one you pick. Save your downloads into it.',folderFail:'Couldn’t link that folder. Pick another one, for example a new folder inside Documents.',pdfNone:'No values found in this PDF. If the numbers are in a picture, add a screenshot of the page instead.',needPerm:'needs permission',change:'Change',noSrc:'no source',link:'Official site'
  };
  var IMG_EXT=['png','jpg','jpeg','webp'], SCAN_EXT=['pdf','csv','json','txt','xml'].concat(IMG_EXT);
  var ADDABLE={deposits:1,invest:1,derivCoin:1,annualIncome:1};   /* several accounts or several W-2s add up */
  var MIN_PDF_TEXT=20;                                             /* fewer characters than this: a scanned PDF with no text layer */

  /* ------------------------------------------------------------------ styles */
  var css='.fv-st{display:grid;gap:6px;font-size:13px;background:var(--surface-2,#F6F6F6);border-radius:12px;padding:10px 12px;margin-top:10px}.fv-st div{display:flex;justify-content:space-between;gap:10px;align-items:center}.fv-st b{font-weight:700}.fv-st .ok{color:var(--good,#1C8E5A)}.fv-st .warn{color:var(--warn,#D98A1C)}.fv-st p{margin:0;color:var(--muted,#5C5C66)}'+
  '.fv-list{display:grid;gap:8px;margin-top:12px}.fv-item{border:1px solid var(--line,#E4E4EA);border-radius:14px;padding:10px 12px;display:grid;grid-template-columns:1fr auto;gap:6px 10px;align-items:center}.fv-item b{font-size:14px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fv-item small{color:var(--muted,#5C5C66);font-size:12px}.fv-item .acts{display:flex;gap:6px}.fv-item .acts button{border:1px solid var(--line,#E4E4EA);background:transparent;color:var(--ink,#141414);border-radius:999px;padding:5px 10px;font:inherit;font-size:12px;cursor:pointer}'+
  '.fv-chips{display:flex;gap:4px;flex-wrap:wrap;grid-column:1/-1}.fv-chips span{font-size:11px;background:var(--navy-soft,#DAE0FE);color:var(--navy,#3F39FC);border-radius:999px;padding:2px 8px;font-weight:700}'+
  '.fv-guide h4{font-size:13px;margin:14px 0 6px;color:var(--navy,#3F39FC);letter-spacing:.04em;text-transform:uppercase}.fv-src{border:1px solid var(--line,#E4E4EA);border-radius:12px;padding:10px 12px;margin-top:6px;font-size:13px}.fv-src b{display:block;font-size:14px}.fv-src .how{color:var(--muted,#5C5C66);margin-top:2px}.fv-src .meta{margin-top:4px;font-size:12px;color:var(--muted,#5C5C66)}'+
  '.fv-cert{display:flex;align-items:center;justify-content:space-between;gap:10px}.fv-cert>div{min-width:0}.fv-cert .ob-b{flex:none}'+
  '.fv-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:10px}.fv-row small{display:block;margin-top:4px;font-size:12px;color:var(--muted,#5C5C66);overflow-wrap:anywhere}.fv-row small.chk{color:var(--warn,#B26A00);font-weight:700}.fv-row .ob-b{margin-top:6px}.fv-row select.md{margin-top:6px}'+
  '.fv-paste{width:100%;min-height:140px;margin-top:10px;border:1px solid var(--line,#E4E4EA);border-radius:12px;padding:10px 12px;font:inherit;font-size:14px;background:transparent;color:inherit}.fv-copy{display:flex;gap:8px;align-items:center;margin-top:12px;font-size:13px}'+
  '@media(max-width:560px){.fv-fields{grid-template-columns:1fr}.fv-item{grid-template-columns:1fr}}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  /* text that came from a document, a paste or a picture goes on the page as text, never as markup */
  function txt(tag,cls,s){var e=el(tag,cls);e.textContent=String(s==null?'':s);return e;}

  /* ------------------------------------------------------------------ crypto for the record list (same key as the vault) */
  function needKey(cb){
    if(!CRYPTO){cb();return;}
    if(state.key){cb();return;}
    if(state.locked){window.RORLabs.openUnlock(function(){openVault();});return;}
    toast(T.lockNeeded);window.RORLabs.openSetup(function(){openVault();},false);
  }
  function encBytes(u8){var iv=crypto.getRandomValues(new Uint8Array(12));return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},state.key,u8).then(function(ct){var out=new Uint8Array(12+ct.byteLength);out.set(iv,0);out.set(new Uint8Array(ct),12);return out;});}
  function decBytes(u8){return crypto.subtle.decrypt({name:'AES-GCM',iv:u8.slice(0,12)},state.key,u8.slice(12)).then(function(pt){return new Uint8Array(pt);});}

  /* ------------------------------------------------------------------ browser private storage: only read now.
     Records saved before 2026-12 kept an encrypted copy of the file here. Those copies can still be read and deleted; no new one is written. */
  var opfsDir;
  function opfs(){if(!HAS_OPFS)return Promise.resolve(null);if(opfsDir!==undefined)return Promise.resolve(opfsDir);return navigator.storage.getDirectory().then(function(root){return root.getDirectoryHandle('ror');}).then(function(d){opfsDir=d;return d;}).catch(function(){opfsDir=null;return null;});}
  function writeFile(dir,name,u8){return dir.getFileHandle(name,{create:true}).then(function(h){return h.createWritable();}).then(function(w){return w.write(u8).then(function(){return w.close();});});}
  function readFile(dir,name){return dir.getFileHandle(name).then(function(h){return h.getFile();}).then(function(f){return f.arrayBuffer();}).then(function(b){return new Uint8Array(b);});}
  function removeFile(dir,name){return dir.removeEntry(name).catch(function(){});}

  /* the record list: encrypted {files, skipped}; cached decrypted in memory while unlocked. An older list is a bare array. */
  var manifest=null,skipped=[];
  /* what comes out of storage (or out of a restored backup) is checked before it is used: a record is a name, a few plain fields and numbers under known-safe keys */
  function cleanRecord(x){
    if(!x||typeof x!=='object'||typeof x.name!=='string'||!x.name)return null;
    var vals={},src=x.values&&typeof x.values==='object'?x.values:{};
    Object.keys(src).forEach(function(k){var v=src[k];if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(k)||(k in Object.prototype))return;if(typeof v==='number'?isFinite(v):(KO&&typeof v==='string'&&v.length<=40))vals[k]=v;});
    var r={id:typeof x.id==='string'&&x.id?x.id:newId(),name:x.name.slice(0,255),size:+x.size>0?+x.size:0,source:typeof x.source==='string'?x.source:null,at:+x.at>0?+x.at:0,how:typeof x.how==='string'?x.how:'file',values:vals,inFolder:x.inFolder===true};
    if(x.stored===true)r.stored=true;
    return r;
  }
  function loadManifest(){
    if(manifest)return Promise.resolve(manifest);
    var raw=ls('ror-files');if(typeof raw!=='string'||!raw||!CRYPTO||!state.key){manifest=[];skipped=[];return Promise.resolve(manifest);}
    return Promise.resolve().then(function(){return decBytes(I.unb64(raw));}).then(function(pt){
      var d=JSON.parse(new TextDecoder().decode(pt)),list=Array.isArray(d)?d:(d&&Array.isArray(d.files)?d.files:[]),sk=d&&Array.isArray(d.skipped)?d.skipped:[];
      manifest=list.map(cleanRecord).filter(Boolean);skipped=sk.filter(function(s){return typeof s==='string';});return manifest;
    }).catch(function(){manifest=[];skipped=[];return manifest;});
  }
  function saveManifest(){var data=new TextEncoder().encode(JSON.stringify({files:manifest||[],skipped:skipped}));if(!CRYPTO||!state.key){return Promise.resolve();}return encBytes(data).then(function(u8){ls('ror-files',I.b64(u8));});}
  function newId(){return 'f'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);}

  /* ------------------------------------------------------------------ the visitor's own folder (File System Access API) */
  function idb(){return new Promise(function(res,rej){var r=indexedDB.open('ror-fs',1);r.onupgradeneeded=function(){r.result.createObjectStore('h');};r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};});}
  function idbGet(k){return idb().then(function(db){return new Promise(function(res){var tx=db.transaction('h','readonly');var q=tx.objectStore('h').get(k);q.onsuccess=function(){res(q.result||null);};q.onerror=function(){res(null);};});}).catch(function(){return null;});}
  function idbSet(k,v){return idb().then(function(db){return new Promise(function(res){var tx=db.transaction('h','readwrite');tx.objectStore('h').put(v,k);tx.oncomplete=function(){res();};tx.onerror=function(){res();};});}).catch(function(){});}
  var folderHandle=null,folderState='none'; /* none | prompt | granted */
  function folderInit(){if(!HAS_FSA||folderHandle)return Promise.resolve();return idbGet('dir').then(function(h){if(!h)return;folderHandle=h;return h.queryPermission({mode:'readwrite'}).then(function(p){folderState=p==='granted'?'granted':'prompt';});}).catch(function(){});}
  function folderOn(){return !!(folderHandle&&folderState==='granted');}
  /* a new link makes the records folder inside the place the visitor picked and keeps that folder; a folder linked earlier is used as it is */
  function linkTo(parent){return parent.getDirectoryHandle(X.folderName,{create:true}).then(function(h){folderHandle=h;folderState='granted';return idbSet('dir',h);}).then(function(){toast(T.folderOk);});}
  function folderLink(){return window.showDirectoryPicker({id:'ror-vault',mode:'readwrite'}).then(linkTo);}
  function folderRelink(){if(!folderHandle)return folderLink();return folderHandle.requestPermission({mode:'readwrite'}).then(function(p){folderState=p==='granted'?'granted':'prompt';if(folderState==='granted')toast(T.folderOk);});}
  function isKnown(name,size){var key=name+'|'+size;if(skipped.indexOf(key)>-1)return true;return (manifest||[]).some(function(m){return m.name===name&&m.size===size;});}
  function skipFile(name,size){return loadManifest().then(function(){var key=name+'|'+size;if(skipped.indexOf(key)<0)skipped.push(key);return saveManifest();});}
  /* the quiet check when the vault opens (ror-auto.js): it never asks for permission, and without the key it finds nothing,
     because a list that cannot be read would make every file look new */
  var newFound=[];
  function scanNew(){if(!state.key)return Promise.resolve([]);return folderInit().then(folderScan).then(function(fs){newFound=fs;return fs;}).catch(function(){newFound=[];return [];});}
  function folderScan(){ /* top-level files not yet read and not skipped */
    if(!folderOn())return Promise.resolve([]);
    return loadManifest().then(function(){return (async function(){var out=[];for await (const [name,h] of folderHandle.entries()){if(h.kind!=='file')continue;var ext=name.split('.').pop().toLowerCase();if(SCAN_EXT.indexOf(ext)<0)continue;var f=await h.getFile();if(!isKnown(f.name,f.size))out.push(f);}return out;})();});
  }
  /* a name that is free in the folder: an original already there is never overwritten */
  function freeName(dir,name){
    var dot=name.lastIndexOf('.'),base=dot>0?name.slice(0,dot):name,ext=dot>0?name.slice(dot):'';
    function tryN(n){var cand=n===1?name:base+' ('+n+')'+ext;return dir.getFileHandle(cand).then(function(){return n<50?tryN(n+1):cand;},function(){return cand;});}
    return tryN(1);
  }
  /* keep a record: the confirmed numbers and the file name. The file itself is copied only into the visitor's folder, as it is, and only when asked. */
  function saveRecord(rec,file,copyToFolder){
    var keep={id:rec.id,name:rec.name,size:rec.size||0,source:rec.source||null,at:rec.at,how:rec.how||'file',values:rec.values||{},inFolder:!!rec.inFolder};
    if(rec.stored===true)keep.stored=true;
    var copied=Promise.resolve();
    if(copyToFolder&&file&&folderOn()&&!keep.inFolder)copied=file.arrayBuffer().then(function(buf){return freeName(folderHandle,file.name).then(function(n){return writeFile(folderHandle,n,new Uint8Array(buf)).then(function(){keep.name=n;keep.inFolder=true;});});}).catch(function(){});
    return copied.then(loadManifest).then(function(){
      if(rec.replaces)manifest=manifest.filter(function(x){return x.id!==rec.replaces;});
      manifest.push(keep);return saveManifest();
    }).then(function(){return keep;});
  }

  /* ------------------------------------------------------------------ file readers
     The PDF reader (pdf.js) is served from this site, like the picture reader: site/assets/pdf/SOURCES.md lists each file and its hash.
     It is loaded only when a PDF is added. A CSV is read by csvRows below. Excel files are not read. */
  var PDF={main:'/assets/pdf/pdf.min.js',worker:'/assets/pdf/pdf.worker.min.js'};
  var EXCEL_EXT=['xlsx','xls'];
  function loadModule(src){return new Promise(function(res,rej){if(document.querySelector('script[src="'+src+'"]')){res();return;}var s=document.createElement('script');s.type='module';s.src=src;s.onload=res;s.onerror=function(e){if(s.remove)s.remove();rej(e);};document.head.appendChild(s);});}   /* a tag that failed is taken off the page, so the next PDF tries again */
  /* our choices: a larger file is not opened (it is read whole into memory), and only the first part of a long text is searched */
  var LIMITS={pdf:50*1024*1024,sheet:10*1024*1024,text:2*1024*1024,chars:500000,rows:20000};
  function limitFor(ext){return ext==='pdf'?LIMITS.pdf:ext==='csv'?LIMITS.sheet:LIMITS.text;}
  /* only the text is taken, from the first 30 pages. Nothing is drawn, so the reader is told to load no fonts, no forms and no extra decoders. */
  function pdfText(u8){
    return loadModule(PDF.main).then(function(){
      var lib=window.pdfjsLib;if(!lib)throw new Error('pdf-load');
      lib.GlobalWorkerOptions.workerSrc=PDF.worker;
      return lib.getDocument({data:u8,isEvalSupported:false,disableFontFace:true,enableXfa:false,useWasm:false,useWorkerFetch:false}).promise.then(function(doc){var ps=[];for(var i=1;i<=Math.min(doc.numPages,30);i++)ps.push(doc.getPage(i).then(function(p){return p.getTextContent();}).then(function(tc){return tc.items.map(function(it){return it.str+(it.hasEOL?'\n':' ');}).join('');}));return Promise.all(ps).then(function(a){if(doc.destroy)doc.destroy();return a.join('\n');});});
    });
  }
  function decodeText(u8){var t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(u8);}catch(e){try{t=new TextDecoder('euc-kr').decode(u8);}catch(e2){t=new TextDecoder().decode(u8);}}return t.replace(/^﻿/,'');}
  /* a CSV is read here, by our own few lines: cells stay as the text the file holds (a date stays a date, "2,500.10" stays as written).
     The separator is the one the first line uses most: comma, semicolon or tab. Quoted cells may hold separators, line breaks and "" for a quote. */
  function csvRows(text){
    var t=String(text||''),first=t.split(/\r\n|\n|\r/,1)[0]||'',sep=',',most=0;
    first=first.replace(/"[^"]*"/g,'');   /* separators inside quoted cells do not count */
    [',',';','\t'].forEach(function(c){var n=first.split(c).length-1;if(n>most){most=n;sep=c;}});
    var rows=[],row=[],cell='',quoted=false,i=0,ch;
    function endRow(){row.push(cell);cell='';if(row.length>1||row[0]!=='')rows.push(row);row=[];}
    for(;i<t.length&&rows.length<LIMITS.rows;i++){
      ch=t.charAt(i);
      if(quoted){if(ch!=='"')cell+=ch;else if(t.charAt(i+1)==='"'){cell+='"';i++;}else quoted=false;}
      else if(ch==='"'&&cell==='')quoted=true;
      else if(ch===sep){row.push(cell);cell='';}
      else if(ch==='\n')endRow();
      else if(ch==='\r'){if(t.charAt(i+1)!=='\n')endRow();}   /* CR LF ends the row at the LF; a CR alone (old Mac files) ends it here */
      else cell+=ch;
    }
    if(rows.length<LIMITS.rows&&(cell!==''||row.length))endRow();
    return rows;
  }
  /* the Korean rules below are kept as they were; U.S. records are read by ror-read.js (see readAny) */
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

  /* ------------------------------------------------------------------ import flow: the three ways in (a file, pasted text, a picture) */
  /* one way to read whatever came in. → {found:[{field,value,from,check}], hints:[{kind,words}]} */
  function readAny(res,src,how){
    if(!KO&&RR)return RR.read(res.text,res.rows,src?src.id:null,{today:new Date(),age:state.s1&&state.s1.age!=null?+state.s1.age:null,how:how});
    var v=extract(res.text,res.rows,src);
    return {found:Object.keys(v).map(function(k){return {field:k,value:v[k],from:'',check:how==='image'?'image':null};}),hints:[]};
  }
  function guessAny(name,text){return !KO&&RR?RR.guess(name,text):guessSource(name,text);}
  function sourceOf(id){return CAT.sources.filter(function(s){return s.id===id;})[0]||null;}

  function importFiles(files,opt){
    needKey(function(){
      loadManifest().then(function(){var q=Array.prototype.slice.call(files);(function nextFile(){var f=q.shift();if(!f){openVault();return;}importOne(f,nextFile,opt);})();});
    });
  }
  function heading(icon,name){var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-'+icon+'" aria-hidden="true"></i> '+T.title));body.appendChild(txt('h3','ob-q',name));return body;}
  function importOne(file,done,opt){
    var ext=file.name.split('.').pop().toLowerCase();
    if(IMG_EXT.indexOf(ext)>-1){askImage(file,done,opt);return;}
    open(function(m){
      var body=heading('folder',file.name);body.appendChild(el('p','ob-h',T.reading));m.appendChild(body);
      /* an Excel file is not opened at all; a file over the limit is not read into memory */
      var skip=EXCEL_EXT.indexOf(ext)>-1?{text:'',rows:null,excel:true}:file.size>limitFor(ext)?{text:'',rows:null,tooBig:true}:null;
      (skip?Promise.resolve(null):file.arrayBuffer()).then(function(buf){
        if(!buf)return skip;
        var u8=new Uint8Array(buf);var p;
        if(ext==='pdf')p=pdfText(u8).then(function(t){return {text:t,rows:null,pdf:true,noText:t.replace(/\s/g,'').length<MIN_PDF_TEXT};});
        else if(ext==='csv')p=Promise.resolve(csvRows(decodeText(u8))).then(function(r){return {text:r.map(function(x){return (x||[]).join(' ');}).join('\n'),rows:r};});
        else if(['json','txt','xml'].indexOf(ext)>-1)p=Promise.resolve({text:decodeText(u8),rows:null});
        else p=Promise.resolve({text:'',rows:null,unsupported:true});
        return p.catch(function(){return {text:'',rows:null,libFail:true};});
      }).catch(function(){return {text:'',rows:null,libFail:true};}).then(function(res){
        if(res.text&&res.text.length>LIMITS.chars)res.text=res.text.slice(0,LIMITS.chars);
        showConfirm(m,{name:file.name,size:file.size,how:'file',file:file},res,done,opt);
      });
    });
  }
  /* a picture is read only when the visitor says so: the first time, the reader (about 7 MB, from this site) has to be downloaded */
  function askImage(file,done,opt){
    open(function(m){
      var body=heading('image',file.name);
      body.appendChild(el('p','ob-h',X.imgLead+(ls('ror-ocr-ok')?'':' '+X.imgFirst)));
      var ft=el('div','ob-ft');
      var sk=el('button','ob-b gh',X.skip);sk.type='button';sk.onclick=function(){var after=opt&&opt.fromFolder?skipFile(file.name,file.size):Promise.resolve();return after.then(function(){close();if(done)done();});};
      var go=el('button','ob-b pri',X.imgAsk);go.type='button';go.onclick=function(){
        go.disabled=true;sk.disabled=true;ls('ror-ocr-ok',1);go.textContent=X.imgReading;
        var reading=window.ROROcr?window.ROROcr.toText(file):Promise.reject(new Error('ocr-load'));
        return reading.then(function(t){return {text:String(t||''),rows:null};},function(){return {text:'',rows:null,ocrFail:true};}).then(function(res){
          showConfirm(m,{name:file.name,size:file.size,how:'image',file:file},res,done,opt);
        });
      };
      ft.appendChild(sk);ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });
  }
  function addImage(blob,name){
    needKey(function(){loadManifest().then(function(){var f=blob&&blob.name?blob:new File([blob],name||'screenshot.png');askImage(f,openVault,null);});});
  }
  function addText(text){
    var t=String(text||'').slice(0,LIMITS.chars);if(!t.trim())return;
    needKey(function(){loadManifest().then(function(){open(function(m){m.appendChild(heading('clipboard-text',X.pasteName));showConfirm(m,{name:X.pasteName,size:t.length,how:'paste',file:null},{text:t,rows:null},openVault,null);});});});
  }
  function openPaste(){
    needKey(function(){open(function(m){
      var body=heading('clipboard-text',X.paste);body.appendChild(el('p','ob-h',X.pasteLead));
      var ta=document.createElement('textarea');ta.className='fv-paste';ta.placeholder=X.pastePh;ta.setAttribute('aria-label',X.paste);body.appendChild(ta);
      var ft=el('div','ob-ft');var bk=el('button','ob-b gh',T.back);bk.type='button';bk.onclick=openVault;
      var go=el('button','ob-b pri',X.pasteGo);go.type='button';go.onclick=function(){if(String(ta.value||'').trim())addText(ta.value);};
      ft.appendChild(bk);ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });});
  }
  function pickFiles(images){var inp=document.createElement('input');inp.type='file';inp.multiple=true;inp.accept=images?'image/png,image/jpeg,image/webp':'.pdf,.csv,.json,.txt,.xml,.png,.jpg,.jpeg,.webp';inp.onchange=function(){if(inp.files.length)importFiles(inp.files);};inp.click();}
  /* with the vault on screen, Ctrl+V of a screenshot or of copied text is read too */
  document.addEventListener('paste',function(e){
    if(!document.querySelector('.fv-vault'))return;
    var cd=e.clipboardData;if(!cd)return;
    var items=cd.items||[],i;
    for(i=0;i<items.length;i++){if(items[i].kind==='file'&&/^image\//.test(items[i].type||'')){var f=items[i].getAsFile();if(f){e.preventDefault();addImage(f,'screenshot.png');return;}}}
    var tag=e.target&&e.target.tagName;if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
    var t=cd.getData?cd.getData('text'):'';if(t&&String(t).trim()){e.preventDefault();addText(t);}
  });

  /* ------------------------------------------------------------------ the confirm screen
     The model holds what was read and what the visitor did with it; the screen draws the model. Only values() reaches Stage 2. */
  function fieldDef(k){var d=null;((I.T&&I.T.s2Groups)||[]).forEach(function(g){g.f.forEach(function(f){if(f[0]===k)d=f;});});return d;}
  function visible(k){var d=fieldDef(k),E=window.RORLabs.engine;return !(d&&d[4]&&E&&E.s2Tables&&E.s2Tables.indexOf(d[4])<0);}   /* the Stage 2 form does not ask it: neither do we */
  function choices(k){
    var d=fieldDef(k);if(KO||!d)return null;
    if(d[2]==='cov'){if(!state.s1)return 'wait';return I.T.s2Cov[((+state.s1.age)||40)>=65?'old':'young'];}   /* the coverage choices depend on age */
    if(d[2]==='sel')return d[3].map(function(o,j){return Array.isArray(o)?o:[j,o];});
    return null;
  }
  function labelOf(k,v){var c=choices(k);if(!c||c==='wait')return v;var hit=c.filter(function(o){return String(o[0])===String(v);})[0];return hit?hit[1]:v;}
  var lastModel=null;
  function makeModel(input,res,srcId,done,opt){
    var M={input:input,rows:[],hints:[],src:sourceOf(srcId),typed:{},modes:{}};
    function build(){
      var result=readAny(res,M.src,input.how),found={},words=null;
      result.found.forEach(function(f){found[f.field]=f;});
      (result.hints||[]).forEach(function(h){if(h.kind==='chronic')words=h.words;});
      M.hints=result.hints||[];
      var keys=(M.src&&M.src.feeds.length?M.src.feeds:Object.keys(CAT.fields)).filter(visible);
      M.rows=keys.map(function(k){
        var f=found[k]||null,now=state.s2?state.s2[k]:null,c=choices(k);
        if(now===true)now=1;if(now===false)now=0;if(now==='')now=null;
        var r={field:k,label:CAT.fields[k]||k,kind:c==='wait'?'wait':c?'sel':'num',opts:c&&c!=='wait'?c:null,value:f&&c!=='wait'?f.value:'',from:f?f.from:'',check:f?f.check:null,touched:false,
          now:now==null?null:now,canAdd:!!(ADDABLE[k]&&typeof now==='number'&&now>0),mode:'replace',words:null};
        if(k==='chronic2'){r.value='';r.check=null;r.from='';r.words=words||[];}                       /* never chosen for the visitor */
        if(M.typed[k]!==undefined){r.value=M.typed[k];r.touched=true;}
        if(r.canAdd&&M.modes[k])r.mode=M.modes[k];
        return r;
      });
    }
    function rowOf(k){return M.rows.filter(function(r){return r.field===k;})[0]||null;}
    M.setSource=function(id){M.src=sourceOf(id);build();};
    M.touch=function(k,v){M.typed[k]=v;var r=rowOf(k);if(r){r.value=v;r.touched=true;}};
    M.setMode=function(k,mode){var r=rowOf(k);if(r&&r.canAdd){r.mode=mode==='add'?'add':'replace';M.modes[k]=r.mode;}};
    /* what goes to Stage 2: filled rows only, and a guess only once the visitor has confirmed or changed it */
    M.values=function(){
      var out={};
      M.rows.forEach(function(r){
        if(r.kind==='wait'||r.value===''||r.value==null)return;
        if(r.check==='guess'&&!r.touched)return;
        var v=+r.value;if(!isFinite(v)||v<0)return;                             /* no Stage 2 answer is below zero */
        out[r.field]=r.mode==='add'&&r.canAdd?r.now+v:v;
      });
      return out;
    };
    M.save=function(copyToFolder){
      var vals=M.values(),old=opt&&opt.replace?opt.replace:null,legacy=!!(old&&old.stored);
      var rec={id:legacy?old.id:newId(),name:input.name,size:input.size,source:M.src?M.src.id:null,at:Date.now(),how:input.how,values:vals,
        inFolder:!!(opt&&opt.fromFolder)||!!(old&&old.inFolder),stored:legacy?true:undefined,replaces:old?old.id:null};
      return saveRecord(rec,input.file,!!copyToFolder).then(function(){applyValues(vals);toast(T.saved);close();if(done)done();});
    };
    build();lastModel=M;return M;
  }
  function rowNode(r,M){
    var fd=el('div','ob-field fv-row');fd.appendChild(txt('div','ob-lbl',r.label));
    if(r.kind==='wait'){fd.appendChild(txt('small','',X.wait));return fd;}
    if(r.kind==='sel')fd.appendChild(I.mkSel(r.opts,r.value,function(v){M.touch(r.field,v===''?'':+v);},X.select));
    else{var n=I.mkNum('',r.value,function(v){var x=I.num(v);M.touch(r.field,x==null?'':x);});n.min='0';n.setAttribute('aria-label',r.label);fd.appendChild(n);}
    if(r.words)fd.appendChild(txt('small','',r.words.length?X.hint(r.words.join(', ')):X.hintNone));
    if(r.from)fd.appendChild(txt('small','',X.readFrom+' '+r.from));
    if(r.check==='image')fd.appendChild(txt('small','chk',X.chkImage));
    if(r.check==='guess'&&!r.touched){
      var g=txt('small','chk',X.chkGuess);fd.appendChild(g);
      var ok=el('button','ob-b gh sm',X.yes);ok.type='button';ok.onclick=function(){M.touch(r.field,r.value);ok.disabled=true;g.className='';};fd.appendChild(ok);
    }
    if(r.now!=null)fd.appendChild(txt('small','',X.now(labelOf(r.field,r.now))));
    if(r.canAdd){var md=I.mkSel([['replace',X.replace],['add',X.addTo]],r.mode,function(v){M.setMode(r.field,v);});md.className+=' md';md.setAttribute('aria-label',X.replace+' / '+X.addTo);fd.appendChild(md);}
    return fd;
  }
  function showConfirm(m,input,res,done,opt){
    var M=makeModel(input,res,(opt&&opt.replace&&opt.replace.source)||guessAny(input.name,res.text),done,opt);
    var body=m.querySelector('.ob-body');body.innerHTML='';
    body.appendChild(el('div','ob-eb','<i class="ph ph-folder" aria-hidden="true"></i> '+T.title));body.appendChild(txt('h3','ob-q',input.name));
    body.appendChild(el('div','ob-lbl',T.src));
    var grid=el('div','fv-fields'),note=el('p','ob-h','');
    function draw(){
      grid.innerHTML='';
      var any=M.rows.some(function(r){return r.value!==''&&r.value!=null;});
      note.textContent=res.excel?X.excel:res.tooBig?(X.tooBig||T.unsupported):res.ocrFail?X.imgFail:res.noText?X.pdfNoText:res.unsupported?T.unsupported:res.libFail?T.libFail:(any?T.detected:res.pdf&&X.pdfNone?X.pdfNone:T.none);
      M.rows.forEach(function(r){grid.appendChild(rowNode(r,M));});
    }
    body.appendChild(I.mkSel(CAT.sources.map(function(s){return [s.id,s.name+' · '+s.doc];}),M.src?M.src.id:'',function(v){M.setSource(v);draw();},T.pick));
    body.appendChild(note);body.appendChild(grid);draw();
    var copy=null;
    if(folderOn()&&input.file&&!res.excel&&!res.tooBig&&!(opt&&opt.fromFolder)&&!(opt&&opt.replace)){   /* a file we did not open is not copied either */
      var lb=el('label','fv-copy');copy=document.createElement('input');copy.type='checkbox';copy.checked=false;lb.appendChild(copy);lb.appendChild(txt('span','',X.copyAsk));body.appendChild(lb);
    }
    var ft=el('div','ob-ft');
    var sk=el('button','ob-b gh',X.skip);sk.type='button';sk.onclick=function(){var after=opt&&opt.fromFolder?skipFile(input.name,input.size):Promise.resolve();return after.then(function(){close();if(done)done();});};
    var sv=el('button','ob-b pri',T.save);sv.type='button';sv.onclick=function(){sv.disabled=true;return M.save(!!(copy&&copy.checked)).catch(function(){sv.disabled=false;toast('!');});};
    ft.appendChild(sk);ft.appendChild(sv);body.appendChild(ft);
  }
  /* confirmed values join the Stage 2 answers already there */
  function applyValues(vals){
    if(!vals||!Object.keys(vals).length)return;
    var s2=state.s2?JSON.parse(JSON.stringify(state.s2)):{};
    Object.keys(vals).forEach(function(k){var v=vals[k];if(KO&&['healthIns','carIns','employmentInsured','propertyOwned'].indexOf(k)>-1)v=!!(+v);s2[k]=v;});
    I.setS2(s2);
    if(state.s1||state.key)I.persist();
  }

  /* ------------------------------------------------------------------ vault screen */
  function openVault(){
    needKey(function(){
      Promise.all([loadManifest(),folderInit(),opfs()]).then(function(r){renderVault(r[2]);});
    });
  }
  function reread(rec,dir){
    var got=rec.stored&&dir?readFile(dir,rec.id+'.enc').then(decBytes).then(function(u8){return new File([u8],rec.name);})
      :folderHandle.getFileHandle(rec.name).then(function(h){return h.getFile();});
    return got.then(function(f){importOne(f,openVault,{replace:rec});}).catch(function(){toast('!');});
  }
  function forget(rec,dir){
    manifest=manifest.filter(function(x){return x.id!==rec.id;});
    if(rec.stored&&dir)removeFile(dir,rec.id+'.enc');                                                   /* the copy this site made, in the browser */
    if(rec.stored&&folderOn())folderHandle.getDirectoryHandle('ROR-vault').then(function(d){return removeFile(d,rec.id+'.enc');}).catch(function(){});   /* and the encrypted copy it once put in the folder. Originals are never removed. */
    return saveManifest().then(openVault);
  }
  function renderVault(dir){
    open(function(m){
      var body=el('div','ob-body fv-vault');body.appendChild(el('div','ob-eb','<i class="ph ph-folder" aria-hidden="true"></i> '+T.title));body.appendChild(el('p','ob-h',T.lead));
      var stt=el('div','fv-st');
      var fo=el('div','','<span>'+T.folder+'</span>');fo.appendChild(txt('b',folderOn()?'ok':'warn',HAS_FSA?(folderOn()?(folderHandle.name||X.folderName):folderState==='prompt'?X.needPerm:T.folderNone):T.folderNA));stt.appendChild(fo);
      if(HAS_FSA){var fb=el('div','');fb.style.justifyContent='flex-end';fb.style.gap='6px';
        var lb=el('button','ob-b gh sm',folderOn()?X.change:folderState==='prompt'?T.folderRelink:T.folderLink);lb.type='button';lb.onclick=function(){(folderState==='prompt'?folderRelink():folderLink()).then(function(){openVault();}).catch(function(e){if(!(e&&e.name==='AbortError'))toast(X.folderFail||'!');});   /* closing the picker is the visitor's choice: nothing to say */};fb.appendChild(lb);
        if(folderOn()){var sb=el('button','ob-b gh sm',T.folderScan);sb.type='button';sb.onclick=scanNow;fb.appendChild(sb);}
        stt.appendChild(fb);}
      stt.appendChild(el('p','',HAS_FSA&&!folderOn()?X.folderHow:X.keepNote));
      var olderN=manifest.filter(function(r){return r.stored;}).length;if(olderN)stt.appendChild(el('p','',X.older(olderN)));
      body.appendChild(stt);
      var list=el('div','fv-list');
      if(!manifest.length)list.appendChild(el('div','ob-note',T.empty));
      manifest.slice().reverse().forEach(function(rec){
        var src=sourceOf(rec.source);
        var it=el('div','fv-item'),head=el('div','');head.appendChild(txt('b','',rec.name));head.appendChild(txt('small','',(src?src.name+' · '+src.doc:X.noSrc)+' · '+new Date(rec.at).toLocaleDateString()));it.appendChild(head);
        var acts=el('div','acts');
        if((rec.stored&&dir)||(rec.inFolder&&folderOn())){var rp=el('button','',T.reparse);rp.type='button';rp.onclick=function(){return reread(rec,dir);};acts.appendChild(rp);}
        var dl=el('button','',T.del);dl.type='button';dl.onclick=function(){return forget(rec,dir);};acts.appendChild(dl);
        it.appendChild(acts);
        var ch=el('div','fv-chips');Object.keys(rec.values||{}).forEach(function(k){ch.appendChild(txt('span','',(Object.prototype.hasOwnProperty.call(CAT.fields,k)?CAT.fields[k]:k).replace(/\s*\(.*\)$/,'')+' '+labelOf(k,rec.values[k])));});it.appendChild(ch);
        list.appendChild(it);
      });
      body.appendChild(list);
      if(manifest.length)body.appendChild(el('p','ob-h',X.delNote));
      var ft=el('div','ob-ft');
      var gd=el('button','ob-b gh',T.guide);gd.type='button';gd.onclick=openGuide;ft.appendChild(gd);
      var right=el('div','');right.style.cssText='display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end';
      var ct=el('button','ob-b nv',T.cert);ct.type='button';ct.onclick=openCert;right.appendChild(ct);
      if(manifest.length||(state.s2&&Object.keys(state.s2).length)){var pv=el('button','ob-b nv',T.prev);pv.type='button';pv.onclick=function(){usePrevious(m,pv);};right.appendChild(pv);}
      var add=el('button','ob-b pri',T.add);add.type='button';add.onclick=function(){pickFiles(false);};right.appendChild(add);
      var ps=el('button','ob-b gh',X.paste);ps.type='button';ps.onclick=openPaste;right.appendChild(ps);
      var sh=el('button','ob-b gh',X.shot);sh.type='button';sh.onclick=function(){pickFiles(true);};right.appendChild(sh);
      ft.appendChild(right);body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ------------------------------------------------------------------ "download from the provider": the provider page opens in a new tab,
     the user signs in there with their own certificate / simple-auth and downloads the record. Nothing runs on our server:
     the browser cannot log in to another site for the user, so the device-side path is open → download → read here. */
  var URLS={hometax_income:'https://www.hometax.go.kr/',hometax_biz:'https://www.hometax.go.kr/',nhis_visits:'https://www.nhis.or.kr/',nhis_check:'https://hi.nhis.or.kr/',nhis_qual:'https://www.nhis.or.kr/',
    nps:'https://csa.nps.or.kr/',employment24:'https://www.work24.go.kr/',gov24_property:'https://www.gov.kr/',car365:'https://www.car365.go.kr/',police_accident:'https://minwon.police.go.kr/',
    kcb_nice:'https://www.allcredit.co.kr/',credit4u:'https://www.credit4u.or.kr/',accountinfo:'https://www.payinfo.or.kr/',insurance:'https://cont.insure.or.kr/',pension_portal:'https://100lifeplan.fss.or.kr/',carhistory:'https://www.carhistory.or.kr/'};
  var certOpened=false;
  function scanNow(){folderScan().then(function(fs){if(!fs.length){toast(T.scanNone);return;}toast(T.scanFound(fs.length));importFiles(fs,{fromFolder:true});}).catch(function(){toast(T.scanNone);});}
  function linkOf(s){return KO?URLS[s.id]:s.url;}   /* official pages only */
  function openCert(){
    needKey(function(){loadManifest().then(function(){open(function(m){
      var body=el('div','ob-body fv-guide');body.appendChild(el('div','ob-eb','<i class="ph ph-lock-key" aria-hidden="true"></i> '+T.cert));body.appendChild(el('p','ob-h',T.certLead));
      var after=el('div','ob-note ok',T.certAfter);after.hidden=!certOpened;
      CAT.groups.forEach(function(g){body.appendChild(el('h4','',g[1]));CAT.sources.filter(function(s){return s.g===g[0];}).forEach(function(s){
        var row=el('div','fv-src fv-cert');row.appendChild(el('div','','<b>'+s.name+' · '+s.doc+'</b><div class="how">'+s.how+'</div>'));
        var u=linkOf(s);var b=el('button','ob-b '+(u?'nv':'gh')+' sm',u?T.certOpen:T.certApp);b.type='button';
        b.onclick=function(){if(u)window.open(u,'_blank','noopener,noreferrer');certOpened=true;b.textContent=T.certOpened;b.className='ob-b gh sm';after.hidden=false;};
        row.appendChild(b);body.appendChild(row);});});
      body.appendChild(after);
      var ft=el('div','ob-ft');var bk=el('button','ob-b gh',T.back);bk.type='button';bk.onclick=openVault;ft.appendChild(bk);
      if(HAS_FSA&&folderOn()){var sc=el('button','ob-b nv',T.certScan);sc.type='button';sc.onclick=scanNow;ft.appendChild(sc);}
      var add=el('button','ob-b pri',T.add);add.type='button';add.onclick=function(){pickFiles(false);};ft.appendChild(add);
      body.appendChild(ft);m.appendChild(body);
    });});});
  }
  /* coming back from the provider tab: on a device with a linked folder, pick up what was just downloaded.
     Only from the vault or the provider list: a confirm screen the visitor is filling in is never replaced. */
  document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&certOpened&&folderOn()&&(document.querySelector('.fv-vault')||document.querySelector('.fv-guide')))folderScan().then(function(fs){if(fs.length){toast(T.scanFound(fs.length));importFiles(fs,{fromFolder:true});}}).catch(function(){});});
  /* "use previous records": score what has been confirmed so far. Each record was merged into Stage 2 when it was applied. */
  function usePrevious(m,btn){
    if(!(state.s2&&Object.keys(state.s2).length)){toast(T.prevNone);return;}
    if(!state.s1){toast(T.prevNeed1);return;}
    I.computeStage2(m,btn);
  }
  function openGuide(){
    open(function(m){
      var body=el('div','ob-body fv-guide');body.appendChild(el('div','ob-eb','<i class="ph ph-folder" aria-hidden="true"></i> '+T.guide));
      CAT.groups.forEach(function(g){body.appendChild(el('h4','',g[1]));CAT.sources.filter(function(s){return s.g===g[0];}).forEach(function(s){var u=KO?null:s.url;body.appendChild(el('div','fv-src','<b>'+s.name+' · '+s.doc+'</b><div class="how">'+s.how+'</div><div class="meta">'+T.typesLbl+': '+s.types.join(', ').toUpperCase()+(s.feeds.length?' · '+T.feedsLbl+': '+s.feeds.map(function(k){return (Object.prototype.hasOwnProperty.call(CAT.fields,k)?CAT.fields[k]:k).replace(/\s*\(.*\)$/,'');}).join(', '):'')+(u?' · <a href="'+u+'" target="_blank" rel="noopener noreferrer">'+X.link+'</a>':'')+'</div>'));});});
      var ft=el('div','ob-ft');ft.style.justifyContent='center';var bk=el('button','ob-b gh',KO?'보관함으로':'Back to vault');bk.type='button';bk.onclick=openVault;ft.appendChild(bk);body.appendChild(ft);m.appendChild(body);
    });
  }

  window.RORFiles={open:openVault,cert:openCert,importFiles:importFiles,addText:addText,addImage:addImage,guide:openGuide,sources:CAT.sources,extract:extract,guessSource:guessSource,manifest:function(){return manifest;},records:function(){return loadManifest();},sizeLimit:function(ext){return IMG_EXT.indexOf(ext)>-1?LIMITS.pdf:limitFor(ext);},scanNew:scanNew,newCount:function(){return newFound.filter(function(f){return !isKnown(f.name,f.size);}).length;},reset:function(){manifest=null;skipped=[];newFound=[];},   /* after a restore or a lock the list is read from storage again */
    /* the inner pieces, for the tests in tools/us/files-page.test.js */
    _test:{saveRecord:saveRecord,skipFile:skipFile,isKnown:isKnown,scan:folderScan,linkFolder:linkTo,rowNode:rowNode,limits:LIMITS,csvRows:csvRows,pdfPaths:PDF,last:function(){return lastModel;},
      model:function(input,res,srcId){return makeModel(input,res,srcId,null,null);}}};
})();
