/* ROR Labs — landing page behaviours. Started by the device core (ror-core.js), which hands over window.ROREngine while the page scripts load.
   Stage 1: 8 self-reported questions, scored on the device.
   Stage 2: connected data (credit, tax income & job, loans, health-insurance visits, cover) → sharper score,
            computed by a no-store server endpoint when reachable, otherwise on the device.
   Inputs stay on the device (localStorage + optional backup file). The server keeps only score, band,
   bucketed factors and a pseudonymous token. */
(function(){
  'use strict';
  /* three significant figures: an expected yearly loss is not known to the won */
  function sig3(n){n=+n||0;if(!n)return 0;var e=Math.floor(Math.log10(Math.abs(n)))-2,p=Math.pow(10,Math.max(0,e));return Math.round(n/p)*p;}
  var E=window.ROREngine; if(!E){console.warn('ROREngine missing');return;}
  var KO = /^ko/i.test(document.documentElement.lang||'') || /[가-힣]/.test((document.querySelector('.hero h1')||{}).textContent||'');
  var API = (window.ROR_API_BASE||'')+'/api'; /* the native app sets ROR_API_BASE to https://rorlabs.ai */
  /* safety rank: where the index falls among 10,000 simulated adults built from public statistics
     (U.S.: staywith tools/scale/population.js, county-weighted; KR: rorlabs-ai 배포/tools/scale/population.js; seed 20261203). Not real users. The table is the index at every 1% of that
     population; rank 1 is the safest. Regenerate it whenever the engine scale changes. */
  var RANK_Q=KO?[63,74.1,75.9,77.1,78.2,79,79.8,80.5,81.2,81.8,82.4,83,83.5,84.1,84.7,85.2,85.8,86.3,86.8,87.4,87.9,88.4,89,89.6,90.1,90.7,91.2,91.8,92.4,93,93.7,94.3,95,95.6,96.3,97,97.7,98.4,99.1,99.8,100.6,101.4,102.2,103.1,104,105,106.1,107.2,108.3,109.5,110.8,112,113.4,114.7,116,117.2,118.4,119.7,120.9,122.2,123.4,124.6,125.9,127.2,128.5,129.9,131.5,133.2,134.9,136.7,138.6,140.4,142.2,144.2,146.3,148.4,150.4,152.6,154.8,157.1,159.4,161.9,164.4,167.2,170.4,173.9,177.8,181.8,186.1,191.2,197,203.9,212,221.6,233.5,249.2,268.9,297.9,346,441.8,896.5]
    :[71.3,81.7,84.2,86,87.5,88.8,89.9,91,92,92.9,93.9,94.7,95.6,96.5,97.3,98.3,99,99.9,100.7,101.5,102.3,103,103.8,104.5,105.3,106,106.7,107.4,108.1,108.8,109.5,110.2,110.9,111.6,112.3,113,113.8,114.5,115.2,116,116.8,117.6,118.4,119.2,120.1,121,121.8,122.8,123.7,124.7,125.7,126.8,127.8,128.9,130,131.2,132.4,133.7,134.9,136.1,137.5,139,140.4,141.8,143.3,144.8,146.4,147.9,149.6,151.2,153,154.7,156.5,158.4,160.2,162.2,164.2,166.3,168.4,170.6,172.8,175.1,177.6,180.2,183.1,186.1,189.2,192.9,197,201.7,206.7,212.8,220.3,229,240.5,255.3,275.5,304.2,351.8,450.7,1134.8];
  function rankOf(idx){var q=RANK_Q,n=q.length-1;if(!(idx>q[0]))return 1;if(idx>=q[n])return 10000;for(var i=1;i<=n;i++){if(idx<q[i]){var f=(i-1+(idx-q[i-1])/(q[i]-q[i-1]))/n;return Math.max(1,Math.min(10000,Math.round(f*10000)));}}return 10000;}
  /* the index is the yearly loss as a share of yearly income, times 1,200: index / 12 = % of yearly income */
  function incPct(r){return (Math.round(r.idx/12*10)/10).toFixed(1);}

  /* ------------------------------------------------------------------ copy */
  var T = KO ? {
    close:'닫기', exit:'나가기', back:'이전', backAria:'이전 화면으로 돌아가기', next:'다음', done:'점수 보기', pick:'하나를 고르세요',
    reAskTitle:'한 가지만 다시 답해 주세요', reAskHint:'이 질문의 보기가 바뀌었어요. 지금 건강에 가장 가까운 것을 다시 골라 주세요. 다른 답은 그대로예요.',
    s1Title:'질문 8개', step:function(i){return '질문 '+i+' / 8';},
    q:[
      {type:'agesex',t:'나이와 성별은?',hint:'만 나이 기준이에요. 숫자를 직접 쓰거나 목록에서 고르세요.',ph:'예: 47',pick:'목록에서 고르기',sex:['남성','여성']},
      /* staywith.tech asks for a U.S. ZIP code on every page, and takes no Korean address (2026-12-08) */
      {type:'zip',t:'우편번호(ZIP)는?',hint:'카운티의 공공 통계를 찾는 데 써요. 찾기는 기기 안에서 하고, 우편번호는 저희에게 보내지 않아요.',ph:'ZIP 코드',wait:'우편번호 목록을 불러오는 중…',none:'그 우편번호를 찾지 못했어요. 숫자를 확인하거나 아래에서 지역 유형을 고르세요.',fail:'우편번호 목록을 불러오지 못했어요. 사는 지역 유형을 골라 주세요.',stateOnly:' (주 평균)',alt:'미국 밖이거나 말하고 싶지 않다면 지역 유형을 고르세요',altT:'어떤 곳에 사세요?',altBack:'우편번호로 다시 찾기',find:'ZIP 찾기',findT:'우편번호 찾기',findX:'닫기',findLead:'주와 카운티를 고른 뒤 우편번호를 누르세요. 카운티를 찾는 데만 쓰니 같은 카운티의 어느 우편번호든 결과가 같아요. 목록은 기기 안에 있고, 고른 우편번호는 저희에게 보내지 않아요.',findState:'주 또는 준주',findCounty:'카운티',findCodes:'이 카운티의 우편번호',findFail:'우편번호 목록을 불러오지 못했어요. 잠시 뒤 다시 해 주세요.',findUsps:'정확한 주소의 우편번호가 필요하면 USPS.com에서 찾아보세요 (새 탭)',o:['대도시 (도심)','교외','중간 규모 도시','작은 마을','시골']},
      {type:'opts',t:'하는 일은?',o:['사무·관리','전문직(의료·법률·회계)','IT·개발','영업·서비스','교육·연구','의료·돌봄(간호·요양)','현장·생산·건설','운전·배달·운송','자영업·소상공인','공무원·공공기관','예술·프리랜서','학생','주부·가사','구직·무직','은퇴'],hours:{t:'일주일에 보통 몇 시간 일해요?',o:['20시간 이하','21~34시간','35~40시간','41~47시간','48시간 이상'],hint:'초과근무를 포함해 주세요. 모르면 고르지 않고 다음으로 넘어가도 돼요.'}},
      {type:'opts',t:'함께 사는 사람은?',o:['혼자','배우자','배우자와 자녀','배우자와 자녀 2인 이상','부모님','배우자와 부모님','배우자와 부모님과 자녀','배우자와 부모님과 자녀 2인 이상']},
      {type:'income',t:'월 소득은?',hint:'세전 월 소득, 만 원 단위예요. 숫자를 쓰거나 구간을 고르세요.',ph:'예: 420',unit:'만 원',pick:'구간에서 고르기',brackets:[['100만 원 미만',80],['100~200만 원',150],['200~300만 원',250],['300~400만 원',350],['400~500만 원',450],['500~700만 원',600],['700~1,000만 원',850],['1,000만 원 이상',1200],['1,500만 원 이상',1800]]},
      {type:'opts',t:'요즘 건강은?',o:['아주 좋음','좋음','보통','좋지 않음','아주 좋지 않음']},
      {type:'assets',t:'모아 둔 돈과 투자는?',hint:'대략의 금액을 만 원 단위로 적어 주세요. 없으면 0.',unit:'만 원',fields:[['dep','예·적금'],['stock','주식'],['deriv','옵션·선물'],['coin','코인']]},
      {type:'opts',t:'지금 사는 집은?',o:['자가','전세','부분전세(반전세)','월세'],deposit:{t:'보증금은 어떻게 지키고 있나요?',o:['전세보증보험에 가입했어요','1순위예요 (전입신고·확정일자, 선순위 대출 없음)','선순위 대출이 있거나 보증금이 집값의 80%를 넘어요'],hint:'등기부등본의 을구(근저당)와 확정일자를 보면 알 수 있어요. 모르면 고르지 않고 넘어가도 돼요. 그러면 전세 세입자 평균으로 계산해요.'}}
    ],
    resTitle:'1단계 · 내가 입력한 정보로 본 결과', resBand:'오차 범위', resEl:'1년에 예상되는 손해',
    resTop:'돈이 가장 많이 나가는 곳 3가지',
    resIdx:'위험 지수', incLine:function(p){return '연소득의 '+p+'% 손실위험';}, rankLine:function(n){return '안전 순위 '+n.toLocaleString('ko-KR')+'위 / 1만 명';},
    resIdxNote:'지수를 12로 나누면 연소득의 몇 %를 잃을 위험인지가 돼요. 지수 100이면 연소득의 8.3%예요. 낮을수록 좋아요. 안전 순위는 통계로 만든 가상의 성인 1만 명과 비교한 참고값이에요.',
    resNote:'이 계산은 지금 이 브라우저 안에서만 이루어졌어요. 질문 8개로 낸 값이라 오차 범위가 넓어요. 2단계에서 내 정보를 더하면 내 사정이 숫자에 더 반영돼요.',
    apply:'내 화면에 반영', share:'공유 카드 만들기', retry:'다시 답하기', goStage2:'2단계 · 찐위험 보기',
    s2Title:'2단계 · 나의 모든 정보로 찐위험', s2Lead:'금융·투자·세금·건강 정보를 더하면 내 사정이 숫자에 더 반영돼요. 오차 범위가 꼭 좁아지는 것은 아니에요. 기관 앱에서 내려받은 파일을 넣거나, 확인한 값을 직접 적으면 돼요.', s2DeviceNote:'<i class="ph ph-lock" aria-hidden="true"></i> 불러온 정보는 내 기기에만 저장돼요. 파일과 값은 기기 밖으로 나가지 않고, 점수 계산도 기기 안에서 해요.', s2FormLead:'각 기관 앱에서 확인한 값을 넣어 주세요. 입력한 값은 내 기기에만 저장돼요.',
    s2Sources:[['credit','신용점수·대출·보증','KCB · NICE · 크레딧포유'],['tax','소득·직장','국세청 홈택스'],['bank','예금·대출·금융투자·카드','은행·증권·카드 (어카운트인포)'],['nhis','진료·건강검진·투약','건강보험공단 · 나의건강기록'],['ins','보험·연금','내보험다보여 · 통합연금포털 · 국민연금'],['mobility','운전·차량·사고','티맵 · 카히스토리 · 자동차365'],['life','생활 기록','걸음 수 · 스크린타임 · 통신사']],
    s2Files:'기관에서 내려받기 · 내 파일 보관함', s2Device:'계산: 내 기기에서 (파일은 기기 밖으로 나가지 않아요. 값은 잠근 사본을 켰을 때만, 잠긴 채로 맡겨져요)',
    s2Manual:'직접 입력으로 계속', s2Saved:'이 기기에 저장된 값으로 계산', s2Need1:'먼저 1단계 질문 8개에 답해 주세요. 2단계는 그 위에 정보를 더해요.', s2Start1:'1단계 시작',
    s2Groups:[
      {k:'credit',t:'신용점수',f:[['credit','신용점수 (0~1000)','num','예: 820']]},
      {k:'tax',t:'국세청 소득·직장',f:[['annualIncome','연소득 (만 원)','num','예: 5200'],['jobType','직장 형태','sel',['정규직','계약직','자영업','프리랜서','무직']],['tenure','재직 기간 (년)','num','예: 6']]},
      {k:'bank',t:'은행·증권 (예금·대출·금융투자)',f:[['deposits','예·적금 잔액 (만 원)','num','예: 3000'],['invest','금융투자 평가액 · 주식·펀드·채권 (만 원)','num','예: 1500'],['derivCoin','옵션·선물·코인 평가액 (만 원)','num','예: 200'],['loanBalance','대출 잔액 (만 원)','num','예: 12000'],['monthlyRepay','월 상환액 (만 원)','num','예: 85']]},
      {k:'nhis',t:'국민건강보험공단',f:[['visits','최근 1년 진료 횟수','num','예: 4'],['chronic','만성질환','sel',['없음','1개','2개 이상']]]},
      {k:'ins',t:'보험',f:[['healthIns','실손·건강보험 가입','sel',['아니오','예']],['carIns','자동차·운전자보험 가입','sel',['아니오','예']]]},
      {k:'pension',t:'연금·고용보험',f:[['pensionMonthly','국민연금 예상 월 수령액 (만 원)','num','예: 95'],['employmentInsured','고용보험 가입','sel',['아니오','예']]]},
      {k:'mobility',t:'운전·차량',f:[['drivingScore','운전점수 (티맵 등, 0~100)','num','예: 82'],['accidents','최근 3년 사고 건수','num','예: 0']]},
      {k:'life',t:'건강·생활 기록',f:[['steps','하루 평균 걸음 수','num','예: 6500'],['screenHours','하루 스마트폰 사용 시간','num','예: 4.5'],['propertyOwned','거주 주택 소유(등기)','sel',['아니오','예']]]}
    ],
    s2Keep:'이 기기에 저장해서 다음에도 쓰기', s2NoConsent:'서버로 보내지 않았어요 · 지수를 서버에 보관하는 칸을 켜지 않았어요', s2NotKept:'입력한 값은 저장하지 않았어요. 이 페이지를 닫으면 사라져요.', s2Compute:'찐위험 계산', s2Computing:'계산 중…',
    s2ResTitle:'2단계 · 찐위험 점수', s2Vs:'1단계보다', s2Where:{secure:'계산: 저장하지 않는 서버에서 처리 후 즉시 삭제',local:'계산: 내 기기에서 (서버 연결 안 됨)'},
    s2Synced:'서버에 반영됨 · 지수, 오차 범위, 9개 영역 지수, 위험 구간, 그룹 표시. 입력한 값은 보내지 않아요', s2NotSynced:'서버 반영 대기 · 연결되면 자동으로 보내요', s2Stored:'입력값은 이 기기에 저장됐어요 (잠근 사본을 켰다면 잠긴 채로 서버에도 있어요)',
    s2Edit:'값 수정', backup:'백업 파일 내려받기', restore:'백업 파일 불러오기', restored:'백업을 불러왔어요',
    chTitle:'내 위험 지수', chLead:'두 가지 방식으로 볼 수 있어요.', ch1:'1단계 · 내가 입력한 정보로', ch2:'2단계 · 나의 모든 정보로 찐위험', chNone:'아직 없음', chGo1:'질문 8개 시작', chGo2:'정보 연결·입력', chView:'자세히', chBand:'오차',
    shareTitle:'공유 카드', shareHint:'점수와 오차 범위, 영역 이름만 들어갑니다. 입력값은 카드에 들어갈 수 없어요.',
    amt:'예상 손해 금액도 넣기', export:'카드 이미지로 저장', studio:'스튜디오에서 더 꾸미기', exported:'저장했어요. 카드 이미지는 내 기기에만 있습니다.',
    curr:function(n){return '₩'+sig3(n).toLocaleString('ko-KR');},
    month:(function(){var d=new Date();return d.getFullYear()+'년 '+(d.getMonth()+1)+'월';})(), cardTop:'위험 지수', cardSub:'100 = 연소득의 8.3% · 낮을수록 안전', cardFoot:'내 기기에서 계산했어요', strongest:'가장 안전', working:'손보는 중', rankTile:'안전 순위',
    mods:{M1:'건강',M2:'사고',M3:'교통',M4:'돈',M5:'집',M6:'범죄·보안',M7:'재해·환경',M8:'마음·관계',M9:'법·제도'},
    grades:{'safe+':'매우 안전','safe':'안전','ok':'양호','watch':'주의','risk':'위험','risk+':'매우 위험'},
    whyTitle:'지수는 이렇게 나왔어요', whyHead:['영역','지수','비중','손해 몫'],
    whyRule:'지수를 12로 나누면 연소득의 몇 %를 잃을 위험인지가 돼요. 지수 100이면 연소득의 8.3%, 지수 60이면 5%예요. 이 기준선은 고정이라 다른 사람이 어떻든 움직이지 않고, 낮을수록 좋아요. 안전 순위만 다른 사람과 비교한 값인데, 실제 사용자가 아니라 통계로 만든 가상의 성인 1만 명과 비교해요. 영역별 예상 손해는 각 위험의 전국 1인당 손해를 내 연 소득에 맞춰 계산해요. 같은 위험이라도 소득이 크면 손해 금액이 커요. 영역 지수를 그대로 다 더하면 종합 지수가 돼요.',
    whyEx:'아직 질문에 답하지 않아 예시 프로필의 값입니다.', whyMine:'내가 입력한 정보로 계산한 값입니다.', whyBtn:'질문 8개로 내 지수 내기',
    stTitle:'이번 주 요약',
    stories:[
      {k:'교통',v:'+0.9',t:'교통이 1년에 ₩33,000 더 나가요',d:'출퇴근 운전이 주 9시간에서 11시간으로 늘었고, 그중 야간 비율이 30%예요. 노출시간이 이 영역 손해의 38%를 차지합니다.'},
      {k:'갱신',v:'↻',t:'위험 계산 기준이 새로워졌어요',d:'이번 달 최신 통계로 내 기기에서 다시 계산했어요. 지수 변화는 0.1 이내였어요.'},
      {k:'호우',v:'<i class="ph ph-umbrella" aria-hidden="true"></i>',t:'집중호우 예보가 있었어요',d:'주거 영역에 짧은 노출이 있었지만 지수는 그대로예요. 지하 주차장 침수 이력이 없는 동네예요.'},
      {k:'이번 달',v:'−0.4',t:'이번 달 전체는 지수 0.4 내려갔어요',d:'돈 −0.7, 건강 −0.3, 범죄·보안 −0.3이 교통 +0.9를 덮었어요. 비상자금이 늘어난 게 가장 컸어요.'},
      {k:'마음',v:'3.6',t:'마음·관계는 8주째 안정',d:'지수 3.6. 고립·직장 압박·돌봄 부담 지표가 모두 기준 안에 있어요. 주 1회 관계 시간을 유지 중이에요.'}
    ],
    askTitle:'물어보기',
    /* the three answers that are facts about this site, in its own words; the rest is worked out in ror-ask.js */
    askFacts:{
      how:function(r){return '지수를 12로 나누면 연소득의 몇 %를 잃을 위험인지가 돼요. 지수 100이면 연소득의 8.3%고, 이 선은 고정이라 다른 사람이 어떻든 안 움직여요. 낮을수록 좋아요. 지금 내 지수 '+Math.round(r.idx)+'에서는 연소득의 '+incPct(r)+'%고, 이 지수는 영역 지수를 그대로 다 더한 값이에요. 돈으로는 1년에 '+T.curr(r.el)+'이에요.';},
      rank:function(r){return '통계로 만든 가상의 성인 1만 명 중에서 '+rankOf(r.idx).toLocaleString('ko-KR')+'번째로 안전해요. 실제 사용자 순위가 아니라, 나이·지역·소득 분포를 공개 통계에 맞춰 만든 1만 명과 비교한 참고값이에요.';},
      data:function(){return '입력값은 이 브라우저에만 있어요. 마지막 질문에서 보관에 동의했을 때만 서버에 지수·오차 범위·위험 구간·가명 토큰이 가요. 피드 맨 아래 "영수증"에서 확인하고, 동의를 철회할 수 있어요. 「잠근 사본 맡겨 두기」를 켠 경우에만, 내 비밀구절로 잠근 사본이 서버에 보관돼요(우리는 열 수 없어요).';}
    },
    upDone:'공감했어요', upUndo:'공감을 취소했어요', cmTitle:'댓글', cmHint:'댓글은 코호트 이름으로만 달려요. 이름·프로필은 없어요.', cmPh:'댓글 쓰기…', cmSend:'올리기',
    cmSeed:[['서울 · 40대 · 사무직','주 2회 재택으로 바꾸고 다음 달에 +9 나왔어요.'],['경기 · 30대 · 운전·배달','저는 야간만 줄였는데 +7. 낮 운전은 그대로.'],['서울 · 50대 · 사무직','기차 통근 3주째. 아직 재계산 전이라 기다리는 중.']],
    addDone:'내 할 일에 담았어요', addDup:'이미 담겨 있어요', listTitle:'내 할 일', listEmpty:'아직 담은 게 없어요.', listNote:'이 목록은 이 브라우저에만 있어요.', listBtn:'할 일',
    saveDone:'저장했어요', saveUndo:'저장을 취소했어요', shareDone:'링크를 복사했어요', shareTitleEv:'ROR Labs · 근거 글',
    rcTitle:'내 개인정보 (데이터 영수증)', rcAgree:'동의한 내용', rcLeft:'서버가 보관하는 것', rcStay:'이 기기에만 있는 것', rcNone:'아직 없음',
    rcLeftRows:function(s){return s.synced?[['가명 토큰','····'+s.token.slice(-4)],['점수·오차 범위 ('+(s.stage2?'1·2단계':'1단계')+')','있음'],['영역 지수','9개'],['위험 구간 (금액 아님)','상위 3개'],['그룹 표시 (나라·나이대·직업군)','있음'],['소득·건강·상세 주소·입력값','없음'],['2단계 입력값','보내지 않음']]:[];},
    rcStayRows:function(s){return [['1단계 답변',s.s1?'있음':'없음'],['2단계 연결·입력값',s.s2?'있음':'없음'],['계산된 점수',s.res?'있음':'없음'],['내 할 일',s.list+'개'],['저장한 글',s.saved+'개'],['공감·댓글',s.reacts+'개'],['내 기준 가중치',s.myw?'있음':'없음']];},
    rcNote:'소득·건강 정보와 상세 주소는 서버에 가지 않아요. 알림이나 장소 연결을 켜면 카운티 코드와 주 이름이 저장돼요. 알림을 켜면 알림 받는 브라우저 정보 옆에 익명 번호가 함께 저장돼요. 이 번호는 알림과 제휴 안내를 모두 켰을 때만 서버에서 계정과 이어져요.',
    hcLabel:'건강 영역 지수를 포함한 내 지수를 ROR Labs 서버에 보관해서 비슷한 사람들과 비교할 수 있게 할게요. 선택 사항이에요. 체크하지 않아도 결과는 볼 수 있어요.', hcLink:'소비자 건강정보 처리방침', hcRow:'서버에 내 지수 보관(건강 포함)', hcOn:'동의함', hcOff:'동의 안 함', hcGrant:'서버에 지수 보관하기', hcWithdraw:'동의 철회하고 서버에서 지우기', hcGranted:'이제 서버에 지수를 보관해요.', hcWithdrawn:'동의를 철회했어요. 서버의 지수 기록을 지웠어요.', hcFail:'서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.', hcCounty:function(n){return '내 카운티('+n+')도 함께 보관할게요. 이것도 선택 사항이에요.';}, hcCountyAdd:'카운티도 보관하기', hcCountyDrop:'카운티는 그만 보관하기', hcCountyAdded:'이제 카운티도 보관해요.', hcCountyDropped:'이제 카운티는 보관하지 않아요.',
    delTitle:'전부 삭제할까요?', delBody:'답변, 연결한 정보와 파일, 지수 결과, 할 일, 저장한 글, 공감·댓글, Gut Check 게임 기록을 이 브라우저에서 지워요. 서버에 있는 내 지수 기록, 계정(복구 봉인 포함), 맡겨 둔 잠근 사본, 알림 등록, 장소 목록도 함께 지워요. 이 계정을 다른 기기에서도 쓰고 있다면 그 기기에서도 계정을 쓸 수 없게 돼요. 이 컴퓨터에서 직접 고른 폴더(ROR-vault)의 파일은 남으니 직접 지워 주세요.', delYes:'네, 전부 삭제', delNo:'취소', delDone:'전부 지웠어요.', delFail:'서버에 연결하지 못해 아무것도 지우지 않았어요. 다시 시도해 주세요.', delLocked:'데이터가 잠겨 있어요. 기기 간에 장소를 연결했다면, 잠금을 먼저 풀어야 서버의 장소 목록도 지울 수 있어요.',
    vTitle:'내 정보 잠그기', vLead:'1단계 답변과 2단계 정보를 이 기기에 암호화해 저장해요. 비밀구절은 서버로 보내지 않아요. 잊으면 보안 질문 다섯 개의 답으로 이 기기에서, 또는 이메일로 되찾을 수 있어요.', vMigrate:'이전에 저장한 정보가 아직 암호화되지 않았어요. 비밀구절을 만들면 지금 바로 잠급니다.',
    vPass:'비밀구절 (6자 이상)', vPass2:'한 번 더', vCreate:'잠그고 저장', vShort:'6자 이상 20자 이내로 만들어 주세요', vMismatch:'두 비밀구절이 달라요', vSkip:'암호화 없이 저장 (권장하지 않음)', vHint:'한글, 영문, 숫자, 기호 다 돼요. 띄어쓰기도 괜찮아요. 확인 칸은 눈 모양을 눌러 보이게 할 수 있어요.', vShow:'비밀구절 보기', vHide:'비밀구절 숨기기',
    vUnlockTitle:'내 정보 열기', vUnlockLead:'이 기기에 암호화되어 있는 내 정보를 열려면 비밀구절을 입력하세요.', vUnlock:'열기', vWrong:'비밀구절이 맞지 않아요', vForgot:'잊었어요 · 전부 지우고 새로 시작', vForgotConfirm:'비밀구절 없이는 복구할 수 없어요. 이 기기의 정보를 모두 지우고 새로 시작할까요?',
    vLockNow:'지금 잠그기', vLocked:'잠갔어요. 다음엔 비밀구절로 여세요.', vUnlocked:'열었어요', vChange:'비밀구절 변경', vChanged:'비밀구절을 바꿨어요', vNavLock:'내 정보 열기', vNavUnlock:'잠그기 · 나가기',
    vRow:'암호화 저장', vOn:'켜짐 · AES-256, 비밀구절로 잠금', vOff:'꺼짐 · 암호화 없이 저장됨', vNoCrypto:'이 브라우저는 암호화를 지원하지 않아요', vSaved:'암호화해서 저장했어요',
    saveNote:'이 점수는 아직 저장되지 않았어요. 저장하지 않으면 페이지를 닫을 때 답변과 점수가 사라져요.', saveBtn:'가입하고 저장하기'
  } : {
    close:'Close', exit:'Exit', back:'Back', backAria:'Back to the previous screen', next:'Next', done:'See my index', pick:'Choose one',
    reAskTitle:'One question to answer again', reAskHint:'The choices for this question have changed. Please pick the one that fits you now. Your other answers stay as they are.',
    s1Title:'8 questions', step:function(i){return 'Question '+i+' of 8';},
    q:[
      {type:'agesex',t:'How old are you, and what’s your sex?',hint:'Type your age or choose it from the list.',ph:'e.g., 47',pick:'Choose from list',sex:['Male','Female']},
      {type:'zip',t:'What’s your ZIP code?',hint:'We use it to find public statistics for your county. The lookup happens on your device, so your ZIP code isn’t sent to us.',ph:'ZIP code',wait:'Loading the ZIP code list…',none:'We couldn’t find that ZIP code. Check the number, or pick an area type below.',fail:'We couldn’t load the ZIP code list, so pick the type of area you live in.',stateOnly:' (state average)',alt:'Outside the U.S., or prefer not to say? Pick an area type instead',altT:'What kind of area do you live in?',altBack:'Use my ZIP code instead',find:'Find ZIP', findT:'Find your ZIP code', findX:'Close', findLead:'Pick your state and county, then tap a ZIP code. We only use it to find your county, so any ZIP code in your county gives the same result. The list is on your device, and the ZIP code you pick is not sent to us.', findState:'State or territory', findCounty:'County', findCodes:'ZIP codes in this county', findFail:'We couldn’t load the ZIP code list. Try again in a moment.', findUsps:'Need the ZIP code for an exact address? Look it up at USPS.com (opens in a new tab)',o:['Big city (downtown)','Suburbs','Mid-size city','Small town','Rural area']},
      {type:'opts',t:'What do you do for work?',o:['Office / admin','Professional (medical, legal, finance)','Tech / engineering','Sales / customer service','Education / research','Healthcare / caregiving','Trades / manufacturing / construction','Driving / delivery / trucking','Self-employed / small business','Government / public sector','Creative / freelance','Student','Stay-at-home parent / homemaker','Unemployed / job hunting','Retired']},
      {type:'opts',t:'Who do you live with?',o:['I live alone','Spouse or partner','Spouse/partner + 1 child','Spouse/partner + 2 or more kids','Parents','Spouse/partner + parents','Spouse/partner, parents + 1 child','Spouse/partner, parents + 2 or more kids']},
      {type:'income',t:'What’s your monthly income?',hint:'Before taxes, in dollars. Type a number or choose a range.',ph:'e.g., 5200',unit:'$ / month',pick:'Choose a range',brackets:[['Under $2,000',1500],['$2,000–$3,000',2500],['$3,000–$4,000',3500],['$4,000–$5,000',4500],['$5,000–$7,000',6000],['$7,000–$10,000',8500],['$10,000–$15,000',12000],['$15,000+',18000]]},
      {type:'opts',t:'How’s your health these days?',o:['Excellent','Very good','Good','Fair','Poor']},
      {type:'assets',t:'How much do you have in savings and investments?',hint:'Rough dollar amounts are fine. Enter 0 if none.',unit:'$',fields:[['dep','Savings & CDs'],['stock','Stocks'],['deriv','Options / futures'],['coin','Crypto']]},
      {type:'opts',t:'Do you own or rent your home?',o:['Own','Rent (lump-sum deposit lease)','Rent (deposit plus monthly rent)','Rent'],show:[0,3]}
    ],
    resTitle:'Stage 1 · based on your answers', resBand:'Range', resEl:'Expected loss per year', resTop:'Your top 3 risks',
    resIdx:'Risk index', incLine:function(p){return p+'% of yearly income at risk';}, rankLine:function(n){return 'Safety rank '+n.toLocaleString('en-US')+' of 10,000';},
    resIdxNote:'Divide the index by 12 and you get the share of your yearly income you could lose in a year. An index of 100 is 8.3%. Lower is better. The safety rank compares you with 10,000 simulated U.S. adults built from public statistics. It’s a reference, not a ranking of real users.',
    resNote:'Calculated in this browser. Your answers are not sent to us. An anonymous index record is sent only if you ticked the box to keep it on our server. Eight answers give a wide range; in Stage 2 your own records replace our estimates.',
    apply:'Show it on this page', share:'Make a share card', retry:'Start over', goStage2:'Stage 2 · your full picture',
    s2Title:'Stage 2 · your full risk picture, from all your data', s2Lead:'Your credit, work, banking, health and driving records replace our estimates with facts about you, each compared with published U.S. statistics. Upload files you’ve downloaded from each provider, or type in the numbers you see there.', s2DeviceNote:'<i class="ph ph-lock" aria-hidden="true"></i> Everything you add is stored only on this device. Files and numbers never leave it, and your score is calculated here too.', s2FormLead:'Enter the numbers you see in each provider’s app. They’re stored only on this device.',
    s2Sources:[['credit','Credit score','credit bureaus · your bank or card app','https://www.annualcreditreport.com/'],['tax','Income & work','tax records · pay stubs','https://www.irs.gov/payments/online-account-for-individuals'],['bank','Accounts & investments','banks · brokerages'],['loan','Variable-rate debt','card statements · your lender'],['health','Chronic conditions & health coverage','your insurer’s portal · HealthCare.gov · Medicare.gov',['https://www.healthcare.gov/','https://www.medicare.gov/']],['mobility','Driving record & auto insurance','state DMV · your insurer','https://www.usa.gov/motor-vehicle-services'],['ui','Unemployment insurance','state unemployment office · pay stubs','https://www.dol.gov/general/topic/unemployment-insurance'],['rules','Taxes and rule changes','last year’s tax return · HealthCare.gov','https://www.irs.gov/individuals/get-transcript']],
    s2Find:'Where to find it', s2Changed:'What changed your number', s2SrcWord:'Source', s2Approx:'approximate', s2Assumed:'weight set by us', s2Loss:'loss', s2Same:'· about the same',
    s2NoWork:'Not working: no work adjustments.', s2NoDrive:'You don’t drive: no driving adjustments.', s2NoTenure:'Years at your job: only 10 years or more has a published figure, so no adjustment.', s2NoClass:'Type of employer: already counted in your Stage 1 answer about your work.',
    s2Cov:{young:[[0,'Private insurance'],[1,'Medicaid or other public only'],[2,'None']],old:[[3,'Medicare only'],[4,'Medicare + private'],[5,'Medicare + Medicaid or other public']]},
    s2Lbl:{usChronic:function(x){return 'Chronic conditions · '+(x.c?'two or more':'none or one');},
      usCoverage:function(x){return 'Health coverage · '+({'private':'private insurance','public':'public only',none:'none',medicare:'Medicare only',medicarePrivate:'Medicare + private',medicarePublic:'Medicare + other public'}[x.kind]||'');},
      usWorkClass:function(x){return 'Employer · '+(['private company','government','self-employed'][x.wc]||'');},
      usUI:function(x){return 'Unemployment insurance · '+(x.covered?'covered':'not covered');},
      usTenure:function(x){return x.years+' years at current job';},
      usPriorCrash:function(x){return (x.n>=3?'3 or more crashes':x.n===1?'1 crash':x.n+' crashes')+' in the last 3 years';},
      usCarIns:function(x){return 'Auto insurance · '+(x.insured?'insured':'none');},
      usCredit:function(x){return 'Credit score '+x.score;},
      assets2:function(x){return 'Your balances · '+x.months+' months of expenses';},invest2:function(){return 'Your investments · expected yearly loss';},macro2:function(){return 'The dollar and loan rates, with your Stage 2 answers';},law2:function(){return 'Rule changes over the next year';}},
    s2SrcOf:{usChronic:'Agency for Healthcare Research and Quality',usCoverage:'Agency for Healthcare Research and Quality',usWorkClass:'U.S. Bureau of Labor Statistics',usUI:'U.S. Department of Labor',usTenure:'National Bureau of Economic Research',usPriorCrash:'California Department of Motor Vehicles',usCarIns:'National Highway Traffic Safety Administration · Insurance Research Council',usCredit:'Federal Reserve Board',macro2:'Federal Reserve Board · Federal Reserve Bank of Boston · U.S. Bureau of Labor Statistics',law2:'Official federal and state rules, listed in the Legal area'},
    s2Files:'Download from the provider · my file vault', s2Device:'Calculated on your device (files never leave it; numbers leave only inside a locked copy, if you turned that on)',
    s2Manual:'Enter it manually instead', s2Saved:'Use the numbers saved on this device', s2Need1:'Answer the 8 Stage 1 questions first. Stage 2 builds on them.', s2Start1:'Start Stage 1',
    s2Groups:[
      {k:'credit',t:'Credit',f:[['credit','Credit score (300–850)','num','e.g., 720','credit']]},
      {k:'tax',t:'Income & work',f:[['annualIncome','Annual income ($)','num','e.g., 62000'],['workClass','Type of employer','sel',['Private company','Government','Self-employed','Not working'],'workClass'],['tenure','Years at current job','num','e.g., 6','tenure']]},
      {k:'bank',t:'Banking & investments',f:[['deposits','Checking & savings ($)','num','e.g., 30000'],['invest','Investments · stocks, funds, bonds ($)','num','e.g., 15000'],['derivCoin','Options, futures & crypto ($)','num','e.g., 2000']]},
      {k:'loan',t:'Loans',n:'Add up the credit card balances you carry, any home equity line or other line of credit, and an adjustable-rate mortgage if its rate can change within a year.',f:[['floatLoan','Variable-rate debt ($)','num','0 if none','macro']]},
      {k:'health',t:'Health',f:[['chronic2','Chronic conditions being treated','sel',['None or one','Two or more'],'chronic'],['coverage','Health coverage','cov',null,'coverage']]},
      {k:'mobility',t:'Driving',f:[['carCover','Auto insurance','sel',['Yes','No','I don’t drive'],'carIns'],['accidents','Crashes in the past 3 years','num','e.g., 0','priorCrash']]},
      {k:'ui',t:'Unemployment insurance',f:[['uiCovered','Covered by unemployment insurance','sel',['No','Yes'],'ui']]},
      {k:'rules',t:'Taxes and rule changes',f:[['filing','How you file your federal taxes','sel',['Single or married filing separately','Married filing jointly','Head of household'],'law'],['spouseIncome','Spouse’s annual income, if you file jointly ($)','num','0 if none','law'],['market','Marketplace plan with a premium tax credit','sel',['No','Yes'],'law'],['taxSize','People on your tax return','num','e.g., 3','law'],['gasMonth','Gallons of gas you buy a month','num','e.g., 40','law']]}
    ],
    s2Keep:'Save on this device for next time', s2NoConsent:'Not sent to the server · you did not tick the box to keep your index there', s2NotKept:'Your entries were not saved. They are gone when you close this page.', s2Compute:'Get my Stage 2 number', s2Computing:'Calculating…',
    s2ResTitle:'Stage 2 · your number from your own records', s2Vs:'vs. Stage 1', s2Where:{secure:'Calculated on a server that stores nothing, then deleted',local:'Calculated on your device (server unreachable)'},
    s2Synced:'Sent to server · index, range, nine area indexes, risk bands and group label. Not your entries', s2NotSynced:'Waiting to sync · sends automatically when you’re online', s2Stored:'Your entries are saved on this device (and inside your locked copy, if you turned that on)',
    s2Edit:'Edit numbers', backup:'Download backup file', restore:'Restore from backup', restored:'Backup restored',
    chTitle:'Your Risk Index', chLead:'Two ways to see it.', ch1:'Stage 1 · based on your answers', ch2:'Stage 2 · full picture from all your data', chNone:'Not yet', chGo1:'Start the 8 questions', chGo2:'Connect or enter data', chView:'Details', chBand:'range',
    shareTitle:'Share card', shareHint:'Index, grade and area names only. Your entries can never appear on a card.',
    amt:'Include expected loss', export:'Save card as image', studio:'Open the studio', exported:'Saved. The image exists only on your device.',
    curr:function(n){return '$'+Math.round(n).toLocaleString('en-US');},
    month:(function(){var d=new Date();return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]+' '+d.getFullYear();})(), cardTop:'Risk Index', cardSub:'100 = 8.3% of yearly income · lower is safer', cardFoot:'Calculated on my device', strongest:'Safest', working:'Working on', rankTile:'Safety rank',
    mods:{M1:'Health',M2:'Accidents',M3:'Driving',M4:'Money',M5:'Home',M6:'Crime',M7:'Disaster',M8:'Mind',M9:'Legal'},
    grades:{'safe+':'Very safe','safe':'Safe','ok':'OK','watch':'Watch','risk':'At risk','risk+':'High risk'},
    whyTitle:'How your index was calculated', whyHead:['Area','Index','Weight','Share of loss'],
    whyRuleUS:'Divide the index by 12 and you get the share of your yearly income you could lose in a year: 100 is 8.3%, 60 is 5%. That line is fixed and doesn’t move when other people change, and lower is better. Only the safety rank compares you with others, and those others are 10,000 simulated U.S. adults built from public statistics, not real users. Each area’s expected loss is the national loss per adult scaled to your annual income, so the same risk costs more in dollars when you earn more. Add up the area indices and you get your total.',
    whyRule:'Divide the index by 12 and you get the share of your yearly income you could lose in a year: 100 is 8.3%, 60 is 5%. That line is fixed and doesn’t move when other people change, and lower is better. Only the safety rank compares you with others, and those others are 10,000 simulated U.S. adults built from public statistics, not real users. Each area’s expected loss is the national loss per adult scaled to your annual income, so the same risk costs more in dollars when you earn more. Add up the area indices and you get your total.',
    whyEx:'You haven’t answered yet, so these are numbers from a sample profile.', whyMine:'Calculated from what you entered.', whyBtn:'Get my index in 8 questions',
    stTitle:'Example week',
    stories:[
      {k:'Driving',v:'+0.9',t:'Driving costs you $43 more a year',d:'Your commute went from 9 to 11 hours of driving a week, 30% of it at night. Time on the road is 38% of this area’s expected loss.'},
      {k:'Update',v:'↻',t:'The risk model was updated',d:'Recalculated on your device with this month’s statistics. The index moved less than 0.1.'},
      {k:'Rain',v:'<i class="ph ph-umbrella" aria-hidden="true"></i>',t:'A heavy-rain alert came in',d:'Brief exposure in the home area; index unchanged.'},
      {k:'Month',v:'−0.4',t:'You’re down 0.4 for the month',d:'Money −0.7, health −0.3 and crime −0.3 outweighed driving +0.9. Lower is better.'},
      {k:'Mind',v:'7.5',t:'Mind & relationships: steady for 8 weeks',d:'Index 7.5. Isolation, work stress and caregiving load are all within your normal range.'}
    ],
    askTitle:'Ask',
    /* the three answers that are facts about this site, in its own words; the rest is worked out in ror-ask.js */
    askFacts:{
      how:function(r){return 'Divide the index by 12 and you get the share of your yearly income you could lose in a year: 100 is 8.3%. That line is fixed, so it doesn’t move when other people change. Lower is better. Your '+Math.round(r.idx)+' is '+incPct(r)+'% of your yearly income, or '+T.curr(r.el)+' a year, and it’s the area indices added up.';},
      rank:function(r){return 'Among 10,000 simulated U.S. adults built from public statistics, you’re number '+rankOf(r.idx).toLocaleString('en-US')+' from the safest. It’s a reference, not a ranking of real users.';},
      data:function(){return 'Your answers stay in this browser. The server keeps your index, its range, risk bands and a pseudonymous token only if you agreed on the last question. Your data receipt at the bottom of the feed shows what was sent, and you can withdraw consent there. Only if you turn on “Keep a locked copy”, a copy locked with your passphrase is kept on our server (we can’t open it).';}
    },
    upDone:'Upvoted', upUndo:'Upvote removed', cmTitle:'Comments', cmHint:'Comments show a group name only.', cmPh:'Write a comment…', cmSend:'Post',
    cmSeed:[['Sample · 40s · office','Two remote days a week, +9 the next month.'],['Sample · 30s · delivery','I just cut back on night driving: +7.'],['Sample · 50s · office','Week three on the train. Waiting for the recalculation.']],
    addDone:'Added to my list', addDup:'Already on your list', listTitle:'My list', listEmpty:'Nothing here yet.', listNote:'This list is saved only in this browser.', listBtn:'List',
    saveDone:'Saved', saveUndo:'Removed from saved', shareDone:'Link copied', shareTitleEv:'ROR Labs · The research',
    rcTitle:'My privacy (data receipt)', rcAgree:'What you agreed to', rcLeft:'Kept on our server', rcStay:'Only on this device', rcNone:'Nothing yet',
    rcLeftRows:function(s){return s.synced?[['Pseudonymous token','····'+s.token.slice(-4)],['Index & range ('+(s.stage2?'Stages 1 & 2':'Stage 1')+')','yes'],['Nine area indices','yes'],['Risk bands (no dollar amounts)','top 3'],['Group label (country, state'+(s.county?', county':'')+', age range, type of work)','yes'],['Income, health, street address, your entries','never'],['Stage 2 entries','never']]:[];},
    rcStayRows:function(s){return [['Stage 1 answers',s.s1?'yes':'none'],['Stage 2 data',s.s2?'yes':'none'],['Calculated results',s.res?'yes':'none'],['My list',s.list],['Saved posts',s.saved],['Upvotes & comments',s.reacts],['My own weights',s.myw?'yes':'none']];},
    rcNote:'Your income, health details and street address never reach the server. If you turn on alerts or sync places, a county code and state are stored (never a ZIP code or coordinates). With alerts on, your anonymous number is stored next to the browser that gets them. The number is tied to your account there only if you turn on both alerts and business offers.',
    hcLabel:'Keep my index on ROR Labs’ server, including my health area index and my state, so I can compare with people like me. This is optional. You’ll see your result either way.', hcLink:'Consumer Health Data Privacy Policy', hcRow:'Index kept on our server (incl. health)', hcOn:'Yes, you agreed', hcOff:'No', hcGrant:'Keep my index and state on the server', hcWithdraw:'Withdraw consent and delete it', hcGranted:'Your index will be kept on the server.', hcWithdrawn:'Consent withdrawn. Your index was deleted from our server.', hcFail:'Couldn’t reach the server. Please try again.', hcCounty:function(n){return 'Keep my county ('+n+') too, so county groups can open. Also optional: leave it off and only your state is kept.';}, hcCountyAdd:'Keep my county too', hcCountyDrop:'Stop keeping my county', hcCountyAdded:'Your county will be kept too.', hcCountyDropped:'Your county is no longer kept.',
    delTitle:'Delete everything?', delBody:'This removes your answers, connected data and files, index results, list, saved posts, reactions and Gut Check game record from this browser, and deletes your index, your account, any locked copy you kept and your alert subscription from the server. If you use this account on other devices, it stops working there too. Files in a folder you chose on this computer stay there; delete that folder yourself.', delYes:'Yes, delete everything', delNo:'Cancel', delDone:'Deleted.', delFail:'Couldn’t reach the server, so nothing was deleted. Please try again.', delLocked:'Your data is locked. If you linked your places between devices, unlock first so that list can be deleted from the server too.',
    vTitle:'Lock my data', vLead:'Your Stage 1 answers and Stage 2 data are encrypted on this device. Your passphrase is not sent to the server. If you forget it, your five security answers bring it back, on this device or by email.', vMigrate:'Data you saved earlier isn’t encrypted yet. Create a passphrase to lock it now.',
    vPass:'Passphrase (6+ characters)', vPass2:'Re-enter passphrase', vCreate:'Lock and save', vShort:'Use 6 to 20 characters', vMismatch:'The passphrases don’t match', vSkip:'Save without encryption (not recommended)', vHint:'Any characters work: letters, numbers, symbols, even spaces. Tap the eye icon to show the second box.', vShow:'Show passphrase', vHide:'Hide passphrase',
    vUnlockTitle:'Unlock my data', vUnlockLead:'Enter your passphrase to open the data encrypted on this device.', vUnlock:'Unlock', vWrong:'Incorrect passphrase', vForgot:'Forgot it? Erase and start over', vForgotConfirm:'Without the passphrase, nothing can be recovered. Erase this device’s data and start over?',
    vLockNow:'Lock now', vLocked:'Locked. Use your passphrase next time.', vUnlocked:'Unlocked', vChange:'Change passphrase', vChanged:'Passphrase changed', vNavLock:'Unlock my data', vNavUnlock:'Lock · sign out',
    vRow:'Encrypted storage', vOn:'On · AES-256, passphrase-locked', vOff:'Off · saved unencrypted', vNoCrypto:'This browser can’t encrypt data', vSaved:'Encrypted and saved',
    saveNote:'Your result isn’t saved yet. If you close this page without saving, your answers and result will be lost.', saveBtn:'Sign up to save it'
  };

  /* ------------------------------------------------------------------ storage & state */
  function ls(k,v){try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||'null');if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));}catch(e){return null;}}
  function uuid(){if(window.crypto&&crypto.randomUUID)return crypto.randomUUID();return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(c){var r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16);});}
  var state={i:0,s1:null,s2:null,r1:null,r2:null,list:ls('ror-list')||[],saved:ls('ror-saved')||{},ups:ls('ror-ups')||{},cm:ls('ror-cm')||{},token:ls('ror-token'),synced:ls('ror-synced')||null,where:null,vault:ls('ror-vault')||null,key:null,locked:false,plain:false,needsMigration:false};
  if(!state.token){state.token=uuid();ls('ror-token',state.token);}
  var CRYPTO=!!(window.crypto&&crypto.subtle&&window.TextEncoder);
  var draft={assets:{}},s2draft={};
  function hydrate(){draft=state.s1?JSON.parse(JSON.stringify(state.s1)):{assets:{}};s2draft=state.s2?JSON.parse(JSON.stringify(state.s2)):{};state.r1=state.s1?E.stage1(state.s1):null;state.r2=(state.s1&&state.s2)?E.stage2(state.s1,state.s2):null;}
  if(state.vault){state.locked=true;}
  else{var lg1=ls('ror-s1'),lg2=ls('ror-s2');if(lg1||lg2){state.s1=lg1;state.s2=lg2;state.plain=true;state.needsMigration=CRYPTO;}}
  hydrate();

  /* ---- Encrypted Vault: PBKDF2-SHA256 (250k) → AES-256-GCM, passphrase never leaves the device ---- */
  var enc=new TextEncoder(),dec=new TextDecoder();
  function b64(u8){var s='';for(var i=0;i<u8.length;i++)s+=String.fromCharCode(u8[i]);return btoa(s);}
  function unb64(str){var b=atob(str),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;}
  /* sealed on-device lists (index history, visit log): never in the backup file or the vault blob */
  var sealed=window.RORSealed?window.RORSealed.create({ls:ls,subtle:crypto.subtle,getKey:function(){return state.key;},getVault:function(){return state.vault;}}):null;
  if(sealed)sealed.loadAll();
  function deriveKey(pass,salt){return crypto.subtle.importKey('raw',enc.encode(pass.normalize?pass.normalize('NFC'):pass),'PBKDF2',false,['deriveKey']).then(function(km){return crypto.subtle.deriveKey({name:'PBKDF2',salt:salt,iterations:250000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);});}
  function keptS2(){return state.s2Temp?null:state.s2;} /* entries the visitor chose not to save stay in memory only */
  function vaultWrite(){ /* encrypt {s1,s2} with the in-memory key */
    if(!state.key)return Promise.reject(new Error('locked'));
    var iv=crypto.getRandomValues(new Uint8Array(12));var data=enc.encode(JSON.stringify({s1:state.s1,s2:keptS2(),pl:state.places||null,t:Date.now()}));
    return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},state.key,data).then(function(ct){state.vault={v:1,kdf:'PBKDF2-SHA256-250k',salt:state.vault.salt,iv:b64(iv),ct:b64(new Uint8Array(ct))};ls('ror-vault',state.vault);ls('ror-s1',null);ls('ror-s2',null);state.plain=false;state.needsMigration=false;if(window.RORKeep)window.RORKeep.changed();if(window.RORAuto)window.RORAuto.unlocked();return sealed?sealed.resealAll():undefined;});
  }
  function vaultCreate(pass){var salt=crypto.getRandomValues(new Uint8Array(16));return deriveKey(pass,salt).then(function(k){state.key=k;state.vault={salt:b64(salt)};state.locked=false;return vaultWrite();});}
  function vaultOpen(pass){var v=state.vault;return deriveKey(pass,unb64(v.salt)).then(function(k){return crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(v.iv)},k,unb64(v.ct)).then(function(pt){var o=JSON.parse(dec.decode(pt));state.key=k;state.s1=o.s1||null;state.s2=o.s2||null;state.s2Temp=false;state.places=o.pl||null;state.locked=false;hydrate();if(window.RORKeep)window.RORKeep.opened();if(window.RORAuto)window.RORAuto.unlocked();if(healthStale())askHealthSoon(1200);return sealed?sealed.loadAll().then(function(){if(window.RORWeek){window.RORWeek.record();if(window.RORWeek.watchStart)window.RORWeek.watchStart();}}):undefined;});});}
  function vaultLock(){state.key=null;if(window.RORWeek&&window.RORWeek.watchStop)window.RORWeek.watchStop();if(sealed)sealed.clear();state.s1=null;state.s2=null;state.s2Temp=false;state.places=null;state.locked=!!state.vault;hydrate();applied=null;updateLockBadge();if(window.RORFiles&&window.RORFiles.reset)window.RORFiles.reset();try{document.dispatchEvent(new CustomEvent('ror:lock'));}catch(e){}}
  function persistSensitive(cb){ /* save s1/s2 on device; sets up the vault on first use */
    if(!CRYPTO||state.plain&&!state.vault&&state.skipVault){ls('ror-s1',state.s1);ls('ror-s2',keptS2());state.plain=true;cb&&cb();return;}
    if(state.key){vaultWrite().then(function(){updateLockBadge();cb&&cb();});return;}
    /* locked data on this device: ask for its passphrase, never start a new sign-up over it. What was just answered is kept. */
    if(state.vault&&state.locked){var s1=state.s1,s2=state.s2;openUnlock(function(){if(s1)state.s1=s1;if(s2)state.s2=s2;persistSensitive(cb);});return;}
    openSetup(function(){cb&&cb();},false);
  }
  function reopenWith(render){open(function(mm){mm.appendChild(el('div','ob-body'));render(mm);});}
  function gate(fn){return function(){var A=window.RORAccount;if(A&&CRYPTO&&A.needRecovery())return A.recoverySetup(fn);if(state.locked)openUnlock(fn);else fn();};}
  /* an account comes first: sign up before the questions, and from the second visit the five recovery questions before anything else */
  function acctGate(fn){var A=window.RORAccount;if(!A||!CRYPTO)return false;if(A.needRecovery()){A.recoverySetup(fn);return true;}if(state.vault&&state.locked){openUnlock(fn);return true;}if(!A.account()){A.setup(fn,false);return true;}return false;}

  /* the sample shown before anyone answers: a real engine run on an average-wage 40-year-old, so it can never
     drift away from what the engine actually produces. It is counted for the month of the rank table (RANK_MONTH in
     tools/scale/population.js), so its rank, and the numbers written in the page, hold in every month. */
  var EXAMPLE=null;
  function exampleAnswers(){
    return {age:40,sex:'m',occ:0,house:1,income:4500,health:1,housing:0,country:'US',fx:1,regionCat:1,asOf:'2027-01',assets:{dep:12000,stock:6000,deriv:0,coin:0}};
  }
  function example(){
    if(EXAMPLE)return EXAMPLE;
    try{EXAMPLE=E.stage1(exampleAnswers());EXAMPLE.stage=0;}catch(e){EXAMPLE={m:{},mi:{},idx:0,idxLo:0,idxHi:0,grade:'ok',el:0,elMonths:0,top:[],best:'M7',shares:{},stage:0};}
    return EXAMPLE;
  }
  function cur(){return state.r2||state.r1||example();}

  /* ------------------------------------------------------------------ styles */
  var css='.ob-ov{position:fixed;inset:0;background:rgba(17,14,34,.55);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:60;display:flex;align-items:center;justify-content:center;padding:16px}'+
  '.ob-m{width:min(600px,100%);max-height:92vh;max-height:92dvh;overflow:auto;background:var(--surface,#fff);color:var(--ink,#141414);border:1px solid var(--line,#E4E4EA);border-radius:24px;padding:26px 26px 22px;box-shadow:0 30px 80px rgba(0,0,0,.35);position:relative}'+
  /* scrollbar: a thin rounded bar inside the window, clear of its rounded corners. Phones keep their own. */
  '@media (hover:hover) and (pointer:fine) and (forced-colors:none){.ob-ov *::-webkit-scrollbar,.ob-zl *::-webkit-scrollbar{width:12px;height:12px}.ob-ov *::-webkit-scrollbar-button,.ob-zl *::-webkit-scrollbar-button{display:none}.ob-ov *::-webkit-scrollbar-track,.ob-zl *::-webkit-scrollbar-track,.ob-ov *::-webkit-scrollbar-corner,.ob-zl *::-webkit-scrollbar-corner{background:transparent}.ob-ov *::-webkit-scrollbar-thumb,.ob-zl *::-webkit-scrollbar-thumb{border:3px solid transparent;border-radius:999px;background:color-mix(in srgb,var(--muted,#5C5C66) 65%,transparent);background-clip:content-box}.ob-ov *::-webkit-scrollbar-thumb:hover,.ob-zl *::-webkit-scrollbar-thumb:hover{background-color:var(--muted,#5C5C66)}.ob-m::-webkit-scrollbar-track{margin:20px 0}.ob-zl-m::-webkit-scrollbar-track{margin:16px 0}}'+
  '@supports not selector(::-webkit-scrollbar){.ob-ov *,.ob-zl *{scrollbar-width:thin;scrollbar-color:var(--muted,#5C5C66) transparent}}'+
  '.ob-x{position:absolute;top:10px;right:10px;height:var(--btn-h,40px);padding:0 12px 0 14px;border-radius:var(--radius-btn,10px);border:1px solid var(--line,#E4E4EA);background:var(--surface-2,#F6F6F6);color:var(--ink,#141414);font:inherit;font-size:13px;font-weight:700;cursor:pointer;line-height:1;z-index:1;display:inline-flex;align-items:center;gap:6px}.ob-x:hover{border-color:var(--navy,#3F39FC)}.ob-x b{font-size:18px;font-weight:400}.ob-m>.ob-body>.ob-eb:first-child{padding-right:96px;min-height:26px}.ob-pw{position:relative;display:flex;min-width:0}.ob-pw .ob-num{padding-right:48px}.ob-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:var(--muted,#5C5C66);cursor:pointer;display:grid;place-items:center}.ob-eye:hover{background:var(--surface-2,#F6F6F6)}.ob-eye[aria-pressed=true]{color:var(--navy,#3F39FC)}.ob-eye svg{width:20px;height:20px}.ob-pwh{margin-top:8px}'+
  '.ob-eb{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--navy,#3F39FC)}.ob-eb.lg{font-size:18px;letter-spacing:0;text-transform:none;line-height:1.4;margin-bottom:2px}'+
  /* the way back inside a window (backBtn): the same button as the exit, on the other side, with a row of its own */
  '.ob-bk{position:absolute;top:10px;left:26px;height:var(--btn-h,40px);padding:0 16px 0 14px;border-radius:var(--radius-btn,10px);border:1px solid var(--line,#E4E4EA);background:var(--surface-2,#F6F6F6);color:var(--ink,#141414);font:inherit;font-size:15px;font-weight:700;cursor:pointer;line-height:1;z-index:1}.ob-bk:hover{border-color:var(--navy,#3F39FC)}.ob-bk:focus-visible{outline:3px solid var(--blue,#3F39FC);outline-offset:2px}.ob-bk+.ob-body{padding-top:42px}.ob-m>.ob-bk+.ob-body>.ob-eb:first-child{padding-right:0}.ob-q[tabindex]:focus{outline:none}'+
  '.ob-prog{display:flex;gap:5px;margin:12px 0 18px}.ob-prog i{flex:1;height:5px;border-radius:99px;background:var(--line,#E4E4EA)}.ob-prog i.on{background:var(--navy,#3F39FC)}'+
  '.ob-q{font-size:24px;font-weight:800;letter-spacing:-.02em;margin:0 0 4px;line-height:1.2}.ob-h{color:var(--muted,#5C5C66);font-size:13px;margin:0 0 14px;line-height:1.5}'+
  '.ob-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ob-opts.c3{grid-template-columns:1fr 1fr 1fr}.ob-opt{border:1.5px solid var(--line,#E4E4EA);background:var(--surface,#fff);color:var(--ink,#141414);border-radius:14px;padding:13px 14px;font:inherit;font-size:14px;font-weight:600;text-align:left;cursor:pointer;transition:border-color .12s,background .12s}'+
  '.ob-opt:hover{border-color:var(--navy,#3F39FC)}.ob-opt.on{border-color:var(--navy,#3F39FC);background:var(--navy-soft,#DAE0FE)}.ob-opt:focus-visible,.ob-b:focus-visible{outline:3px solid var(--blue,#3F39FC);outline-offset:2px}'+
  '.ob-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ob-num,.ob-sel{border:1.5px solid var(--line,#E4E4EA);background:var(--surface,#fff);color:var(--ink,#141414);border-radius:14px;padding:13px 14px;font:inherit;font-size:17px;font-weight:700;width:100%;min-width:0}.ob-num:focus,.ob-sel:focus{outline:none;border-color:var(--navy,#3F39FC)}.ob-num.bad{border-color:var(--bad,#C63B3B)}.ob-num::-webkit-outer-spin-button,.ob-num::-webkit-inner-spin-button{-webkit-appearance:none}.ob-num{-moz-appearance:textfield}'+
  '.ob-lbl{font-size:12px;color:var(--muted,#5C5C66);margin:10px 0 6px;font-weight:700}.ob-field{display:flex;flex-direction:column}.ob-field .ob-lbl{margin-top:0}.ob-field .u{font-size:11px;color:var(--muted,#5C5C66);margin-top:4px}'+
  '.ob-ft{display:flex;justify-content:space-between;gap:10px;margin-top:20px;flex-wrap:wrap}'+
  '.ob-b{min-height:var(--btn-h,40px);border-radius:var(--radius-btn,10px);padding:8px 18px;font:inherit;font-weight:700;font-size:15px;line-height:1.45;border:1px solid transparent;cursor:pointer;white-space:nowrap}'+
  /* a button whose words are a sentence wraps inside its box instead of running off a phone screen */
  '.ob-b.wrap{white-space:normal;max-width:100%;text-align:left;line-height:1.35;border-radius:18px}'+
  '.ob-zrow{display:flex;gap:10px;align-items:center}.ob-zrow .ob-num{flex:1;min-width:0}.ob-zrow .ob-b{flex:none}'+
  '.ob-zl{position:fixed;inset:0;z-index:61;background:rgba(17,14,34,.55);display:flex;align-items:center;justify-content:center;padding:16px}'+
  '.ob-zl-m{width:min(480px,100%);max-height:86vh;max-height:86dvh;overflow:auto;background:var(--surface,#fff);color:var(--ink,#141414);border:1px solid var(--line,#E4E4EA);border-radius:20px;padding:22px 20px 18px;position:relative;display:grid;gap:12px;box-shadow:0 20px 60px rgba(0,0,0,.35)}'+
  '.ob-zl-m .ob-q{margin:0}.ob-zl-m .ob-x{position:sticky;top:0;right:auto;justify-self:end;margin:-8px -6px -4px 0}.ob-zl-list[hidden]{display:none}.ob-zl-m .ob-h{margin:0}.ob-zl-list{display:flex;flex-wrap:wrap;gap:8px;max-height:216px;overflow:auto;padding:2px}'+
  '.ob-zl-list button{min-width:78px;min-height:44px;border:1.5px solid var(--line,#E4E4EA);background:var(--surface,#fff);color:var(--ink,#141414);border-radius:12px;font:inherit;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;cursor:pointer}'+
  '.ob-zl-list button:hover{border-color:var(--navy,#3F39FC)}.ob-zl-list button:focus-visible,.ob-zl-m a:focus-visible{outline:3px solid var(--blue,#3F39FC);outline-offset:2px}.ob-zl-m a{color:var(--navy,#3F39FC);font-size:14px;text-underline-offset:3px}'+
  '.ob-b.pri{background:var(--accent,#DAE0FE);color:var(--accent-ink,#1A1466)}.ob-b.pri:disabled{opacity:.45;cursor:not-allowed}.ob-b.gh{background:transparent;border-color:var(--line,#E4E4EA);color:var(--ink,#141414)}.ob-b.nv{background:var(--navy,#3F39FC);color:#fff}.ob-b.bad{background:var(--bad,#C63B3B);color:#fff}.ob-b.sm{padding:6px 12px;font-size:13px;min-height:calc(var(--btn-h,40px) - 4px)}'+
  '.ob-res{text-align:center}.ob-big{font-size:clamp(34px,7.4vw,58px);font-weight:800;letter-spacing:-.04em;line-height:1.05;margin-top:6px;font-variant-numeric:tabular-nums}'+
  '.ob-sub{font-size:15px;font-weight:600;color:var(--muted);margin-top:8px}.ob-delta{font-size:15px;font-weight:700;margin-top:4px}.ob-delta.up{color:var(--good,#1C8E5A)}.ob-delta.dn{color:var(--bad,#C63B3B)}.ob-src a.fi{display:inline-block;margin-top:2px;font-size:12px;font-weight:700;color:var(--navy,#3F39FC);text-decoration:underline}.ob-chg{margin-top:14px;border-top:1px solid var(--line,#E4E4EA);padding-top:12px;text-align:left}.ob-chg .k{font-size:12px;font-weight:700;color:var(--muted,#5C5C66);text-transform:uppercase;letter-spacing:.04em;margin-bottom:6px}.ob-chg .r{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:8px 0;border-bottom:1px solid var(--line,#E4E4EA)}.ob-chg .r b{font-size:14px}.ob-chg .r .v{font-size:13px;font-weight:700;white-space:nowrap}.ob-chg .r .v.up{color:var(--good,#1C8E5A)}.ob-chg .r .v.dn{color:var(--bad,#C63B3B)}.ob-chg .r small{grid-column:1/-1;color:var(--muted,#5C5C66);font-size:12px}.ob-chg p{margin:8px 0 0;font-size:13px;color:var(--muted,#5C5C66)}'+
  '.ob-kv{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:18px 0 14px;text-align:left}.ob-kv>div{background:var(--surface-2,#F6F6F6);border-radius:14px;padding:12px 14px}.ob-kv .k{font-size:12px;color:var(--muted,#5C5C66)}.ob-kv .v{font-size:20px;font-weight:800;letter-spacing:-.02em;margin-top:2px;font-variant-numeric:tabular-nums}.ob-kv .full{grid-column:span 2}'+
  '.ob-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.ob-chip{background:var(--navy-soft,#DAE0FE);color:var(--navy,#3F39FC);border-radius:8px;padding:4px 10px;font-size:13px;font-weight:700;border:0;font-family:inherit;cursor:pointer}'+
  
  '.ob-note{font-size:12px;color:var(--muted,#5C5C66);text-align:left;background:var(--surface-2,#F6F6F6);border-radius:12px;padding:10px 12px;margin-top:6px;line-height:1.5}.ob-note.ok{color:var(--good,#1C8E5A)}.ob-note.warn{color:var(--warn,#D98A1C)}'+
  '.ob-res .ob-ft{justify-content:center}'+
  '.ob-src{display:grid;gap:8px;margin-top:12px}.ob-src>div{display:flex;align-items:center;gap:12px;border:1px solid var(--line,#E4E4EA);border-radius:14px;padding:12px 14px}.ob-src i{width:36px;height:36px;border-radius:10px;background:var(--navy-soft,#DAE0FE);display:grid;place-items:center;color:var(--navy,#3F39FC);font-weight:900;font-size:14px;font-style:normal;flex:none}.ob-src b{display:block;font-size:14px}.ob-src small{color:var(--muted,#5C5C66);font-size:12px}.ob-src .st{margin-left:auto;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--surface-2,#F6F6F6);color:var(--muted,#5C5C66);white-space:nowrap}.ob-src .st.on{background:var(--good-soft,#DDF3E6);color:var(--good,#1C8E5A)}'+
  '.ob-certs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}.ob-certs button{border:1.5px solid var(--line,#E4E4EA);background:var(--surface,#fff);color:var(--ink,#141414);border-radius:14px;padding:12px 8px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}.ob-certs button:hover{border-color:var(--navy,#3F39FC)}'+
  '.ob-grp{border:1px solid var(--line,#E4E4EA);border-radius:14px;padding:12px 14px;margin-top:10px}.ob-grp .gt{font-size:13px;font-weight:800;margin-bottom:8px;display:flex;align-items:center;gap:8px}.ob-grp .gt i{width:8px;height:8px;border-radius:50%;background:var(--navy,#3F39FC)}'+
  '.ob-sw{display:flex;align-items:center;gap:8px;font-size:14px;margin-top:12px}.ob-sw input{width:18px;height:18px}.ob-hc{align-items:flex-start;text-align:left;line-height:1.5;margin-top:16px;padding:12px 14px;border-radius:14px;background:var(--surface-2,#F6F6F6)}.ob-hc input{flex:none;margin-top:2px}.ob-hc a{color:var(--blue,#3F39FC)}'+
  '.ob-ch{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px}.ob-ch>div{border:1.5px solid var(--line,#E4E4EA);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:6px}.ob-ch .t{font-size:13px;font-weight:700;color:var(--muted,#5C5C66)}.ob-ch .s{font-size:44px;font-weight:800;letter-spacing:-.04em;line-height:1;font-variant-numeric:tabular-nums}.ob-ch .s small{font-size:13px;color:var(--muted,#5C5C66);font-weight:500;letter-spacing:0;margin-left:6px}.ob-ch .ob-b{margin-top:auto;align-self:flex-start}.ob-ch>div.on{border-color:var(--navy,#3F39FC);background:var(--navy-soft,#DAE0FE)}'+
  '.ob-tbl{width:100%;border-collapse:collapse;font-size:14px;margin-top:10px}.ob-tbl th{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#5C5C66);text-align:left;padding:6px 4px;border-bottom:1px solid var(--line,#E4E4EA)}.ob-tbl td{padding:8px 4px;border-bottom:1px solid var(--line,#E4E4EA);vertical-align:middle;font-variant-numeric:tabular-nums}.ob-tbl td.r{text-align:right;font-weight:700}.ob-bar{height:8px;background:var(--gauge-track,#E4E4EA);border-radius:99px;overflow:hidden;min-width:80px}.ob-bar i{display:block;height:100%;background:var(--navy,#3F39FC);border-radius:99px}.ob-bar i.low{background:var(--warn,#D98A1C)}'+
  '.ob-share .card-share{margin:14px auto 0;max-width:340px}.ob-skins{display:flex;gap:10px;justify-content:center;margin-top:14px}.ob-skins button{width:38px;height:38px;border-radius:50%;border:2px solid var(--line,#E4E4EA);cursor:pointer}.ob-skins button.on{border-color:var(--ink,#141414)}.ob-skins .aurora{background:linear-gradient(160deg,#2A16C8,#3F39FC 55%,#09B9FB)}.ob-skins .ink{background:linear-gradient(160deg,#201E1E,#201E1E)}.ob-skins .paper{background:linear-gradient(160deg,#F6F6F6,#DAE0FE)}.ob-msg{font-size:13px;color:var(--good,#1C8E5A);text-align:center;min-height:18px;margin-top:8px}'+
  '.ob-st{background:linear-gradient(160deg,#201E1E,#2A16C8);color:#fff;border:0;padding:0;overflow:hidden;width:min(420px,100%);aspect-ratio:9/16;max-height:92vh;max-height:92dvh;display:flex;flex-direction:column;user-select:none}.ob-st .ob-x{background:rgba(255,255,255,.18);border-color:transparent;color:#fff}'+
  '.ob-stp{display:flex;gap:4px;padding:14px 14px 0}.ob-stp i{flex:1;height:3px;border-radius:99px;background:rgba(255,255,255,.3);overflow:hidden}.ob-stp i b{display:block;height:100%;width:0;background:#fff}.ob-stp i.done b{width:100%}.ob-stp i.run b{animation:obst 8s linear forwards}@keyframes obst{from{width:0}to{width:100%}}'+
  '.ob-sth{padding:16px 22px 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.8}.ob-stb{flex:1;display:flex;flex-direction:column;justify-content:flex-end;padding:22px 24px 30px}.ob-stv{font-size:88px;font-weight:800;letter-spacing:-.05em;line-height:1}.ob-stt{font-size:24px;font-weight:800;margin-top:14px;letter-spacing:-.02em;line-height:1.2}.ob-std{font-size:15px;opacity:.9;margin-top:10px;line-height:1.5}.ob-stn{position:absolute;top:0;bottom:0;width:35%;cursor:pointer}.ob-stn.l{left:0}.ob-stn.r{right:0}.ob-stb .ob-ft,.ob-stb .ob-stsrc{position:relative;z-index:1}'+
  '.ob-chat{display:flex;flex-direction:column;gap:8px;max-height:46vh;overflow:auto;padding:4px 0;margin-top:10px}.ob-u,.ob-a{max-width:86%;padding:10px 12px;border-radius:16px;font-size:14px;line-height:1.45}.ob-u{align-self:flex-end;background:var(--navy,#3F39FC);color:#fff;border-bottom-right-radius:4px}.ob-a{align-self:flex-start;background:var(--surface-2,#F6F6F6);border-bottom-left-radius:4px}'+
  '.ob-in{display:flex;gap:8px;margin-top:12px}.ob-in input{flex:1;min-width:0;border:1px solid var(--line,#E4E4EA);border-radius:var(--radius-btn,10px);padding:8px 14px;min-height:var(--btn-h,40px);font:inherit;font-size:16px;background:var(--surface,#fff);color:var(--ink,#141414)}'+
  '.ob-cm{display:grid;gap:10px;margin-top:10px;max-height:44vh;overflow:auto}.ob-cm div{background:var(--surface-2,#F6F6F6);border-radius:12px;padding:10px 12px;font-size:14px}.ob-cm b{display:block;font-size:12px;color:var(--muted,#5C5C66);margin-bottom:3px}'+
  '.ob-li{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:8px}.ob-li li{display:flex;justify-content:space-between;align-items:center;gap:10px;background:var(--surface-2,#F6F6F6);border-radius:12px;padding:10px 12px;font-size:14px}.ob-li li b{font-weight:600}.ob-li li span{color:var(--good,#1C8E5A);font-weight:800;white-space:nowrap}.ob-li li button{border:0;background:transparent;color:var(--muted,#5C5C66);cursor:pointer;font-size:16px}'+
  '.ob-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:var(--ink,#141414);color:var(--ground,#fff);padding:12px 18px;border-radius:999px;font-size:14px;font-weight:600;z-index:70;box-shadow:0 10px 30px rgba(0,0,0,.3);opacity:0;transition:opacity .2s;max-width:90vw;text-align:center}.ob-toast.on{opacity:1}'+
  '.react button.on{color:var(--navy,#3F39FC);font-weight:800}.t-score .foot,.t-story .foot,.t-ask .foot,.t-score .big,.hero .story{cursor:pointer}'+
  '@media (max-width:560px){.ob-opts,.ob-opts.c3,.ob-row,.ob-ch,.ob-certs{grid-template-columns:1fr}}'+
  '@media (prefers-reduced-motion:no-preference){.ob-m{animation:obin .22s ease-out}@keyframes obin{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

  /* ------------------------------------------------------------------ modal, toast, helpers */
  function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e;}
  function esc_(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  var lastFocus=null;
  function open(build,mcls){
    close();lastFocus=document.activeElement;
    var ov=el('div','ob-ov'),m=el('div','ob-m'+(mcls?' '+mcls:''));m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');
    var x=el('button','ob-x','<span>'+T.exit+'</span><b>×</b>');x.type='button';x.setAttribute('aria-label',T.exit);x.onclick=function(){close();};
    m.appendChild(x);ov.appendChild(m);document.body.appendChild(ov);document.body.style.overflow='hidden';
    /* no backdrop-click dismiss: a stray tap outside must not throw the answers away */
    document.addEventListener('keydown',esc);
    build(m);
    if(!(history.state&&history.state.ror))try{history.pushState({ror:1},'');}catch(e){}
    var f=m.querySelector('input.ob-num,input,select,button.ob-opt,button.ob-b');if(f&&!m.classList.contains('ob-st'))try{f.focus({preventScroll:true});}catch(e){}m.scrollTop=0;
  }
  function esc(e){if(e.key==='Escape')close();}
  function backBtn(m,fn){var b=el('button','ob-bk','← '+T.back);b.type='button';b.setAttribute('aria-label',T.backAria);b.onclick=function(){fn();};m.appendChild(b);}
  function close(fromPop){var ov=document.querySelector('.ob-ov');if(ov){if(ov._cleanup)ov._cleanup();ov.remove();}document.body.style.overflow='';document.removeEventListener('keydown',esc);if(lastFocus&&lastFocus.focus)try{lastFocus.focus();}catch(e){}
    if(ov&&fromPop!==true&&history.state&&history.state.ror){ignorePop=true;try{history.back();}catch(e){ignorePop=false;}}}
  /* Phone/browser back while a modal is open: step back inside it when it can, otherwise close it. Never leaves the page. */
  var ignorePop=false;
  window.addEventListener('popstate',function(){
    var ov=document.querySelector('.ob-ov'),m=ov&&ov.firstChild;
    if(ignorePop){ignorePop=false;if(ov&&!(history.state&&history.state.ror))try{history.pushState({ror:1},'');}catch(e){}return;}
    if(!ov)return;
    if(m&&m._onBack&&m._onBack()){if(!(history.state&&history.state.ror))try{history.pushState({ror:1},'');}catch(e){}return;}   /* a step back that opened a new window has pushed its own */
    close(true);
  });
  var toastT;function toast(msg){var t=document.querySelector('.ob-toast');if(!t){t=el('div','ob-toast');document.body.appendChild(t);}t.textContent=msg;requestAnimationFrame(function(){t.classList.add('on');});clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove('on');},2400);}
  function num(v){v=parseFloat(String(v).replace(/,/g,''));return isFinite(v)?v:null;}
  function mkNum(ph,val,onin){var n=document.createElement('input');n.type='number';n.inputMode='decimal';n.className='ob-num';n.placeholder=ph||'';if(val!=null&&val!=='')n.value=val;n.addEventListener('input',function(){onin(n.value,n);});return n;}
  function mkSel(opts,val,onch,ph){var s=document.createElement('select');s.className='ob-sel';if(ph){var o0=document.createElement('option');o0.value='';o0.textContent=ph;s.appendChild(o0);}opts.forEach(function(o){var op=document.createElement('option');op.value=o[0];op.textContent=o[1];if(val!=null&&String(val)===String(o[0]))op.selected=true;s.appendChild(op);});s.addEventListener('change',function(){onch(s.value,s);});return s;}

  /* ------------------------------------------------------------------ server client */
  function api(path,body,method,refusals){
    return fetch(API+path,{method:method||'POST',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,credentials:'omit'})
      .then(function(r){
        if(r.ok)return r.json();
        /* a caller that passes refusals=true gets the server's own answer for a refusal ({error:'taken'}, {error:'rate'}…) */
        if(refusals&&r.status>=400&&r.status<500)return r.json().then(function(b){if(b&&typeof b.error==='string')return b;throw new Error('http '+r.status);},function(){throw new Error('http '+r.status);});
        throw new Error('http '+r.status);
      });
  }
  /* consumer health data consent (Washington MHMDA and similar): nothing is kept on the server unless the visitor ticked the box */
  var hcChoice=null,hcTicked=false,hcCty=null;
  function hcOK(){var h=ls('ror-hc');return !!(h&&h.ok);}
  /* county: true or false as chosen, or left out to keep what was chosen before */
  function hcSet(ok,ticked,county){var c=!!ok&&(county==null?hcCounty():!!county);ls('ror-hc',{ok:!!ok,v:ticked||c||hcState()?2:1,c:c,t:Date.now()});}
  /* v 2: ticked under the wording that names the state (2026-12-26). Who agreed before that, and only sees the box ticked
     already, keeps a record without the state */
  function hcState(){var h=ls('ror-hc');return !!(h&&h.ok&&h.v>=2);}
  /* the county has a box of its own (2026-12-26): only who ticked that one has it kept */
  function hcCounty(){var h=ls('ror-hc');return !!(h&&h.ok&&h.c===true);}
  /* the county found from the ZIP code, when it has a name. Not in Connecticut: its ZIP codes lead partly to the former counties and
     partly to the planning regions that replaced them, so neighbors would land in different groups */
  function countyOf(s1){var u=s1&&s1.us;return u&&/^\d{5}$/.test(u.fips||'')&&u.name&&u.st!=='CT'?u:null;}
  function sync(r){ /* only the whitelisted payload leaves the device */
    if(!state.s1||!r||!r.stage||!hcOK())return Promise.resolve(false);
    var p=E.serverPayload(state.token,state.s1,r);if(!hcState())p.cohort_key.region='';else if(hcCounty()&&countyOf(state.s1))p.cohort_key.region=state.s1.us.fips;
    return api('/scores',p).then(function(res){state.synced={t:Date.now(),stage:r.stage,cohort:res.cohort||null};ls('ror-synced',state.synced);return true;}).catch(function(){return false;});
  }

  /* ------------------------------------------------------------------ vault modals */
  var EYE_ON='<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></svg>',EYE_OFF='<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24\"/><line x1=\"1\" y1=\"1\" x2=\"23\" y2=\"23\"/></svg>';
  /* mode 'text': typed characters stay visible (first box). mode 'eye': hidden, with a show/hide toggle (confirm + unlock boxes). */
  function passField(ph,mode){var i=document.createElement('input');i.type=mode==='text'?'text':'password';i.className='ob-num';i.style.fontSize='16px';i.placeholder=ph;i.autocomplete=mode==='text'?'off':'new-password';i.autocapitalize='off';i.spellcheck=false;i.setAttribute('aria-label',ph);i.box=i;
    if(mode!=='eye')return i;
    var w=el('div','ob-pw'),b=el('button','ob-eye',EYE_OFF);b.type='button';b.setAttribute('aria-label',T.vShow);b.setAttribute('aria-pressed','false');b.tabIndex=-1;
    b.onclick=function(){var show=i.type==='password';i.type=show?'text':'password';b.innerHTML=show?EYE_ON:EYE_OFF;b.setAttribute('aria-label',show?T.vHide:T.vShow);b.setAttribute('aria-pressed',String(show));try{i.focus();}catch(e){}};
    w.appendChild(i);w.appendChild(b);i.box=w;return i;}
  function openSetup(cb,migrating){
    if(window.RORAccount)return window.RORAccount.setup(cb,migrating);
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-lock" aria-hidden="true"></i> '+T.vTitle));body.appendChild(el('p','ob-h',(migrating||state.needsMigration?T.vMigrate+' ':'')+T.vLead));
      var p1=passField(T.vPass,'text'),p2=passField(T.vPass2,'eye');var row=el('div','ob-row');row.appendChild(p1.box);row.appendChild(p2.box);body.appendChild(row);body.appendChild(el('p','ob-h ob-pwh',T.vHint));
      var err=el('div','ob-note warn','');err.hidden=true;body.appendChild(err);
      var ft=el('div','ob-ft');var go=el('button','ob-b pri',T.vCreate);go.type='button';
      function submit(){var a=p1.value,b=p2.value;if(a.length<6){err.textContent=T.vShort;err.hidden=false;return;}if(a!==b){err.textContent=T.vMismatch;err.hidden=false;return;}go.disabled=true;
        var salt=crypto.getRandomValues(new Uint8Array(16));
        deriveKey(a,salt).then(function(k){state.key=k;state.vault={salt:b64(salt)};state.locked=false;return vaultWrite();}).then(function(){updateLockBadge();toast(T.vSaved);close();cb&&cb();}).catch(function(){go.disabled=false;err.textContent=T.vNoCrypto;err.hidden=false;});}
      go.onclick=submit;p2.addEventListener('keydown',function(e){if(e.key==='Enter')submit();});
      var sk=el('button','ob-b gh sm',T.vSkip);sk.type='button';sk.onclick=function(){state.skipVault=true;ls('ror-s1',state.s1);ls('ror-s2',keptS2());state.plain=true;state.needsMigration=false;close();cb&&cb();};
      ft.appendChild(sk);ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });
  }
  function openUnlock(cb){
    if(window.RORAccount)return window.RORAccount.unlock(cb);
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-lock" aria-hidden="true"></i> '+T.vUnlockTitle));body.appendChild(el('p','ob-h',T.vUnlockLead));
      var p1=passField(T.vPass,'eye');p1.autocomplete='current-password';body.appendChild(p1.box);var err=el('div','ob-note warn',T.vWrong);err.hidden=true;body.appendChild(err);
      var ft=el('div','ob-ft');var go=el('button','ob-b pri',T.vUnlock);go.type='button';
      function submit(){if(!p1.value||go.disabled)return;go.disabled=true;vaultOpen(p1.value).then(function(){updateLockBadge();applyToPage(cur());toast(T.vUnlocked);close();cb&&cb();}).catch(function(){go.disabled=false;err.hidden=false;p1.select();});}
      go.onclick=submit;p1.addEventListener('keydown',function(e){if(e.key==='Enter')submit();});
      ft.style.justifyContent='flex-end';ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });
  }
  function openChangePass(){
    if(window.RORAccount)return window.RORAccount.changePass();
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb','<i class="ph ph-lock" aria-hidden="true"></i> '+T.vChange));
      var p1=passField(T.vPass,'text'),p2=passField(T.vPass2,'eye');var row=el('div','ob-row');row.appendChild(p1.box);row.appendChild(p2.box);body.appendChild(row);body.appendChild(el('p','ob-h ob-pwh',T.vHint));
      var err=el('div','ob-note warn','');err.hidden=true;body.appendChild(err);
      var ft=el('div','ob-ft');ft.style.justifyContent='center';var go=el('button','ob-b pri',T.vChange);go.type='button';
      go.onclick=function(){var a=p1.value,b=p2.value;if(a.length<6){err.textContent=T.vShort;err.hidden=false;return;}if(a!==b){err.textContent=T.vMismatch;err.hidden=false;return;}var salt=crypto.getRandomValues(new Uint8Array(16));deriveKey(a,salt).then(function(k){state.key=k;state.vault.salt=b64(salt);return vaultWrite();}).then(function(){toast(T.vChanged);close();});};
      ft.appendChild(go);body.appendChild(ft);m.appendChild(body);
    });
  }
  function updateLockBadge(){var b=document.querySelector('.ob-lockbtn');if(!state.vault&&!state.locked){if(b)b.hidden=true;return;}if(!b){var nav=document.querySelector('.nav .wrap');if(!nav)return;b=el('button','ob-lockbtn','');b.type='button';b.style.cssText='border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:var(--radius-btn,10px);padding:8px 12px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap';var ref=nav.querySelector('.ob-listbtn,.theme,.lang');nav.insertBefore(b,ref||null);}b.hidden=false;var lt=state.locked?T.vNavLock:T.vNavUnlock;b.innerHTML='<i class="ph ph-'+(state.locked?'lock':'lock-open')+'" aria-hidden="true"></i><span class="lbl"> '+lt+'</span>';b.setAttribute('aria-label',lt);b.onclick=state.locked?function(){openUnlock();}:function(){vaultLock();toast(T.vLocked);};}

  /* ------------------------------------------------------------------ stage 1 */
  /* which national baseline this site scores on: the page's country, and whether the model brought the U.S. table */
  var MINAGE=KO?15:18;   /* the English site is for adults (Terms of Use, section 3) */
  var CN=KO?'KR':'US',USB=!!(E.baseline&&E.baseline(CN)==='US');
  var OPT_KEY=['','','occ','house','','health','','housing'];
  /* U.S. lookups (tools/us/build-us-data.js): zip-county.json {zip: county FIPS} and regions.json {meta, c: counties, s: states}.
     Both are downloaded whole, once, so the lookup sends neither the ZIP code nor the county to a server.
     (Only if the user turns on alerts is the county code, never the ZIP code, stored with the push subscription: ror-places.js.
     A browser whose index is kept on the server also says its state and county code once a month for the visitor counts: ror-visits.js.) */
  var usLoad=null;
  function usJson(u){return fetch(u,{credentials:'omit'}).then(function(r){if(!r.ok)throw new Error('http '+r.status);return r.json();});}
  function usData(){
    if(!usLoad)usLoad=Promise.all([usJson('/assets/us/zip-county.json'),usJson('/assets/us/regions.json')]).then(function(a){return {z:a[0],r:a[1]};});
    usLoad.catch(function(){usLoad=null;});
    return usLoad;
  }
  /* a county row is [name, state, disaster ratio, unemployment %, unemployment ratio, health values, air]; a state row the same without the name and the air.
     air = [ratio to the U.S. value, median AQI, days a year over AQI 100], only for counties with EPA monitors (no state fallback).
     Then crime [ratio, rate] (index 7) and, from engine 3.2.0, fine particles (index 8): county [PAF ratio, PM2.5, near-source
     addition, 's' when the county has no monitor and the PM2.5 is its state's], state [PAF ratio, PM2.5] at index 7 of the state row, used where the county has no monitor.
     Where the county has no figure (see the build notes: Connecticut, Kentucky, Pennsylvania) the state's is used and marked 'state'. */
  function usRow(D,zip){return usRowFips(D,D.z[zip]);}
  function usRowFips(D,f){
    if(!f||!D.r||!D.r.c)return null;
    var c=D.r.c[f]||[],s=D.r.s[f.slice(0,2)]||[];
    var pick=function(ci,si){return c[ci]!=null?[c[ci],'county']:s[si]!=null?[s[si],'state']:[null,null];};
    var dz=pick(2,1),u=pick(3,2),j=pick(4,3),h=pick(5,4),cr=pick(7,6),pm=pick(8,7),st=c[1]||s[0]||null,air=Array.isArray(c[6])?c[6]:[],pa=Array.isArray(pm[0])?pm[0]:[];
    if(!st)return null;
    return {fips:f,name:c[0]||null,st:st,d:dz[0],dl:dz[1],u:u[0],j:j[0],jl:j[1],h:h[0],hl:h[1],nh:D.r.meta.natHealth,a:air[0]!=null?air[0]:null,am:air[1]!=null?air[1]:null,ab:air[2]!=null?air[2]:null,p:s[5]!=null?s[5]:null,c:Array.isArray(cr[0])?cr[0][0]:null,cl:cr[1],ap:pa[0]!=null?pa[0]:null,apl:pm[1]==='county'&&pa[3]!=='s'?'county':pm[1]?'state':null,apm:pa[1]!=null?pa[1]:null,apd:pm[1]==='county'&&pa[2]!=null?pa[2]:null};
  }
  /* ---- "Find ZIP": a small window over the ZIP question for someone who does not know the code. State → county → the ZIP codes of that county,
     all from the two files the question already uses, so the code the person picks is not sent anywhere. Any code of a county gives the same row (usRowFips). ---- */
  var US_STATES={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',AS:'American Samoa',GU:'Guam',MP:'Northern Mariana Islands',PR:'Puerto Rico',VI:'U.S. Virgin Islands'};
  /* {by: county code → its ZIP codes in order, st: state → [[county code, name]…] A–Z}. Only counties that have a name and a ZIP code. Built once. */
  function zipIndex(D){if(zipIndex.of===D.z)return zipIndex.ix;var by={},st={};Object.keys(D.z).forEach(function(z){var f=D.z[z];(by[f]=by[f]||[]).push(z);});Object.keys(by).forEach(function(f){var c=D.r.c[f];if(!c||!c[0]||!c[1])return;by[f].sort();(st[c[1]]=st[c[1]]||[]).push([f,c[0]]);});Object.keys(st).forEach(function(k){st[k].sort(function(a,b){return a[1]<b[1]?-1:a[1]>b[1]?1:0;});});zipIndex.of=D.z;zipIndex.ix={by:by,st:st};return zipIndex.ix;}
  function zipFind(q,onPick,opener){
    var ov=document.querySelector('.ob-ov');if(!ov||ov.querySelector('.ob-zl'))return;
    var m=ov.firstChild,prevBack=m._onBack,lay=el('div','ob-zl'),box=el('div','ob-zl-m');
    box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','ob-zl-t');
    var shut=function(){document.removeEventListener('keydown',keys,true);lay.remove();m._onBack=prevBack;try{opener.focus();}catch(e){}};
    var text=function(tag,cls,t){var n=el(tag,cls);n.textContent=t;return n;};
    var pick=function(label){var p=document.createElement('select');p.className='ob-sel';p.setAttribute('aria-label',label);p.disabled=true;var o=document.createElement('option');o.value='';o.textContent=label;p.appendChild(o);return p;};
    var fill=function(p,rows){while(p.options.length>1)p.remove(1);rows.forEach(function(r){var o=document.createElement('option');o.value=r[0];o.textContent=r[1];p.appendChild(o);});p.value='';p.disabled=!rows.length;};
    var x=document.createElement('button');x.type='button';x.className='ob-x';x.textContent=q.findX+' ×';x.setAttribute('aria-label',q.findX);x.onclick=shut;
    var note=text('p','ob-h',q.wait);note.setAttribute('role','status');
    var selS=pick(q.findState),selC=pick(q.findCounty),codes=text('p','ob-h',q.findCodes),list=el('div','ob-zl-list');codes.hidden=true;list.hidden=true;
    var a=document.createElement('a');a.href='https://tools.usps.com/zip-code-lookup.htm';a.target='_blank';a.rel='noopener noreferrer';a.textContent=q.findUsps;
    var ttl=text('h3','ob-q',q.findT);ttl.id='ob-zl-t';
    [x,ttl,text('p','ob-h',q.findLead),note,selS,selC,codes,list,a].forEach(function(n){box.appendChild(n);});
    /* Escape and the phone's back button close this window only; the questions stay as they are. The keys are caught on the page, before the
       questions hear them, so it also holds when a tap on the text left the focus nowhere. */
    var keys=function(e){
      if(!lay.isConnected){document.removeEventListener('keydown',keys,true);return;}
      if(e.key==='Escape'){e.stopPropagation();shut();return;}
      if(e.key!=='Tab')return;
      var fs=[].filter.call(box.querySelectorAll('button,select,a'),function(n){return !n.disabled&&!n.hidden&&n.offsetParent!==null;});if(!fs.length)return;
      var first=fs[0],last=fs[fs.length-1];
      if(!box.contains(document.activeElement)){e.preventDefault();first.focus();return;}
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',keys,true);
    m._onBack=function(){shut();return true;};
    lay.appendChild(box);ov.appendChild(lay);x.focus();
    usData().then(function(D){
      if(!lay.isConnected)return;
      var ix=zipIndex(D);note.hidden=true;
      fill(selS,Object.keys(ix.st).map(function(k){return [k,US_STATES[k]||k];}).sort(function(p,r){return p[1]<r[1]?-1:p[1]>r[1]?1:0;}));
      selS.onchange=function(){fill(selC,ix.st[selS.value]||[]);codes.hidden=true;list.hidden=true;list.textContent='';};
      selC.onchange=function(){
        list.textContent='';var zs=ix.by[selC.value]||[];codes.hidden=list.hidden=!zs.length;
        zs.forEach(function(z){var b=document.createElement('button');b.type='button';b.textContent=z;b.onclick=function(){shut();onPick(z);};list.appendChild(b);});
      };
      if(document.activeElement===x)selS.focus();
    },function(){if(lay.isConnected)note.textContent=q.findFail;});
  }
  function usPlace(us){return us.name?us.name+', '+us.st:us.st;}
  function openOnboard(){if(acctGate(openOnboard))return;single=false;if(healthStale())delete draft.health;state.i=0;open(renderQ);}
  /* The English health choices changed with engine 2.10.0 (Excellent · Very good · Good · Fair · Poor, the scale of the U.S. survey the
     score now uses). An answer stored before that carries the old meaning under the same number, so it is asked again, alone;
     hs on the stored answers marks which list they were given on. Asked once per page load or unlock, after any open dialog closes. */
  var HEALTH_SCALE=2,HEALTH_Q=OPT_KEY.indexOf('health'),single=false,askTimer=null;
  function askHealthSoon(ms){clearTimeout(askTimer);askTimer=setTimeout(askHealthAgain,ms);}   /* one timer: unlocking twice never asks twice */
  function healthStale(){return !KO&&!!state.s1&&state.s1.health!=null&&state.s1.hs!==HEALTH_SCALE;}
  function askHealthAgain(){if(!healthStale())return;if(document.querySelector('.ob-ov')){askHealthSoon(1500);return;}hydrate();delete draft.health;single=true;state.i=HEALTH_Q;open(renderQ);}
  function valid(i){
    var d=draft,q=T.q[i];
    switch(q.type){
      case 'agesex':return d.age>=MINAGE&&d.age<=99&&(d.sex==='m'||d.sex==='f');
      case 'zip':return !!(d.us&&d.zip)||d.q1!=null;
      case 'opts':var key=OPT_KEY[i]||('q'+i);return d[key]!=null;
      case 'income':return d.income>0;
      case 'assets':return true;
    }
    return false;
  }
  function renderQ(m){
    var i=state.i,q=T.q[i],d=draft;
    var body=m.querySelector('.ob-body')||el('div','ob-body');body.innerHTML='';body.className='ob-body';
    var one=single&&i===HEALTH_Q;if(!one)single=false;
    body.appendChild(el('div','ob-eb',one?T.reAskTitle:T.s1Title+' · '+T.step(i+1)));
    var prog=el('div','ob-prog');for(var k=0;k<8;k++){var b=el('i');if(k<=i)b.className='on';prog.appendChild(b);}if(!one)body.appendChild(prog);
    body.appendChild(el('h3','ob-q',q.t));body.appendChild(el('p','ob-h',one?T.reAskHint:q.hint||T.pick));
    var nx=el('button','ob-b pri',one||i===7?T.done:T.next);nx.type='button';nx.onclick=go;
    function refresh(){nx.disabled=!valid(i);}
    var wrap=el('div');
    if(q.type==='agesex'){
      var row=el('div','ob-row');
      var ages=[];for(var a=MINAGE;a<=99;a++)ages.push([a,a]);
      var sel=mkSel(ages,d.age,function(v){d.age=parseInt(v,10)||null;n.value=d.age||'';refresh();},q.pick);
      var n=mkNum(q.ph,d.age,function(v,inp){var x=parseInt(v,10);if(x>=MINAGE&&x<=99){d.age=x;inp.classList.remove('bad');sel.value=String(x);}else{d.age=null;if(v)inp.classList.add('bad');}refresh();});n.min=String(MINAGE);n.max='99';n.setAttribute('aria-label',q.t);
      row.appendChild(n);row.appendChild(sel);wrap.appendChild(row);
      wrap.appendChild(el('div','ob-lbl',KO?'성별':'Sex'));
      var sx=el('div','ob-opts');[['m',q.sex[0]],['f',q.sex[1]]].forEach(function(o){var btn=el('button','ob-opt'+(d.sex===o[0]?' on':''),o[1]);btn.type='button';btn.onclick=function(){d.sex=o[0];[].forEach.call(sx.children,function(c){c.classList.remove('on')});btn.classList.add('on');refresh();};sx.appendChild(btn);});
      wrap.appendChild(sx);
    }else if(q.type==='zip'){
      /* U.S.: ZIP → county on the device (two public lookup files, nothing about the user is sent). No ZIP: the area-type options. */
      var zipBox=el('div'),altBox=el('div'),msg=el('p','ob-h'),inp=document.createElement('input');
      inp.type='text';inp.inputMode='numeric';inp.maxLength=5;inp.autocomplete='postal-code';inp.className='ob-num';inp.placeholder=q.ph;inp.setAttribute('aria-label',q.t);if(d.zip)inp.value=d.zip;
      msg.setAttribute('role','status');
      var showAlt=function(on){zipBox.hidden=on;altBox.hidden=!on;body.querySelector('.ob-q').textContent=on?q.altT:q.t;body.querySelector('.ob-h').hidden=on;};
      var look=function(){
        var z=inp.value.replace(/[^0-9]/g,'').slice(0,5);if(inp.value!==z)inp.value=z;
        inp.classList.remove('bad');delete d.us;delete d.zip;delete d.q1;msg.textContent='';
        if(z.length<5){refresh();return;}
        msg.textContent=q.wait;
        /* the answer may arrive after the user typed something else, left this question or chose an area type: then drop it */
        var stale=function(){return inp.value!==z||!inp.isConnected||zipBox.hidden;};
        usData().then(function(D){
          if(stale())return;
          var row=usRow(D,z);
          if(!row){inp.classList.add('bad');msg.textContent=q.none;refresh();return;}
          d.zip=z;d.us=row;delete d.q1;msg.textContent=usPlace(row)+(row.name?'':q.stateOnly);refresh();
        },function(){if(stale())return;altNote.hidden=false;altNote.textContent=q.fail;toZip.hidden=true;showAlt(true);refresh();});
      };
      inp.addEventListener('input',look);
      var toAlt=el('button','ob-b gh wrap',q.alt);toAlt.type='button';toAlt.onclick=function(){showAlt(true);};
      /* for someone who does not know the code: pick it from a list (zipFind); a picked code is looked up like a typed one */
      var find=el('button','ob-b gh',q.find);find.type='button';find.onclick=function(){zipFind(q,function(z){inp.value=z;look();},find);};
      var zrow=el('div','ob-zrow');zrow.appendChild(inp);zrow.appendChild(find);
      zipBox.appendChild(zrow);zipBox.appendChild(msg);zipBox.appendChild(toAlt);
      var altNote=el('p','ob-h');altNote.hidden=true;altBox.appendChild(altNote);
      var aopts=el('div','ob-opts');
      q.o.forEach(function(o,j){var btn=el('button','ob-opt'+(d.q1===j&&!d.us?' on':''),o);btn.type='button';btn.onclick=function(){d.q1=j;delete d.us;delete d.zip;[].forEach.call(aopts.children,function(c){c.classList.remove('on')});btn.classList.add('on');refresh();setTimeout(go,160);};aopts.appendChild(btn);});
      altBox.appendChild(aopts);
      var toZip=el('button','ob-b gh',q.altBack);toZip.type='button';toZip.onclick=function(){showAlt(false);inp.focus();};altBox.appendChild(toZip);
      wrap.appendChild(zipBox);wrap.appendChild(altBox);
      setTimeout(function(){showAlt(d.q1!=null&&!d.us);if(d.us)msg.textContent=usPlace(d.us)+(d.us.name?'':q.stateOnly);},0);
    }else if(q.type==='opts'){
      var key=OPT_KEY[i]||('q'+i);
      var opts=el('div','ob-opts'+(q.o.length>8?' c3':''));
      /* follow-up on the same screen (optional): workers pick weekly hours; 전세·반전세 pick how the deposit is protected */
      var FU=key==='occ'&&q.hours?{c:q.hours,k:'hours',on:function(j){return j!=null&&j<=10;}}:key==='housing'&&q.deposit?{c:q.deposit,k:'deposit',on:function(j){return j===1||j===2;}}:null;
      var hb=null;
      var showFU=function(scroll){if(!hb)return;hb.hidden=!FU.on(d[key]);if(scroll&&!hb.hidden&&hb.scrollIntoView)hb.scrollIntoView({block:'nearest',behavior:'smooth'});};
      q.o.forEach(function(o,j){if(q.show&&q.show.indexOf(j)<0)return;var btn=el('button','ob-opt'+(d[key]===j?' on':''),o);btn.type='button';btn.onclick=function(){d[key]=j;[].forEach.call(opts.children,function(c){c.classList.remove('on')});btn.classList.add('on');refresh();
        if(FU){if(FU.on(j)){showFU(true);return;}delete d[FU.k];}if(i!==7)setTimeout(go,160);else refresh();};opts.appendChild(btn);});
      wrap.appendChild(opts);
      if(FU){
        hb=el('div','ob-hrs');hb.appendChild(el('div','ob-lbl',FU.c.t));
        var ho=el('div','ob-opts'+(FU.c.o.length>3?' c3':''));
        FU.c.o.forEach(function(o,j){var b=el('button','ob-opt'+(d[FU.k]===j?' on':''),o);b.type='button';b.onclick=function(){d[FU.k]=j;[].forEach.call(ho.children,function(c){c.classList.remove('on')});b.classList.add('on');if(i!==7)setTimeout(go,160);else refresh();};ho.appendChild(b);});
        hb.appendChild(ho);hb.appendChild(el('p','ob-h',FU.c.hint));wrap.appendChild(hb);showFU(false);
      }
    }else if(q.type==='income'){
      var row3=el('div','ob-row');
      var bsel=mkSel(q.brackets.map(function(b){return [b[1],b[0]];}),null,function(v){if(v){d.income=+v;inc.value=v;}refresh();},q.pick);
      var inc=mkNum(q.ph,d.income,function(v,inp){var x=num(v);if(x!=null&&x>=0){d.income=x;inp.classList.remove('bad');bsel.value='';}else{d.income=null;if(v)inp.classList.add('bad');}refresh();});inc.min='0';inc.setAttribute('aria-label',q.t);
      row3.appendChild(inc);row3.appendChild(bsel);wrap.appendChild(row3);
      wrap.appendChild(el('div','ob-lbl',q.unit));
    }else if(q.type==='assets'){
      d.assets=d.assets||{};var row4=el('div','ob-row');
      q.fields.forEach(function(f){var fd=el('div','ob-field');fd.appendChild(el('div','ob-lbl',f[1]));var n2=mkNum('0',d.assets[f[0]],function(v){var x=num(v);d.assets[f[0]]=x!=null&&x>=0?x:0;});n2.min='0';n2.setAttribute('aria-label',f[1]);fd.appendChild(n2);fd.appendChild(el('div','u',q.unit));row4.appendChild(fd);});
      wrap.appendChild(row4);
    }
    body.appendChild(wrap);
    var ft=el('div','ob-ft');
    var bk=el('button','ob-b gh',T.back);bk.type='button';bk.disabled=one||i===0;bk.hidden=one;bk.onclick=function(){if(!one&&state.i>0){state.i--;renderQ(m);}};m._onBack=function(){if(!one&&state.i>0){state.i--;renderQ(m);return true;}return false;};
    if(i===7&&!one)consentBoxes(body);
    ft.appendChild(bk);ft.appendChild(nx);body.appendChild(ft);refresh();
    if(!body.parentNode)m.appendChild(body);
    function go(){if(!valid(state.i))return;if(one){single=false;if(draft.q1==null&&draft.regionCat!=null)draft.q1=draft.regionCat;finish1(m);return;}if(state.i<7){state.i++;renderQ(m);}else{finish1(m);}}
  }
  /* under the last question: the box for keeping the index, and once that is ticked, one for the county */
  function consentBoxes(body){
    if(hcChoice==null)hcChoice=hcOK();if(hcCty==null)hcCty=hcCounty();
    function box(on,words,onchange){var l=el('label','ob-sw ob-hc'),b=document.createElement('input'),t=el('span','',words);b.type='checkbox';b.checked=on;b.onchange=function(){onchange(b.checked);};l.appendChild(b);l.appendChild(t);body.appendChild(l);return {row:l,text:t};}
    var place=countyOf(draft),county=null;
    function drawCounty(){if(county)county.row.style.display=hcChoice?'':'none';}
    var a=document.createElement('a');a.href='/health-data.html';a.target='_blank';a.rel='noopener';a.textContent=T.hcLink;
    box(hcChoice,T.hcLabel+' ',function(v){hcChoice=hcTicked=v;drawCounty();}).text.appendChild(a);
    if(place)county=box(hcCty,T.hcCounty(place.name+', '+place.st),function(v){hcCty=v;});
    drawCounty();
  }
  function finish1(m){
    var s1=JSON.parse(JSON.stringify(draft));s1.country=KO?'KR':'US';s1.fx=KO?10000:1;if(!KO)s1.hs=HEALTH_SCALE;
    if(!KO){if(s1.us){delete s1.regionCat;delete s1.q1;}else{delete s1.zip;s1.regionCat=s1.q1!=null?s1.q1:2;}}
    state.s1=s1;state.r1=E.stage1(s1);
    if(state.s2){state.r2=E.stage2(s1,state.s2);}
    if(hcChoice!=null)hcSet(hcChoice,hcTicked,hcCty);
    sync(state.r1);
    /* score first: a first-time visitor sees the result straight away and is offered saving (sign-up) on the result screen.
       Someone who already has a vault, or chose to save unencrypted, is saved as before. */
    var show=function(){if(m.isConnected)renderRes1(m);else reopenWith(renderRes1);};
    if(unsaved())show();else persistSensitive(show);
  }
  /* answers exist only in this page's memory: nothing on the device yet, and no vault to write to */
  function unsaved(){return CRYPTO&&!state.key&&!state.vault&&!state.plain;}   /* plain = answers already kept unencrypted on this device: saved the old way */
  function renderRes1(m){
    if(window.RORWeek)window.RORWeek.record();   /* the result is on screen: note today's index on this device */
    m._onBack=null;var r=state.r1,body=m.querySelector('.ob-body');body.innerHTML='';body.className='ob-body ob-res';
    body.appendChild(el('div','ob-eb',T.resTitle));
    body.appendChild(el('div','ob-big',T.curr(r.el)));
    body.appendChild(el('div','ob-sub',T.incLine(incPct(r))+' · '+T.resIdx+' '+Math.round(r.idx)+' · '+T.grades[r.grade]+' · '+T.rankLine(rankOf(r.idx))));
    body.appendChild(kvBlock(r));
    body.appendChild(el('div','ob-note',T.resIdxNote));
    body.appendChild(el('div','ob-note',T.resNote));
    if(unsaved()){
      var sv=el('div','ob-note warn');sv.appendChild(el('span','',T.saveNote+' '));
      var sb=el('button','ob-b gh sm',T.saveBtn);sb.type='button';sb.onclick=function(){persistSensitive(function(){if(m.isConnected)renderRes1(m);else reopenWith(renderRes1);});};
      sv.appendChild(sb);body.appendChild(sv);
    }
    var ft=el('div','ob-ft');
    var s2=el('button','ob-b nv',T.goStage2);s2.type='button';s2.onclick=openStage2;
    var ap=el('button','ob-b pri',T.apply);ap.type='button';ap.onclick=function(){applyToPage(r);close();var t=document.getElementById('today');if(t)t.scrollIntoView({behavior:'smooth'});};
    var sh=el('button','ob-b gh',T.share);sh.type='button';sh.onclick=function(){applyToPage(r);openShare();};
    var rt=el('button','ob-b gh',T.retry);rt.type='button';rt.onclick=function(){state.i=0;renderQ(m);};
    ft.appendChild(s2);ft.appendChild(ap);ft.appendChild(sh);ft.appendChild(rt);body.appendChild(ft);
  }
  function kvBlock(r){
    var kv=el('div','ob-kv');
    kv.appendChild(el('div','','<div class="k">'+T.resBand+'</div><div class="v">'+T.curr(r.elLo)+' ~ '+T.curr(r.elHi)+'</div>'));
    kv.appendChild(el('div','','<div class="k">'+T.resIdx+'</div><div class="v">'+Math.round(r.idx)+' <small style="font-weight:500;color:var(--muted)">'+Math.round(r.idxLo)+'~'+Math.round(r.idxHi)+'</small></div>'));
    var top=el('div','full','<div class="k">'+T.resTop+'</div>');var ch=el('div','ob-chips');
    r.top.forEach(function(k){var c=el('button','ob-chip',T.mods[k]+' '+T.curr((r.el||0)*((r.shares||{})[k]||0)));c.type='button';c.onclick=openWhy;ch.appendChild(c);});top.appendChild(ch);kv.appendChild(top);
    var ab=window.RORActions?window.RORActions.resultBlock(r):null;if(ab)kv.appendChild(ab);return kv;
  }

  /* ------------------------------------------------------------------ stage 2 */
  function openStage2(){if(acctGate(openStage2))return;
    if(!state.s1){open(function(m){var b=el('div','ob-body');b.appendChild(el('div','ob-eb',T.s2Title));b.appendChild(el('p','ob-h',T.s2Need1));var ft=el('div','ob-ft');var g=el('button','ob-b pri',T.s2Start1);g.type='button';g.onclick=openOnboard;ft.appendChild(g);b.appendChild(ft);m.appendChild(b);});return;}
    open(renderConnect);
  }
  function s2has(k){if(!state.s2)return false;var keys={ins:['ins','pension']}[k]||[k];var gs=T.s2Groups.filter(function(x){return keys.indexOf(x.k)>-1;});return gs.some(function(g){return g.f.some(function(f){var v=state.s2[f[0]];return v!=null&&v!==''&&v!==false;});});}
  function renderConnect(m){
    m._onBack=null;var body=m.querySelector('.ob-body')||el('div','ob-body');body.innerHTML='';body.className='ob-body';
    body.appendChild(el('div','ob-eb',T.s2Title));body.appendChild(el('p','ob-h',T.s2Lead));
    var src=el('div','ob-src');
    /* a record whose questions all need a table the saved model does not have is not offered: the form would not ask for it */
    T.s2Sources.filter(function(s){var g=T.s2Groups.filter(function(x){return x.k===s[0];})[0];return !g||g.f.some(function(f){return !f[4]||!E.s2Tables||E.s2Tables.indexOf(f[4])>-1;});}).forEach(function(s,i){var has=s2has(s[0]);var url=s[3];if(Array.isArray(url))url=url[((state.s1&&+state.s1.age)||40)>=65?1:0];src.appendChild(el('div','','<i>'+(i+1)+'</i><div><b>'+s[1]+'</b><small>'+s[2]+'</small>'+(url?'<br><a class="fi" href="'+url+'" target="_blank" rel="noopener noreferrer">'+T.s2Find+'</a>':'')+'</div><span class="st'+(has?' on':'')+'">'+(has?(KO?'입력됨':'entered'):(KO?'입력 전':'not yet'))+'</span>'));});
    body.appendChild(src);
    var note=el('div','ob-note ok',T.s2DeviceNote);note.style.marginTop='12px';body.appendChild(note);
    var ft=el('div','ob-ft');
    var man=el('button','ob-b pri',T.s2Manual);man.type='button';man.onclick=function(){renderForm(m);};
    var fv=el('button','ob-b nv wrap',T.s2Files+(window.RORFiles&&window.RORFiles.newCount&&window.RORFiles.newCount()>0?' ('+window.RORFiles.newCount()+')':''));fv.type='button';fv.onclick=function(){if(window.RORFiles)window.RORFiles.open();};
    ft.appendChild(fv);ft.appendChild(man);
    if(state.s2){var sv=el('button','ob-b gh',T.s2Saved);sv.type='button';sv.onclick=function(){computeStage2(m,sv);};ft.appendChild(sv);}
    body.appendChild(ft);
    if(!body.parentNode)m.appendChild(body);
  }
  function renderForm(m){
    var body=m.querySelector('.ob-body');body.innerHTML='';body.className='ob-body';
    body.appendChild(el('div','ob-eb',T.s2Title));body.appendChild(el('p','ob-h',T.s2FormLead));
    T.s2Groups.forEach(function(g){
      var grp=el('div','ob-grp');grp.setAttribute('data-g',g.k);grp.appendChild(el('div','gt','<i></i>'+g.t));
      var row=el('div','ob-row');
      g.f.forEach(function(f){if(f[4]&&E.s2Tables&&E.s2Tables.indexOf(f[4])<0)return;   /* no published figure for it: not asked */
        var fd=el('div','ob-field');fd.appendChild(el('div','ob-lbl',f[1]));
        if(f[2]==='num'){var n=mkNum(f[3],s2draft[f[0]],function(v){var x=num(v);s2draft[f[0]]=x!=null?x:'';});n.min='0';n.setAttribute('aria-label',f[1]);fd.appendChild(n);}
        else{var list=f[2]==='cov'?T.s2Cov[((state.s1&&+state.s1.age)||40)>=65?'old':'young']:f[3];var opts=list.map(function(o,j){return Array.isArray(o)?o:[j,o];});var cur_=s2draft[f[0]];if(cur_===true)cur_=1;if(cur_===false)cur_=0;var s=mkSel(opts,cur_,function(v){s2draft[f[0]]=v===''?'':+v;},KO?'선택':'Select');fd.appendChild(s);}
        row.appendChild(fd);});
      if(!row.firstChild)return;if(g.n){var gn=el('div','ob-note',g.n);gn.style.margin='0 0 10px';grp.appendChild(gn);}grp.appendChild(row);body.appendChild(grp);
    });
    var keep=el('label','ob-sw');var kc=document.createElement('input');kc.type='checkbox';kc.checked=true;keep.appendChild(kc);keep.appendChild(document.createTextNode(' '+T.s2Keep));body.appendChild(keep);
    var ft=el('div','ob-ft');
    var bk=el('button','ob-b gh',T.back);bk.type='button';bk.onclick=function(){renderConnect(m);};m._onBack=function(){renderConnect(m);return true;};
    var go=el('button','ob-b pri',T.s2Compute);go.type='button';go.onclick=function(){var s2={};for(var k in s2draft)if(s2draft[k]!==''&&s2draft[k]!=null)s2[k]=s2draft[k];if(KO){s2.healthIns=s2.healthIns===1||s2.healthIns===true;s2.carIns=s2.carIns===1||s2.carIns===true;}state.s2=s2;state.s2Temp=!kc.checked;if(kc.checked){persistSensitive(function(){computeStage2(m,go);});}else{if(state.key)vaultWrite();else{ls('ror-s2',null);}computeStage2(m,go);}};
    ft.appendChild(bk);ft.appendChild(go);body.appendChild(ft);
  }
  function computeStage2(m,btn){
    if(btn){btn.disabled=true;btn.textContent=T.s2Computing;}
    var local=E.stage2(state.s1,state.s2);
    (state.serverCompute&&!(state.s2&&state.s2.sns)?api('/compute',{stage:2,s1:state.s1,s2:state.s2}):Promise.reject(new Error('device'))).then(function(res){
      if(res&&res.result&&res.result.idx!=null){state.r2=res.result;state.where='secure';}else{state.r2=local;state.where='local';}
    }).catch(function(){state.r2=local;state.where='device';}).then(function(){
      return sync(state.r2).then(function(ok){state.r2.synced=ok;if(m&&m.isConnected)renderRes2(m);else reopenWith(renderRes2);});
    });
  }
  /* what each Stage 2 answer did, with where its figure comes from (English site) */
  function s2Changes(r){
    if(!T.s2Lbl||!r||!r.trace2)return null;
    var box=el('div','ob-chg'),rows=0;box.appendChild(el('div','k',T.s2Changed));
    ['M1','M2','M3','M4','M5','M6','M7','M8','M9'].forEach(function(k){(r.trace2[k]||[]).forEach(function(s){
      var fn=T.s2Lbl[s.f];if(!fn)return;var x=s.x||{},p=Math.round((Math.pow(2,-s.v/100)-1)*100);
      var row=document.createElement('div');row.className='r';
      var b=document.createElement('b');b.textContent=fn(x);row.appendChild(b);
      var v=document.createElement('span');v.className='v '+(p>0?'dn':'up');v.textContent=T.mods[k]+' '+(p===0?T.s2Same:T.s2Loss+' '+(p>0?'+':'−')+Math.abs(p)+'%');if(p===0)v.className='v';row.appendChild(v);
      var src=T.s2SrcOf[s.f];
      if(src){var sm=document.createElement('small');sm.textContent=T.s2SrcWord+': '+src+(x.year?', '+x.year:'')+(x.approx?' · '+T.s2Approx:'')+(x.assumed?' · '+T.s2Assumed:'');row.appendChild(sm);}
      box.appendChild(row);rows++;});});
    var s2=state.s2||{},notes=[];if(+s2.workClass===3&&s2.workClass!=='')notes.push(T.s2NoWork);if(+s2.carCover===2&&s2.carCover!=='')notes.push(T.s2NoDrive);
    var has=function(f){return (r.trace2.M4||[]).some(function(s){return s.f===f;});},working=+s2.workClass!==3||s2.workClass===''||s2.workClass==null,occ1=state.s1?+state.s1.occ:0;
    if(working&&s2.tenure!=null&&s2.tenure!==''&&!has('usTenure')&&!(s2.workClass==null&&occ1>=11&&occ1<=14))notes.push(T.s2NoTenure);
    if(s2.workClass!=null&&s2.workClass!==''&&+s2.workClass<3&&(occ1===8||occ1===9))notes.push(T.s2NoClass);
    notes.forEach(function(t){var pp=document.createElement('p');pp.textContent=t;box.appendChild(pp);});
    return rows||notes.length?box:null;
  }
  /* stage 2 again with what state.s2 holds now, no window opened (ror-mind-ui.js: the SNS numbers changed). Always on the device;
     the SNS numbers never go to /api/compute either. */
  function recompute(){if(!state.s1)return null;state.r2=state.s2?E.stage2(state.s1,state.s2):null;if(state.r2){state.where='device';sync(state.r2);}applyToPage(cur());return state.r2;}
  function renderRes2(m){
    if(window.RORWeek)window.RORWeek.record();
    var r=state.r2,body=m.querySelector('.ob-body');body.innerHTML='';body.className='ob-body ob-res';
    body.appendChild(el('div','ob-eb',T.s2ResTitle));
    body.appendChild(el('div','ob-big',T.curr(r.el)));
    body.appendChild(el('div','ob-sub',T.incLine(incPct(r))+' · '+T.resIdx+' '+Math.round(r.idx)+' · '+T.grades[r.grade]+' · '+T.rankLine(rankOf(r.idx))));
    var base=state.r1?state.r1.idx:(r.stage1Idx!=null?r.stage1Idx:r.idx);var d=Math.round((r.idx-base)*10)/10;
    /* the index falls when things are better, so a negative change is the good one */
    body.appendChild(el('div','ob-delta '+(d<=0?'up':'dn'),T.s2Vs+' '+T.resIdx+' '+(d>0?'+':'')+d));
    body.appendChild(kvBlock(r));
    var chg=s2Changes(r);if(chg)body.appendChild(chg);
    body.appendChild(el('div','ob-note',state.where==='device'?T.s2Device:T.s2Where[state.where||'local']));
    body.appendChild(el('div','ob-note '+(r.synced?'ok':'warn'),r.synced?T.s2Synced:hcOK()?T.s2NotSynced:T.s2NoConsent));
    body.appendChild(el('div','ob-note',state.s2Temp?T.s2NotKept:T.s2Stored));
    var ft=el('div','ob-ft');
    var ap=el('button','ob-b pri',T.apply);ap.type='button';ap.onclick=function(){applyToPage(r);close();var t=document.getElementById('today');if(t)t.scrollIntoView({behavior:'smooth'});};
    var sh=el('button','ob-b gh',T.share);sh.type='button';sh.onclick=function(){applyToPage(r);openShare();};
    var ed=el('button','ob-b gh',T.s2Edit);ed.type='button';ed.onclick=function(){renderForm(m);};
    var bu=el('button','ob-b gh',T.backup);bu.type='button';bu.onclick=downloadBackup;
    ft.appendChild(ap);ft.appendChild(sh);ft.appendChild(ed);ft.appendChild(bu);body.appendChild(ft);
  }

  /* ------------------------------------------------------------------ chooser (nav CTA) */
  function openChooser(){if(acctGate(openChooser))return;
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb',T.chTitle));body.appendChild(el('p','ob-h',T.chLead));
      var ch=el('div','ob-ch');
      function card(title,r,goLbl,goFn,viewFn){var c=el('div',r?'on':'');c.appendChild(el('div','t',title));c.appendChild(el('div','s',r?(T.curr(r.el)+'<small>'+T.resIdx+' '+Math.round(r.idx)+' · '+T.grades[r.grade]+'</small>'):'<small>'+T.chNone+'</small>'));var b=el('button','ob-b '+(r?'gh sm':'pri sm'),r?T.chView:goLbl);b.type='button';b.onclick=r?viewFn:goFn;c.appendChild(b);if(r){var b2=el('button','ob-b gh sm',goLbl);b2.type='button';b2.onclick=goFn;c.appendChild(b2);}return c;}
      ch.appendChild(card(T.ch1,state.r1,T.chGo1,openOnboard,function(){open(function(mm){mm.appendChild(el('div','ob-body'));renderRes1(mm);});}));
      ch.appendChild(card(T.ch2,state.r2,T.chGo2,openStage2,function(){open(function(mm){mm.appendChild(el('div','ob-body'));renderRes2(mm);});}));
      body.appendChild(ch);m.appendChild(body);
    });
  }

  /* ------------------------------------------------------------------ backup / restore */
  /* what a backup holds; the same content is what safekeeping locks and leaves on the server (ror-keep.js) */
  function backupData(){var data={v:3,t:Date.now(),token:state.token,list:state.list,vault:state.vault||null,files:ls('ror-files')||null,streak:window.RORStreak?window.RORStreak.get():(ls('ror-streak')||null)};   /* files: the record list (confirmed numbers and file names), still encrypted with the vault key; streak: the weekly goal and streak record */if(!state.vault){data.s1=state.s1;data.s2=keptS2();}return data;}
  function downloadBackup(){var data=backupData();var a=document.createElement('a');a.download='ror-backup-'+new Date().toISOString().slice(0,10)+'.json';a.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(data));document.body.appendChild(a);a.click();a.remove();toast(KO?'백업 파일을 내려받았어요':'Backup downloaded');}
  /* the record list in a backup is an encrypted blob written as base64: anything else is left out */
  function okFiles(v){return typeof v==='string'&&v.length>0&&v.length<=4194304&&/^[A-Za-z0-9+\/=]+$/.test(v);}
  /* a backup with locked answers takes this device's place: still locked, to be opened with its passphrase */
  function adoptBackup(d){if(sealed)sealed.wipe();state.vault=d.vault;ls('ror-vault',d.vault);if(okFiles(d.files)){ls('ror-files',d.files);if(window.RORFiles&&window.RORFiles.reset)window.RORFiles.reset();}ls('ror-s1',null);ls('ror-s2',null);state.key=null;state.locked=true;state.s1=null;state.s2=null;hydrate();if(d.token){state.token=d.token;ls('ror-token',d.token);}if(d.list){state.list=d.list;if(window.RORActions)window.RORActions.adopt();else ls('ror-list',d.list);}if(window.RORStreak)window.RORStreak.adopt(d.streak);updateLockBadge();}
  function restoreBackup(){var inp=document.createElement('input');inp.type='file';inp.accept='application/json';inp.onchange=function(){var f=inp.files[0];if(!f)return;var rd=new FileReader();rd.onload=function(){try{var d=JSON.parse(rd.result);state.s2Temp=false;if(d.vault&&d.vault.ct){adoptBackup(d);toast(T.restored);openUnlock();return;}if(okFiles(d.files)){ls('ror-files',d.files);if(window.RORFiles&&window.RORFiles.reset)window.RORFiles.reset();}if(d.s1){state.s1=d.s1;ls('ror-s1',d.s1);draft=JSON.parse(JSON.stringify(d.s1));state.r1=E.stage1(d.s1);}if(d.s2){state.s2=d.s2;ls('ror-s2',d.s2);s2draft=JSON.parse(JSON.stringify(d.s2));if(state.s1)state.r2=E.stage2(state.s1,d.s2);}if(d.token){state.token=d.token;ls('ror-token',d.token);}if(d.list){state.list=d.list;if(window.RORActions)window.RORActions.adopt();else ls('ror-list',d.list);}if(window.RORStreak)window.RORStreak.adopt(d.streak);applyToPage(cur());toast(T.restored);close();if(d.s1||d.s2)persistSensitive();if(healthStale())askHealthSoon(1200);}catch(e){toast('!');}};rd.readAsText(f);};inp.click();}

  /* ------------------------------------------------------------------ apply numbers to page */
  var applied=null;
  function swapText(root,map){if(!root)return;var keys=Object.keys(map).filter(function(k){return k&&map[k]!==k;}).sort(function(a,b){return b.length-a.length;});if(!keys.length)return;
    var re=new RegExp(keys.map(function(k){var e=k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return /^\d+$/.test(k)?e+'(?![.,]?\\d)':e;}).join('|'),'g');
    var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),n;while((n=w.nextNode())){var o=n.nodeValue,t=o.replace(re,function(m,at){return /^\d+$/.test(m)&&at>0&&/[\d.,]/.test(o.charAt(at-1))?m:map[m];});if(t!==o)n.nodeValue=t;}}
  function applyToPage(r){
    if(!r||!r.stage)return;
    var from=applied||example();var map={};
    map[String(Math.round(from.idx))]=String(Math.round(r.idx));
    ['~','-'].forEach(function(sep){map[Math.round(from.idxLo)+sep+Math.round(from.idxHi)]=Math.round(r.idxLo)+sep+Math.round(r.idxHi);}); /* the Korean page writes 77~123, the English one 77-123 */
    map[T.curr(from.el)]=T.curr(r.el);
    map[incPct(from)+'%']=incPct(r)+'%';
    function rk(x){var n=rankOf(x.idx);return KO?n.toLocaleString('ko-KR')+'위':'rank '+n.toLocaleString('en-US');}
    map[rk(from)]=rk(r);
    map[T.grades[from.grade]]=T.grades[r.grade];
    ['.hero .scoreline','.t-score .big','.t-score .band','.t-score .foot','#shareCard'].forEach(function(sel){swapText(document.querySelector(sel),map);});
    /* the ring is a burden meter: a full circle is index 200 (16.7% of yearly income), half is index 100 */
    var fill=Math.max(0,Math.min(100,r.idx/2));
    var ring=document.querySelector('.hero .ringmini');if(ring)ring.style.background='conic-gradient(var(--navy) 0 '+fill+'%,var(--gauge-track) '+fill+'% 100%)';
    var row=document.querySelectorAll('#shareCard .row3 b');if(row.length>=2){row[0].textContent=T.mods[r.best];row[1].textContent=T.mods[r.top[0]];if(row[2])row[2].textContent=rankOf(r.idx).toLocaleString(KO?'ko-KR':'en-US')+(KO?'위':'');}
    /* words that call the numbers a sample give way to the ones for a result of one's own */
    [].forEach.call(document.querySelectorAll('[data-own]'),function(e){e.textContent=e.getAttribute('data-own');});
    applied=r;
    try{document.dispatchEvent(new CustomEvent('ror:score',{detail:{idx:r.idx,idxLo:r.idxLo,idxHi:r.idxHi,grade:r.grade,shares:r.shares,mi:r.mi,el:r.el,elMonths:r.elMonths,incPct:incPct(r),rank:rankOf(r.idx),stage:r.stage}}));}catch(e){}
  }
  if(state.r1||state.r2)applyToPage(cur());

  /* ------------------------------------------------------------------ why */
  /* back: shows the screen this one was opened from (given by ror-risk.js only; as a click handler this gets an event) */
  function openWhy(back){
    open(function(m){
      if(typeof back==='function'){backBtn(m,back);m._onBack=function(){back();return true;};}
      var r=cur(),b=E.burden(r.m,CN);
      var body=el('div','ob-body');
      body.appendChild(el('div','ob-eb lg',T.whyTitle+(r.stage?' · '+(KO?r.stage+'단계':'stage '+r.stage):'')));
      body.appendChild(el('h3','ob-q',T.curr(r.el)+' <span style="font-size:14px;font-weight:500;color:var(--muted)">· '+T.resIdx+' '+Math.round(r.idx)+' ('+Math.round(r.idxLo)+'~'+Math.round(r.idxHi)+') · '+T.grades[r.grade]+'</span>'));
      body.appendChild(el('p','ob-h',r.stage?T.whyMine:T.whyEx));
      var tb=el('table','ob-tbl');tb.innerHTML='<tr><th>'+T.whyHead[0]+'</th><th></th><th style="text-align:right">'+T.whyHead[1]+'</th><th style="text-align:right">'+T.whyHead[2]+'</th><th style="text-align:right">'+T.whyHead[3]+'</th></tr>';
      var mi=r.mi||{},mx=0,k0;for(k0 in mi)if(mi[k0]>mx)mx=mi[k0];
      Object.keys(mi).sort(function(a,c){return mi[c]-mi[a];}).forEach(function(k){
        var share=(r.shares||{})[k]*100;
        tb.appendChild(el('tr','','<td>'+T.mods[k]+'</td><td><div class="ob-bar"><i class="'+(mi[k]>=15?'low':'')+'" style="width:'+(mx?mi[k]/mx*100:0)+'%"></i></div></td><td class="r">'+mi[k].toFixed(1)+'</td><td class="r" style="font-weight:500;color:var(--muted)">'+((E.weights?E.weights(CN):E.W)[k]*100).toFixed(0)+'%</td><td class="r">'+share.toFixed(0)+'%</td>'));
      });
      body.appendChild(tb);body.appendChild(el('div','ob-note',(USB&&T.whyRuleUS?T.whyRuleUS:T.whyRule)+' · '+T.resEl+' '+T.curr(r.el)));
      var ft=el('div','ob-ft');ft.style.justifyContent='center';
      if(!r.stage){var b1=el('button','ob-b pri',T.whyBtn);b1.type='button';b1.onclick=openOnboard;ft.appendChild(b1);}
      var b2=el('button','ob-b gh',T.close);b2.type='button';b2.onclick=function(){close();};ft.appendChild(b2);
      body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ------------------------------------------------------------------ stories */
  function openStories(start,cards,opts){
    opts=opts||{};
    open(function(m){
      var i=start||0,timer=null,S=cards||T.stories,title=opts.title||T.stTitle;
      var prog=el('div','ob-stp');S.forEach(function(){prog.appendChild(el('i','','<b></b>'));});
      var head=el('div','ob-sth',title),bd=el('div','ob-stb');var L=el('div','ob-stn l'),R=el('div','ob-stn r');
      m.appendChild(prog);m.appendChild(head);m.appendChild(bd);m.appendChild(L);m.appendChild(R);
      function show(n){if(n<0)n=0;if(n>=S.length){close();return;}i=n;var s=S[i];bd.innerHTML='<div class="ob-stv">'+s.v+'</div><div class="ob-stt">'+s.t+'</div><div class="ob-std">'+s.d+'</div>';
        [].forEach.call(prog.children,function(p,k){p.className=k<i?'done':(k===i?'run':'');if(k===i){var b=p.firstChild;b.style.animation='none';void b.offsetWidth;b.style.animation='';}});
        head.textContent=title+' · '+s.k+' · '+(i+1)+'/'+S.length;clearTimeout(timer);var hold=opts.decorate?opts.decorate(s,bd,function(){show(i+1);}):false;if(!hold)timer=setTimeout(function(){show(i+1);},8000);}
      L.onclick=function(){show(i-1);};R.onclick=function(){show(i+1);};
      function key(e){if(e.key==='ArrowRight')show(i+1);if(e.key==='ArrowLeft')show(i-1);}
      document.addEventListener('keydown',key);m.parentNode._cleanup=function(){clearTimeout(timer);document.removeEventListener('keydown',key);};show(i);
    },'ob-st');
  }

  /* ------------------------------------------------------------------ ask */
  /* the questions and their answers live in ror-ask.js, which loads after this file */
  function openAsk(){if(window.RORAsk)window.RORAsk.open();}

  /* ------------------------------------------------------------------ feed */
  function upvote(btn,id){var on=!!state.ups[id];var n=parseInt(btn.textContent.replace(/[^\d]/g,''),10)||0;n+=on?-1:1;if(on)delete state.ups[id];else state.ups[id]=1;ls('ror-ups',state.ups);btn.textContent='↑ '+n.toLocaleString();btn.classList.toggle('on',!on);toast(on?T.upUndo:T.upDone);}
  function openComments(id,btn){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb',T.cmTitle));body.appendChild(el('p','ob-h',T.cmHint));
      var list=el('div','ob-cm');function render(){list.innerHTML='';T.cmSeed.concat(state.cm[id]||[]).forEach(function(c){list.appendChild(el('div','','<b>'+esc_(c[0])+'</b>'+esc_(c[1])));});list.scrollTop=list.scrollHeight;}
      render();var inp=el('div','ob-in');var ip=document.createElement('input');ip.placeholder=T.cmPh;var go=el('button','ob-b nv',T.cmSend);go.type='button';
      function post(){var v=ip.value.trim();if(!v)return;(state.cm[id]=state.cm[id]||[]).push([(window.RORAccount&&window.RORAccount.id())||(KO?'나 · 이 브라우저':'Me · this browser'),v]);ls('ror-cm',state.cm);ip.value='';render();if(btn){var n=parseInt(btn.textContent.replace(/[^\d]/g,''),10)||0;btn.innerHTML='<i class="ph ph-chat-circle" aria-hidden="true"></i> '+(n+1);}}
      go.onclick=post;ip.addEventListener('keydown',function(e){if(e.key==='Enter')post();});inp.appendChild(ip);inp.appendChild(go);body.appendChild(list);body.appendChild(inp);m.appendChild(body);
    });
  }
  function addToList(title,note){if(window.RORActions)window.RORActions.addNote(title,note);}   /* the list itself lives in ror-actions.js */
  function shareEvidence(post){var title=(post.querySelector('.body')||{}).textContent||'';var url='https://rorlabs.io/';if(navigator.share){navigator.share({title:T.shareTitleEv,text:title,url:url}).catch(function(){});return;}if(navigator.clipboard){navigator.clipboard.writeText(url+' — '+title).then(function(){toast(T.shareDone);});}else toast(T.shareDone);}

  /* ------------------------------------------------------------------ receipt + delete */
  function openReceipt(){
    open(function(m){
      var body=el('div','ob-body');m.appendChild(body);
      /* a row is written as text: an ID is something a person typed */
      function tbl(rows){var t=el('table','ob-tbl');rows.forEach(function(r){var tr=document.createElement('tr'),k=document.createElement('td'),v=document.createElement('td');k.textContent=r[0];v.className='r';v.textContent=r[1];if(r[2])v.style.color=r[2];tr.appendChild(k);tr.appendChild(v);t.appendChild(tr);});return t;}
      function draw(){
        body.textContent='';body.appendChild(el('div','ob-eb',T.rcTitle));
        var pv=window.RORAccount&&window.RORAccount.privacy?window.RORAccount.privacy():null;
        var s={synced:!!state.synced,token:state.token,stage2:!!state.r2,county:hcCounty(),s1:!!state.s1||state.locked,s2:!!state.s2||state.locked,res:!!(state.r1||state.r2),myw:!!ls('ror-myw'),list:state.list.length,saved:Object.keys(state.saved).length,reacts:Object.keys(state.ups).length+Object.keys(state.cm).reduce(function(a,k){return a+state.cm[k].length;},0)};
        /* 1. what was agreed to */
        var agreed=pv?pv.consents.slice():[];
        agreed.push([T.hcRow,hcOK()?T.hcOn:T.hcOff,hcOK()?'var(--good)':'var(--muted)']);
        if(agreed.length){body.appendChild(el('h3','ob-q',T.rcAgree));body.appendChild(tbl(agreed));}
        /* 2. what the server keeps: the index record, then the account, then a locked copy */
        body.appendChild(el('h3','ob-q',T.rcLeft));
        var rows=T.rcLeftRows(s);if(pv)rows=rows.concat(pv.server);if(window.RORKeep&&window.RORKeep.isOn())rows=rows.concat([[window.RORKeep.words.row,window.RORKeep.words.rowOn]]);
        if(rows.length)body.appendChild(tbl(rows));else body.appendChild(el('div','ob-note ok',T.rcNone));
        /* 3. what stays on this device */
        body.appendChild(el('h3','ob-q',T.rcStay));
        body.appendChild(tbl(T.rcStayRows(s).concat([[T.vRow,state.vault?T.vOn:(CRYPTO?T.vOff:T.vNoCrypto),state.vault?'var(--good)':'var(--warn)']])));
        body.appendChild(el('div','ob-note',T.rcNote));
        var ft=el('div','ob-ft');ft.style.justifyContent='center';
        var hcBtn=el('button','ob-b gh',hcOK()?T.hcWithdraw:T.hcGrant);hcBtn.type='button';hcBtn.onclick=function(){hcBtn.disabled=true;
          if(hcOK()){var gone=state.token&&state.synced?api('/scores/'+state.token,null,'DELETE'):Promise.resolve();gone.then(function(){hcSet(false);hcChoice=hcCty=false;state.synced=null;ls('ror-synced',null);toast(T.hcWithdrawn);close();},function(){hcBtn.disabled=false;toast(T.hcFail);});}
          else{hcSet(true,true);hcChoice=true;sync(cur()).then(function(){toast(T.hcGranted);close();});}};
        ft.appendChild(hcBtn);
        /* the county on its own: the record is written again with or without it, and the choice stands only if that worked */
        if(hcOK()&&cur()&&(hcCounty()||countyOf(state.s1))){var ctBtn=el('button','ob-b gh',hcCounty()?T.hcCountyDrop:T.hcCountyAdd);ctBtn.type='button';ctBtn.onclick=function(){ctBtn.disabled=true;var was=ls('ror-hc'),on=!hcCounty();hcSet(true,false,on);
          sync(cur()).then(function(ok){if(!ok){ls('ror-hc',was);ctBtn.disabled=false;toast(T.hcFail);return;}hcCty=on;toast(on?T.hcCountyAdded:T.hcCountyDropped);draw();});};ft.appendChild(ctBtn);}
        if(state.vault&&!state.locked){var lk=el('button','ob-b gh',T.vLockNow);lk.type='button';lk.onclick=function(){vaultLock();toast(T.vLocked);close();};var cp=el('button','ob-b gh',T.vChange);cp.type='button';cp.onclick=openChangePass;ft.appendChild(lk);ft.appendChild(cp);}
        else if(!state.vault&&CRYPTO&&(state.s1||state.s2)){var mk=el('button','ob-b nv',T.vTitle);mk.type='button';mk.onclick=function(){openSetup(null,true);};ft.appendChild(mk);}
        var bu=el('button','ob-b gh',T.backup);bu.type='button';bu.onclick=downloadBackup;var rs=el('button','ob-b gh',T.restore);rs.type='button';rs.onclick=restoreBackup;
        var d=el('button','ob-b bad',T.delYes.replace(/^(네, |Yes, )/,''));d.type='button';d.onclick=openDelete;
        if(window.RORKeep&&state.vault&&!state.locked&&window.RORAccount&&window.RORAccount.id()){var kp=el('button','ob-b gh','');kp.type='button';kp.textContent=window.RORKeep.words.title;kp.onclick=function(){window.RORKeep.panel();};ft.appendChild(kp);}
        ft.appendChild(bu);ft.appendChild(rs);ft.appendChild(d);
        if(pv){var mb=el('button','ob-b gh','');mb.type='button';mb.textContent=pv.label;mb.onclick=function(){close();pv.toggle();};ft.insertBefore(mb,d);}
        body.appendChild(ft);
      }
      draw();
      /* dates and counts come from the server while the window is open. A button at work there is left alone, and the focus stays on the same button. */
      if(window.RORAccount&&window.RORAccount.privacyRefresh)window.RORAccount.privacyRefresh(function(){if(!document.body.contains(body)||body.querySelector('button:disabled'))return;var bs=[].slice.call(body.querySelectorAll('button')),n=bs.indexOf(document.activeElement);draw();if(n>=0){var nb=body.querySelectorAll('button')[n];if(nb)nb.focus();}});
    });
  }
  /* "Delete everything" also clears what the server holds besides the score (the account, the alert subscription, a linked place list) and the files kept in this browser.
     The score and the account must be confirmed gone before anything local is removed: once the token and the account key are wiped here, nobody could ask for them again.
     The rest is best-effort. Requests are sent with keepalive so that the reload does not cut them off. */
  var WIPE_WAIT_MS=8000,WIPE_LOCAL_MS=1500;
  function wipeSend(path,body,method,alsoOk){
    return fetch(API+path,{method:method||'POST',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,credentials:'omit',keepalive:true})
      .then(function(r){if(!r.ok&&(alsoOk||[]).indexOf(r.status)<0)throw new Error('http '+r.status);});
  }
  function within(p,ms,onTimeout){return Promise.race([p,new Promise(function(res,rej){setTimeout(function(){onTimeout==='fail'?rej(new Error('timeout')):res();},ms);})]);}
  function wipeRemote(){
    var quiet=function(p){return Promise.resolve(p).catch(function(){});},must=[];
    if(state.token&&state.synced)must.push(wipeSend('/scores/'+state.token,null,'DELETE'));
    var acc=ls('ror-account');if(acc&&acc.id&&acc.token)must.push(wipeSend('/account/delete',{id:acc.id,token:acc.token},'POST',[403]));   /* 403: this account was never registered on the server */
    var pl=state.places||ls('ror-places');if(pl&&/^[0-9a-f]{24}$/.test(pl.sid||''))quiet(wipeSend('/places/'+pl.sid,null,'DELETE'));
    var pr=ls('ror-push');if(pr&&pr.endpoint)quiet(wipeSend('/push/unsubscribe',{endpoint:pr.endpoint}));
    return within(Promise.all(must),WIPE_WAIT_MS,'fail');
  }
  /* what this browser keeps outside localStorage: the push subscription, the private file folder and the remembered link to a folder the visitor chose */
  function wipeLocalStores(){
    var quiet=function(p){return Promise.resolve(p).catch(function(){});},jobs=[];
    try{
      if(window.RORDrive&&window.RORDrive.wipe)jobs.push(window.RORDrive.wipe());else try{localStorage.removeItem('ror-drive');}catch(e){}
      if(navigator.serviceWorker&&navigator.serviceWorker.getRegistration)jobs.push(navigator.serviceWorker.getRegistration().then(function(reg){return reg&&reg.pushManager?reg.pushManager.getSubscription():null;}).then(function(sub){if(!sub)return null;quiet(wipeSend('/push/unsubscribe',{endpoint:sub.endpoint}));return sub.unsubscribe();}));
      if(navigator.storage&&navigator.storage.getDirectory)jobs.push(navigator.storage.getDirectory().then(function(dir){return dir.removeEntry('ror',{recursive:true});}));
      if(window.caches)jobs.push(caches.delete('ror-share'));   /* something shared from another app and never read */
      if(window.indexedDB)jobs.push(new Promise(function(res){var rq=indexedDB.deleteDatabase('ror-fs');rq.onsuccess=rq.onerror=rq.onblocked=function(){res();};}));
    }catch(e){}
    return within(Promise.all(jobs.map(quiet)),WIPE_LOCAL_MS);
  }
  function openDelete(){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb',T.rcTitle));body.appendChild(el('h3','ob-q',T.delTitle));body.appendChild(el('p','ob-h',T.delBody));if(state.locked)body.appendChild(el('div','ob-note',T.delLocked));
      var ft=el('div','ob-ft');ft.style.justifyContent='center';
      var y=el('button','ob-b bad',T.delYes);y.type='button';y.onclick=function(){y.disabled=true;var done=function(){try{var NR=window.RORNative;if(NR&&typeof NR.remind==='function')NR.remind([]);}catch(e){}if(sealed)sealed.wipe();['ror-vault','ror-s1','ror-s2','ror-list','ror-saved','ror-ups','ror-cm','ror-token','ror-synced','ror-onboard','ror-account','ror-recover','ror-places','ror-files','ror-family-names','ror-family-in','ror-family-sent','ror-push','ror-hc','ror-myw','ror-mind-consent','ror-mind-salt','ror-mind-seen','ror-mind-last','ror-mind-takeout','ror-mind-band','ror-mind-sync','ror-mind-others','ror-mind-dev','ror-play','ror-keep','ror-visits-on','ror-visits-offer-closed','ror-feed-blocked','ror-feed-mine','ror-feed-view','ror-streak'].forEach(function(k){ls(k,null);});toast(T.delDone);setTimeout(function(){location.reload();},900);};wipeRemote().then(function(){return wipeLocalStores();}).then(done,function(){y.disabled=false;toast(T.delFail);});};
      var n=el('button','ob-b gh',T.delNo);n.type='button';n.onclick=function(){close();};ft.appendChild(y);ft.appendChild(n);body.appendChild(ft);m.appendChild(body);
    });
  }

  /* ------------------------------------------------------------------ share card */
  function openShare(){
    open(function(m){
      var src=document.getElementById('shareCard');var body=el('div','ob-body ob-share');
      body.appendChild(el('div','ob-eb',T.shareTitle));body.appendChild(el('p','ob-h',T.shareHint));
      var card=src?src.cloneNode(true):buildCard();card.removeAttribute('id');var amt=card.querySelector('#shareAmt');if(amt){amt.removeAttribute('id');amt.hidden=true;}
      body.appendChild(card);
      var sk=el('div','ob-skins');['aurora','ink','paper'].forEach(function(s){var b=el('button',s+(card.getAttribute('data-skin')===s?' on':''));b.type='button';b.setAttribute('aria-label',s);b.onclick=function(){[].forEach.call(sk.children,function(c){c.classList.remove('on')});b.classList.add('on');card.setAttribute('data-skin',s);};sk.appendChild(b);});
      body.appendChild(sk);
      var sw=el('label','ob-sw');sw.style.justifyContent='center';var cb=document.createElement('input');cb.type='checkbox';sw.appendChild(cb);sw.appendChild(document.createTextNode(' '+T.amt));body.appendChild(sw);cb.onchange=function(){if(amt)amt.hidden=!cb.checked;};
      var msg=el('div','ob-msg','');var ft=el('div','ob-ft');ft.style.justifyContent='center';
      var ex=el('button','ob-b pri',T.export);ex.type='button';ex.onclick=function(){exportCard(card,cb.checked);msg.textContent=T.exported;};
      var go=el('button','ob-b gh',T.studio);go.type='button';go.onclick=function(){close();var s=document.getElementById('share');if(s)s.scrollIntoView({behavior:'smooth'});};
      ft.appendChild(ex);ft.appendChild(go);body.appendChild(ft);body.appendChild(msg);m.appendChild(body);
    });
  }
  function buildCard(){var c=el('div','card-share');c.setAttribute('data-skin','aurora');c.innerHTML='<div class="orb"></div><div class="top"><span>'+T.cardTop+' · '+T.month+'</span><span>ROR Labs</span></div><div><div class="num-big">'+Math.round(example().idx)+'</div><div class="sub">'+T.grades[example().grade]+' · '+T.cardSub+'</div></div><div class="row3"><div>'+T.strongest+'<b>—</b></div><div>'+T.working+'<b>—</b></div><div>'+T.rankTile+'<b>—</b></div></div><div class="bottom"><span>'+T.cardFoot+'</span></div>';return c;}
  function exportCard(card,withAmt){
    var skin=card.getAttribute('data-skin')||'aurora';var numTxt=(card.querySelector('.num-big')||{}).textContent||'';var band=(card.querySelector('.sub')||{}).textContent||'';
    var labels=[].map.call(card.querySelectorAll('.row3 div'),function(d){var b=d.querySelector('b');return [d.firstChild?d.firstChild.textContent:'',b?b.textContent:''];});
    var subs=card.querySelectorAll('.sub'),amtTxt=(withAmt&&subs[1])?subs[1].textContent:'';
    var W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H;var g=c.getContext('2d');var grad=g.createLinearGradient(0,0,W,H);
    if(skin==='ink'){grad.addColorStop(0,'#201E1E');grad.addColorStop(1,'#201E1E');}else if(skin==='paper'){grad.addColorStop(0,'#FFFFFF');grad.addColorStop(1,'#FFFFFF');}else{grad.addColorStop(0,'#09B9FB');grad.addColorStop(.22,'#1D99FD');grad.addColorStop(.55,'#3F39FC');grad.addColorStop(.78,'#6939FF');grad.addColorStop(1,'#D8C4FE');}
    g.fillStyle=grad;g.fillRect(0,0,W,H);var ink=skin==='paper'?'#1A1466':'#FFFFFF';
    g.strokeStyle=skin==='paper'?'rgba(36,28,79,.10)':'rgba(255,255,255,.16)';g.lineWidth=70;g.beginPath();g.arc(W+20,-20,300,0,Math.PI*2);g.stroke();
    var F='Inter, "Pretendard Variable", Pretendard, "Nanum Gothic", Roboto, Arial, sans-serif';
    g.fillStyle=ink;g.globalAlpha=.85;g.font='600 30px '+F;g.textBaseline='top';g.fillText((T.cardTop+' · '+T.month).toUpperCase(),80,80);g.textAlign='right';g.fillText('ROR LABS',W-80,80);g.textAlign='left';g.globalAlpha=1;
    g.font='800 300px '+F;g.fillText(numTxt,70,400);g.font='500 38px '+F;g.globalAlpha=.92;g.fillText(band,80,730);if(amtTxt)g.fillText(amtTxt,80,790);g.globalAlpha=1;
    var bw=(W-160-40)/3,y=930;labels.forEach(function(l,i){var x=80+i*(bw+20);g.fillStyle=skin==='paper'?'rgba(36,28,79,.08)':'rgba(255,255,255,.14)';roundRect(g,x,y,bw,150,24);g.fill();g.fillStyle=ink;g.font='500 28px '+F;g.fillText(l[0],x+28,y+30);g.font='700 44px '+F;g.fillText(l[1],x+28,y+76);});
    g.fillStyle=ink;g.globalAlpha=.85;g.font='500 30px '+F;g.fillText(T.cardFoot,80,H-110);g.strokeStyle=ink;g.lineWidth=9;g.lineCap='round';g.beginPath();g.arc(W-116,H-90,32,Math.PI*.75,Math.PI*2.25);g.stroke();g.beginPath();g.arc(W-116,H-90,10,0,Math.PI*2);g.fill();g.globalAlpha=1;
    var a=document.createElement('a');a.download='ror-risk-index-'+numTxt+'.png';a.href=c.toDataURL('image/png');document.body.appendChild(a);a.click();a.remove();
  }
  function roundRect(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();}

  /* ------------------------------------------------------------------ wiring */
  (function(){var top=document.querySelector('#shareCard [data-card-top]');if(top)top.textContent=T.cardTop+' · '+T.month;})();
  function on(sel,fn){document.querySelectorAll(sel).forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();fn.call(a,e);});});}
  on('.hero .cta .btn-accent, [data-onboard]',gate(openOnboard));
  on('[data-stage2]',gate(openStage2));
  on('.nav .btn-accent, [data-scores]',gate(openChooser));
  on('.hero .cta .btn-ghost:not([data-stage2]), [data-share]',openShare);
  on('.t-share .foot a',openShare);
  on('.t-score .foot, .t-score .big',openWhy);
  on('.t-story .foot',function(){if(window.RORWeek&&window.RORWeek.open)window.RORWeek.open();else openStories(0);});
  document.querySelectorAll('.hero .story').forEach(function(s,i){s.addEventListener('click',function(){if(window.RORWeek&&window.RORWeek.open)window.RORWeek.open();else openStories(i);});s.setAttribute('role','button');s.tabIndex=0;});
  on('.t-ask .foot',openAsk);
  document.querySelectorAll('.phone .sinput').forEach(function(s){s.style.cursor='pointer';s.addEventListener('click',openAsk);});
  var exp=document.querySelector('#share .controls .btn-navy');if(exp)exp.addEventListener('click',function(e){e.preventDefault();var card=document.getElementById('shareCard');var amt=document.getElementById('amtToggle');exportCard(card,amt&&amt.checked);});
  document.querySelectorAll('.post').forEach(function(p,idx){
    var btns=p.querySelectorAll('.react button');if(!btns.length)return;var id='p'+idx;
    if(p.querySelector('.stat')){btns[0].addEventListener('click',function(){upvote(btns[0],id);});if(state.ups[id])btns[0].classList.add('on');if(btns[1])btns[1].addEventListener('click',function(){openComments(id,btns[1]);});if(btns[2]){var strong=p.querySelector('.body strong');var eff=(p.querySelector('.stat div:last-child .v')||{}).textContent||'';btns[2].addEventListener('click',function(){addToList(strong?strong.textContent:btns[2].textContent,eff);});}}
    else if(p.querySelector('.cats')){btns[0].addEventListener('click',function(){upvote(btns[0],id);});if(state.ups[id])btns[0].classList.add('on');if(btns[1]){if(state.saved[id])btns[1].classList.add('on');btns[1].addEventListener('click',function(){if(state.saved[id]){delete state.saved[id];btns[1].classList.remove('on');toast(T.saveUndo);}else{state.saved[id]=1;btns[1].classList.add('on');toast(T.saveDone);}ls('ror-saved',state.saved);});}if(btns[2])btns[2].addEventListener('click',function(){shareEvidence(p);});}
    else if(!p.querySelector('.poll')&&!p.querySelector('.vote')){btns[0].addEventListener('click',openReceipt);if(btns[1])btns[1].addEventListener('click',openDelete);}
  });
  updateLockBadge();
  if(state.needsMigration&&!/(^|[#&])week($|&)/.test(location.hash||'')){setTimeout(function(){openSetup(null,true);},800);}
  if(healthStale()){askHealthSoon(1500);}
  if(state.s1&&!state.synced){sync(cur());}
  window.RORLabs={_:{US_STATES:US_STATES,counties:function(){return usData().then(function(D){var st=Object.assign({},zipIndex(D).st);delete st.CT;return st;});},sealed:sealed,receipt:openReceipt,keptS2:keptS2,usData:usData,usRow:usRow,usRowFips:usRowFips,state:state,T:T,el:el,open:open,close:close,backBtn:backBtn,toast:toast,ls:ls,persist:persistSensitive,hydrate:hydrate,computeStage2:computeStage2,recompute:recompute,renderForm:renderForm,mkNum:mkNum,mkSel:mkSel,num:num,esc:esc_,b64:b64,unb64:unb64,setS2:function(v){state.s2=v;s2draft=JSON.parse(JSON.stringify(v));},deriveKey:deriveKey,vaultWrite:vaultWrite,vaultOpen:vaultOpen,vaultLock:vaultLock,updateLockBadge:updateLockBadge,applyToPage:applyToPage,cur:cur,exampleAnswers:exampleAnswers,rankOf:rankOf,incPct:incPct,passField:passField,api:api,backupData:backupData,adoptBackup:adoptBackup},openUnlock:openUnlock,openSetup:openSetup,lock:vaultLock,openOnboard:openOnboard,openStage2:openStage2,openChooser:openChooser,openShare:openShare,openWhy:openWhy,openStories:openStories,openAsk:openAsk,openReceipt:openReceipt,openList:function(){if(window.RORActions)window.RORActions.openList();},state:state,engine:E};
})();
