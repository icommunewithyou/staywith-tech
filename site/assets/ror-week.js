/* ROR Labs — weekly summary (staywith.tech, from rorlabs.ai 2026-12-08). Pure logic (this part): index history, visit log, summary cards.
   Everything here runs on this device from its own records; the page part below makes one request (the alerts sent to this device). */
(function(root,factory){if(typeof module==='object'&&module.exports){module.exports=factory();}else{root.RORWeek=factory();}})(typeof self!=='undefined'?self:this,function(){
  var DAY=86400000,HOUR=3600000;
  var POINTS_URL='/assets/hotspot-points.js?v=20261224c';   /* this site's points file; '' on a site without one: then no switch and no offer card */
  var VISIT_MAX_ACCURACY=100,GEO_OPTS={enableHighAccuracy:true,maximumAge:30000,timeout:60000};
  var HIST_DAYS=400,VISIT_DAYS=90,WEEK_DAYS=7,BASE_MAX_DAYS=60,MAX_CARDS=8,KM_TO_MI=0.621371,MAX_PLACES=3,R_EARTH=6371000,FRESH_DAYS_UNTIL=60,MONTH_DAYS=30;

  /* staywith.tech: the risky places are U.S. crash hotspots (hotspot-points.js): kind 'fatal' (NHTSA FARS 2020–2024),
     'ksi' (Chicago, San Francisco, Austin, Washington DC, Denver, Seattle: serious or fatal, 2023–2025) or 'inj' (New York City: injury, 2023–2025) */
  var WORDS={
    ko:{
      area:{M1:'건강',M2:'사고',M3:'교통',M4:'돈',M5:'집',M6:'범죄·보안',M7:'재해·환경',M8:'마음·관계',M9:'법·제도'},
      crash:{fatal:'사망 사고 {n}건 (2020–2024년)',ksi:'중상·사망 사고 {n}건 (2023–2025년)',inj:'부상 사고 {n}건 (2023–2025년)'},
      crashOne:{fatal:'사망 사고 {n}건 (2020–2024년)',ksi:'중상·사망 사고 {n}건 (2023–2025년)',inj:'부상 사고 {n}건 (2023–2025년)'},
      k:{index:'지수',risky:'위험한 곳',local:'우리 동네 특보',family:'가족',mine:'내 할 일',goal:'이번 주 목표',fresh:'내 기록',drive:'운전'},
      today:'오늘',
      start:'기록을 시작했어요. 다음 주부터 비교해요',
      same:'지수 {v}, 그대로예요',
      up:'지수가 {n} 올랐어요',
      down:'지수가 {n} 내렸어요',
      range:'{d} {a} → 오늘 {b}',
      moved:'가장 많이 움직인 영역은 {area}',
      reasonAnswers:'답을 바꿨어요',
      reasonVersion:'계산 기준이 새로워졌어요',
      reasonLaw:'제도가 바뀌는 달이 새로 들어왔어요',
      dateFmt:'{m}월 {d}일',
      riskyTitle:'이번 주 사고 다발 지점 근처를 {n}번 지났어요',
      riskyTitleOne:'이번 주 사고 다발 지점 근처를 {n}번 지났어요',
      accidents:'사고 {n}건',
      accidentsOne:'사고 {n}건',
      times:'{n}번',
      timesOne:'{n}번',
      offerTitle:'사고 다발 지점을 지난 기록을 남겨 볼까요',
      offerBody:'위치는 이 기기에서만 다루고, 지난 지점 이름과 시각만 기기에 남아요. 앱을 열어 둔 동안만 기록돼요.',
      localTitle:'지난 7일 우리 동네 특보 {n}건',
      localTitleOne:'지난 7일 우리 동네 특보 {n}건',
      familyTitle:'지난 7일 가족에게 온 특보 {n}건',
      familyTitleOne:'지난 7일 가족에게 온 특보 {n}건',
      mineTitle:'이번 주 담은 일 {a}개, 한 일 {b}개',
      mineBody:'이번 주 담은 일 {a}개, 한 일 {b}개예요',
      streak:'연속 {n}주',
      driveTitle:'이번 주 운전 {n}번을 기록했어요',driveTitleOne:'이번 주 운전 1번을 기록했어요',
      driveBody:'{km} km. 급제동 {b}번, 급가속 {a}번, 급출발 {s}번, 시속 130km 초과 {m}분. 속도로 센 이 사이트의 자체 기준이며 보험사 점수가 아니에요.',
      driveNoneTitle:'이번 주에 기록한 운전이 없어요',driveNoneBody:'출발하기 전에 “Start a drive”를 누르세요. 시각과 속도가 이 휴대폰에 남고, 달린 경로는 저장하지 않아요. 사고 다발 지점 기록을 켜 두었다면 지나간 지점도 함께 적혀요.',
      driveWebTitle:'운전 기록은 앱에서 해요',driveWebBody:'웹에서는 이 사이트가 열려 있는 동안만 동작해서 운전을 기록할 수 없어요. Stay With 앱은 화면이 꺼져 있어도 급제동·급가속·급출발·과속을 기록해요. 앱은 아직 앱 스토어에 없어요.',
      freshTitle:'확인한 지 오래된 기록이 있어요',
      freshLine:'{name}: {n}개월 전에 확인했어요',
      freshLineDays:'{name}: {n}일 전에 확인했어요',
      freshName:{credit:'신용점수',deposits:'예금 잔액',invest:'투자',derivCoin:'가상자산·파생상품',annualIncome:'연소득',coverage:'건강보험',carCover:'자동차보험',accidents:'사고 이력',chronic2:'만성질환'},
      exampleNotice:'예시예요. 질문에 답하면 내 요약이 돼요',
      ex:{
        indexTitle:'지수가 3.0 올랐어요',indexBody:'11월 30일 97.0 → 오늘 100.0 · 가장 많이 움직인 영역은 돈 · 답을 바꿨어요',
        riskyTitle:'이번 주 사고 다발 지점 근처를 4번 지났어요',riskyBody:'예시로 & 본길 · 3번 · 사망 사고 3건 (2020–2024년) / 예시 교차로 · 1번 · 부상 사고 24건 (2023–2025년)',
        localTitle:'지난 7일 우리 동네 특보 2건',localBody:'12월 3일 · 대기질 경보 · 예시 카운티 / 12월 5일 · 대기질 경보 · 예시 카운티',
        familyTitle:'지난 7일 가족에게 온 특보 1건',familyBody:'12월 4일 · 대기질 경보 · 예시 카운티',
        mineTitle:'이번 주 담은 일 2개, 한 일 1개',mineBody:'이번 주 담은 일 2개, 한 일 1개예요',
        goalTitle:'모든 화재 경보기의 시험 버튼 눌러 보기',goalBody:'미국 소방청'
      }
    },
    en:{
      area:{M1:'Health',M2:'Accidents',M3:'Driving',M4:'Money',M5:'Home',M6:'Crime',M7:'Disaster',M8:'Mind',M9:'Legal'},
      crash:{fatal:'{n} fatal crashes 2020–2024',ksi:'{n} serious or fatal crashes 2023–2025',inj:'{n} injury crashes 2023–2025'},
      crashOne:{fatal:'{n} fatal crash 2020–2024',ksi:'{n} serious or fatal crash 2023–2025',inj:'{n} injury crash 2023–2025'},
      k:{index:'Index',risky:'Risky places',local:'Local alerts',family:'Family',mine:'My to-do',goal:'This week’s goal',fresh:'My records',drive:'Driving'},
      today:'today',
      start:'Recording has started. We compare from next week',
      same:'Index {v}, unchanged',
      up:'Index rose {n}',
      down:'Index fell {n}',
      range:'{d} {a} → {b} today',
      moved:'Biggest move: {area}',
      reasonAnswers:'You changed your answers',
      reasonVersion:'The calculation was updated',
      reasonLaw:'A month with different rules came into view',
      dateFmt:'{m} {d}',
      riskyTitle:'Near a crash hotspot {n} times this week',
      riskyTitleOne:'Near a crash hotspot {n} time this week',
      accidents:'{n} crashes',
      accidentsOne:'{n} crash',
      times:'{n} times',
      timesOne:'{n} time',
      offerTitle:'Keep a record of crash hotspots you pass?',
      offerBody:'Your location is handled only on this device; only the hotspot name and time are kept here. Recorded only while the app is open.',
      localTitle:'{n} local alerts in the last 7 days',
      localTitleOne:'{n} local alert in the last 7 days',
      familyTitle:'{n} family alerts in the last 7 days',
      familyTitleOne:'{n} family alert in the last 7 days',
      mineTitle:'Added {a}, done {b} this week',
      mineBody:'You added {a} and finished {b} this week',
      streak:'{n}-week streak',
      driveTitle:'{n} drives recorded this week',driveTitleOne:'1 drive recorded this week',
      driveBody:'{mi} miles. Hard brakes {b}, hard accelerations {a}, hard starts {s}, over 80 mph {m} min. Counted from speed by this site’s own rule, not an insurer’s.',
      driveNoneTitle:'No drives recorded this week',driveNoneBody:'Tap “Start a drive” before you set off. Time and speed are kept on this phone; your route is not stored. If your crash-hotspot record is on, the hotspots you pass are noted too.',
      driveWebTitle:'Driving records are made in the app',driveWebBody:'On the web, this site works only while it is open, so it cannot record a drive. The Stay With app records hard braking, hard acceleration, hard starts and speeding while your screen is off. The app is not in the app stores yet.',
      freshTitle:'Some of your records are getting old',
      freshLine:'Your {name} was confirmed {n} months ago',
      freshLineDays:'Your {name} was confirmed {n} days ago',
      freshName:{credit:'credit score',deposits:'bank balance',invest:'investments',derivCoin:'crypto & derivatives',annualIncome:'yearly income',coverage:'health coverage',carCover:'car insurance',accidents:'accident history',chronic2:'chronic conditions'},
      exampleNotice:'This is an example. Answer the questions to make it yours.',
      ex:{
        indexTitle:'Index rose 3.0',indexBody:'Nov 30 97.0 → 100.0 today · Biggest move: Money · You changed your answers',
        riskyTitle:'Near a crash hotspot 4 times this week',riskyBody:'Sample Rd & Main St · 3 times · 3 fatal crashes 2020–2024 / Sample Ave & 5th St · 1 time · 24 injury crashes 2023–2025',
        localTitle:'2 local alerts in the last 7 days',localBody:'Dec 3 · Air Quality Alert · Sample County, ST / Dec 5 · Air Quality Alert · Sample County, ST',
        familyTitle:'1 family alert in the last 7 days',familyBody:'Dec 4 · Air Quality Alert · Sample County, ST',
        mineTitle:'Added 2, done 1 this week',mineBody:'You added 2 and finished 1 this week',
        goalTitle:'Press the test button on every smoke alarm',goalBody:'U.S. Fire Administration'
      }
    }
  };
  var MONTHS_EN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  function fill(s,o){return String(s).replace(/\{(\w+)\}/g,function(_,k){return o[k]===undefined?'':o[k];});}
  function pl(w,key,n){return n===1&&w[key+'One']?w[key+'One']:w[key];}
  function W(ko){return ko?WORDS.ko:WORDS.en;}
  function one(x){return (Math.round(x*10)/10).toFixed(1);}
  function dayMs(d){var p=String(d).split('-');return Date.UTC(+p[0],+p[1]-1,+p[2]);}
  function daysBetween(a,b){return Math.round((dayMs(b)-dayMs(a))/DAY);}
  function fmtDay(d,ko){
    var p=String(d).split('-'),m=+p[1],dd=+p[2],w=W(ko);
    return fill(w.dateFmt,{m:ko?m:MONTHS_EN[m-1],d:dd});
  }
  function fmtAt(at,ko){var t=new Date(at);return fill(W(ko).dateFmt,{m:ko?t.getMonth()+1:MONTHS_EN[t.getMonth()],d:t.getDate()});}

  function sortKeys(x){
    if(Array.isArray(x))return x.map(sortKeys);
    if(x&&typeof x==='object'){var o={};Object.keys(x).sort().forEach(function(k){o[k]=sortKeys(x[k]);});return o;}
    return x;
  }
  function fingerprint(s1,s2){
    var s=JSON.stringify(sortKeys({s1:s1,s2:s2})),h=0x811c9dc5;
    for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}
    return ('00000000'+(h>>>0).toString(16)).slice(-8);
  }
  function dayEntry(r,fp,day){
    var e={d:day,v:Math.round(Number(r.idx)*10)/10,m:r.mi,st:r.stage||1,ver:String(r.version||''),fp:fp};
    if(r.law&&r.law.asOf)e.lm=r.law.asOf;   /* the month the rule changes were counted from; their amounts are not kept */
    return e;
  }
  function addDay(hist,entry){
    var out=(hist||[]).filter(function(x){return x.d!==entry.d;}).concat([entry]);
    out=out.filter(function(x){return daysBetween(x.d,entry.d)<=HIST_DAYS;});
    out.sort(function(a,b){return a.d<b.d?-1:a.d>b.d?1:0;});
    return out;
  }
  function baseline(hist){
    if(!hist||!hist.length)return null;
    var last=hist[hist.length-1],best=null;
    for(var i=0;i<hist.length-1;i++){
      var gap=daysBetween(hist[i].d,last.d);
      if(gap>=WEEK_DAYS&&gap<=BASE_MAX_DAYS&&(!best||hist[i].d>best.d))best=hist[i];
    }
    return best;
  }
  function movedArea(a,b){
    var best=null,max=0;
    Object.keys(WORDS.ko.area).forEach(function(k){
      var d=Math.abs(((b.m||{})[k]||0)-((a.m||{})[k]||0));
      if(d>max){max=d;best=k;}
    });
    return best;
  }
  function indexCard(hist,ko){
    var w=W(ko),last=hist&&hist.length?hist[hist.length-1]:null,base=baseline(hist);
    if(!last||!base)return {k:w.k.index,v:last?one(last.v):'',t:w.start,d:''};
    var diff=Math.round((last.v-base.v)*10)/10,parts=[];
    parts.push(fill(w.range,{d:fmtDay(base.d,ko),a:one(base.v),b:one(last.v)}));
    if(diff===0)return {k:w.k.index,v:one(last.v),t:fill(w.same,{v:one(last.v)}),d:parts[0]};
    var area=movedArea(base,last);
    if(area)parts.push(fill(w.moved,{area:w.area[area]}));
    if(base.fp!==last.fp)parts.push(w.reasonAnswers);
    else if(base.ver!==last.ver)parts.push(w.reasonVersion);
    else if(area==='M9'&&base.lm&&last.lm&&base.lm!==last.lm)parts.push(w.reasonLaw);
    return {k:w.k.index,v:one(last.v),t:fill(diff>0?w.up:w.down,{n:one(Math.abs(diff))}),d:parts.join(' · ')};
  }

  function near(lat,lon,points,radiusM){
    var best=null,bestD=Infinity,cosL=Math.cos(lat*Math.PI/180),rad=Math.PI/180;
    (points||[]).forEach(function(p){
      var x=(p[3]-lon)*rad*cosL*R_EARTH,y=(p[2]-lat)*rad*R_EARTH,d=Math.sqrt(x*x+y*y);
      var lim=typeof p[8]==='number'?p[8]:radiusM;
      if(d<=lim&&d<bestD){best=p;bestD=d;}
    });
    return best;
  }
  function addVisit(visits,point,at){
    var out=(visits||[]).filter(function(v){return at-v.at<=VISIT_DAYS*DAY;});
    var dup=out.some(function(v){return v.id===point[0]&&Math.abs(at-v.at)<HOUR;});
    return dup?out:out.concat([{id:point[0],n:point[1],at:at}]);
  }

  /* "3 fatal crashes 2020–2024": the point's crash count, worded by its kind */
  function crashLine(w,p){
    var n=p[4],kind=p[7],set=n===1?w.crashOne:w.crash;
    return set[kind]?fill(set[kind],{n:n}):fill(pl(w,'accidents',n),{n:n});
  }
  function riskyCard(visits,points,now,ko,w){
    var by={};
    (visits||[]).forEach(function(v){
      if(now-v.at>WEEK_DAYS*DAY||v.at>now)return;
      var g=by[v.id]||(by[v.id]={id:v.id,n:v.n,c:0,at:0});
      g.c++;if(v.at>g.at)g.at=v.at;
    });
    var all=Object.keys(by).map(function(k){return by[k];}).sort(function(a,b){return b.c-a.c||b.at-a.at;});
    if(!all.length)return null;
    var times=all.reduce(function(n,g){return n+g.c;},0);   /* every visit of the last 7 days, not only the places listed */
    var lines=all.slice(0,MAX_PLACES).map(function(g){
      var p=(points||[]).filter(function(x){return x[0]===g.id;})[0];
      return g.n+' · '+fill(pl(w,'times',g.c),{n:g.c})+(p?' · '+crashLine(w,p):'');   /* without the points file: name and visits only */
    });
    return {k:w.k.risky,v:String(times),t:fill(pl(w,'riskyTitle',times),{n:times}),d:lines.join(' / ')};
  }
  function alertCard(alerts,fam,now,ko,w){
    var items=(alerts||[]).filter(function(a){return !!a.fam===fam&&a.at<=now&&now-a.at<=WEEK_DAYS*DAY;}).sort(function(a,b){return b.at-a.at;});
    if(!items.length)return null;
    return {k:fam?w.k.family:w.k.local,v:String(items.length),t:fill(pl(w,fam?'familyTitle':'localTitle',items.length),{n:items.length}),
      d:items.map(function(a){return fmtAt(a.at,ko)+' · '+a.k+' · '+a.a;}).join(' / ')};
  }
  function mineCard(list,now,w){
    var a=0,b=0;
    (list||[]).forEach(function(x){
      if(x.added&&now-x.added<=WEEK_DAYS*DAY&&x.added<=now)a++;
      if(x.done&&x.doneAt&&now-x.doneAt<=WEEK_DAYS*DAY&&x.doneAt<=now)b++;
    });
    if(!a&&!b)return null;
    return {k:w.k.mine,v:String(b),t:fill(w.mineTitle,{a:a,b:b}),d:fill(w.mineBody,{a:a,b:b})};
  }
  /* this week's goal (from RORStreak.goal): the streak in the big number, the goal as the title, its source below.
     The repeatable actions on this site are English only (no ko text): the title falls back to English. */
  function goalCard(goal,ko,w){
    var r=goal&&goal.repeat;
    if(!r)return null;
    return {k:w.k.goal,v:fill(w.streak,{n:goal.count||0}),t:(ko&&r.ko)||r.en,d:r.org,goal:{id:r.id,done:!!goal.done}};
  }
  /* driving (from RORDrive): on the web a notice that drives are recorded by the app; in the app this week's counts */
  function driveCard(dr,w){
    if(!dr)return null;
    if(!dr.app)return {k:w.k.drive,t:w.driveWebTitle,d:w.driveWebBody,drive:true};
    var x=dr.week;
    if(!x||!x.drives)return {k:w.k.drive,t:w.driveNoneTitle,d:w.driveNoneBody,drive:true};
    return {k:w.k.drive,v:String(x.drives),t:x.drives===1?w.driveTitleOne:fill(w.driveTitle,{n:x.drives}),
      d:fill(w.driveBody,{mi:Math.round(x.km*KM_TO_MI),km:Math.round(x.km),b:x.hardBrake,a:x.hardAccel,s:x.hardStart,m:x.speedingMinutes}),drive:true};
  }
  /* values confirmed long ago (from RORAuto.staleItems): one line each. Under two months the age is said in days. */
  function freshCard(items,w){
    var lines=(items||[]).filter(function(x){return x&&w.freshName[x.field]&&x.days>0;}).map(function(x){
      return x.days<FRESH_DAYS_UNTIL?fill(w.freshLineDays,{name:w.freshName[x.field],n:x.days}):fill(w.freshLine,{name:w.freshName[x.field],n:Math.round(x.days/MONTH_DAYS)});
    });
    if(!lines.length)return null;
    return {k:w.k.fresh,v:String(lines.length),t:w.freshTitle,d:lines.join(' / '),fresh:true};
  }
  function examples(ko){
    var w=W(ko),x=w.ex,k=w.k;
    var cards=[
      {k:k.index,v:'100.0',t:x.indexTitle,d:w.exampleNotice+' · '+x.indexBody},
      {k:k.risky,v:'4',t:x.riskyTitle,d:x.riskyBody},
      {k:k.local,v:'2',t:x.localTitle,d:x.localBody},
      {k:k.family,v:'1',t:x.familyTitle,d:x.familyBody},
      {k:k.mine,v:'1',t:x.mineTitle,d:x.mineBody},
      {k:k.goal,v:fill(w.streak,{n:3}),t:x.goalTitle,d:x.goalBody}
    ];
    return cards.map(function(c){c.ex=true;return c;});
  }
  function buildCards(o){
    var ko=o.ko!==false,w=W(ko);
    if(!o.hasScore)return examples(ko);
    var now=o.now,cards=[];
    if(o.hist&&o.hist.length)cards.push(indexCard(o.hist,ko));
    if(!o.visitsOn)cards.push({k:w.k.risky,t:w.offerTitle,d:w.offerBody,offer:'visits'});
    else cards.push(riskyCard(o.visits,o.points,now,ko,w));
    cards.push(alertCard(o.alerts,false,now,ko,w));
    cards.push(alertCard(o.alerts,true,now,ko,w));
    cards.push(mineCard(o.list,now,w));
    cards.push(goalCard(o.goal,ko,w));
    cards.push(freshCard(o.fresh,w));
    cards.push(driveCard(o.drive,w));
    return cards.filter(Boolean).slice(0,MAX_CARDS);
  }

  /* the offer card shows only on a site that has a points file and only until it was closed */
  function filterOffer(cards,o){
    return (cards||[]).filter(function(c){return c.offer!=='visits'||(o.pointsOk&&!o.closed);});
  }

  var pure={filterOffer:filterOffer,fingerprint:fingerprint,dayEntry:dayEntry,addDay:addDay,baseline:baseline,indexCard:indexCard,near:near,addVisit:addVisit,buildCards:buildCards,goalCard:goalCard,WORDS:WORDS};

  /* ================= page part =================
     Runs only in the browser, after ror-onboard.js. Reads this device's own records; the one request it makes
     asks the server for the alerts it sent this device (POST /push/week, the push address only). */
  var PAGE={
    ko:{title:'이번 주 요약',freshGo:'새로 받는 곳 보기',example:'예시',did:'했어요',other:'다른 일로',undo:'아직이에요',filled:'이번 주 채웠어요',source:'출처: ',noChange:'이건 지수를 바꾸지 않아요.',on:'켜기',weekly:'매주 월요일 받기',weeklyOn:'월요일 아침에 보내 드려요',err:'서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',no:'괜찮아요',noPos:'위치를 확인하지 못했어요. 위치 권한을 허용했는지 확인해 주세요.',permOff:'위치 권한이 꺼져서 방문 기록을 멈췄어요',tile:'이번 주 요약 보기',tileBody:'지난 7일 내 기록으로 만든 요약이에요. 카드를 넘겨 봐요.'},
    en:{title:'Your week',freshGo:'Where to get a new copy',example:'Example',did:'Done',other:'Something else',undo:'Not yet',filled:'This week is done',source:'Source: ',noChange:'This doesn’t change your index.',on:'Turn on',weekly:'Get it every Monday',weeklyOn:'We will send it on Monday morning',err:'Could not reach the server. Try again in a moment.',no:'No thanks',noPos:'Could not get your location. Check that location is allowed.',permOff:'Location access was turned off, so visit logging stopped',tile:'See this week\u2019s summary',tileBody:'A summary made from your own records of the last 7 days.'}
  };
  function page(){
    var win=typeof window!=='undefined'?window:null;
    if(!win||!win.RORLabs||!win.RORLabs._||!win.RORLabs._.sealed)return pure;
    var I=win.RORLabs._,state=I.state,sealed=I.sealed,ls=I.ls,doc=win.document;
    var KO=/^ko/i.test(doc.documentElement.lang||'')||/[가-힣]/.test((doc.querySelector('.hero h1')||{}).textContent||'');
    var P=KO?PAGE.ko:PAGE.en;

    function pad(n){return (n<10?'0':'')+n;}
    function today(){var t=new Date();return t.getFullYear()+'-'+pad(t.getMonth()+1)+'-'+pad(t.getDate());}   /* the device's own date */
    /* a stage-2 result made from entries the visitor chose not to keep (s2Temp) is not written: the stage-1 one is */
    function result(){if(state.locked)return null;return (state.s2Temp?state.r1:(state.r2||state.r1))||null;}

    /* record: at most once per page load per day unless the value changed; never while locked */
    var lastKey='',pending=Promise.resolve(false);
    function record(){
      var r=result();
      if(!r||!(state.vault||state.plain))return pending;   /* answers held only in memory (nothing saved) leave no history */
      var entry=dayEntry(r,fingerprint(state.s1,state.s2Temp?null:state.s2),today()),key=JSON.stringify(entry);
      if(key===lastKey)return pending;
      lastKey=key;
      pending=Promise.resolve(sealed.update('hist',function(h){return addDay(h,entry);})).then(function(){return true;},function(){lastKey='';return false;});
      return pending;
    }

    var VISIT_KEY='ror-visits-on',OFFER_KEY='ror-visits-offer-closed';
    function pushRec(){var p=ls('ror-push');return p&&p.endpoint?p:null;}
    function permissionOff(){return !win.RORNative&&typeof win.Notification!=='undefined'&&win.Notification.permission!=='granted';}
    function fetchAlerts(){
      var p=pushRec();
      if(!p||permissionOff())return Promise.resolve([]);
      return I.api('/push/week',{endpoint:p.endpoint}).then(function(r){return r&&Array.isArray(r.items)?r.items:[];},function(){return [];});
    }

    function hasScore(){return !!result();}
    function visitsIsOn(){return !!(win.RORWeek&&typeof win.RORWeek.isVisitsOn==='function'&&win.RORWeek.isVisitsOn());}
    function top(){var r=result();return (r&&r.top)||[];}
    /* the goal is picked only for a visitor with a score; without one the summary shows examples only */
    function streakGoal(){var St=win.RORStreak;return hasScore()&&St&&typeof St.goal==='function'?St.goal(top()):null;}
    function fresh(){var A=win.RORAuto,F=win.RORFiles;return A&&F&&F.manifest?A.staleItems(A.lastConfirmed(F.manifest()||[]),Date.now()):[];}
    function cards(alerts){
      var pts=win.RORHotspotPoints;
      var cs=buildCards({hist:sealed.get('hist'),visits:sealed.get('visits'),visitsOn:visitsIsOn(),points:(pts&&pts.p)||null,alerts:alerts||[],list:state.list||[],
        goal:streakGoal(),fresh:fresh(),drive:win.RORDrive?{app:win.RORDrive.available(),week:win.RORDrive.week(Date.now())}:null,now:Date.now(),ko:KO,hasScore:hasScore()});
      return cs.some(function(c){return c.ex;})?cs:filterOffer(cs,{pointsOk:!!POINTS_URL,closed:ls(OFFER_KEY)===true});
    }

    /* what the story viewer shows: text only, escaped (alert words come from the server) */
    function view(c,i,n){
      return {k:I.esc(c.k||''),v:I.esc(c.v||''),t:I.esc(c.t||''),d:I.esc(c.d||''),card:c,last:i===n-1};
    }
    function button(label,fn,cls){var b=I.el('button',cls||'ob-b pri',I.esc(label));b.type='button';b.onclick=function(){b.disabled=true;fn(b);};return b;}
    /* the goal card is painted here, not by the story viewer: its source is a link and it changes when a button is pressed.
       It reads the goal again each time, so going back to the card shows what was last pressed. */
    function goalBody(bd){
      var G=streakGoal();
      if(!G)return null;
      var r=G.repeat;
      bd.innerHTML='<div class="ob-stv">'+I.esc(fill(W(KO).streak,{n:G.count}))+'</div><div class="ob-stt">'+I.esc((KO&&r.ko)||r.en)+'</div>';
      if(r.url){var src=I.el('div','ob-std ob-stsrc',I.esc(P.source)),a=I.el('a','',I.esc(r.org));
        a.href=r.url;a.target='_blank';a.rel='noopener';src.appendChild(a);bd.appendChild(src);}   /* no source: a done goal no longer offered */
      bd.appendChild(I.el('div','ob-std',I.esc(P.noChange)));
      if(G.filled)bd.appendChild(I.el('div','ob-std',I.esc(P.filled)));
      return G;
    }
    function goalButtons(row,G,again){
      var St=win.RORStreak;
      if(G.done){row.appendChild(button(P.undo,function(){St.markGoal(false);again();},'ob-b gh'));return;}
      row.appendChild(button(P.did,function(){St.markGoal(true);again();}));
      row.appendChild(button(P.other,function(){St.swapGoal(top());again();},'ob-b gh'));
    }
    function decorate(s,bd,next){
      var c=s.card,row=I.el('div','ob-ft'),hold=false;
      row.style.justifyContent='flex-start';
      if(c.ex){
        var mark=I.el('span','ex-mark',I.esc(P.example));
        mark.style.cssText='display:inline-block;border:1px solid currentColor;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700;margin-bottom:6px';
        bd.insertBefore(mark,bd.firstChild);
        return false;   /* examples carry no buttons */
      }
      if(c.goal&&win.RORStreak){var G=goalBody(bd);if(G){hold=true;goalButtons(row,G,function(){decorate(s,bd,next);});}}
      if(c.offer==='visits'&&win.RORWeek&&typeof win.RORWeek.visitsOn==='function'){hold=true;row.appendChild(button(P.on,function(b){Promise.resolve(win.RORWeek.visitsOn()).then(function(ok){if(ok)next();else b.disabled=false;},function(){b.disabled=false;I.toast(P.err);});}));
        row.appendChild(button(P.no,function(){ls(OFFER_KEY,true);next();},'ob-b gh'));}
      if(c.fresh&&win.RORFiles&&win.RORFiles.guide){hold=true;row.appendChild(button(P.freshGo,function(){win.RORFiles.guide();}));}
      var p=pushRec(),topics=(p&&p.topics)||{};
      if(s.last&&p&&!topics.week&&win.RORPlaces&&win.RORPlaces.setTopic){hold=true;row.appendChild(button(P.weekly,function(b){win.RORPlaces.setTopic('week',true).then(function(ok){if(ok){I.toast(P.weeklyOn);b.remove();}else{b.disabled=false;I.toast(P.err);}},function(){b.disabled=false;I.toast(P.err);});}));}
      if(row.children.length)bd.appendChild(row);
      return hold;
    }

    function openSummary(){
      if(state.locked&&win.RORLabs.openUnlock){win.RORLabs.openUnlock(openSummary);return Promise.resolve();}
      return record().then(function(){return Promise.all([fetchAlerts(),visitsFlag()?loadPoints().then(function(p){return drainDriveHits().then(function(){return p;},function(){return p;});}):null,win.RORFiles&&win.RORFiles.records?win.RORFiles.records().catch(function(){return null;}):null]);}).then(function(r){
        var al=r[0],cs=cards(al),vs=cs.map(function(c,i){return view(c,i,cs.length);});
        win.RORLabs.openStories(0,vs,{title:P.title,decorate:decorate});
      });
    }

    /* home tile: with a score, the first card's title and "see this week's summary" */
    function paintTile(){
      var tile=doc.querySelector('.t-story');
      if(!tile||!hasScore())return;
      var first=cards([])[0],h=tile.querySelector('h3'),foot=tile.querySelector('.foot');
      if(first&&h)h.textContent=first.t;
      var body=tile.querySelector('p');if(body)body.textContent=P.tileBody;
      if(foot)foot.textContent=P.tile;
    }

    /* ---- danger-place visits: only while the switch is on, the page is visible and the vault is open.
       Positions are read here and compared with the points file here; only {id, name, time} is kept, sealed on this device. */
    var geo=win.navigator&&win.navigator.geolocation,watchId=null,pointsP=null,lastHit={id:null,at:0};
    function visitsFlag(){return ls(VISIT_KEY)===true;}
    function canWatch(){return !!(geo&&POINTS_URL&&visitsFlag()&&doc.visibilityState==='visible'&&!state.locked);}
    function loadPoints(){
      if(win.RORHotspotPoints)return Promise.resolve(win.RORHotspotPoints);
      if(!POINTS_URL)return Promise.resolve(null);
      if(!pointsP)pointsP=new Promise(function(res){
        var s=doc.createElement('script');s.src=POINTS_URL;
        s.onload=function(){res(win.RORHotspotPoints||null);};
        s.onerror=function(){pointsP=null;res(null);};
        doc.head.appendChild(s);
      });
      return pointsP;
    }
    function onPosition(pos){
      var c=pos&&pos.coords,pts=win.RORHotspotPoints;
      if(!c||!(c.accuracy<=VISIT_MAX_ACCURACY)||!pts||!canWatch())return;
      var hit=near(c.latitude,c.longitude,pts.p,(pts.meta&&pts.meta.radius)||100),at=Date.now();
      if(!hit||(lastHit.id===hit[0]&&at-lastHit.at<HOUR))return;
      lastHit={id:hit[0],at:at};
      sealed.update('visits',function(v){return addVisit(v,hit,at);});
    }
    /* location permission taken away later: stop the log the same way the switch does, tell the switch and the visitor */
    function onWatchError(err){
      if(!err||err.code!==1)return;   /* PERMISSION_DENIED only; a timeout or a lost signal is not a decision */
      visitsOff();
      if(typeof win.CustomEvent==='function')doc.dispatchEvent(new win.CustomEvent('ror:visits'));
      I.toast(P.permOff);
    }
    function watchStop(){if(watchId!==null&&geo){geo.clearWatch(watchId);}watchId=null;}
    function watchStart(){
      if(watchId!==null||!canWatch())return Promise.resolve();
      return loadPoints().then(function(pts){
        if(!pts||watchId!==null||!canWatch())return;
        watchId=geo.watchPosition(onPosition,onWatchError,GEO_OPTS);
      });
    }
    function visitsOn(){
      if(!POINTS_URL||!geo)return Promise.resolve(false);
      return new Promise(function(res){
        geo.getCurrentPosition(function(){ls(VISIT_KEY,true);watchStart();syncDrive();res(true);},function(){I.toast(P.noPos);res(false);},{maximumAge:60000,timeout:20000});
      });
    }
    function visitsOff(){ls(VISIT_KEY,null);watchStop();syncDrive();}
    /* inside the app: while the switch is on, the app counts hotspots passed on a recorded drive with the same points and
       the same rule (ror-drive.js); what it counted is added to the same sealed list once the vault is open */
    function syncDrive(){
      var Dr=win.RORDrive;
      if(!Dr||!Dr.available||!Dr.available())return Promise.resolve();
      if(!visitsFlag()){if(Dr.clearHits)Dr.clearHits();return Promise.resolve(Dr.setHotspots([],0)).catch(function(){});}
      return loadPoints().then(function(pts){return pts?Dr.setHotspots(pts.p,(pts.meta&&pts.meta.radius)||100):null;}).catch(function(){});
    }
    function drainDriveHits(){
      var Dr=win.RORDrive,pts=win.RORHotspotPoints,hits=Dr&&Dr.takeHits?Dr.takeHits():[];
      if(!hits.length||!pts||state.locked)return Promise.resolve();
      var byId={};pts.p.forEach(function(p){byId[p[0]]=p;});
      return Promise.resolve(sealed.update('visits',function(v){return hits.reduce(function(acc,h){return byId[h.id]?addVisit(acc,byId[h.id],h.at):acc;},v);})).then(function(){Dr.clearHits();});
    }
    doc.addEventListener('visibilitychange',function(){if(doc.visibilityState==='visible')watchStart();else watchStop();});
    watchStart();
    syncDrive();

    pure.visitsOn=visitsOn;
    pure.visitsOff=visitsOff;
    pure.isVisitsOn=function(){return !!POINTS_URL&&visitsFlag();};
    pure.visitsAvailable=function(){return !!(POINTS_URL&&geo);};
    pure.watchStart=watchStart;
    pure.watchStop=watchStop;
    pure.open=openSummary;
    pure.record=record;
    record().then(paintTile);
    doc.addEventListener('ror:score',function(){record().then(paintTile);});
    /* #week at load (a push tap that opened the page) and later (a push tap while the page is already open: the
       service worker only changes the fragment, so no reload happens) both open the summary, then clear the hash */
    function weekFromHash(){
      if(!/(^|[#&])week($|&)/.test(win.location.hash||''))return;
      setTimeout(function(){openSummary();try{win.history.replaceState(null,'',win.location.pathname+win.location.search);}catch(e){}},0);
    }
    weekFromHash();
    if(win.addEventListener)win.addEventListener('hashchange',weekFromHash);
    return pure;
  }

  return page();
});
