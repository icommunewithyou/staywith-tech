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
    :[77.9,90.6,93.4,95.4,97,98.3,99.6,100.7,101.8,102.8,103.8,104.7,105.6,106.5,107.4,108.3,109.1,109.9,110.8,111.6,112.4,113.1,113.9,114.6,115.4,116.1,116.9,117.6,118.3,119,119.7,120.5,121.2,121.9,122.7,123.4,124.2,124.9,125.7,126.5,127.2,128.1,128.9,129.8,130.7,131.6,132.5,133.4,134.3,135.3,136.3,137.3,138.3,139.4,140.5,141.6,142.7,143.9,145.1,146.3,147.6,148.9,150.1,151.6,152.9,154.3,155.7,157.2,158.8,160.5,162.1,163.7,165.5,167.2,169.1,170.9,172.7,174.7,176.9,179,181.2,183.7,186.1,188.9,191.7,194.5,198,201.7,205.6,210.2,215.3,221.4,228.9,237.5,249.3,264.2,284.4,312.8,360,458.7,1145.5];
  function rankOf(idx){var q=RANK_Q,n=q.length-1;if(!(idx>q[0]))return 1;if(idx>=q[n])return 10000;for(var i=1;i<=n;i++){if(idx<q[i]){var f=(i-1+(idx-q[i-1])/(q[i]-q[i-1]))/n;return Math.max(1,Math.min(10000,Math.round(f*10000)));}}return 10000;}
  /* the index is the yearly loss as a share of yearly income, times 1,200: index / 12 = % of yearly income */
  function incPct(r){return (Math.round(r.idx/12*10)/10).toFixed(1);}

  /* ------------------------------------------------------------------ copy */
  var T = KO ? {
    close:'닫기', exit:'나가기', back:'이전', next:'다음', done:'점수 보기', pick:'하나를 고르세요',
    reAskTitle:'한 가지만 다시 답해 주세요', reAskHint:'이 질문의 보기가 바뀌었어요. 지금 건강에 가장 가까운 것을 다시 골라 주세요. 다른 답은 그대로예요.',
    s1Title:'질문 8개', step:function(i){return '질문 '+i+' / 8';},
    q:[
      {type:'agesex',t:'나이와 성별은?',hint:'만 나이 기준이에요. 숫자를 직접 쓰거나 목록에서 고르세요.',ph:'예: 47',pick:'목록에서 고르기',sex:['남성','여성']},
      {type:'region',t:'사는 곳은?',hint:'시·도를 고르면 시·군·구 목록이 나와요.',p1:'시·도 선택',p2:'시·군·구 선택'},
      {type:'opts',t:'하는 일은?',o:['사무·관리','전문직(의료·법률·회계)','IT·개발','영업·서비스','교육·연구','의료·돌봄(간호·요양)','현장·생산·건설','운전·배달·운송','자영업·소상공인','공무원·공공기관','예술·프리랜서','학생','주부·가사','구직·무직','은퇴'],hours:{t:'일주일에 보통 몇 시간 일해요?',o:['20시간 이하','21~34시간','35~40시간','41~47시간','48시간 이상'],hint:'초과근무를 포함해 주세요. 모르면 고르지 않고 다음으로 넘어가도 돼요.'}},
      {type:'opts',t:'함께 사는 사람은?',o:['혼자','배우자','배우자와 자녀','배우자와 자녀 2인 이상','부모님','배우자와 부모님','배우자와 부모님과 자녀','배우자와 부모님과 자녀 2인 이상']},
      {type:'income',t:'월 소득은?',hint:'세전 월 소득, 만 원 단위예요. 숫자를 쓰거나 구간을 고르세요.',ph:'예: 420',unit:'만 원',pick:'구간에서 고르기',brackets:[['100만 원 미만',80],['100~200만 원',150],['200~300만 원',250],['300~400만 원',350],['400~500만 원',450],['500~700만 원',600],['700~1,000만 원',850],['1,000만 원 이상',1200],['1,500만 원 이상',1800]]},
      {type:'opts',t:'요즘 건강은?',o:['아주 좋음','좋음','보통','좋지 않음','아주 좋지 않음']},
      {type:'assets',t:'모아 둔 돈과 투자는?',hint:'대략의 금액을 만 원 단위로 적어 주세요. 없으면 0.',unit:'만 원',fields:[['dep','예·적금'],['stock','주식'],['deriv','옵션·선물'],['coin','코인']]},
      {type:'opts',t:'지금 사는 집은?',o:['자가','전세','부분전세(반전세)','월세'],deposit:{t:'보증금은 어떻게 지키고 있나요?',o:['전세보증보험에 가입했어요','1순위예요 (전입신고·확정일자, 선순위 대출 없음)','선순위 대출이 있거나 보증금이 집값의 80%를 넘어요'],hint:'등기부등본의 을구(근저당)와 확정일자를 보면 알 수 있어요. 모르면 고르지 않고 넘어가도 돼요. 그러면 전세 세입자 평균으로 계산해요.'}}
    ],
    resTitle:'1단계 · 내가 입력한 정보로 본 결과', resBand:'오차 범위', resEl:'1년에 예상되는 손해',
    resTop:'돈이 가장 많이 나가는 곳 3가지', resAct:'지금 가장 효과적인 행동',
    resIdx:'위험 지수', incLine:function(p){return '연소득의 '+p+'% 손실위험';}, rankLine:function(n){return '안전 순위 '+n.toLocaleString('ko-KR')+'위 / 1만 명';},
    resIdxNote:'지수를 12로 나누면 연소득의 몇 %를 잃을 위험인지가 돼요. 지수 100이면 연소득의 8.3%예요. 낮을수록 좋아요. 안전 순위는 통계로 만든 가상의 성인 1만 명과 비교한 참고값이에요.',
    resNote:'이 계산은 지금 이 브라우저 안에서만 이루어졌어요. 질문 8개로 낸 값이라 오차 범위가 넓고, 2단계에서 내 정보를 연결하면 좁아져요.',
    apply:'내 화면에 반영', share:'공유 카드 만들기', retry:'다시 답하기', goStage2:'2단계 · 찐위험 보기',
    s2Title:'2단계 · 나의 모든 정보로 찐위험', s2Lead:'금융·투자·세금·건강 정보를 더하면 오차 범위가 좁아져서 숫자가 더 정확해져요. 기관 앱에서 내려받은 파일을 넣거나, 확인한 값을 직접 적으면 돼요.', s2DeviceNote:'<i class="ph ph-lock" aria-hidden="true"></i> 불러온 정보는 내 기기에만 저장돼요. 파일과 값은 기기 밖으로 나가지 않고, 점수 계산도 기기 안에서 해요.', s2FormLead:'각 기관 앱에서 확인한 값을 넣어 주세요. 입력한 값은 내 기기에만 저장돼요.',
    s2Sources:[['credit','신용점수·대출·보증','KCB · NICE · 크레딧포유'],['tax','소득·직장','국세청 홈택스'],['bank','예금·대출·금융투자·카드','은행·증권·카드 (어카운트인포)'],['nhis','진료·건강검진·투약','건강보험공단 · 나의건강기록'],['ins','보험·연금','내보험다보여 · 통합연금포털 · 국민연금'],['mobility','운전·차량·사고','티맵 · 카히스토리 · 자동차365'],['life','생활 기록','걸음 수 · 스크린타임 · 통신사']],
    s2Files:'인증서로 가져오기 · 내 파일 보관함', s2Device:'계산: 내 기기에서 (파일과 값은 기기 밖으로 나가지 않아요)',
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
    s2Keep:'이 기기에 저장해서 다음에도 쓰기', s2Compute:'찐위험 계산', s2Computing:'계산 중…',
    s2ResTitle:'2단계 · 찐위험 점수', s2Vs:'1단계보다', s2Where:{secure:'계산: 저장하지 않는 서버에서 처리 후 즉시 삭제',local:'계산: 내 기기에서 (서버 연결 안 됨)'},
    s2Synced:'서버에 반영됨 · 점수와 오차 범위, 위험 구간만', s2NotSynced:'서버 반영 대기 · 연결되면 자동으로 보내요', s2Stored:'입력값은 이 기기에만 저장됐어요',
    s2Edit:'값 수정', backup:'백업 파일 내려받기', restore:'백업 파일 불러오기', restored:'백업을 불러왔어요',
    chTitle:'내 위험 지수', chLead:'두 가지 방식으로 볼 수 있어요.', ch1:'1단계 · 내가 입력한 정보로', ch2:'2단계 · 나의 모든 정보로 찐위험', chNone:'아직 없음', chGo1:'질문 8개 시작', chGo2:'정보 연결·입력', chView:'자세히', chBand:'오차',
    shareTitle:'공유 카드', shareHint:'점수와 오차 범위, 영역 이름만 들어갑니다. 입력값은 카드에 들어갈 수 없어요.',
    amt:'예상 손해 금액도 넣기', export:'카드 이미지로 저장', studio:'스튜디오에서 더 꾸미기', exported:'저장했어요. 카드 이미지는 내 기기에만 있습니다.',
    curr:function(n){return '₩'+sig3(n).toLocaleString('ko-KR');},
    month:'2026년 9월', cardTop:'위험 지수', cardSub:'100 = 연소득의 8.3% · 낮을수록 안전', cardFoot:'내 폰에서 계산했어요', strongest:'가장 안전', working:'손보는 중', thisMonth:'이번 달',
    mods:{M1:'건강',M2:'사고',M3:'교통',M4:'돈',M5:'집',M6:'범죄·보안',M7:'재해·환경',M8:'마음·관계',M9:'법·제도'},
    acts:{M3:['운전 시간 20% 줄이기',[18,31]],M4:['비상자금 3개월치 만들기',[12,20]],M1:['올해 건강검진 예약',[6,11]],M2:['낙상·작업 안전 점검',[8,14]],M8:['주 1회 관계에 시간 쓰기',[5,9]],M6:['계정 2단계 인증·문단속',[4,8]],M5:['화재경보기·누수 점검',[3,6]],M7:['재해 대비 키트·보험 확인',[3,6]],M9:['계약서·약관 다시 읽기',[2,5]]},
    actSave:'연 ', actPer:' 줄어요',
    grades:{'safe+':'매우 안전','safe':'안전','ok':'양호','watch':'주의','risk':'위험','risk+':'매우 위험'},
    whyTitle:'지수는 이렇게 나왔어요', whyHead:['영역','지수','비중','손해 몫'],
    whyRule:'지수를 12로 나누면 연소득의 몇 %를 잃을 위험인지가 돼요. 지수 100이면 연소득의 8.3%, 지수 60이면 5%예요. 이 기준선은 고정이라 다른 사람이 어떻든 움직이지 않고, 낮을수록 좋아요. 안전 순위만 다른 사람과 비교한 값인데, 실제 사용자가 아니라 통계로 만든 가상의 성인 1만 명과 비교해요. 영역별 예상 손해는 각 위험의 전국 1인당 손해를 내 연 소득에 맞춰 계산해요. 같은 위험이라도 소득이 크면 손해 금액이 커요. 영역 지수를 그대로 다 더하면 종합 지수가 돼요.',
    whyEx:'아직 질문에 답하지 않아 예시 프로필의 값입니다.', whyMine:'내가 입력한 정보로 계산한 값입니다.', whyBtn:'질문 8개로 내 지수 내기',
    stTitle:'이번 주 요약',
    stories:[
      {k:'교통',v:'+0.9',t:'교통이 1년에 ₩33,000 더 나가요',d:'출퇴근 운전이 주 9시간에서 11시간으로 늘었고, 그중 야간 비율이 30%예요. 노출시간이 이 영역 손해의 38%를 차지합니다.'},
      {k:'갱신',v:'↻',t:'위험 계산 기준이 새로워졌어요',d:'이번 달 최신 통계로 내 폰에서 다시 계산했어요. 지수 변화는 0.1 이내였어요.'},
      {k:'호우',v:'<i class="ph ph-umbrella" aria-hidden="true"></i>',t:'집중호우 예보가 있었어요',d:'주거 영역에 짧은 노출이 있었지만 지수는 그대로예요. 지하 주차장 침수 이력이 없는 동네예요.'},
      {k:'이번 달',v:'−0.4',t:'이번 달 전체는 지수 0.4 내려갔어요',d:'돈 −0.7, 건강 −0.3, 범죄·보안 −0.3이 교통 +0.9를 덮었어요. 비상자금이 늘어난 게 가장 컸어요.'},
      {k:'마음',v:'3.6',t:'마음·관계는 8주째 안정',d:'지수 3.6. 고립·직장 압박·돌봄 부담 지표가 모두 기준 안에 있어요. 주 1회 관계 시간을 유지 중이에요.'}
    ],
    askTitle:'물어보기', askTag:'미리보기 · 내 브라우저 안에서만 답해요', askHello:'내 지수에 대해 물어보세요. 지금은 미리보기라 정해진 질문에만 답해요.', askPh:'예: 왜 교통이 제일 큰가?', askSend:'보내기',
    askChips:['왜 교통이 제일 큰가?','기차로 바꾸면?','돈 지수 낮추려면?','지수는 어떻게 계산해?','1만 명 중 몇 위야?','내 정보는 어디 있어?'],
    askRules:[
      {re:/(기차|지하철|대중교통|버스)/,a:function(r){var g=r.el*r.shares.M3*.15;return '주 2회 대중교통으로 바꾸면 교통 지수가 '+r.mi.M3.toFixed(1)+' → '+(r.mi.M3*.85).toFixed(1)+'쯤 돼요. 1년에 '+T.curr(g)+' 덜 나가고, 종합 지수는 '+Math.round(r.idx)+'에서 '+Math.round(r.idx-r.mi.M3*.15)+'까지 내려가요.';}},
      {re:/(교통|운전|차)/,a:function(r){return '교통에서 1년에 '+T.curr(r.el*r.shares.M3)+' 나가요. 노출시간이 이 영역 손해의 가장 큰 몫이라, 운전을 20% 줄이면 '+T.curr(r.el*r.shares.M3*.117)+'~'+T.curr(r.el*r.shares.M3*.193)+'쯤 줄어요.';}},
      {re:/(돈|재무|대출|비상자금|저축)/,a:function(r){return '돈 영역에서 1년에 '+T.curr(r.el*r.shares.M4)+' 나가요. 3개월치 예·적금이 4% 대출 상환보다 드물지만 큰 손해를 더 줄여요. 연 '+T.curr(r.el*r.shares.M4*.08)+'~'+T.curr(r.el*r.shares.M4*.129)+' 정도 효과예요.';}},
      {re:/(건강|검진|병원)/,a:function(r){return '건강에서 1년에 '+T.curr(r.el*r.shares.M1)+' 나가요. 가장 큰 칸이에요. 올해 건강검진을 예약하면 일찍 찾아내는 만큼 손해가 작아져서 연 '+T.curr(r.el*r.shares.M1*.04)+'~'+T.curr(r.el*r.shares.M1*.073)+' 줄어요.';}},
      {re:/(마음|관계|외로|스트레스)/,a:function(r){return '마음·관계에서 1년에 '+T.curr(r.el*r.shares.M8)+' 나가요. 주 1회 관계에 시간을 쓰면 연 '+T.curr(r.el*r.shares.M8*.034)+'~'+T.curr(r.el*r.shares.M8*.06)+' 줄어요.';}},
      {re:/(계산|어떻게|수식|왜 .*(점|지수))/,a:function(r){return '지수를 12로 나누면 연소득의 몇 %를 잃을 위험인지가 돼요. 지수 100이면 연소득의 8.3%고, 이 선은 고정이라 다른 사람이 어떻든 안 움직여요. 낮을수록 좋아요. 지금 내 지수 '+Math.round(r.idx)+'에서는 연소득의 '+incPct(r)+'%고, 이 지수는 영역 지수를 그대로 다 더한 값이에요. 돈으로는 1년에 '+T.curr(r.el)+'이에요.';}},
      {re:/(순위|몇 ?위|등수)/,a:function(r){return '통계로 만든 가상의 성인 1만 명 중에서 '+rankOf(r.idx).toLocaleString('ko-KR')+'번째로 안전해요. 실제 사용자 순위가 아니라, 나이·지역·소득 분포를 공개 통계에 맞춰 만든 1만 명과 비교한 참고값이에요.';}},
      {re:/(정보|데이터|서버|저장|개인)/,a:function(){return '입력값은 이 브라우저에만 있어요. 마지막 질문에서 보관에 동의했을 때만 서버에 지수·오차 범위·위험 구간·가명 토큰이 가요. 피드 맨 아래 "영수증"에서 확인하고, 동의를 철회할 수 있어요.';}},
      {re:/(이사|집|주거)/,a:function(r){return '집 영역에서 1년에 '+T.curr(r.el*r.shares.M5)+' 나가요. 이사 시뮬레이션은 준비 중인 기능이라 아직 답할 수 없어요.';}}
    ],
    askFallback:'그 질문은 아직 규칙에 없어요. 교통·돈·건강·마음·지수 계산 방식·내 정보에 대해 물어보실 수 있어요.',
    upDone:'공감했어요', upUndo:'공감을 취소했어요', cmTitle:'댓글', cmHint:'댓글은 코호트 이름으로만 달려요. 이름·프로필은 없어요.', cmPh:'댓글 쓰기…', cmSend:'올리기',
    cmSeed:[['서울 · 40대 · 사무직','주 2회 재택으로 바꾸고 다음 달에 +9 나왔어요.'],['경기 · 30대 · 운전·배달','저는 야간만 줄였는데 +7. 낮 운전은 그대로.'],['서울 · 50대 · 사무직','기차 통근 3주째. 아직 재계산 전이라 기다리는 중.']],
    addDone:'내 할 일에 담았어요', addDup:'이미 담겨 있어요', listTitle:'내 할 일', listEmpty:'아직 담은 게 없어요.', listNote:'이 목록은 이 브라우저에만 있어요.', listBtn:'할 일',
    saveDone:'저장했어요', saveUndo:'저장을 취소했어요', shareDone:'링크를 복사했어요', shareTitleEv:'ROR Labs · 근거 글',
    rcTitle:'내 데이터 영수증', rcLeft:'서버로 간 것', rcStay:'이 기기에만 있는 것', rcNone:'아직 없음',
    rcLeftRows:function(s){return s.synced?[['가명 토큰','····'+s.token.slice(-4)],['점수·오차 범위 ('+(s.stage2?'1·2단계':'1단계')+')','있음'],['위험 구간 (금액 아님)','상위 3개'],['소득·건강·주소·입력값','없음'],['2단계 입력값','계산 후 즉시 삭제']]:[];},
    rcStayRows:function(s){return [['1단계 답변',s.s1?'있음':'없음'],['2단계 연결·입력값',s.s2?'있음':'없음'],['계산된 점수',s.res?'있음':'없음'],['내 할 일',s.list+'개'],['저장한 글',s.saved+'개'],['공감·댓글',s.reacts+'개']];},
    rcNote:'토큰과 계정의 연결고리는 운영자가 감사 기록 하에만 열 수 있어요. 소득·건강·주소는 어떤 경우에도 서버에 남지 않아요.',
    hcLabel:'건강 영역 지수를 포함한 내 지수를 ROR Labs 서버에 보관해서 비슷한 사람들과 비교할 수 있게 할게요. 선택 사항이에요. 체크하지 않아도 결과는 볼 수 있어요.', hcLink:'소비자 건강정보 처리방침', hcRow:'서버에 내 지수 보관(건강 포함)', hcOn:'동의함', hcOff:'동의 안 함', hcGrant:'서버에 지수 보관하기', hcWithdraw:'동의 철회하고 서버에서 지우기', hcGranted:'이제 서버에 지수를 보관해요.', hcWithdrawn:'동의를 철회했어요. 서버의 지수 기록을 지웠어요.', hcFail:'서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.',
    delTitle:'전부 삭제할까요?', delBody:'답변, 연결한 정보와 파일, 지수 결과, 할 일, 저장한 글, 공감·댓글을 이 브라우저에서 지워요. 서버에 있는 내 지수 기록, 계정(복구 봉인 포함), 알림 등록, 장소 목록도 함께 지워요. 이 컴퓨터에서 직접 고른 폴더(ROR-vault)의 파일은 남으니 직접 지워 주세요.', delYes:'네, 전부 삭제', delNo:'취소', delDone:'전부 지웠어요.', delFail:'서버에 연결하지 못해 아무것도 지우지 않았어요. 다시 시도해 주세요.', delLocked:'데이터가 잠겨 있어요. 기기 간에 장소를 연결했다면, 잠금을 먼저 풀어야 서버의 장소 목록도 지울 수 있어요.',
    vTitle:'내 정보 잠그기', vLead:'1단계 답변과 2단계 정보를 이 기기에 암호화해 저장해요. 비밀구절은 서버에 없고 우리도 모르기 때문에, 잊으면 복구할 수 없어요.', vMigrate:'이전에 저장한 정보가 아직 암호화되지 않았어요. 비밀구절을 만들면 지금 바로 잠급니다.',
    vPass:'비밀구절 (6자 이상)', vPass2:'한 번 더', vCreate:'잠그고 저장', vShort:'6자 이상 20자 이내로 만들어 주세요', vMismatch:'두 비밀구절이 달라요', vSkip:'암호화 없이 저장 (권장하지 않음)', vHint:'한글, 영문, 숫자, 기호 다 돼요. 띄어쓰기도 괜찮아요. 확인 칸은 눈 모양을 눌러 보이게 할 수 있어요.', vShow:'비밀구절 보기', vHide:'비밀구절 숨기기',
    vUnlockTitle:'내 정보 열기', vUnlockLead:'이 기기에 암호화되어 있는 내 정보를 열려면 비밀구절을 입력하세요.', vUnlock:'열기', vWrong:'비밀구절이 맞지 않아요', vForgot:'잊었어요 · 전부 지우고 새로 시작', vForgotConfirm:'비밀구절 없이는 복구할 수 없어요. 이 기기의 정보를 모두 지우고 새로 시작할까요?',
    vLockNow:'지금 잠그기', vLocked:'잠갔어요. 다음엔 비밀구절로 여세요.', vUnlocked:'열었어요', vChange:'비밀구절 변경', vChanged:'비밀구절을 바꿨어요', vNavLock:'내 정보 열기', vNavUnlock:'잠그기 · 나가기',
    vRow:'암호화 저장', vOn:'켜짐 · AES-256, 비밀구절로 잠금', vOff:'꺼짐 · 암호화 없이 저장됨', vNoCrypto:'이 브라우저는 암호화를 지원하지 않아요', vSaved:'암호화해서 저장했어요',
    saveNote:'이 점수는 아직 저장되지 않았어요. 저장하지 않으면 페이지를 닫을 때 답변과 점수가 사라져요.', saveBtn:'가입하고 저장하기'
  } : {
    close:'Close', exit:'Exit', back:'Back', next:'Next', done:'See my index', pick:'Choose one',
    reAskTitle:'One question to answer again', reAskHint:'The choices for this question have changed. Please pick the one that fits you now. Your other answers stay as they are.',
    s1Title:'8 questions', step:function(i){return 'Question '+i+' of 8';},
    q:[
      {type:'agesex',t:'How old are you, and what’s your sex?',hint:'Type your age or choose it from the list.',ph:'e.g., 47',pick:'Choose from list',sex:['Male','Female']},
      {type:'zip',t:'What’s your ZIP code?',hint:'We use it to find public statistics for your county. The lookup happens on your device, so your ZIP code isn’t sent to us.',ph:'ZIP code',wait:'Loading the ZIP code list…',none:'We couldn’t find that ZIP code. Check the number, or pick an area type below.',fail:'We couldn’t load the ZIP code list, so pick the type of area you live in.',stateOnly:' (state average)',alt:'Outside the U.S., or prefer not to say? Pick an area type instead',altT:'What kind of area do you live in?',altBack:'Use my ZIP code instead',o:['Big city (downtown)','Suburbs','Mid-size city','Small town','Rural area']},
      {type:'opts',t:'What do you do for work?',o:['Office / admin','Professional (medical, legal, finance)','Tech / engineering','Sales / customer service','Education / research','Healthcare / caregiving','Trades / manufacturing / construction','Driving / delivery / trucking','Self-employed / small business','Government / public sector','Creative / freelance','Student','Stay-at-home parent / homemaker','Unemployed / job hunting','Retired']},
      {type:'opts',t:'Who do you live with?',o:['I live alone','Spouse or partner','Spouse/partner + 1 child','Spouse/partner + 2 or more kids','Parents','Spouse/partner + parents','Spouse/partner, parents + 1 child','Spouse/partner, parents + 2 or more kids']},
      {type:'income',t:'What’s your monthly income?',hint:'Before taxes, in dollars. Type a number or choose a range.',ph:'e.g., 5200',unit:'$ / month',pick:'Choose a range',brackets:[['Under $2,000',1500],['$2,000–$3,000',2500],['$3,000–$4,000',3500],['$4,000–$5,000',4500],['$5,000–$7,000',6000],['$7,000–$10,000',8500],['$10,000+',12000],['$15,000+',18000]]},
      {type:'opts',t:'How’s your health these days?',o:['Excellent','Very good','Good','Fair','Poor']},
      {type:'assets',t:'How much do you have in savings and investments?',hint:'Rough dollar amounts are fine. Enter 0 if none.',unit:'$',fields:[['dep','Savings & CDs'],['stock','Stocks'],['deriv','Options / futures'],['coin','Crypto']]},
      {type:'opts',t:'Do you own or rent your home?',o:['Own','Rent (lump-sum deposit lease)','Rent (deposit plus monthly rent)','Rent'],show:[0,3]}
    ],
    resTitle:'Stage 1 · based on your answers', resBand:'Range', resEl:'Expected loss per year', resTop:'Your top 3 risks', resAct:'Your most effective next step',
    resIdx:'Risk index', incLine:function(p){return p+'% of yearly income at risk';}, rankLine:function(n){return 'Safety rank '+n.toLocaleString('en-US')+' of 10,000';},
    resIdxNote:'Divide the index by 12 and you get the share of your yearly income you could lose in a year. An index of 100 is 8.3%. Lower is better. The safety rank compares you with 10,000 simulated U.S. adults built from public statistics. It’s a reference, not a ranking of real users.',
    resNote:'Calculated in this browser. Your answers are not sent to us; only an anonymous index record is. Eight answers give a wide range; in Stage 2 your own records replace our estimates.',
    apply:'Show it on this page', share:'Make a share card', retry:'Start over', goStage2:'Stage 2 · your full picture',
    s2Title:'Stage 2 · your full risk picture, from all your data', s2Lead:'Your credit, work, banking, health and driving records replace our estimates with facts about you, each compared with published U.S. statistics. Upload files you’ve downloaded from each provider, or type in the numbers you see there.', s2DeviceNote:'<i class="ph ph-lock" aria-hidden="true"></i> Everything you add is stored only on this device. Files and numbers never leave it, and your score is calculated here too.', s2FormLead:'Enter the numbers you see in each provider’s app. They’re stored only on this device.',
    s2Sources:[['credit','Credit score','credit bureaus · your bank or card app','https://www.annualcreditreport.com/'],['tax','Income & work','tax records · pay stubs','https://www.irs.gov/payments/online-account-for-individuals'],['bank','Accounts & investments','banks · brokerages'],['health','Chronic conditions & health coverage','your insurer’s portal · HealthCare.gov · Medicare.gov',['https://www.healthcare.gov/','https://www.medicare.gov/']],['mobility','Driving record & auto insurance','state DMV · your insurer','https://www.usa.gov/motor-vehicle-services'],['ui','Unemployment insurance','state unemployment office · pay stubs','https://www.dol.gov/general/topic/unemployment-insurance']],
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
      assets2:function(x){return 'Your balances · '+x.months+' months of expenses';},invest2:function(){return 'Your investments · expected yearly loss';}},
    s2SrcOf:{usChronic:'Agency for Healthcare Research and Quality',usCoverage:'Agency for Healthcare Research and Quality',usWorkClass:'U.S. Bureau of Labor Statistics',usUI:'U.S. Department of Labor',usTenure:'National Bureau of Economic Research',usPriorCrash:'California Department of Motor Vehicles',usCarIns:'National Highway Traffic Safety Administration · Insurance Research Council',usCredit:'Federal Reserve Board'},
    s2Files:'Import with my login · my file vault', s2Device:'Calculated on your device (files and numbers never leave it)',
    s2Manual:'Enter it manually instead', s2Saved:'Use the numbers saved on this device', s2Need1:'Answer the 8 Stage 1 questions first. Stage 2 builds on them.', s2Start1:'Start Stage 1',
    s2Groups:[
      {k:'credit',t:'Credit',f:[['credit','Credit score (300–850)','num','e.g., 720','credit']]},
      {k:'tax',t:'Income & work',f:[['annualIncome','Annual income ($)','num','e.g., 62000'],['workClass','Type of employer','sel',['Private company','Government','Self-employed','Not working'],'workClass'],['tenure','Years at current job','num','e.g., 6','tenure']]},
      {k:'bank',t:'Banking & investments',f:[['deposits','Checking & savings ($)','num','e.g., 30000'],['invest','Investments · stocks, funds, bonds ($)','num','e.g., 15000'],['derivCoin','Options, futures & crypto ($)','num','e.g., 2000']]},
      {k:'health',t:'Health',f:[['chronic2','Chronic conditions being treated','sel',['None or one','Two or more'],'chronic'],['coverage','Health coverage','cov',null,'coverage']]},
      {k:'mobility',t:'Driving',f:[['carCover','Auto insurance','sel',['Yes','No','I don’t drive'],'carIns'],['accidents','Crashes in the past 3 years','num','e.g., 0','priorCrash']]},
      {k:'ui',t:'Unemployment insurance',f:[['uiCovered','Covered by unemployment insurance','sel',['No','Yes'],'ui']]}
    ],
    s2Keep:'Save on this device for next time', s2Compute:'Get my sharper number', s2Computing:'Calculating…',
    s2ResTitle:'Stage 2 · your sharper number', s2Vs:'vs. Stage 1', s2Where:{secure:'Calculated on a server that stores nothing, then deleted',local:'Calculated on your device (server unreachable)'},
    s2Synced:'Sent to server · index, range and risk bands only', s2NotSynced:'Waiting to sync · sends automatically when you’re online', s2Stored:'Your entries are saved only on this device',
    s2Edit:'Edit numbers', backup:'Download backup file', restore:'Restore from backup', restored:'Backup restored',
    chTitle:'Your Risk Index', chLead:'Two ways to see it.', ch1:'Stage 1 · based on your answers', ch2:'Stage 2 · full picture from all your data', chNone:'Not yet', chGo1:'Start the 8 questions', chGo2:'Connect or enter data', chView:'Details', chBand:'range',
    shareTitle:'Share card', shareHint:'Index, grade and area names only. Your entries can never appear on a card.',
    amt:'Include expected loss', export:'Save card as image', studio:'Open the studio', exported:'Saved. The image exists only on your device.',
    curr:function(n){return '$'+Math.round(n).toLocaleString('en-US');},
    month:'Sep 2026', cardTop:'Risk Index', cardSub:'100 = 8.3% of yearly income · lower is safer', cardFoot:'Calculated on my phone', strongest:'Safest', working:'Working on', thisMonth:'This month',
    mods:{M1:'Health',M2:'Accidents',M3:'Driving',M4:'Money',M5:'Home',M6:'Crime',M7:'Disaster',M8:'Mind',M9:'Legal'},
    acts:{M3:['Cut driving time by 20%',[18,31]],M4:['Build a 3-month emergency fund',[12,20]],M1:['Schedule your annual physical',[6,11]],M2:['Check for fall and jobsite hazards',[8,14]],M8:['One hour a week with friends or family',[5,9]],M6:['Turn on two-factor login; lock up',[4,8]],M5:['Test smoke alarms, check for leaks',[3,6]],M7:['Build an emergency kit; review coverage',[3,6]],M9:['Reread your contracts and policies',[2,5]]},
    actSave:'', actPer:' less a year',
    grades:{'safe+':'Very safe','safe':'Safe','ok':'OK','watch':'Watch','risk':'At risk','risk+':'High risk'},
    whyTitle:'How your index was calculated', whyHead:['Area','Index','Weight','Share of loss'],
    whyRuleUS:'Divide the index by 12 and you get the share of your yearly income you could lose in a year: 100 is 8.3%, 60 is 5%. That line is fixed and doesn’t move when other people change, and lower is better. Only the safety rank compares you with others, and those others are 10,000 simulated U.S. adults built from public statistics, not real users. Each area’s expected loss is the national loss per adult scaled to your annual income, so the same risk costs more in dollars when you earn more. Add up the area indices and you get your total.',
    whyRule:'Divide the index by 12 and you get the share of your yearly income you could lose in a year: 100 is 8.3%, 60 is 5%. That line is fixed and doesn’t move when other people change, and lower is better. Only the safety rank compares you with others, and those others are 10,000 simulated U.S. adults built from public statistics, not real users. Each area’s expected loss is the national loss per adult scaled to your annual income, so the same risk costs more in dollars when you earn more. Add up the area indices and you get your total.',
    whyEx:'You haven’t answered yet, so these are numbers from a sample profile.', whyMine:'Calculated from what you entered.', whyBtn:'Get my index in 8 questions',
    stTitle:'Your week',
    stories:[
      {k:'Driving',v:'+0.9',t:'Driving costs you $43 more a year',d:'Your commute went from 9 to 11 hours of driving a week, 30% of it at night. Time on the road is 38% of this area’s expected loss.'},
      {k:'Update',v:'↻',t:'The risk model was updated',d:'Recalculated on your phone with this month’s statistics. The index moved less than 0.1.'},
      {k:'Rain',v:'<i class="ph ph-umbrella" aria-hidden="true"></i>',t:'A heavy-rain alert came in',d:'Brief exposure in the home area; index unchanged.'},
      {k:'Month',v:'−0.4',t:'You’re down 0.4 for the month',d:'Money −0.7, health −0.3 and crime −0.3 outweighed driving +0.9. Lower is better.'},
      {k:'Mind',v:'3.6',t:'Mind & relationships: steady for 8 weeks',d:'Index 3.6. Isolation, work stress and caregiving load are all within your normal range.'}
    ],
    askTitle:'Ask', askTag:'Preview · answers stay in this browser', askHello:'Ask about your index. This preview can answer a fixed set of questions.', askPh:'e.g., why is driving my worst?', askSend:'Send',
    askChips:['Why is driving my worst?','What if I take the train?','How do I cut money losses?','How is the index calculated?','What’s my rank?','Where is my data?'],
    askRules:[
      {re:/(transport|driv|car)/i,a:function(r){return 'Driving costs you '+T.curr(r.el*r.shares.M3)+' a year. Cutting your driving by 20% saves '+T.curr(r.el*r.shares.M3*.117)+' to '+T.curr(r.el*r.shares.M3*.193)+'.';}},
      {re:/(train|transit|bus|subway)/i,a:function(r){return 'Taking transit two days a week takes driving from '+r.mi.M3.toFixed(1)+' to about '+(r.mi.M3*.85).toFixed(1)+', or '+T.curr(r.el*r.shares.M3*.15)+' a year, and your total from '+Math.round(r.idx)+' to '+Math.round(r.idx-r.mi.M3*.15)+'.';}},
      {re:/(money|finance|loan|buffer|saving|cash|fund)/i,a:function(r){return 'Money costs you '+T.curr(r.el*r.shares.M4)+' a year. A 3-month emergency fund cuts your worst-case risk more than paying off a 4% loan: '+T.curr(r.el*r.shares.M4*.08)+' to '+T.curr(r.el*r.shares.M4*.129)+' a year.';}},
      {re:/(health|screen|doctor|physical)/i,a:function(r){return 'Health costs you '+T.curr(r.el*r.shares.M1)+' a year. Scheduling your annual physical saves '+T.curr(r.el*r.shares.M1*.04)+' to '+T.curr(r.el*r.shares.M1*.073)+'.';}},
      {re:/(mind|relation|lonel|stress)/i,a:function(r){return 'Mind & relationships costs you '+T.curr(r.el*r.shares.M8)+' a year. One hour a week with friends or family saves '+T.curr(r.el*r.shares.M8*.034)+' to '+T.curr(r.el*r.shares.M8*.06)+'.';}},
      {re:/(comput|calculat|how|formula|why)/i,a:function(r){return 'Divide the index by 12 and you get the share of your yearly income you could lose in a year: 100 is 8.3%. That line is fixed, so it doesn’t move when other people change. Lower is better. Your '+Math.round(r.idx)+' is '+incPct(r)+'% of your yearly income, or '+T.curr(r.el)+' a year, and it’s the area indices added up.';}},
      {re:/(rank|position|compare)/i,a:function(r){return 'Among 10,000 simulated U.S. adults built from public statistics, you’re number '+rankOf(r.idx).toLocaleString('en-US')+' from the safest. It’s a reference, not a ranking of real users.';}},
      {re:/(data|server|store|privacy|info)/i,a:function(){return 'Your answers stay in this browser. Only if you agreed on the last question does the server keep your index, its range, risk bands and a pseudonymous token. See the receipt at the bottom of the feed, where you can also withdraw consent.';}},
      {re:/(move|home|house)/i,a:function(r){return 'Home costs you '+T.curr(r.el*r.shares.M5)+' a year. A what-if for moving is on the roadmap.';}}
    ],
    askFallback:'I can’t answer that one yet. Try driving, money, health, mind, how the index works, your rank, or your data.',
    upDone:'Upvoted', upUndo:'Upvote removed', cmTitle:'Comments', cmHint:'Comments show a group name only.', cmPh:'Write a comment…', cmSend:'Post',
    cmSeed:[['Sample · 40s · office','Two remote days a week, +9 the next month.'],['Sample · 30s · delivery','I just cut back on night driving: +7.'],['Sample · 50s · office','Week three on the train. Waiting for the recalculation.']],
    addDone:'Added to my list', addDup:'Already on your list', listTitle:'My list', listEmpty:'Nothing here yet.', listNote:'This list is saved only in this browser.', listBtn:'List',
    saveDone:'Saved', saveUndo:'Removed from saved', shareDone:'Link copied', shareTitleEv:'ROR Labs · The research',
    rcTitle:'Your data receipt', rcLeft:'Sent to the server', rcStay:'Only on this device', rcNone:'Nothing yet',
    rcLeftRows:function(s){return s.synced?[['Pseudonymous token','····'+s.token.slice(-4)],['Index & range ('+(s.stage2?'Stages 1 & 2':'Stage 1')+')','yes'],['Nine area indices','yes'],['Risk bands (no dollar amounts)','top 3'],['Group label (country, age band, job group)','yes'],['Income, health, address, your entries','never'],['Stage 2 entries','never']]:[];},
    rcStayRows:function(s){return [['Stage 1 answers',s.s1?'yes':'none'],['Stage 2 data',s.s2?'yes':'none'],['Calculated results',s.res?'yes':'none'],['My list',s.list],['Saved posts',s.saved],['Upvotes & comments',s.reacts]];},
    rcNote:'Only audited staff can link a token to an account. Your income, health and address never reach the server.',
    hcLabel:'Keep my index on ROR Labs’ server, including my health area index, so I can compare with people like me. This is optional. You’ll see your result either way.', hcLink:'Consumer Health Data Privacy Policy', hcRow:'Index kept on our server (incl. health)', hcOn:'Yes, you agreed', hcOff:'No', hcGrant:'Keep my index on the server', hcWithdraw:'Withdraw consent and delete it', hcGranted:'Your index will be kept on the server.', hcWithdrawn:'Consent withdrawn. Your index was deleted from our server.', hcFail:'Couldn’t reach the server. Please try again.',
    delTitle:'Delete everything?', delBody:'This removes your answers, connected data and files, index results, list, saved posts and reactions from this browser, and deletes your index, your account and your alert subscription from the server. Files in a folder you chose on this computer stay there; delete that folder yourself.', delYes:'Yes, delete everything', delNo:'Cancel', delDone:'Deleted.', delFail:'Couldn’t reach the server, so nothing was deleted. Please try again.', delLocked:'Your data is locked. If you linked your places between devices, unlock first so that list can be deleted from the server too.',
    vTitle:'Lock my data', vLead:'Your Stage 1 answers and Stage 2 data are encrypted on this device. Your passphrase never reaches the server, and we can’t recover it.', vMigrate:'Data you saved earlier isn’t encrypted yet. Create a passphrase to lock it now.',
    vPass:'Passphrase (6+ characters)', vPass2:'Re-enter passphrase', vCreate:'Lock and save', vShort:'Use 6 to 20 characters', vMismatch:'The passphrases don’t match', vSkip:'Save without encryption (not recommended)', vHint:'Any characters work: letters, numbers, symbols, even spaces. Tap the eye icon to show the second box.', vShow:'Show passphrase', vHide:'Hide passphrase',
    vUnlockTitle:'Unlock my data', vUnlockLead:'Enter your passphrase to open the data encrypted on this device.', vUnlock:'Unlock', vWrong:'Incorrect passphrase', vForgot:'Forgot it? Erase and start over', vForgotConfirm:'Without the passphrase, nothing can be recovered. Erase this device’s data and start over?',
    vLockNow:'Lock now', vLocked:'Locked. Use your passphrase next time.', vUnlocked:'Unlocked', vChange:'Change passphrase', vChanged:'Passphrase changed', vNavLock:'Unlock my data', vNavUnlock:'Lock · sign out',
    vRow:'Encrypted storage', vOn:'On · AES-256, passphrase-locked', vOff:'Off · saved unencrypted', vNoCrypto:'This browser can’t encrypt data', vSaved:'Encrypted and saved',
    saveNote:'Your result isn’t saved yet. If you leave without saving, your answers and result are gone when you close this page.', saveBtn:'Sign up to save it'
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
  function deriveKey(pass,salt){return crypto.subtle.importKey('raw',enc.encode(pass.normalize?pass.normalize('NFC'):pass),'PBKDF2',false,['deriveKey']).then(function(km){return crypto.subtle.deriveKey({name:'PBKDF2',salt:salt,iterations:250000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);});}
  function vaultWrite(){ /* encrypt {s1,s2} with the in-memory key */
    if(!state.key)return Promise.reject(new Error('locked'));
    var iv=crypto.getRandomValues(new Uint8Array(12));var data=enc.encode(JSON.stringify({s1:state.s1,s2:state.s2,pl:state.places||null,t:Date.now()}));
    return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},state.key,data).then(function(ct){state.vault={v:1,kdf:'PBKDF2-SHA256-250k',salt:state.vault.salt,iv:b64(iv),ct:b64(new Uint8Array(ct))};ls('ror-vault',state.vault);ls('ror-s1',null);ls('ror-s2',null);state.plain=false;state.needsMigration=false;});
  }
  function vaultCreate(pass){var salt=crypto.getRandomValues(new Uint8Array(16));return deriveKey(pass,salt).then(function(k){state.key=k;state.vault={salt:b64(salt)};state.locked=false;return vaultWrite();});}
  function vaultOpen(pass){var v=state.vault;return deriveKey(pass,unb64(v.salt)).then(function(k){return crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(v.iv)},k,unb64(v.ct)).then(function(pt){var o=JSON.parse(dec.decode(pt));state.key=k;state.s1=o.s1||null;state.s2=o.s2||null;state.places=o.pl||null;state.locked=false;hydrate();if(healthStale())askHealthSoon(1200);});});}
  function vaultLock(){state.key=null;state.s1=null;state.s2=null;state.places=null;state.locked=!!state.vault;hydrate();applied=null;updateLockBadge();}
  function persistSensitive(cb){ /* save s1/s2 on device; sets up the vault on first use */
    if(!CRYPTO||state.plain&&!state.vault&&state.skipVault){ls('ror-s1',state.s1);ls('ror-s2',state.s2);state.plain=true;cb&&cb();return;}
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
     drift away from what the engine actually produces. */
  var EXAMPLE=null;
  function exampleAnswers(){
    return KO?{sido:'서울특별시',sgg:'서초구',age:40,sex:'m',occ:0,hours:2,house:1,income:363,health:1,housing:1,deposit:0,country:'KR',assets:{dep:1000,stock:500,deriv:0,coin:0}}
            :{age:40,sex:'m',occ:0,house:1,income:4500,health:1,housing:0,country:'US',fx:1,regionCat:1,assets:{dep:12000,stock:6000,deriv:0,coin:0}};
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
  '.ob-x{position:absolute;top:10px;right:10px;height:44px;padding:0 12px 0 14px;border-radius:999px;border:1px solid var(--line,#E4E4EA);background:var(--surface-2,#F6F6F6);color:var(--ink,#141414);font:inherit;font-size:13px;font-weight:700;cursor:pointer;line-height:1;z-index:1;display:inline-flex;align-items:center;gap:6px}.ob-x:hover{border-color:var(--navy,#3F39FC)}.ob-x b{font-size:18px;font-weight:400}.ob-m>.ob-body>.ob-eb:first-child{padding-right:96px;min-height:26px}.ob-pw{position:relative;display:flex;min-width:0}.ob-pw .ob-num{padding-right:48px}.ob-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:var(--muted,#5C5C66);cursor:pointer;display:grid;place-items:center}.ob-eye:hover{background:var(--surface-2,#F6F6F6)}.ob-eye[aria-pressed=true]{color:var(--navy,#3F39FC)}.ob-eye svg{width:20px;height:20px}.ob-pwh{margin-top:8px}'+
  '.ob-eb{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--navy,#3F39FC)}'+
  '.ob-prog{display:flex;gap:5px;margin:12px 0 18px}.ob-prog i{flex:1;height:5px;border-radius:99px;background:var(--line,#E4E4EA)}.ob-prog i.on{background:var(--navy,#3F39FC)}'+
  '.ob-q{font-size:24px;font-weight:800;letter-spacing:-.02em;margin:0 0 4px;line-height:1.2}.ob-h{color:var(--muted,#5C5C66);font-size:13px;margin:0 0 14px;line-height:1.5}'+
  '.ob-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ob-opts.c3{grid-template-columns:1fr 1fr 1fr}.ob-opt{border:1.5px solid var(--line,#E4E4EA);background:var(--surface,#fff);color:var(--ink,#141414);border-radius:14px;padding:13px 14px;font:inherit;font-size:14px;font-weight:600;text-align:left;cursor:pointer;transition:border-color .12s,background .12s}'+
  '.ob-opt:hover{border-color:var(--navy,#3F39FC)}.ob-opt.on{border-color:var(--navy,#3F39FC);background:var(--navy-soft,#DAE0FE)}.ob-opt:focus-visible,.ob-b:focus-visible{outline:3px solid var(--blue,#3F39FC);outline-offset:2px}'+
  '.ob-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ob-num,.ob-sel{border:1.5px solid var(--line,#E4E4EA);background:var(--surface,#fff);color:var(--ink,#141414);border-radius:14px;padding:13px 14px;font:inherit;font-size:17px;font-weight:700;width:100%;min-width:0}.ob-num:focus,.ob-sel:focus{outline:none;border-color:var(--navy,#3F39FC)}.ob-num.bad{border-color:var(--bad,#C63B3B)}.ob-num::-webkit-outer-spin-button,.ob-num::-webkit-inner-spin-button{-webkit-appearance:none}.ob-num{-moz-appearance:textfield}'+
  '.ob-lbl{font-size:12px;color:var(--muted,#5C5C66);margin:10px 0 6px;font-weight:700}.ob-field{display:flex;flex-direction:column}.ob-field .ob-lbl{margin-top:0}.ob-field .u{font-size:11px;color:var(--muted,#5C5C66);margin-top:4px}'+
  '.ob-ft{display:flex;justify-content:space-between;gap:10px;margin-top:20px;flex-wrap:wrap}'+
  '.ob-b{border-radius:999px;padding:12px 20px;font:inherit;font-weight:700;font-size:15px;border:2px solid transparent;cursor:pointer;white-space:nowrap}'+
  '.ob-b.pri{background:var(--accent,#DAE0FE);color:var(--accent-ink,#1A1466)}.ob-b.pri:disabled{opacity:.45;cursor:not-allowed}.ob-b.gh{background:transparent;border-color:var(--line,#E4E4EA);color:var(--ink,#141414)}.ob-b.nv{background:var(--navy,#3F39FC);color:#fff}.ob-b.bad{background:var(--bad,#C63B3B);color:#fff}.ob-b.sm{padding:8px 14px;font-size:13px}'+
  '.ob-res{text-align:center}.ob-big{font-size:clamp(34px,7.4vw,58px);font-weight:800;letter-spacing:-.04em;line-height:1.05;margin-top:6px;font-variant-numeric:tabular-nums}'+
  '.ob-sub{font-size:15px;font-weight:600;color:var(--muted);margin-top:8px}.ob-delta{font-size:15px;font-weight:700;margin-top:4px}.ob-delta.up{color:var(--good,#1C8E5A)}.ob-delta.dn{color:var(--bad,#C63B3B)}.ob-src a.fi{display:inline-block;margin-top:2px;font-size:12px;font-weight:700;color:var(--navy,#3F39FC);text-decoration:underline}.ob-chg{margin-top:14px;border-top:1px solid var(--line,#E4E4EA);padding-top:12px;text-align:left}.ob-chg .k{font-size:12px;font-weight:700;color:var(--muted,#5C5C66);text-transform:uppercase;letter-spacing:.04em;margin-bottom:6px}.ob-chg .r{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:8px 0;border-bottom:1px solid var(--line,#E4E4EA)}.ob-chg .r b{font-size:14px}.ob-chg .r .v{font-size:13px;font-weight:700;white-space:nowrap}.ob-chg .r .v.up{color:var(--good,#1C8E5A)}.ob-chg .r .v.dn{color:var(--bad,#C63B3B)}.ob-chg .r small{grid-column:1/-1;color:var(--muted,#5C5C66);font-size:12px}.ob-chg p{margin:8px 0 0;font-size:13px;color:var(--muted,#5C5C66)}'+
  '.ob-kv{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:18px 0 14px;text-align:left}.ob-kv>div{background:var(--surface-2,#F6F6F6);border-radius:14px;padding:12px 14px}.ob-kv .k{font-size:12px;color:var(--muted,#5C5C66)}.ob-kv .v{font-size:20px;font-weight:800;letter-spacing:-.02em;margin-top:2px;font-variant-numeric:tabular-nums}.ob-kv .full{grid-column:span 2}'+
  '.ob-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.ob-chip{background:var(--navy-soft,#DAE0FE);color:var(--navy,#3F39FC);border-radius:999px;padding:4px 10px;font-size:13px;font-weight:700;border:0;font-family:inherit;cursor:pointer}'+
  '.ob-act{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:6px;flex-wrap:wrap}.ob-act b{font-size:15px}.ob-act .eff{color:var(--good,#1C8E5A);font-weight:800;white-space:nowrap}'+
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
  '.ob-sth{padding:16px 22px 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.8}.ob-stb{flex:1;display:flex;flex-direction:column;justify-content:flex-end;padding:22px 24px 30px}.ob-stv{font-size:88px;font-weight:800;letter-spacing:-.05em;line-height:1}.ob-stt{font-size:24px;font-weight:800;margin-top:14px;letter-spacing:-.02em;line-height:1.2}.ob-std{font-size:15px;opacity:.9;margin-top:10px;line-height:1.5}.ob-stn{position:absolute;top:0;bottom:0;width:35%;cursor:pointer}.ob-stn.l{left:0}.ob-stn.r{right:0}'+
  '.ob-chat{display:flex;flex-direction:column;gap:8px;max-height:46vh;overflow:auto;padding:4px 0;margin-top:10px}.ob-u,.ob-a{max-width:86%;padding:10px 12px;border-radius:16px;font-size:14px;line-height:1.45}.ob-u{align-self:flex-end;background:var(--navy,#3F39FC);color:#fff;border-bottom-right-radius:4px}.ob-a{align-self:flex-start;background:var(--surface-2,#F6F6F6);border-bottom-left-radius:4px}'+
  '.ob-in{display:flex;gap:8px;margin-top:12px}.ob-in input{flex:1;min-width:0;border:1px solid var(--line,#E4E4EA);border-radius:999px;padding:11px 14px;font:inherit;font-size:16px;background:var(--surface,#fff);color:var(--ink,#141414)}'+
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
  function close(fromPop){var ov=document.querySelector('.ob-ov');if(ov){if(ov._cleanup)ov._cleanup();ov.remove();}document.body.style.overflow='';document.removeEventListener('keydown',esc);if(lastFocus&&lastFocus.focus)try{lastFocus.focus();}catch(e){}
    if(ov&&fromPop!==true&&history.state&&history.state.ror){ignorePop=true;try{history.back();}catch(e){ignorePop=false;}}}
  /* Phone/browser back while a modal is open: step back inside it when it can, otherwise close it. Never leaves the page. */
  var ignorePop=false;
  window.addEventListener('popstate',function(){
    var ov=document.querySelector('.ob-ov'),m=ov&&ov.firstChild;
    if(ignorePop){ignorePop=false;if(ov&&!(history.state&&history.state.ror))try{history.pushState({ror:1},'');}catch(e){}return;}
    if(!ov)return;
    if(m&&m._onBack&&m._onBack()){try{history.pushState({ror:1},'');}catch(e){}return;}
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
  var hcChoice=null;
  function hcOK(){var h=ls('ror-hc');return !!(h&&h.ok);}
  function hcSet(ok){ls('ror-hc',{ok:!!ok,v:1,t:Date.now()});}
  function sync(r){ /* only the whitelisted payload leaves the device */
    if(!state.s1||!r||!r.stage||!hcOK())return Promise.resolve(false);
    var p=E.serverPayload(state.token,state.s1,r);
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
      var sk=el('button','ob-b gh sm',T.vSkip);sk.type='button';sk.onclick=function(){state.skipVault=true;ls('ror-s1',state.s1);ls('ror-s2',state.s2);state.plain=true;state.needsMigration=false;close();cb&&cb();};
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
  function updateLockBadge(){var b=document.querySelector('.ob-lockbtn');if(!state.vault&&!state.locked){if(b)b.hidden=true;return;}if(!b){var nav=document.querySelector('.nav .wrap');if(!nav)return;b=el('button','ob-lockbtn','');b.type='button';b.style.cssText='border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:8px 12px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap';var ref=nav.querySelector('.ob-listbtn,.theme,.lang');nav.insertBefore(b,ref||null);}b.hidden=false;var lt=state.locked?T.vNavLock:T.vNavUnlock;b.innerHTML='<i class="ph ph-'+(state.locked?'lock':'lock-open')+'" aria-hidden="true"></i><span class="lbl"> '+lt+'</span>';b.setAttribute('aria-label',lt);b.onclick=state.locked?function(){openUnlock();}:function(){vaultLock();toast(T.vLocked);};}

  /* ------------------------------------------------------------------ stage 1 */
  /* which national baseline this site scores on: the page's country, and whether the model brought the U.S. table */
  var MINAGE=KO?15:18;   /* the English site is for adults (Terms of Use, section 3) */
  var CN=KO?'KR':'US',USB=!!(E.baseline&&E.baseline(CN)==='US');
  var OPT_KEY=['','','occ','house','','health','','housing'];
  /* U.S. lookups (tools/us/build-us-data.js): zip-county.json {zip: county FIPS} and regions.json {meta, c: counties, s: states}.
     Both are downloaded whole, once, so the lookup sends neither the ZIP code nor the county to a server.
     (Only if the user turns on alerts is the county code, never the ZIP code, stored with the push subscription: ror-places.js.) */
  var usLoad=null;
  function usJson(u){return fetch(u,{credentials:'omit'}).then(function(r){if(!r.ok)throw new Error('http '+r.status);return r.json();});}
  function usData(){
    if(!usLoad)usLoad=Promise.all([usJson('/assets/us/zip-county.json'),usJson('/assets/us/regions.json')]).then(function(a){return {z:a[0],r:a[1]};});
    usLoad.catch(function(){usLoad=null;});
    return usLoad;
  }
  /* a county row is [name, state, disaster ratio, unemployment %, unemployment ratio, health values, air]; a state row the same without the name and the air.
     air = [ratio to the U.S. value, median AQI, days a year over AQI 100], only for counties with EPA monitors (no state fallback).
     Where the county has no figure (see the build notes: Connecticut, Kentucky, Pennsylvania) the state's is used and marked 'state'. */
  function usRow(D,zip){return usRowFips(D,D.z[zip]);}
  function usRowFips(D,f){
    if(!f||!D.r||!D.r.c)return null;
    var c=D.r.c[f]||[],s=D.r.s[f.slice(0,2)]||[];
    var pick=function(ci,si){return c[ci]!=null?[c[ci],'county']:s[si]!=null?[s[si],'state']:[null,null];};
    var dz=pick(2,1),u=pick(3,2),j=pick(4,3),h=pick(5,4),cr=pick(7,6),st=c[1]||s[0]||null,air=Array.isArray(c[6])?c[6]:[];
    if(!st)return null;
    return {fips:f,name:c[0]||null,st:st,d:dz[0],dl:dz[1],u:u[0],j:j[0],jl:j[1],h:h[0],hl:h[1],nh:D.r.meta.natHealth,a:air[0]!=null?air[0]:null,am:air[1]!=null?air[1]:null,ab:air[2]!=null?air[2]:null,p:s[5]!=null?s[5]:null,c:Array.isArray(cr[0])?cr[0][0]:null,cl:cr[1]};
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
      case 'region':return !!d.sido&&!!d.sgg;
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
    }else if(q.type==='region'){
      var row2=el('div','ob-row');
      var sidos=Object.keys(E.KR_REGIONS).map(function(s){return [s,s];});
      var sgg=mkSel([],d.sgg,function(v){d.sgg=v||null;refresh();},q.p2);
      function fillSgg(){sgg.innerHTML='';var o0=document.createElement('option');o0.value='';o0.textContent=q.p2;sgg.appendChild(o0);E.regionList(d.sido).forEach(function(r){var op=document.createElement('option');op.value=r.name;op.textContent=r.name+(r.special?' (특례시)':'');if(d.sgg===r.name)op.selected=true;sgg.appendChild(op);});}
      var sido=mkSel(sidos,d.sido,function(v){d.sido=v||null;d.sgg=null;fillSgg();refresh();},q.p1);
      if(d.sido)fillSgg();
      row2.appendChild(sido);row2.appendChild(sgg);wrap.appendChild(row2);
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
      var toAlt=el('button','ob-b gh',q.alt);toAlt.type='button';toAlt.onclick=function(){showAlt(true);};
      zipBox.appendChild(inp);zipBox.appendChild(msg);zipBox.appendChild(toAlt);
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
    if(i===7&&!one){if(hcChoice==null)hcChoice=hcOK();var hc=el('label','ob-sw ob-hc');var hcb=document.createElement('input');hcb.type='checkbox';hcb.checked=hcChoice;hcb.onchange=function(){hcChoice=hcb.checked;};hc.appendChild(hcb);var hct=el('span','',T.hcLabel+' ');var hca=document.createElement('a');hca.href='/health-data.html';hca.target='_blank';hca.rel='noopener';hca.textContent=T.hcLink;hct.appendChild(hca);hc.appendChild(hct);body.appendChild(hc);}
    ft.appendChild(bk);ft.appendChild(nx);body.appendChild(ft);refresh();
    if(!body.parentNode)m.appendChild(body);
    function go(){if(!valid(state.i))return;if(one){single=false;if(draft.q1==null&&draft.regionCat!=null)draft.q1=draft.regionCat;finish1(m);return;}if(state.i<7){state.i++;renderQ(m);}else{finish1(m);}}
  }
  function finish1(m){
    var s1=JSON.parse(JSON.stringify(draft));s1.country=KO?'KR':'US';s1.fx=KO?10000:1;if(!KO)s1.hs=HEALTH_SCALE;
    if(!KO){if(s1.us){delete s1.regionCat;delete s1.q1;}else{delete s1.zip;s1.regionCat=s1.q1!=null?s1.q1:2;}}
    state.s1=s1;state.r1=E.stage1(s1);
    if(state.s2){state.r2=E.stage2(s1,state.s2);}
    if(hcChoice!=null)hcSet(hcChoice);
    sync(state.r1);
    /* score first: a first-time visitor sees the result straight away and is offered saving (sign-up) on the result screen.
       Someone who already has a vault, or chose to save unencrypted, is saved as before. */
    var show=function(){if(m.isConnected)renderRes1(m);else reopenWith(renderRes1);};
    if(unsaved())show();else persistSensitive(show);
  }
  /* answers exist only in this page's memory: nothing on the device yet, and no vault to write to */
  function unsaved(){return CRYPTO&&!state.key&&!state.vault&&!state.plain;}   /* plain = answers already kept unencrypted on this device: saved the old way */
  /* the action tables hold the point gain each habit is assumed to be worth for that area. Points are internal now,
     so show what the user actually keeps: a gain of g points multiplies that area's loss by 2^(-g/100). */
  function actFor(r){
    var k=r.top[0],a=T.acts[k];if(!a)return null;
    var lossK=(r.el||0)*((r.shares||{})[k]||0),g=a[1];
    var lo=lossK*(1-Math.pow(2,-g[0]/100)),hi=lossK*(1-Math.pow(2,-g[1]/100));
    return [a[0],T.actSave+T.curr(lo)+' ~ '+T.curr(hi)+T.actPer];
  }
  function renderRes1(m){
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
    var a=actFor(r);if(!a)return kv;
    var actEl=el('div','full','<div class="k">'+T.resAct+'</div>');var line=el('div','ob-act','<b>'+a[0]+'</b><span class="eff">'+a[1]+'</span>');
    var ad=el('button','ob-b gh sm',KO?'할 일에 담기':'Add to my list');ad.type='button';ad.onclick=function(){addToList(a[0],a[1]);};line.appendChild(ad);actEl.appendChild(line);
    kv.appendChild(actEl);return kv;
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
    T.s2Sources.forEach(function(s,i){var has=s2has(s[0]);var url=s[3];if(Array.isArray(url))url=url[((state.s1&&+state.s1.age)||40)>=65?1:0];src.appendChild(el('div','','<i>'+(i+1)+'</i><div><b>'+s[1]+'</b><small>'+s[2]+'</small>'+(url?'<br><a class="fi" href="'+url+'" target="_blank" rel="noopener noreferrer">'+T.s2Find+'</a>':'')+'</div><span class="st'+(has?' on':'')+'">'+(has?(KO?'입력됨':'entered'):(KO?'입력 전':'not yet'))+'</span>'));});
    body.appendChild(src);
    var note=el('div','ob-note ok',T.s2DeviceNote);note.style.marginTop='12px';body.appendChild(note);
    var ft=el('div','ob-ft');
    var man=el('button','ob-b pri',T.s2Manual);man.type='button';man.onclick=function(){renderForm(m);};
    var fv=el('button','ob-b nv',T.s2Files);fv.type='button';fv.onclick=function(){if(window.RORFiles)window.RORFiles.open();};
    ft.appendChild(fv);ft.appendChild(man);
    if(state.s2){var sv=el('button','ob-b gh',T.s2Saved);sv.type='button';sv.onclick=function(){computeStage2(m,sv);};ft.appendChild(sv);}
    body.appendChild(ft);
    if(!body.parentNode)m.appendChild(body);
  }
  function renderForm(m){
    var body=m.querySelector('.ob-body');body.innerHTML='';body.className='ob-body';
    body.appendChild(el('div','ob-eb',T.s2Title));body.appendChild(el('p','ob-h',T.s2FormLead));
    T.s2Groups.forEach(function(g){
      var grp=el('div','ob-grp');grp.appendChild(el('div','gt','<i></i>'+g.t));
      var row=el('div','ob-row');
      g.f.forEach(function(f){if(f[4]&&E.s2Tables&&E.s2Tables.indexOf(f[4])<0)return;   /* no published figure for it: not asked */
        var fd=el('div','ob-field');fd.appendChild(el('div','ob-lbl',f[1]));
        if(f[2]==='num'){var n=mkNum(f[3],s2draft[f[0]],function(v){var x=num(v);s2draft[f[0]]=x!=null?x:'';});n.min='0';n.setAttribute('aria-label',f[1]);fd.appendChild(n);}
        else{var list=f[2]==='cov'?T.s2Cov[((state.s1&&+state.s1.age)||40)>=65?'old':'young']:f[3];var opts=list.map(function(o,j){return Array.isArray(o)?o:[j,o];});var cur_=s2draft[f[0]];if(cur_===true)cur_=1;if(cur_===false)cur_=0;var s=mkSel(opts,cur_,function(v){s2draft[f[0]]=v===''?'':+v;},KO?'선택':'Select');fd.appendChild(s);}
        row.appendChild(fd);});
      if(!row.firstChild)return;grp.appendChild(row);body.appendChild(grp);
    });
    var keep=el('label','ob-sw');var kc=document.createElement('input');kc.type='checkbox';kc.checked=true;keep.appendChild(kc);keep.appendChild(document.createTextNode(' '+T.s2Keep));body.appendChild(keep);
    var ft=el('div','ob-ft');
    var bk=el('button','ob-b gh',T.back);bk.type='button';bk.onclick=function(){renderConnect(m);};m._onBack=function(){renderConnect(m);return true;};
    var go=el('button','ob-b pri',T.s2Compute);go.type='button';go.onclick=function(){var s2={};for(var k in s2draft)if(s2draft[k]!==''&&s2draft[k]!=null)s2[k]=s2draft[k];if(KO){s2.healthIns=s2.healthIns===1||s2.healthIns===true;s2.carIns=s2.carIns===1||s2.carIns===true;}state.s2=s2;if(kc.checked){persistSensitive(function(){computeStage2(m,go);});}else{if(state.key)vaultWrite();else{ls('ror-s2',null);}computeStage2(m,go);}};
    ft.appendChild(bk);ft.appendChild(go);body.appendChild(ft);
  }
  function computeStage2(m,btn){
    if(btn){btn.disabled=true;btn.textContent=T.s2Computing;}
    var local=E.stage2(state.s1,state.s2);
    (state.serverCompute?api('/compute',{stage:2,s1:state.s1,s2:state.s2}):Promise.reject(new Error('device'))).then(function(res){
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
  function renderRes2(m){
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
    body.appendChild(el('div','ob-note '+(r.synced?'ok':'warn'),r.synced?T.s2Synced:T.s2NotSynced));
    body.appendChild(el('div','ob-note',T.s2Stored));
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
  function downloadBackup(){var data={v:2,t:Date.now(),token:state.token,list:state.list,vault:state.vault||null};if(!state.vault){data.s1=state.s1;data.s2=state.s2;}var a=document.createElement('a');a.download='ror-backup-'+new Date().toISOString().slice(0,10)+'.json';a.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(data));document.body.appendChild(a);a.click();a.remove();toast(KO?'백업 파일을 내려받았어요':'Backup downloaded');}
  function restoreBackup(){var inp=document.createElement('input');inp.type='file';inp.accept='application/json';inp.onchange=function(){var f=inp.files[0];if(!f)return;var rd=new FileReader();rd.onload=function(){try{var d=JSON.parse(rd.result);if(d.vault&&d.vault.ct){state.vault=d.vault;ls('ror-vault',d.vault);ls('ror-s1',null);ls('ror-s2',null);state.key=null;state.locked=true;state.s1=null;state.s2=null;hydrate();if(d.token){state.token=d.token;ls('ror-token',d.token);}if(d.list){state.list=d.list;ls('ror-list',d.list);updateListBadge();}updateLockBadge();toast(T.restored);openUnlock();return;}if(d.s1){state.s1=d.s1;ls('ror-s1',d.s1);draft=JSON.parse(JSON.stringify(d.s1));state.r1=E.stage1(d.s1);}if(d.s2){state.s2=d.s2;ls('ror-s2',d.s2);s2draft=JSON.parse(JSON.stringify(d.s2));if(state.s1)state.r2=E.stage2(state.s1,d.s2);}if(d.token){state.token=d.token;ls('ror-token',d.token);}if(d.list){state.list=d.list;ls('ror-list',d.list);updateListBadge();}applyToPage(cur());toast(T.restored);close();if(d.s1||d.s2)persistSensitive();if(healthStale())askHealthSoon(1200);}catch(e){toast('!');}};rd.readAsText(f);};inp.click();}

  /* ------------------------------------------------------------------ apply numbers to page */
  var applied=null;
  function swapText(root,map){if(!root)return;var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),n;while((n=w.nextNode())){var t=n.nodeValue,o=t;for(var k in map)t=t.split(k).join(map[k]);if(t!==o)n.nodeValue=t;}}
  function applyToPage(r){
    if(!r||!r.stage)return;
    var from=applied||example();var map={};
    map[String(Math.round(from.idx))]=String(Math.round(r.idx));
    map[String(Math.round(from.idxLo))+'~'+String(Math.round(from.idxHi))]=String(Math.round(r.idxLo))+'~'+String(Math.round(r.idxHi));
    map[T.curr(from.el)]=T.curr(r.el);
    map[incPct(from)+'%']=incPct(r)+'%';
    function rk(x){var n=rankOf(x.idx);return KO?n.toLocaleString('ko-KR')+'위':'rank '+n.toLocaleString('en-US');}
    map[rk(from)]=rk(r);
    map[T.grades[from.grade]]=T.grades[r.grade];
    ['.hero .scoreline','.t-score .big','.t-score .band','#shareCard'].forEach(function(sel){swapText(document.querySelector(sel),map);});
    /* the ring is a burden meter: a full circle is index 200 (16.7% of yearly income), half is index 100 */
    var fill=Math.max(0,Math.min(100,r.idx/2));
    var ring=document.querySelector('.hero .ringmini');if(ring)ring.style.background='conic-gradient(var(--navy) 0 '+fill+'%,var(--gauge-track) '+fill+'% 100%)';
    var row=document.querySelectorAll('#shareCard .row3 b');if(row.length>=2){row[0].textContent=T.mods[r.best];row[1].textContent=T.mods[r.top[0]];}
    applied=r;
    try{document.dispatchEvent(new CustomEvent('ror:score',{detail:{idx:r.idx,idxLo:r.idxLo,idxHi:r.idxHi,grade:r.grade,shares:r.shares,mi:r.mi,el:r.el,elMonths:r.elMonths,incPct:incPct(r),rank:rankOf(r.idx),stage:r.stage}}));}catch(e){}
  }
  if(state.r1||state.r2)applyToPage(cur());

  /* ------------------------------------------------------------------ why */
  function openWhy(){
    open(function(m){
      var r=cur(),b=E.burden(r.m,CN);
      var body=el('div','ob-body');
      body.appendChild(el('div','ob-eb',T.whyTitle+(r.stage?' · '+(KO?r.stage+'단계':'stage '+r.stage):'')));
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
  function openStories(start){
    open(function(m){
      var i=start||0,timer=null,S=T.stories;
      var prog=el('div','ob-stp');S.forEach(function(){prog.appendChild(el('i','','<b></b>'));});
      var head=el('div','ob-sth',T.stTitle),bd=el('div','ob-stb');var L=el('div','ob-stn l'),R=el('div','ob-stn r');
      m.appendChild(prog);m.appendChild(head);m.appendChild(bd);m.appendChild(L);m.appendChild(R);
      function show(n){if(n<0)n=0;if(n>=S.length){close();return;}i=n;var s=S[i];bd.innerHTML='<div class="ob-stv">'+s.v+'</div><div class="ob-stt">'+s.t+'</div><div class="ob-std">'+s.d+'</div>';
        [].forEach.call(prog.children,function(p,k){p.className=k<i?'done':(k===i?'run':'');if(k===i){var b=p.firstChild;b.style.animation='none';void b.offsetWidth;b.style.animation='';}});
        head.textContent=T.stTitle+' · '+s.k+' · '+(i+1)+'/'+S.length;clearTimeout(timer);timer=setTimeout(function(){show(i+1);},8000);}
      L.onclick=function(){show(i-1);};R.onclick=function(){show(i+1);};
      function key(e){if(e.key==='ArrowRight')show(i+1);if(e.key==='ArrowLeft')show(i-1);}
      document.addEventListener('keydown',key);m.parentNode._cleanup=function(){clearTimeout(timer);document.removeEventListener('keydown',key);};show(i);
    },'ob-st');
  }

  /* ------------------------------------------------------------------ ask */
  function openAsk(){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb',T.askTitle+' · <span style="color:var(--warn,#D98A1C)">'+T.askTag+'</span>'));
      var chat=el('div','ob-chat');chat.setAttribute('aria-live','polite');chat.appendChild(el('div','ob-a',T.askHello));
      var chips=el('div','ob-chips');T.askChips.forEach(function(c){var b=el('button','ob-chip',c);b.type='button';b.onclick=function(){send(c);};chips.appendChild(b);});
      var inp=el('div','ob-in');var ip=document.createElement('input');ip.placeholder=T.askPh;ip.setAttribute('aria-label',T.askTitle);var go=el('button','ob-b nv',T.askSend);go.type='button';go.onclick=function(){send(ip.value);};
      ip.addEventListener('keydown',function(e){if(e.key==='Enter')send(ip.value);});inp.appendChild(ip);inp.appendChild(go);
      body.appendChild(chat);body.appendChild(chips);body.appendChild(inp);m.appendChild(body);
      function send(q){q=(q||'').trim();if(!q)return;ip.value='';chat.appendChild(el('div','ob-u',esc_(q)));var r=cur(),ans=T.askFallback;for(var k=0;k<T.askRules.length;k++){if(T.askRules[k].re.test(q)){ans=T.askRules[k].a(r);break;}}var a=el('div','ob-a','…');chat.appendChild(a);chat.scrollTop=chat.scrollHeight;setTimeout(function(){a.textContent=ans;chat.scrollTop=chat.scrollHeight;},350);}
    });
  }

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
  function addToList(title,eff){if(state.list.some(function(x){return x[0]===title;})){toast(T.addDup);return;}state.list.push([title,eff||'']);ls('ror-list',state.list);toast(T.addDone+' · '+state.list.length);updateListBadge();}
  function openList(){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb',T.listTitle));
      var ul=el('ul','ob-li');function render(){ul.innerHTML='';if(!state.list.length){ul.appendChild(el('li','',T.listEmpty));return;}state.list.forEach(function(x,i){var li=el('li','','<b>'+esc_(x[0])+'</b><span>'+esc_(x[1])+'</span>');var d=el('button','','×');d.type='button';d.onclick=function(){state.list.splice(i,1);ls('ror-list',state.list);render();updateListBadge();};li.appendChild(d);ul.appendChild(li);});}
      render();body.appendChild(ul);body.appendChild(el('div','ob-note',T.listNote));m.appendChild(body);
    });
  }
  function updateListBadge(){var b=document.querySelector('.ob-listbtn');if(!b){var nav=document.querySelector('.nav .wrap');if(!nav)return;b=el('button','ob-listbtn','<i class="ph ph-check-circle" aria-hidden="true"></i><span class="lbl"> '+T.listBtn+'</span> <b>0</b>');b.setAttribute('aria-label',T.listBtn);b.type='button';b.style.cssText='border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:8px 12px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap';b.onclick=openList;var ref=nav.querySelector('.theme,.lang');nav.insertBefore(b,ref||null);}b.querySelector('b').textContent=state.list.length;b.hidden=!state.list.length;}
  function shareEvidence(post){var title=(post.querySelector('.body')||{}).textContent||'';var url='https://rorlabs.io/';if(navigator.share){navigator.share({title:T.shareTitleEv,text:title,url:url}).catch(function(){});return;}if(navigator.clipboard){navigator.clipboard.writeText(url+' — '+title).then(function(){toast(T.shareDone);});}else toast(T.shareDone);}

  /* ------------------------------------------------------------------ receipt + delete */
  function openReceipt(){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb',T.rcTitle));
      var s={synced:!!state.synced,token:state.token,stage2:!!state.r2,s1:!!state.s1||state.locked,s2:!!state.s2||state.locked,res:!!(state.r1||state.r2),list:state.list.length,saved:Object.keys(state.saved).length,reacts:Object.keys(state.ups).length+Object.keys(state.cm).reduce(function(a,k){return a+state.cm[k].length;},0)};
      body.appendChild(el('h3','ob-q',T.rcLeft));
      var rows=T.rcLeftRows(s);if(rows.length){var t1=el('table','ob-tbl');rows.forEach(function(r){t1.appendChild(el('tr','','<td>'+r[0]+'</td><td class="r">'+r[1]+'</td>'));});body.appendChild(t1);}else body.appendChild(el('div','ob-note ok',T.rcNone));
      body.appendChild(el('h3','ob-q',T.rcStay));
      var tb=el('table','ob-tbl');T.rcStayRows(s).forEach(function(r){tb.appendChild(el('tr','','<td>'+r[0]+'</td><td class="r">'+r[1]+'</td>'));});
      tb.appendChild(el('tr','','<td>'+T.vRow+'</td><td class="r" style="color:'+(state.vault?'var(--good)':'var(--warn)')+'">'+(state.vault?T.vOn:(CRYPTO?T.vOff:T.vNoCrypto))+'</td>'));body.appendChild(tb);
      body.appendChild(el('div','ob-note',T.rcNote));
      var hcT=el('table','ob-tbl');hcT.appendChild(el('tr','','<td>'+T.hcRow+'</td><td class="r" style="color:'+(hcOK()?'var(--good)':'var(--muted)')+'">'+(hcOK()?T.hcOn:T.hcOff)+'</td>'));body.appendChild(hcT);
      var ft=el('div','ob-ft');ft.style.justifyContent='center';
      var hcBtn=el('button','ob-b gh',hcOK()?T.hcWithdraw:T.hcGrant);hcBtn.type='button';hcBtn.onclick=function(){hcBtn.disabled=true;
        if(hcOK()){var gone=state.token&&state.synced?api('/scores/'+state.token,null,'DELETE'):Promise.resolve();gone.then(function(){hcSet(false);hcChoice=false;state.synced=null;ls('ror-synced',null);toast(T.hcWithdrawn);close();},function(){hcBtn.disabled=false;toast(T.hcFail);});}
        else{hcSet(true);hcChoice=true;sync(cur()).then(function(){toast(T.hcGranted);close();});}};
      ft.appendChild(hcBtn);
      if(state.vault&&!state.locked){var lk=el('button','ob-b gh',T.vLockNow);lk.type='button';lk.onclick=function(){vaultLock();toast(T.vLocked);close();};var cp=el('button','ob-b gh',T.vChange);cp.type='button';cp.onclick=openChangePass;ft.appendChild(lk);ft.appendChild(cp);}
      else if(!state.vault&&CRYPTO&&(state.s1||state.s2)){var mk=el('button','ob-b nv',T.vTitle);mk.type='button';mk.onclick=function(){openSetup(null,true);};ft.appendChild(mk);}
      var bu=el('button','ob-b gh',T.backup);bu.type='button';bu.onclick=downloadBackup;var rs=el('button','ob-b gh',T.restore);rs.type='button';rs.onclick=restoreBackup;
      var d=el('button','ob-b bad',T.delYes.replace(/^(네, |Yes, )/,''));d.type='button';d.onclick=openDelete;
      ft.appendChild(bu);ft.appendChild(rs);ft.appendChild(d);body.appendChild(ft);m.appendChild(body);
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
      if(navigator.serviceWorker&&navigator.serviceWorker.getRegistration)jobs.push(navigator.serviceWorker.getRegistration().then(function(reg){return reg&&reg.pushManager?reg.pushManager.getSubscription():null;}).then(function(sub){if(!sub)return null;quiet(wipeSend('/push/unsubscribe',{endpoint:sub.endpoint}));return sub.unsubscribe();}));
      if(navigator.storage&&navigator.storage.getDirectory)jobs.push(navigator.storage.getDirectory().then(function(dir){return dir.removeEntry('ror',{recursive:true});}));
      if(window.indexedDB)jobs.push(new Promise(function(res){var rq=indexedDB.deleteDatabase('ror-fs');rq.onsuccess=rq.onerror=rq.onblocked=function(){res();};}));
    }catch(e){}
    return within(Promise.all(jobs.map(quiet)),WIPE_LOCAL_MS);
  }
  function openDelete(){
    open(function(m){
      var body=el('div','ob-body');body.appendChild(el('div','ob-eb',T.rcTitle));body.appendChild(el('h3','ob-q',T.delTitle));body.appendChild(el('p','ob-h',T.delBody));if(state.locked)body.appendChild(el('div','ob-note',T.delLocked));
      var ft=el('div','ob-ft');ft.style.justifyContent='center';
      var y=el('button','ob-b bad',T.delYes);y.type='button';y.onclick=function(){y.disabled=true;var done=function(){['ror-vault','ror-s1','ror-s2','ror-list','ror-saved','ror-ups','ror-cm','ror-token','ror-synced','ror-onboard','ror-account','ror-recover','ror-places','ror-files','ror-push','ror-hc'].forEach(function(k){ls(k,null);});toast(T.delDone);setTimeout(function(){location.reload();},900);};wipeRemote().then(function(){return wipeLocalStores();}).then(done,function(){y.disabled=false;toast(T.delFail);});};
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
  function buildCard(){var c=el('div','card-share');c.setAttribute('data-skin','aurora');c.innerHTML='<div class="orb"></div><div class="top"><span>'+T.cardTop+' · '+T.month+'</span><span>ROR Labs</span></div><div><div class="num-big">'+Math.round(example().idx)+'</div><div class="sub">'+T.grades[example().grade]+' · '+T.cardSub+'</div></div><div class="row3"><div>'+T.strongest+'<b>—</b></div><div>'+T.working+'<b>—</b></div><div>'+T.thisMonth+'<b>—</b></div></div><div class="bottom"><span>'+T.cardFoot+'</span></div>';return c;}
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
  function on(sel,fn){document.querySelectorAll(sel).forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();fn.call(a,e);});});}
  on('.hero .cta .btn-accent, [data-onboard]',gate(openOnboard));
  on('[data-stage2]',gate(openStage2));
  on('.nav .btn-accent, [data-scores]',gate(openChooser));
  on('.hero .cta .btn-ghost:not([data-stage2]), [data-share]',openShare);
  on('.t-share .foot a',openShare);
  on('.t-score .foot, .t-score .big',openWhy);
  on('.t-story .foot',function(){openStories(0);});
  document.querySelectorAll('.hero .story').forEach(function(s,i){s.addEventListener('click',function(){openStories(i);});s.setAttribute('role','button');s.tabIndex=0;});
  on('.t-ask .foot',openAsk);
  document.querySelectorAll('.phone .sinput').forEach(function(s){s.style.cursor='pointer';s.addEventListener('click',openAsk);});
  var exp=document.querySelector('#share .controls .btn-navy');if(exp)exp.addEventListener('click',function(e){e.preventDefault();var card=document.getElementById('shareCard');var amt=document.getElementById('amtToggle');exportCard(card,amt&&amt.checked);});
  document.querySelectorAll('.post').forEach(function(p,idx){
    var btns=p.querySelectorAll('.react button');if(!btns.length)return;var id='p'+idx;
    if(p.querySelector('.stat')){btns[0].addEventListener('click',function(){upvote(btns[0],id);});if(state.ups[id])btns[0].classList.add('on');if(btns[1])btns[1].addEventListener('click',function(){openComments(id,btns[1]);});if(btns[2]){var strong=p.querySelector('.body strong');var eff=(p.querySelector('.stat div:last-child .v')||{}).textContent||'';btns[2].addEventListener('click',function(){addToList(strong?strong.textContent:btns[2].textContent,eff);});}}
    else if(p.querySelector('.cats')){btns[0].addEventListener('click',function(){upvote(btns[0],id);});if(state.ups[id])btns[0].classList.add('on');if(btns[1]){if(state.saved[id])btns[1].classList.add('on');btns[1].addEventListener('click',function(){if(state.saved[id]){delete state.saved[id];btns[1].classList.remove('on');toast(T.saveUndo);}else{state.saved[id]=1;btns[1].classList.add('on');toast(T.saveDone);}ls('ror-saved',state.saved);});}if(btns[2])btns[2].addEventListener('click',function(){shareEvidence(p);});}
    else if(!p.querySelector('.poll')&&!p.querySelector('.vote')){btns[0].addEventListener('click',openReceipt);if(btns[1])btns[1].addEventListener('click',openDelete);}
  });
  if(state.list.length)updateListBadge();
  updateLockBadge();
  if(state.needsMigration){setTimeout(function(){openSetup(null,true);},800);}
  if(healthStale()){askHealthSoon(1500);}
  if(state.s1&&!state.synced){sync(cur());}
  window.RORLabs={_:{usData:usData,usRow:usRow,usRowFips:usRowFips,state:state,T:T,el:el,open:open,close:close,toast:toast,ls:ls,persist:persistSensitive,hydrate:hydrate,computeStage2:computeStage2,renderForm:renderForm,mkNum:mkNum,mkSel:mkSel,num:num,esc:esc_,b64:b64,unb64:unb64,setS2:function(v){state.s2=v;s2draft=JSON.parse(JSON.stringify(v));},deriveKey:deriveKey,vaultWrite:vaultWrite,vaultOpen:vaultOpen,vaultLock:vaultLock,updateLockBadge:updateLockBadge,applyToPage:applyToPage,cur:cur,exampleAnswers:exampleAnswers,rankOf:rankOf,incPct:incPct,passField:passField,api:api},openUnlock:openUnlock,openSetup:openSetup,lock:vaultLock,openOnboard:openOnboard,openStage2:openStage2,openChooser:openChooser,openShare:openShare,openWhy:openWhy,openStories:openStories,openAsk:openAsk,openReceipt:openReceipt,openList:openList,state:state,engine:E};
})();
