/* ROR Labs — 위험 영역 상세 (첫 화면의 위험 카드를 누르면 열림).
   1) 카드의 %가 어떻게 나왔는지  2) 이 영역의 지수와 1년 예상 손해  3) 그 값을 만든 단계별 근거와 자료.
   단계는 점수가 아니라 '이 단계가 이 영역 손해를 몇 % 바꿨는지'로 보여준다 (+v점 = 손해 ×2^(-v/100)).
   단계 목록은 엔진 코어가 넘겨주는 trace(내 답 + 올림/내림)로 만들고, 계수·표·통계값은 보여주지 않는다. 자료는 기관 이름만.
   onboard의 모달·문구·상태를 window.RORLabs._ 로 빌려 쓴다. 공개 함수: RORLabs.openRisk('M1'…'M9'). */
(function(){
  'use strict';
  var R=window.RORLabs;if(!R||!R._||!R.engine)return;
  var _=R._,E=R.engine,T=_.T,el=_.el,esc=_.esc;
  var KO=/^ko/i.test(document.documentElement.lang||'');
  var KEYS=['M1','M2','M3','M4','M5','M6','M7','M8','M9'];
  var Q=T.q||[];
  function opt(i,x){var o=Q[i]&&Q[i].o;return o&&o[x]!=null?o[x]:'—';}
  function usAirNote(x){if(!(x.am>0))return '';var d=x.ab!=null?Math.round(x.ab):null;return KO?' · AQI 중앙값 '+Math.round(x.am)+(d!=null?', 나쁨 '+d+'일/년':''):' · median AQI '+Math.round(x.am)+(d!=null?', '+d+(d===1?' day':' days')+' a year over 100':'');}
  /* the fraud table names its age bands in Korean ("40대", "20대이하", "70대이상") */
  function ageBandEn(b){var m=/^(\d+)대(이하|이상)?$/.exec(String(b||''));if(!m)return '';return m[2]==='이하'?'under '+(+m[1]+10):m[2]==='이상'?'age '+m[1]+'+':'age '+m[1]+'–'+(+m[1]+9);}
  /* U.S. age steps speak of life stages (tools/us/us-calib.js AGE.stages), named here by the age each one starts at */
  var STAGE={18:['young adults','청년기'],25:['early career','사회 초년기'],35:['midlife','중년기'],55:['pre-retirement','은퇴 준비기'],65:['early retirement','은퇴 초기'],75:['later life','노년기']};
  function usStage(x){var n=STAGE[x.from],ages=x.to?x.from+'–'+x.to:x.from+'+';return KO?(n?n[1]+' ('+ages+'세)':ages+'세'):(n?n[0]+' (age '+ages+')':'age '+ages);}
  function usWhere(x){var p=x.name?x.name+', '+x.st:(x.st||'');return x.level==='state'?p+(KO?' (주 평균)':' (state average)'):p;}
  function sgn(v){v=Math.round(v*10)/10;return (v>0?'+':v<0?'−':'')+Math.abs(v);}
  function pts(v){return sgn(v)+(KO?'점':'');}
  /* a step worth +v module points multiplies this area's expected loss by 2^(-v/100) */
  function lossPct(v){return Math.round((Math.pow(2,-v/100)-1)*100);}
  /* this area's starting index, recovered from the result: mi = start x 2^((500-m)/100) */
  function startIdx(r,k){var mi=r.mi&&r.mi[k];return mi==null||!r.m||r.m[k]==null?null:mi*Math.pow(2,(r.m[k]-500)/100);}
  function idxAt(r,k,p){var st=startIdx(r,k);return st==null?null:st*Math.pow(2,(500-p)/100);}
  function fx1(v){return v==null?'—':(Math.round(v*10)/10).toFixed(1);}

  var L=KO?{
    eb:'위험 자세히',peak:'차지하는 몫',score:'1단계 지수',sampleScore:'샘플 지수',scoreS2:'지수',loss:'이 위험의 1년 예상 손해',
    howT:'이 %는 이렇게 나왔어요',
    how:function(n,s,p){return '9개 영역마다 내 연 소득에 맞춘 1년 예상 손해를 계산하고, 전체에서 차지하는 비율을 카드에 %로 적었어요. '+eun(n)+' 지수 '+s+'라 '+p+'%예요. 영역 지수를 그대로 다 더하면 종합 지수가 돼요.';},
    stepsT:function(n,s){return n+' 지수 '+s+'는 이렇게 나왔어요';},
    stepsS2:function(n,a,b){return '1단계 지수 '+a+'에 2단계 연결 자료를 더해 '+b+'가 됐어요. 아래는 1단계 계산이에요.';},
    base:'출발점 · 전국 평균',
            medAge:function(x){return '나이 · 의료비 '+(x.from>=80?'80세 이상':x.from===10?'10대':x.from+'대');},
        suicide:function(x){return '나이·성별 · '+(x.from>=90?'90세 이상':x.from+'~'+(x.from+4)+'세')+' '+(x.sex==='f'?'여성':'남성');},
        tenure:function(x){return '사는 집 · '+opt(7,x.i)+(x.p!=null?' · '+L.depN[x.p]:(x.i===1||x.i===2?' · 보증금 보호 모름':''));},
    depN:['보증보험 가입','1순위','선순위 대출·깡통 위험'],
        hazard:function(x){return '사는 곳 · 화재·자연재난 피해 · '+(x.level==='district'&&x.sgg?x.sgg:(SHORT_SIDO[x.sido]||x.sido));},
        disaster:function(x){return '사는 곳 · 자연재난 피해 · '+(SHORT_SIDO[x.sido]||x.sido);},
        court:function(x){return '사는 곳 · 소송 건수 · '+(x.part?(x.part==='north'?'의정부지법 관할':'수원지법 관할'):(SHORT_SIDO[x.sido]||x.sido));},
        invest:function(x){return '투자 · 1년 예상 손실 '+won0(x.loss);},
            s2T:'2단계 연결 자료로 바뀐 점',
    assets2:function(x){return '연결한 잔액 · 비상자금 '+x.months+'개월치';},invest2:function(x){return '연결한 투자 잔액 · 1년 예상 손실 '+won0(x.loss||0);},
    credit:function(x){return '신용점수 '+x.score;},dsr:function(x){return '소득 대비 원리금 '+x.dsr+'%';},debt:function(x){return '대출이 연 소득의 '+x.ratio+'배';},
    jobType:function(x){return '고용 형태 · '+['정규직','계약직','자영업','프리랜서','무직'][x.jt];},jobYears:function(x){return '근속 '+x.years+'년';},
    visits:function(x){return '병원 방문 연 '+x.n+'회';},chronic:function(x){return '만성질환 · '+['없음','1개','2개 이상'][x.c];},
    healthIns:function(){return '실손·건강보험 가입';},carIns:function(){return '자동차·운전자보험 가입';},pension:function(x){return '연금 월 '+x.monthly+'만 원';},
    empIns:function(){return '고용보험 가입';},driving:function(x){return '운전점수 '+x.score;},accidents:function(x){return '최근 3년 사고 '+x.n+'건';},
    steps:function(x){return '하루 '+x.n.toLocaleString('ko-KR')+'걸음';},screen:function(x){return '스마트폰 하루 '+x.h+'시간';},owned:function(){return '사는 집 소유(등기)';},
    
    age:function(x){return '나이 '+x+'세';},sex:function(x){return '성별 · '+(x==='f'?'여성':'남성');},
    occ:function(x){return '하는 일 · '+opt(2,x);},house:function(x){return '함께 사는 사람 · '+opt(3,x);},
    income:function(x){return '월 소득 '+x.income.toLocaleString('ko-KR')+'만 원';},health:function(x){return '요즘 건강 · '+opt(5,x);},
    assets:function(x){return '모아 둔 돈 · 비상자금 '+x.months+'개월치'+(x.risky?' · 옵션·선물·코인 '+x.risky+'%':'');},
    housing:function(x){return '사는 집 · '+opt(7,x);},
    district:function(x){return '사는 곳 · '+x.sido+(x.level==='district'?' '+x.sgg:' (시·도 평균)');},
    regionType:function(x){return '사는 곳 유형 · '+['서울','수도권 시·구','광역시·세종·특례시','도의 시','군'][x.cat];},
    usHazard:function(x){return '자연재난 피해 · '+usWhere(x);},usJobs:function(x){return '지역 실업률'+(x.u?' '+x.u+'%':'')+' · '+usWhere(x);},
    usHealth:function(x){return '지역 만성질환 비율 · '+usWhere(x);},usMind:function(x){return '지역 우울 비율 · '+usWhere(x);},usAir:function(x){return '지역 대기질 · '+usWhere(x)+usAirNote(x);},usCrime:function(x){return '지역 재산범죄 · '+usWhere(x);},usFraudAge:function(x){return '사기 피해 · '+usStage(x);},usRoadAge:function(x){return '교통사고 피해 · '+usStage(x);},
    usOccJobs:function(x){return '하는 일 · 직업별 실업률 · '+opt(2,x.occ);},usOccInj:function(x){return '하는 일 · 일터 부상 · '+opt(2,x.occ)+(x.work?'':' · 일터 사고 없음');},usMedAge:function(x){return (x.sex?'나이·성별':'나이')+' · 의료비 본인부담 · '+usStage(x)+(x.sex?' '+(x.sex==='f'?'여성':'남성'):'');},usAlone:function(x){return x.alone?'혼자 사는 경우 · 우울감 통계':'함께 사는 경우 · 우울감 통계';},
    usOccRoad:function(x){return '하는 일 · 업무 중 도로 사고 · '+opt(2,x.occ)+(x.work?'':' · 업무 운전 없음');},usOccMind:function(x){return '하는 일 · 직업별 정신건강 · '+opt(2,x.occ);},usHouseJobs:function(x){return x.spouse?'배우자·파트너와 함께 사는 경우 · 실업률':'배우자·파트너와 함께 살지 않는 경우 · 실업률';},usSelfHealth:function(x){return '요즘 건강 · 의료비 본인부담 · '+opt(5,x.level);},usFraudSex:function(x){return '성별 · 금융사기 피해 · '+(x.sex==='f'?'여성':'남성');},usAccAge:function(x){return (x.sex?'나이·성별':'나이')+' · 사고 부상 비용 · '+usStage(x)+(x.sex?' '+(x.sex==='f'?'여성':'남성'):'');},
    roadAge:function(x){return '교통사고 피해 · '+(x.to?x.from+'~'+x.to+'세':x.from+'세 이상');},
        medCost:function(x){return '지역 의료비 수준 · '+(x.level==='district'?x.sgg:'시·도 평균');},
        roadT:function(a){return '교통사고 비용 · '+a;},
    roadP:function(m){return '교통사고로 우리나라가 1년에 치르는 비용은 '+eok(m.totalWon)+' (1인당 '+krw(m.totalPerCap)+')이에요. 다치거나 숨진 사람의 비용만 보면 전국 1인당 연 '+krw(m.natPerCap)+'이에요.';},
    roadPer:function(p){return '한 사람당 비용: 사망 '+eok(p.death)+' · 중상 '+man(p.serious)+' · 경상 '+man(p.slight)+' · 부상신고 '+man(p.reported)+'.';},
    floodT:function(a){return '풍수해 보험금 · 최근 5년 · '+a;},
    floodP:function(o,all){return '주택 피해로 보험금을 받은 건 '+o.houseN.toLocaleString('ko-KR')+'건, 1건 평균 '+man(o.houseN?o.houseWon/o.houseN:0)+'이에요 (전국 '+all.houseN.toLocaleString('ko-KR')+'건, 평균 '+man(all.houseWon/all.houseN)+'). 보험에 든 사람만 집계돼서 지수에는 넣지 않았어요.';},
    occInj:function(x){return '하는 일 · '+opt(2,x.occ)+(x.work?'':' · 일터 사고 없음');},
            hours:function(x){return '일하는 시간 · 주 '+x.band;},
            workT:function(n){return '일하다 다치면 · '+n;},
    workP:function(x){return x.year+'년 산재로 인정된 사람은 '+x.allInjured.toLocaleString('ko-KR')+'명, 일하는 사람 100명당 '+x.allRate+'명이에요.'+(x.pay?' 산재보험 급여를 받은 사람은 한 해 1명당 평균 '+man(x.pay.perHead)+'을 받았어요 ('+x.pay.cats.map(payName).join('·')+', 근로복지공단 '+x.payYear+').':'');},
    payN:{'기타의사업':'서비스업 등 기타의 사업','금융및보험업':'금융·보험업','운송창고및통신업':'운수·창고·통신업','제조업':'제조업','건설업':'건설업'},
    hsT:function(a){return '사고 잦은 교차로 · '+a;},
    hsP:function(o,m,st,sa){return m.span+'년에 사망사고 3건 이상 또는 크게 다친 사고 10건 이상이 난 교차로가 '+o.n+'곳 있어요 ('+sa+' 전체 '+st.n+'곳).'+(m.prevYear?' 한 해 전 기준으로는 '+o.prev+'곳이었어요.':'');},
    hsNone:function(a,m,st,sa){return m.span+'년 기준으로 '+a+'에는 국토교통부가 원인을 조사하는 사고 잦은 교차로가 없어요'+(st&&st.n?' ('+sa+' 전체 '+st.n+'곳).':'.');},
    hsN:function(n,d){return '사고 '+n+'건'+(d?' · 사망 '+d+'건':'');},
    hsNote:'여기서 난 사고는 위의 사는 곳 줄(인구 10만 명당 사상자)에 이미 들어 있어서 지수에 따로 더하지 않아요. 이름을 누르면 지도에서 위치를 볼 수 있어요.',
    hsScale:function(y){return '대형·중대 사고가 되풀이된 곳 ('+y+')';},
    rwT:'지금 근처 고속도로 날씨',rwNote:'고속도로 CCTV 영상을 분석한 기상청 값이에요. 시·군 이름이 붙은 가까운 CCTV만 보여드려요.',
    rwWx:{'현상없음':'비·눈·안개 없음','비':'비','눈':'눈','안개':'안개','약':'약한','중':'','강':'강한','화면이상':'확인 불가','흔들림':'확인 불가'},
    courtT:'소송은 얼마나 흔할까',
    courtP:function(c){var y=c.civil.firstInstance,cl=c.civil.claim2025;return '2025년 1심 민사소송이 '+Math.round(y['2025']/1e4)+'만 건 접수됐어요. 인구 100명당 '+(c.civil.perPerson['2025']*100).toFixed(1)+'건이에요. 그중 '+Math.round(cl.upTo10m/cl.total*100)+'%는 다투는 금액이 1,000만 원 이하예요. 10년 전('+Math.round(y['2016']/1e4)+'만 건)보다는 줄었어요.';},
    insolT:'빚 때문에 법원을 찾는 사람',
    insolP:function(c){var r=c.insolvency.personalRehab,b=c.insolvency.personalBankruptcy;return '2025년 개인회생 신청이 '+(r['2025']/1e4).toFixed(1)+'만 건으로 2021년('+(r['2021']/1e4).toFixed(1)+'만 건)의 '+(r['2025']/r['2021']).toFixed(1)+'배가 됐어요. 개인파산은 '+(b['2025']/1e4).toFixed(1)+'만 건이에요. 1단계 질문으로는 개인별 차이를 아직 계산하지 않고, 참고로 보여드려요.';},
    fraud:function(x){return '보이스피싱 · '+x.band+(x.agency?' · '+x.agency+'경찰청 관할':'');},
        qd:{base:'이 영역의 전국 평균에서 출발해요. 내 답에 따라 아래 줄들이 예상 손해를 늘리거나 줄여요.',
      age:'나이에 따라 다치거나 아플 가능성이 달라져요.',medAge:'같은 나이대 사람들이 병원비를 얼마나 쓰는지 반영해요.',sex:'성별에 따른 통계 차이를 반영해요.',
      suicide:'같은 나이·성별의 마음건강 통계를 반영해요.',district:'사는 지역의 안전 통계(교통·화재·범죄 등)를 반영해요.',regionType:'시·군·구 통계가 없어 지역 유형으로 대신했어요.',
      usHazard:'사는 카운티의 1인당 자연재난 예상 피해를 미국 평균과 비교해요. 큰 지진·허리케인처럼 드물지만 피해가 큰 재난도 연평균으로 나눠 넣어요.',usJobs:'사는 카운티의 실업률을 미국 평균과 비교해요.',usOccJobs:'하는 일과 같은 직업군의 실업률(미국 노동통계국, 2024)을 미국 전체 실업률과 비교해요. 어느 직업군이 어느 보기에 해당하는지는 저희가 맞춘 것이에요.',usOccInj:'하는 일과 같은 직업군에서 일하다 다쳐 쉬거나 업무가 제한된 비율(미국 노동통계국, 2023–2024, 민간 부문)을 평균 성인과 비교해요. 자영업·공공 부문은 전체 직업 평균을 써요.',usMedAge:'같은 나이대·같은 성별이 직접 내는 의료비(CMS 국민의료비 통계, 2020)를 성인 전체와 비교해요.',usFraudSex:'같은 성별의 성인 가운데 금융사기를 겪은 비율(미국 법무통계국, 2017)을 성인 전체와 비교해요. 피해 금액이 아니라 겪은 사람의 비율이고, 범죄 손실 가운데 사기 몫에만 적용해요.',usAccAge:'같은 나이대·같은 성별의 1인당 사고 부상 비용(미국 질병통제예방센터 WISQARS, 2024 — 교통사고를 뺀 비의도적 부상의 치료비와 일을 못 해 잃은 소득)을 20세 이상 전체와 비교해요. 일터 사고 몫은 하는 일로 따로 반영하므로 나머지 몫에만 적용해요.',usOccRoad:'하는 일과 같은 직업군에서 일하다 도로 사고로 다쳐 쉰 비율(미국 노동통계국, 2023–2024)을 평균 성인과 비교해요. 도로 사망 가운데 업무 중 사고가 차지하는 몫만큼만 반영해요.',usOccMind:'하는 일과 같은 직업군 근로자의 우울증 진단 비율과 정신적으로 힘든 날이 잦은 비율(미국 국립산업안전보건연구원, 2015–2019, 37개 주)을 근로자 전체와 비교해요. 자영업자와 일하지 않는 사람은 고용 상태별 설문 수치(미국 질병통제예방센터 BRFSS, 2024)를 써요.',usHouseJobs:'배우자와 함께 사는 기혼자와 그 밖의 사람의 실업률(미국 노동통계국, 2024)을 미국 전체 실업률과 비교해요. 통계는 법적 혼인 기준이라 동거 파트너는 저희가 같은 쪽으로 맞췄어요.',usSelfHealth:'자기 건강을 같은 수준으로 답한 사람들이 직접 낸 의료비(미국 보건의료연구품질청 MEPS, 2022)를 전체와 비교해요. 나이에 따른 차이는 따로 반영하므로 절반만 넣어요(가정).',usAlone:'혼자 사는 성인과 함께 사는 성인이 우울감을 느낀다고 답한 비율(미국 국립보건통계센터, 2021)을 성인 전체와 비교해요.',usHealth:'사는 카운티의 당뇨·고혈압·심장질환 비율을 미국 평균과 비교해요.',usMind:'사는 카운티의 우울 관련 비율을 미국 평균과 비교해요.',
      hazard:'사는 지역의 화재와 자연재난 피해 통계를 반영해요.',disaster:'사는 지역의 자연재난 피해 통계를 반영해요.',court:'관할 법원의 소송 통계를 반영해요.',
      fraud:'나이대와 지역의 보이스피싱 피해 통계를 반영해요.',roadAge:'나이대별 교통사고 피해 통계를 반영해요.',medCost:'사는 지역의 의료비 수준을 반영해요.',
      occInj:'하는 일의 업종별 산업재해 통계를 반영해요.',occInj0:'지금은 일터에서 다칠 일이 없어서 일하다 다치는 위험이 빠져요.',occ:'하는 일에 따라 이 위험이 달라져요.',
      hours:'근무시간대별 일 스트레스 통계를 반영해요.',house:'함께 사는 사람에 따라 이 위험이 달라져요.',income:'소득이 많을수록 돈 위험을 버틸 힘이 커요.',
      health:'스스로 답한 건강 상태를 반영해요.',assets:'모아 둔 돈으로 몇 달을 버틸 수 있는지 반영해요.',tenure:'사는 집 형태와 보증금 보호 상태에 따른 보증금 위험을 반영해요.',
      housing:'사는 집 형태에 따른 차이를 반영해요.',invest:'투자 금액과 종류별로 값이 떨어졌던 해의 손실을 반영해요.',invest2:'연결한 투자 잔액으로 투자 손실을 다시 계산했어요.',
      assets2:'연결한 잔액으로 버틸 수 있는 기간을 다시 계산했어요.',jobType:'1단계 직업 추정 대신 실제 고용 형태를 썼어요.',chronic:'1단계 건강 답 대신 만성질환 정보를 썼어요.'},
    joblessQ:' 청년이 일자리를 잃으면 번아웃이 높아진다는 연구가 있어요.',
    mag:function(v){if(Math.abs(v)<2)return '거의 그대로';var p=lossPct(v);return '손해 '+(p>0?'+':'−')+Math.abs(p)+'%';},
    total:'합계',s2adj:'2단계 연결 자료로 조정',
            
                                    
    npT:function(r){return '아프면 내는 비급여 비용 · '+r;},npNat:'전국',npMine:'내 지역',npGj:'전남·광주',
    npNote:'건강보험이 적용되지 않아 내가 모두 내는 금액이에요. 병원마다 다르니 중간값으로 보여드려요. 실손보험이 있으면 일부 돌려받을 수 있어요. 이 표는 지수에 반영하지 않는 참고 정보예요.',
    npSrc:function(d){return '건강보험심사평가원 비급여진료비정보 (공공데이터포털) · 기준일 '+d;},
    srcT:'자료',model:function(v){return 'ROR Labs 위험 엔진 v'+v+' — 공공 통계로 만든 추정치이고, 지금은 검증 4단계 중 1단계예요.';},
    none:'1단계 질문으로는 아직 움직이지 않는 영역이에요. 모든 사람이 같은 출발점에서 시작하고, 반영할 자료를 준비하고 있어요.',
    sampleT:'지금 보이는 건 샘플이에요',
    sample:function(n,b){return '아직 내 답이 없어서 모든 사람의 출발점(지수 '+b+')으로 계산했어요. 질문 8개에 답하면 '+n+' 카드가 내 숫자로 바뀌어요.';},
    movesT:'이 위험을 움직이는 질문',
    lockedT:'내 정보가 잠겨 있어요',locked:'잠금을 열면 내 지수와 근거로 보여드려요.',
    fN:{age:'나이',sex:'성별',region:'사는 곳 (행정안전부·소방청 지역 통계)',occ:'하는 일',hours:'일하는 시간',house:'함께 사는 사람',income:'월 소득',health:'요즘 건강',assets:'모아 둔 돈과 투자',housing:'사는 집'},
    start:'질문 8개로 내 지수 보기',unlock:'내 정보 열기',s2:'2단계에서 내 정보 더하기',all:'9개 영역 한눈에',close:'닫기',other:'다른 위험'
  }:{
    eb:'Risk details',peak:'Share of loss',score:'Stage-1 index',sampleScore:'Sample index',scoreS2:'Index',loss:'Expected yearly loss',
    howT:'How this % is calculated',
    how:function(n,s,p){return 'For each of the 9 areas, we calculate your expected yearly loss based on your income. The card shows that area’s share of the total. '+n+' is at '+s+', so it’s '+p+'%. Add up the area indices and you get your total.';},
    stepsT:function(n,s){return 'How '+n+' got to '+s;},
    stepsS2:function(n,a,b){return 'Stage 1 gave you '+a+'. The data you connected in stage 2 moved it to '+b+'. Here’s the stage-1 math.';},
    base:'Starting point · national average',
            medAge:function(x){return 'Age · medical costs '+(x.from>=80?'80+':x.from+'s');},
        suicide:function(x){return 'Age and sex · '+(x.from>=90?'90+':x.from+'–'+(x.from+4))+' '+(x.sex==='f'?'female':'male');},
        tenure:function(x){return 'Home · '+opt(7,x.i)+(x.p!=null?' · '+L.depN[x.p]:'');},
    depN:['deposit insured','first priority','behind a mortgage'],
        hazard:function(x){return 'Location · fire and natural-disaster damage';},
        disaster:function(x){return 'Location · natural-disaster damage';},
        court:function(x){return 'Location · lawsuits';},
        invest:function(x){return 'Investments · expected loss '+won0(x.loss)+' a year';},
            s2T:'What your connected data changed',
    assets2:function(x){return 'Connected balances · '+x.months+' months of expenses';},invest2:function(x){return 'Connected investments · expected loss '+won0(x.loss||0);},
    credit:function(x){return 'Credit score '+x.score;},dsr:function(x){return 'Debt payments '+x.dsr+'% of income';},debt:function(x){return 'Loans '+x.ratio+'x yearly income';},
    jobType:function(x){return 'Employment · '+['full-time','contract','self-employed','freelance','not working'][x.jt];},jobYears:function(x){return x.years+' years at current job';},
    visits:function(x){return x.n+' doctor visits a year';},chronic:function(x){return 'Chronic conditions · '+['none','one','two or more'][x.c];},
    healthIns:function(){return 'Health insurance';},carIns:function(){return 'Auto insurance';},pension:function(x){return 'Retirement income '+x.monthly+' a month';},
    empIns:function(){return 'Unemployment insurance';},driving:function(x){return 'Driving score '+x.score;},accidents:function(x){return x.n+' accidents in the last 3 years';},
    steps:function(x){return x.n+' steps a day';},screen:function(x){return x.h+' hrs of screen time a day';},owned:function(){return 'Own your home';},
    
    age:function(x){return 'Age '+x;},sex:function(x){return 'Sex · '+(x==='f'?'female':'male');},
    occ:function(x){return 'Work · '+opt(2,x);},house:function(x){return 'Household · '+opt(3,x);},
    income:function(x){var d=x.p>0?Math.round((x.p-1)*1000)/10:0;return 'Monthly income '+x.income+(x.p>0&&x.st?' · '+x.st+' prices '+(d===0?'at the U.S. average':Math.abs(d)+'% '+(d>0?'above':'below')+' the U.S. average'):'');},health:function(x){return 'Health · '+opt(5,x);},
    assets:function(x){return 'Savings · '+x.months+' months of expenses'+(x.risky?' · options/futures/crypto '+x.risky+'%':'');},
    housing:function(x){return 'Home · '+opt(7,x);},
    district:function(x){return 'Location · '+x.sido+(x.level==='district'?' '+x.sgg:' (regional average)');},
    regionType:function(x){return 'Location type · '+opt(1,x.cat);},
    usHazard:function(x){return 'Natural-disaster losses · '+usWhere(x);},usJobs:function(x){return 'Local unemployment'+(x.u?' '+x.u+'%':'')+' · '+usWhere(x);},
    usHealth:function(x){return 'Local chronic-illness rates · '+usWhere(x);},usMind:function(x){return 'Local depression rates · '+usWhere(x);},usAir:function(x){return 'Local air quality · '+usWhere(x)+usAirNote(x);},usCrime:function(x){return 'Local property crime · '+usWhere(x);},usFraudAge:function(x){return 'Fraud losses · '+usStage(x);},usRoadAge:function(x){return 'Traffic injuries · '+usStage(x);},
    usOccJobs:function(x){return 'Work · unemployment in this type of work · '+opt(2,x.occ);},usOccInj:function(x){return 'Work · on-the-job injuries · '+opt(2,x.occ)+(x.work?'':' · no on-the-job risk');},usMedAge:function(x){return 'Out-of-pocket medical costs · '+(x.sex?(x.sex==='f'?'women, ':'men, '):'')+usStage(x);},usAlone:function(x){return x.alone?'Living alone · feelings of depression':'Living with others · feelings of depression';},
    usOccRoad:function(x){return 'Work · road injuries on the job · '+opt(2,x.occ)+(x.work?'':' · no driving for work');},usOccMind:function(x){return 'Work · mental health in this type of work · '+opt(2,x.occ);},usHouseJobs:function(x){return x.spouse?'Living with a spouse or partner · unemployment':'Not living with a spouse or partner · unemployment';},usSelfHealth:function(x){return 'Self-rated health · out-of-pocket medical costs · '+opt(5,x.level);},usFraudSex:function(x){return 'Financial fraud · '+(x.sex==='f'?'women':'men');},usAccAge:function(x){return 'Injury costs · '+(x.sex?(x.sex==='f'?'women, ':'men, '):'')+usStage(x);},
    roadAge:function(x){return 'Traffic injuries · age '+(x.to?x.from+'–'+x.to:x.from+'+');},
        medCost:function(x){return 'Local medical spending · '+(x.level==='district'?x.sgg:'regional average');},
        roadT:function(a){return 'Cost of traffic crashes · '+a;},
    roadP:function(m){return 'Traffic crashes cost South Korea '+eok(m.totalWon)+' a year ('+krw(m.totalPerCap)+' per person). Counting only injuries and deaths, that’s '+krw(m.natPerCap)+' per person.';},
    roadPer:function(p){return 'Cost per person: death '+eok(p.death)+' · serious injury '+man(p.serious)+' · minor injury '+man(p.slight)+' · reported injury '+man(p.reported)+'.';},
    floodT:function(a){return 'Storm and flood claims · last 5 years · '+a;},
    floodP:function(o,all){return o.houseN.toLocaleString('en-US')+' home claims paid, averaging '+man(o.houseN?o.houseWon/o.houseN:0)+' (South Korea: '+all.houseN.toLocaleString('en-US')+', '+man(all.houseWon/all.houseN)+'). Only insured homes are counted, so this isn’t part of your index.';},
    occInj:function(x){return 'Work · '+opt(2,x.occ)+(x.work?'':' · no on-the-job risk');},
            hours:function(x){return 'Weekly hours · '+x.band;},
            workT:function(n){return 'If you get hurt at work · '+n;},
    workP:function(x){return x.allInjured.toLocaleString('en-US')+' people had a work-injury claim approved in '+x.year+', or '+x.allRate+' per 100 workers.'+(x.pay?' People on workers’ compensation received an average of '+man(x.pay.perHead)+' each that year (KCOMWEL '+x.payYear+').':'');},
    payN:{},
    hsT:function(a){return 'High-crash intersections · '+a;},
    hsP:function(o,m,st,sa){return 'In '+m.span.replace('~','–')+', '+o.n+' intersection'+(o.n>1?'s':'')+' here had 3+ fatal or 10+ serious-injury crashes ('+st.n+' in '+sa+').'+(m.prevYear?' The year before, it was '+o.prev+'.':'');},
    hsNone:function(a,m,st,sa){return 'No intersection in '+a+' was on the transportation ministry’s crash-investigation list for '+m.span.replace('~','–')+(st&&st.n?' ('+st.n+' in '+sa+').':'.');},
    hsN:function(n,d){return n+' crashes'+(d?' · '+d+' fatal':'');},
    hsNote:'These crashes are already counted in the location line above (casualties per 100k people), so they aren’t added again. Tap a name to see it on a map.',
    hsScale:function(y){return 'Repeated major crashes ('+y+')';},
    rwT:'Highway weather near you right now',rwNote:'KMA (Korea’s weather agency) readings from highway cameras. Only nearby cameras labeled with your town are shown.',
    rwWx:{'현상없음':'no rain, snow or fog','비':'rain','눈':'snow','안개':'fog','약':'light','중':'','강':'heavy','화면이상':'no reading','흔들림':'no reading'},
    courtT:'How common are lawsuits?',
    courtP:function(c){var y=c.civil.firstInstance,cl=c.civil.claim2025;return Math.round(y['2025']/1e3)+'k civil cases were filed in South Korean trial courts in 2025, or '+(c.civil.perPerson['2025']*100).toFixed(1)+' per 100 people. '+Math.round(cl.upTo10m/cl.total*100)+'% involved claims of '+usd(1e7)+' or less.';},
    insolT:'People going to court over debt',
    insolP:function(c){var r=c.insolvency.personalRehab,b=c.insolvency.personalBankruptcy;return 'Personal rehabilitation filings reached '+Math.round(r['2025']/1e3)+'k in 2025, '+(r['2025']/r['2021']).toFixed(1)+'x the 2021 level. Personal bankruptcies: '+Math.round(b['2025']/1e3)+'k. Shown for context; not yet personalized.';},
    fraud:function(x){var b=ageBandEn(x.band);return 'Phone scams'+(b?' · '+b:'')+(x.agency?' · '+x.agency:'');},
        qd:{base:'Everyone starts at the national average for this area. Each line below raises or lowers the expected loss based on your answers.',
      age:'Age changes how likely you are to get hurt or sick.',medAge:'Reflects how much people your age spend on medical care.',sex:'Reflects statistical differences by sex.',
      suicide:'Reflects mental-health statistics for your age and sex.',district:'Reflects your area\'s safety statistics (traffic, fire, crime and more).',regionType:'No district-level statistics here, so we use the location type instead.',
      usChronic:'Compares what adults with none or one, or with two or more, treated chronic conditions pay out of pocket for medical care with everyone in your age group (AHRQ Medical Expenditure Panel Survey, 2014). This takes the place of the self-rated health step above.',usCoverage:'Compares what people with your kind of health coverage pay out of pocket with everyone in your age group (AHRQ Medical Expenditure Panel Survey, 2014; premiums are not counted, and the under-65 figures include children). People without coverage also use less care, so the average hides rare, very large bills.',usWorkClass:'Compares the unemployment rate of private, government or self-employed workers with the U.S. rate (Bureau of Labor Statistics, 2024).',usUI:'Compares the pay you would lose while out of work with and without unemployment insurance: about a quarter of unemployed people draw benefits, and the average benefit is about a third of the average wage (U.S. Department of Labor, 2026).',usTenure:'Compares how often workers with more than ten years at a job lost it within three years with all workers (Farber, NBER, 2007–2009). Shorter lengths of service are published only as a chart, so they get no adjustment. Approximate.',usPriorCrash:'Compares crashes over the next three years for drivers with your number of crashes in the last three years with all drivers (California DMV, a 1% sample of California drivers, 1993–1998).',usCarIns:'Insurers pay a little over half of the economic cost of crashes (NHTSA, 2019), and about one driver in seven is uninsured (Insurance Research Council, 2023). This compares the part an insurer would not pay for you with the average driver. Approximate.',usCredit:'Compares how much card debt is 30 or more days past due at your credit score with all borrowers (Federal Reserve, 2023). How much weight this gets in Money (a quarter) is set by us, not a statistic. Approximate.',
      usHazard:'Compares your county’s expected yearly disaster damage per resident with the U.S. average. Rare but costly events, such as a major earthquake or hurricane, are counted as a yearly average.',usJobs:'Compares your county’s unemployment rate with the U.S. average.',usOccJobs:'Compares the unemployment rate in your type of work (Bureau of Labor Statistics, 2024) with the U.S. rate. Which occupation groups stand for each answer is our own matching.',usOccInj:'Compares how often people in your type of work miss work or are put on restricted duty after an injury (Bureau of Labor Statistics, 2023–2024, private industry) with the average adult. Self-employed and government workers are counted at the rate for all occupations.',usMedAge:'Compares what people of your age group and sex pay out of pocket for medical care (CMS National Health Expenditure data, 2020) with all adults.',usFraudSex:'Compares the share of adults of your sex who experienced financial fraud (Bureau of Justice Statistics, 2017) with all adults. It counts people, not dollars, and applies to the fraud part of crime losses.',usAccAge:'Compares the cost per person of unintentional injuries other than transportation (medical care and lost work; CDC WISQARS, 2024) for people of your life stage and sex with everyone aged 20 and over. It applies to the part of injury costs that is not from work; the work part follows your type of work.',usOccRoad:'Compares how often people in your type of work miss work after a road injury on the job (Bureau of Labor Statistics, 2023–2024) with the average adult. It counts only for the share of road deaths that happen at work.',usOccMind:'Compares how many workers in your type of work have been diagnosed with depression or report frequent mental distress (National Institute for Occupational Safety and Health, 2015–2019, 37 states) with all workers. For the self-employed and for people who are not working, the figures come from a survey by employment status (CDC BRFSS, 2024).',usHouseJobs:'Compares the unemployment rate of married people living with their spouse, or of everyone else (Bureau of Labor Statistics, 2024), with the U.S. rate. The statistic is by marital status; counting unmarried partners with spouses is our own matching.',usSelfHealth:'Compares what people who rate their health the way you do pay out of pocket for medical care (Agency for Healthcare Research and Quality, MEPS 2022) with everyone. It is counted at half weight, an assumption, because age is already counted separately.',usAlone:'Compares how many adults who live alone, or with others, report feelings of depression (National Center for Health Statistics, 2021) with all adults.',
      usHealth:'Compares diabetes, high blood pressure and heart disease rates in your county with the U.S. average.',usMind:'Compares depression and poor-mental-health rates in your county with the U.S. average.',usFraudAge:'Compares fraud losses reported to the FTC (2024) by people at your life stage with all adults. The FTC publishes ten-year age groups, so the figure for your stage is an estimate.',usRoadAge:'Compares the cost of traffic deaths and injuries at your life stage with the U.S. average (NHTSA, 2023).',usCrime:'Compares property crime reported to police in your county (FBI, 2024) with the U.S. rate. Fraud is not adjusted by area.',usAir:'Compares your county’s typical daily Air Quality Index (EPA, 2022–2024) with the U.S. value. The effect is kept small, and counties without air monitors get none.',
      hazard:'Reflects fire and natural-disaster losses in your area.',disaster:'Reflects natural-disaster losses in your area.',court:'Reflects lawsuit statistics for your court district.',
      fraud:'Reflects phone-scam losses for your age group and area.',roadAge:'Reflects traffic-injury statistics for your age group.',medCost:'Reflects the level of medical spending in your area.',
      occInj:'Reflects workplace-injury statistics for your industry.',occInj0:'You’re not at risk of workplace accidents right now, so that part is left out.',occ:'Your line of work affects this risk.',
      hours:'Reflects work-stress statistics by weekly hours.',house:'Who you live with affects this risk.',income:'A higher income gives you more room to absorb financial shocks. With a ZIP code, your income is first adjusted for your state’s price level (BEA regional price parities), because a dollar buys less where prices are higher.',
      health:'Reflects the health status you reported.',assets:'Reflects how many months your savings would last.',tenure:'Reflects deposit risk for your housing type and how your deposit is protected.',
      housing:'Reflects differences by housing type.',invest:'Reflects how much you invest and the losses each asset type has had in down years.',invest2:'Investment loss recalculated from your linked balances.',
      assets2:'Savings runway recalculated from your linked balances.',jobType:'Your actual employment type replaces the stage-1 estimate.',chronic:'Chronic-condition data replaces your stage-1 health answer.'},
    joblessQ:' Research shows that losing a job raises burnout among young adults.',
    mag:function(v){if(Math.abs(v)<2)return 'About the same';var p=lossPct(v);return 'Loss '+(p>0?'+':'−')+Math.abs(p)+'%';},
    total:'Total',s2adj:'Adjusted by stage-2 data',
            
                                    
    npT:function(r){return 'Uncovered costs if you get sick · '+r;},npNat:'Korea',npMine:'Your area',npGj:'Jeonnam·Gwangju',
    npNote:'Korea’s national health insurance doesn’t cover these, so you pay the full amount. Prices vary by hospital, so we show the median. Private health insurance may reimburse part of it. This table is for reference only and doesn’t affect your index.',
    npSrc:function(d){return 'HIRA uncovered-care price data (data.go.kr) · as of '+d;},
    srcT:'Sources',fx:function(rate,date){return 'Figures from South Korean statistics are converted to U.S. dollars at ₩'+rate+' per $1 ('+date+').';},model:function(v){return 'ROR Labs risk engine v'+v+' — an estimate built from public statistics, now at stage 1 of 4 in validation.';},
    none:'Stage-1 questions don’t affect this area yet. Everyone starts from the same point while we prepare the data for it.',
    sampleT:'This is a sample',
    sample:function(n,b){return 'You haven’t answered yet, so this uses everyone’s starting point (index '+b+'). Answer 8 questions and the '+n+' card will switch to your numbers.';},
    movesT:'Questions that affect this risk',
    lockedT:'Your details are locked',locked:'Unlock to see your own index and how it’s calculated.',
    fN:{age:'Age',sex:'Sex',region:'Where you live (government local statistics)',occ:'Work',hours:'Weekly hours',house:'Household',income:'Monthly income',health:'Health',assets:'Savings and investments',housing:'Home'},
    start:'Get my index in 8 questions',unlock:'Unlock my details',s2:'Add my records in Stage 2',all:'All 9 areas',close:'Close',other:'Other risks'
  };
  /* which stage-1 answers can move each area */
  var MOVES={M1:['age','sex','region','health'],M2:['age','sex','region','occ'],M3:['age','region','occ'],M4:['occ','house','income','assets','housing'],
             M5:['housing'],M6:['sex','region','age'],M7:['region'],M8:['age','sex','region','occ','hours','house'],M9:['region']};

  var css=document.createElement('style');
  css.textContent='.rk-top{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0 4px}.rk-top div{flex:1 1 120px;background:var(--surface-2,#F6F6F6);border-radius:14px;padding:10px 12px}'+
    '.rk-top .k{font-size:12px;color:var(--muted,#5C5C66)}.rk-top .v{font-size:22px;font-weight:800;letter-spacing:-.03em}'+
    '.rk-h{font-size:15px;font-weight:800;margin:18px 0 6px}.rk-p{font-size:14px;color:var(--muted,#5C5C66);line-height:1.55}'+
    '.rk-steps{list-style:none;margin:6px 0 0;padding:0;border-top:1px solid var(--line,#E4E4EA)}'+
    '.rk-steps li{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:9px 0;border-bottom:1px solid var(--line,#E4E4EA)}'+
    '.rk-steps b{font-size:14px;font-weight:700}.rk-steps .v{font-weight:800;text-align:right;font-variant-numeric:tabular-nums}'+
    '.rk-steps .v.dn{color:var(--bad,#C63B3B)}.rk-steps .v.up{color:var(--good,#1C8E5A)}'+
    '.rk-steps small{grid-column:1/-1;font-size:12px;color:var(--muted,#5C5C66);line-height:1.5}'+
    '.rk-steps li.sum{border-bottom:0}.rk-steps li.sum b,.rk-steps li.sum .v{font-size:15px}'+
    '.rk-src{margin:6px 0 0;padding-left:18px;font-size:12px;color:var(--muted,#5C5C66);display:grid;gap:4px}'+
    '.rk-np{width:100%;border-collapse:collapse;margin-top:6px;font-size:14px}.rk-np th{font-size:12px;font-weight:600;color:var(--muted,#5C5C66);text-align:right;padding:4px 0 6px}.rk-np th:first-child{text-align:left}'+
    '.rk-np td{padding:7px 0;border-top:1px solid var(--line,#E4E4EA);text-align:right;font-variant-numeric:tabular-nums}.rk-np td:first-child{text-align:left}.rk-np td small{display:block;font-size:11px;color:var(--muted,#5C5C66)}.rk-np td.me{font-weight:800}.rk-np td a{color:inherit;text-decoration:underline;text-decoration-color:var(--line,#C9C1EE);text-underline-offset:3px}'+
    '.rk-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.rk-chips button{border:1px solid var(--line,#E4E4EA);background:var(--surface,#fff);color:var(--ink,#141414);border-radius:999px;padding:7px 11px;font-size:13px;font-weight:600;cursor:pointer;min-height:36px}'+
    '.rk-chips button.on{background:var(--navy,#3F39FC);border-color:var(--navy,#3F39FC);color:#fff}';
  document.head.appendChild(css);

  function won0(v){return T.curr?T.curr(v):Math.round(v).toLocaleString();}   /* the user's own money, in the site's currency */
  /* Korean statistics are in won. The Korean site shows won; the English site converts to U.S. dollars at one fixed, dated rate
     (European Central Bank reference rate, read from api.frankfurter.dev) and says so under Sources. */
  var FX={krwPerUsd:1334.9,date:'November 27, 2026'};
  function usd(v){var x=v/FX.krwPerUsd;
    if(x>=1e9)return '$'+(x/1e9).toFixed(1)+' billion';if(x>=1e6)return '$'+(x/1e6).toFixed(1)+' million';
    var step=x>=1e4?100:x>=1e3?10:1;return '$'+(Math.round(x/step)*step).toLocaleString('en-US');}
  function krw(v){return KO?'₩'+Math.round(v).toLocaleString('ko-KR'):usd(v);}
  function eok(v){return KO?(v>=1e12?(v/1e12).toFixed(1)+'조 원':(v/1e8).toFixed(1).replace(/\.0$/,'')+'억 원'):usd(v);}
  function man(v){return KO?Math.round(v/1e4).toLocaleString('ko-KR')+'만 원':usd(v);}
  /* 은/는 by the last syllable's final consonant */
  function eun(w){var c=String(w).charCodeAt(String(w).length-1);return w+(c>=0xAC00&&c<=0xD7A3&&(c-0xAC00)%28?'은':'는');}
  function pct(v){return Math.round(v*1000)/10+'%';}
  function payName(c){return L.payN[c]||c;}
  /* each step says what it reflects in plain words — the coefficients stay inside the engine */
  function detail(k,s){
    var Q=L.qd||{};
    if(s.f==='occInj'&&s.x&&!s.x.work)return Q.occInj0||'';
    var t=Q[s.f]||'';
    if(s.f==='occ'&&k==='M8'&&s.x===13)t+=L.joblessQ;
    return t;
  }
  /* 자료: agency names only, each once (the values themselves come from the server without table ids or figures) */
  var AGENCY=[['국가데이터처','Statistics Korea'],['통계청','Statistics Korea','국가데이터처'],['근로복지공단','Korea Workers’ Compensation & Welfare Service'],
    ['질병관리청','Korea Disease Control and Prevention Agency'],['도로교통공단','Korea Road Traffic Authority'],['주택도시보증공사','Korea Housing & Urban Guarantee Corporation'],
    ['소방청','National Fire Agency'],['검찰청','Supreme Prosecutors’ Office'],['행정안전부','Ministry of the Interior and Safety'],['국민건강보험공단','National Health Insurance Service'],
    ['법원행정처','National Court Administration'],['한국거래소','Korea Exchange'],['업비트','Upbit'],['금융감독원','Financial Supervisory Service'],['경찰청','Korean National Police Agency'],
    ['고용노동부','Ministry of Employment and Labor'],['한국산업안전보건공단','Korea Occupational Safety and Health Agency'],['국토교통부','Ministry of Land, Infrastructure and Transport'],
    ['건강보험심사평가원','Health Insurance Review and Assessment Service'],['기상청','Korea Meteorological Administration'],
    ['FEMA National Risk Index','FEMA National Risk Index'],['U.S. Bureau of Labor Statistics','U.S. Bureau of Labor Statistics'],['CDC PLACES','CDC PLACES'],['U.S. EPA AirData','U.S. Environmental Protection Agency'],['U.S. Bureau of Economic Analysis','U.S. Bureau of Economic Analysis'],
    ['Centers for Medicare & Medicaid Services','Centers for Medicare & Medicaid Services'],['National Academy of Social Insurance','National Academy of Social Insurance'],['National Safety Council','National Safety Council'],['National Highway Traffic Safety Administration','National Highway Traffic Safety Administration'],['National Fire Protection Association','National Fire Protection Association'],['Federal Bureau of Investigation','Federal Bureau of Investigation'],['Federal Trade Commission','Federal Trade Commission'],['U.S. Census Bureau','U.S. Census Bureau'],['NYU Stern School of Business','NYU Stern School of Business (Damodaran, S&P 500 returns)'],['Coinbase','Coinbase bitcoin price (FRED, Federal Reserve Bank of St. Louis)'],['National Center for Health Statistics','National Center for Health Statistics (CDC)'],['Centers for Disease Control and Prevention','Centers for Disease Control and Prevention (WISQARS, BRFSS)'],['Bureau of Justice Statistics','Bureau of Justice Statistics'],['National Institute for Occupational Safety and Health','National Institute for Occupational Safety and Health (CDC)'],['Agency for Healthcare Research and Quality','Agency for Healthcare Research and Quality'],['The Pew Charitable Trusts','The Pew Charitable Trusts'],['KDI국제정책대학원','KDI School of Public Policy and Management'],
    ['U.S. Department of Labor','U.S. Department of Labor'],['National Bureau of Economic Research','National Bureau of Economic Research'],['California Department of Motor Vehicles','California Department of Motor Vehicles'],['Insurance Research Council','Insurance Research Council'],['Board of Governors of the Federal Reserve System','Federal Reserve Board'],
    ['통계개발원','Statistics Research Institute']];
  /* a U.S. score: the Korean reference figures (crash cost, crash-prone junctions, highway weather, uncovered care, flood claims, court and insolvency counts) say nothing about it */
  function usScore(st){return st&&st.s1?st.s1.country==='US':!KO;}
  function sourcesFor(k,trace,trace2,st){
    var seen={},out=[],korean=false,us=usScore(st);
    function add(t){t=String(t||'');AGENCY.map(function(a){return[t.indexOf(a[0]),a];}).filter(function(x){return x[0]>-1;}).sort(function(a,b){return a[0]-b[0];})
      .forEach(function(x){var ko=x[1][2]||x[1][0];if(/[가-힣]/.test(ko))korean=true;var n=KO?ko:(AGENCY.filter(function(a){return a[0]===ko;})[0]||x[1])[1];if(!seen[n]){seen[n]=1;out.push(n);}});}
    var used=function(f){return (trace||[]).some(function(s){return s.f===f;});};
    (E.sources?E.sources(k,trace,trace2,KO?'KR':'US'):[]).forEach(add);
    if(used('hours'))add('KDI국제정책대학원');
    if(k==='M8'&&(trace||[]).some(function(s){return s.f==='occ'&&s.x===13;}))add('통계개발원');
    if(k==='M7'&&!us&&window.RORFacts)add(RORFacts.flood.source);
    if(k==='M3'&&!us&&window.RORHotspot)add(RORHotspot.meta.source);
    if(k==='M3'&&!us)add('기상청');
    if((k==='M9'||k==='M4')&&!us&&window.RORFacts)add(RORFacts.court.source);
    if(k==='M1'&&!us&&window.RORNpay)add('건강보험심사평가원');
    if(L.fx&&korean)out.push(L.fx(Math.round(FX.krwPerUsd).toLocaleString('en-US'),FX.date));
    out.push(L.model(E.VERSION));
    return out;
  }

  /* health only: what common non-covered care costs in the user's 시·도 (HIRA medians) — information, not scored */
  var SHORT_SIDO={'서울특별시':'서울','부산광역시':'부산','대구광역시':'대구','인천광역시':'인천','광주광역시':'광주','대전광역시':'대전','울산광역시':'울산','세종특별자치시':'세종','경기도':'경기','강원특별자치도':'강원','충청북도':'충북','충청남도':'충남','전북특별자치도':'전북','전라남도':'전남','경상북도':'경북','경상남도':'경남','제주특별자치도':'제주'};
  function npaySection(body,st){
    var NP=window.RORNpay,sido=st&&st.s1&&!st.locked?st.s1.sido:null;
    var area=sido?(sido==='광주광역시'&&NP.meta.mergedGwangju?L.npGj:(SHORT_SIDO[sido]||sido)):null;
    body.appendChild(el('div','rk-h',esc(L.npT(area||L.npNat))));
    var won=function(v){return v==null?'—':krw(v);};
    var tb=el('table','rk-np');
    tb.innerHTML='<tr><th></th>'+(area?'<th>'+esc(L.npMine)+'</th>':'')+'<th>'+esc(L.npNat)+'</th></tr>';
    NP.items.forEach(function(i){
      var mine=sido?i.sido[sido]:null;
      tb.appendChild(el('tr','','<td>'+esc(KO?i.ko:i.en)+'<small>'+esc(KO?i.unitKo:i.unitEn)+'</small></td>'+
        (area?'<td class="me">'+esc(mine!=null?won(mine):L.npNat)+'</td>':'')+'<td'+(area?'':' class="me"')+'>'+esc(won(i.all.mid))+'</td>'));
    });
    body.appendChild(tb);
    body.appendChild(el('p','rk-p',esc(L.npNote)));
  }
  /* 기상청 weatherNm like "비/약", "안개,비/강", "현상없음" → plain words */
  function wxText(w){
    return String(w||'').split(',').map(function(part){var a=part.split('/'),base=L.rwWx[a[0]]!=null?L.rwWx[a[0]]:a[0],lv=a[1]!=null?L.rwWx[a[1]]:'';
      return (lv?lv+' ':'')+base;}).join(' · ');
  }
  function roadWeather(body,sido,sgg){
    if(!sido||!sgg||!window.fetch)return;
    var box=el('div','');body.appendChild(box);
    fetch('/api/road-weather?sido='+encodeURIComponent(sido)+'&sgg='+encodeURIComponent(sgg)).then(function(r){return r.json();}).then(function(j){
      if(!j||!j.ok||!j.items||!j.items.length)return;
      box.appendChild(el('div','rk-h',esc(L.rwT)));
      var tb=el('table','rk-np');
      j.items.forEach(function(it){var t=String(it.time||'');
        tb.appendChild(el('tr','','<td>'+esc(it.name)+'<small>'+esc(it.road||'')+'</small></td><td class="me">'+esc(wxText(it.weather))+'<small>'+esc(t.slice(0,2)+':'+t.slice(2,4))+'</small></td>'));});
      box.appendChild(tb);box.appendChild(el('p','rk-p',esc(L.rwNote)));
    }).catch(function(){});
  }
  /* 국토교통부 사고누적지점 in the user's district (information only; the casualty rate is already scored) */
  function hotspotSection(body,sido,sgg){
    var H=window.RORHotspot;if(!H||!sido)return;
    var key=sido+'|'+(sido==='세종특별자치시'?'':(sgg||''));if(!sgg&&sido!=='세종특별자치시')return;
    var o=H.d[key],sa=SHORT_SIDO[sido]||sido,a=sgg||sa,stt=H.sido[sido];
    body.appendChild(el('div','rk-h',esc(L.hsT(a))));
    var map=function(p){return KO?'https://map.kakao.com/link/map/'+encodeURIComponent(p[0])+','+p[4]+','+p[5]:'https://www.openstreetmap.org/?mlat='+p[4]+'&mlon='+p[5]+'#map=18/'+p[4]+'/'+p[5];};
    var rows=function(list,tag){var tb=el('table','rk-np');list.forEach(function(p){
      tb.appendChild(el('tr','','<td><a href="'+esc(map(p))+'" target="_blank" rel="noopener">'+esc(p[0])+'</a>'+(tag&&p[3]?'<small>'+esc(p[3])+'</small>':'')+'</td><td class="me">'+esc(L.hsN(p[1],p[2]))+'</td>'));});return tb;};
    if(!o||!o.n){body.appendChild(el('p','rk-p',esc(L.hsNone(a,H.meta,stt,sa))));}
    else{body.appendChild(el('p','rk-p',esc(L.hsP(o,H.meta,stt,sa))));body.appendChild(rows(o.top));}
    if(o&&o.scale&&o.scale.length){body.appendChild(el('div','rk-h',esc(L.hsScale(H.meta.scale.year))));body.appendChild(rows(o.scale,true));}
    if(o&&o.n)body.appendChild(el('p','rk-p',esc(L.hsNote)));
  }
  /* reference figures per area (information only) */
  function factSections(k,body,st){
    var sido=st&&st.s1&&!st.locked?st.s1.sido:null,area=sido?(SHORT_SIDO[sido]||sido):null;
    var add=function(h,p){body.appendChild(el('div','rk-h',esc(h)));body.appendChild(el('p','rk-p',esc(p)));};
    if(usScore(st))return;
    var RF=k==='M3'&&E.facts&&E.facts('road');
    if(RF){add(L.roadT(L.npNat),L.roadP(RF));if(RF.perCasualty)body.appendChild(el('p','rk-p',esc(L.roadPer(RF.perCasualty))));}
    if(k==='M3'&&st&&st.s1&&!st.locked)hotspotSection(body,st.s1.sido,st.s1.sgg);
    if(k==='M3'&&st&&st.s1&&!st.locked)roadWeather(body,st.s1.sido,st.s1.sgg);
    if(k==='M2'&&st&&st.s1&&!st.locked&&E.facts&&st.s1.country!=='US'){var wf=E.facts('work',st.s1.occ);if(wf)add(L.workT(opt(2,st.s1.occ)),L.workP(wf));}
    if(k==='M7'&&window.RORFacts){var F=RORFacts.flood,mineF=sido&&F.sido[sido];add(L.floodT(mineF?area:L.npNat),L.floodP(mineF||F.all,F.all));}
    if(k==='M9'&&window.RORFacts)add(L.courtT,L.courtP(RORFacts.court));
    if(k==='M4'&&window.RORFacts)add(L.insolT,L.insolP(RORFacts.court));
  }
  function build(k,m){
    var r=_.cur(),st=_.state||{},name=(T.mods&&T.mods[k])||k;
    var share=(r.shares&&r.shares[k])||0,pct=Math.round(share*100);
    var score=fx1(r.mi&&r.mi[k]);                       /* the number the user sees: this area's index */
    var body=el('div','ob-body');
    body.appendChild(el('div','ob-eb',esc(L.eb)));
    body.appendChild(el('h3','ob-q',esc(name)+' · '+pct+'%'));
    var top=el('div','rk-top');
    top.innerHTML='<div><div class="k">'+esc(r.stage===2?L.scoreS2:r.stage?L.score:L.sampleScore)+'</div><div class="v">'+score+'</div></div>'+
      '<div><div class="k">'+esc(L.peak)+'</div><div class="v">'+pct+'%</div></div>'+
      '<div><div class="k">'+esc(L.loss)+'</div><div class="v">'+esc(T.curr?T.curr(r.el*share):Math.round(r.el*share))+'</div></div>';
    body.appendChild(top);

    body.appendChild(el('div','rk-h',esc(L.howT)));
    body.appendChild(el('p','rk-p',esc(L.how(name,score,pct))));

    var trace=r.trace&&r.trace[k];
    if(!r.stage){                                             /* sample, or details locked */
      var locked=st.locked&&st.vault;
      body.appendChild(el('div','rk-h',esc(locked?L.lockedT:L.sampleT)));
      body.appendChild(el('p','rk-p',esc(locked?L.locked:L.sample(name,fx1(startIdx(r,k))))));
      body.appendChild(el('div','rk-h',esc(L.movesT)));
      if(MOVES[k].length){var ul=el('ul','rk-src');MOVES[k].forEach(function(f){ul.appendChild(el('li','',esc(L.fN[f])));});body.appendChild(ul);}
      else body.appendChild(el('p','rk-p',esc(L.none)));
    } else {
      var s1=r.stage===2&&r.m1?fx1(idxAt(r,k,r.m1[k])):score;
      body.appendChild(el('div','rk-h',esc(L.stepsT(name,s1))));
      if(r.stage===2&&r.m1)body.appendChild(el('p','rk-p',esc(L.stepsS2(name,fx1(idxAt(r,k,r.m1[k])),score))));
      var ol=el('ol','rk-steps');
      (trace||[{f:'base',v:E.BASE[k]}]).forEach(function(s){
        var label=s.f==='base'?L.base:(L[s.f]?L[s.f](s.x):s.f);
        /* the base line is this area's starting index; every other line is what that step did to the loss */
        var v=s.f==='base'?fx1(startIdx(r,k)):L.mag(s.v),cls=s.f==='base'||Math.abs(s.v)<2?'':(s.v<0?' dn':' up');
        var d=detail(k,s);
        ol.appendChild(el('li','','<b>'+esc(label)+'</b><span class="v'+cls+'">'+esc(v)+'</span>'+(d?'<small>'+esc(d)+'</small>':'')));
      });
      var t2=r.stage===2&&r.trace2&&r.trace2[k];
      if(t2&&t2.length){ol.appendChild(el('li','sum','<b>'+esc(L.s2T)+'</b><span class="v"></span>'));
        t2.forEach(function(s){var S2=R._.T.s2Lbl||{},lb=L[s.f]?L[s.f](s.x||{}):S2[s.f]?S2[s.f](s.x||{}):s.f,d2=detail(k,s);ol.appendChild(el('li','','<b>'+esc(lb)+'</b><span class="v'+(Math.abs(s.v)<2?'':s.v<0?' dn':' up')+'">'+esc(L.mag(s.v))+'</span>'+(d2?'<small>'+esc(d2)+'</small>':'')));});}
      else if(r.stage===2&&r.m1){var dv=r.m[k]-r.m1[k];if(dv)ol.appendChild(el('li','','<b>'+esc(L.s2adj)+'</b><span class="v'+(Math.abs(dv)<2?'':dv<0?' dn':' up')+'">'+esc(L.mag(dv))+'</span>'));}
      ol.appendChild(el('li','sum','<b>'+esc(L.total)+'</b><span class="v">'+score+'</span>'));
      body.appendChild(ol);
      if(!trace||trace.length<2)body.appendChild(el('p','rk-p',esc(L.none)));
    }

    if(k==='M1'&&!usScore(st)&&window.RORNpay)npaySection(body,st);
    factSections(k,body,st);

    var ab=window.RORActions?window.RORActions.areaBlock(k):null;if(ab)body.appendChild(ab);
    body.appendChild(el('div','rk-h',esc(L.srcT)));
    var src=el('ul','rk-src');sourcesFor(k,trace,r.trace2&&r.trace2[k],st).forEach(function(t){src.appendChild(el('li','',esc(t)));});body.appendChild(src);

    body.appendChild(el('div','rk-h',esc(L.other)));
    var chips=el('div','rk-chips');
    KEYS.forEach(function(q){var b=el('button',q===k?'on':'',esc((T.mods&&T.mods[q])||q)+' '+Math.round(((r.shares||{})[q]||0)*100)+'%');b.type='button';
      b.onclick=function(){m.innerHTML='';m.appendChild(m._x);build(q,m);m.scrollTop=0;};chips.appendChild(b);});
    body.appendChild(chips);

    var ft=el('div','ob-ft');ft.style.justifyContent='center';ft.style.flexWrap='wrap';
    function btn(txt,cls,fn){var b=el('button','ob-b '+cls,esc(txt));b.type='button';b.onclick=fn;ft.appendChild(b);}
    if(!r.stage){if(st.locked&&st.vault)btn(L.unlock,'pri',R.openUnlock);else btn(L.start,'pri',R.openOnboard);}
    else if(r.stage===1&&R.openStage2)btn(L.s2,'pri',R.openStage2);
    if(R.openWhy)btn(L.all,'gh',R.openWhy);
    btn(L.close,'gh',function(){_.close();});
    body.appendChild(ft);m.appendChild(body);
  }

  /* the name of one step of the engine's record, as this page writes it; ror-ask.js uses it for its reasons */
  R.stepLabel=function(s){try{var x=s.x==null?{}:s.x,S2=(R._&&R._.T&&R._.T.s2Lbl)||{};return s.f==='base'?L.base:L[s.f]?L[s.f](x):S2[s.f]?S2[s.f](x):s.f;}catch(e){return s.f;}};
  R.openRisk=function(k){
    if(KEYS.indexOf(k)<0)k='M1';
    _.open(function(m){m._x=m.querySelector('.ob-x');build(k,m);});
  };
})();
