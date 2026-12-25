/* ROR Labs — device core (source). The site serves an obfuscated build of this file (tools/build-public.js),
   with api/us/law-calc.js and api/engine.js inlined at the @ENGINE@ mark.
   One closure holds everything that touches the calibration:
     · the model loader: GET /api/model (nothing personal is sent) → AES-GCM decrypt in memory;
     · the engine, built from the model through a private get() — no tables on window;
     · a small facade for the page scripts: stage results with internal coefficients removed, agency-name sources,
       a few reference figures. The engine's tables and per-step functions are not exposed.
   The facade is offered as window.ROREngine while the page scripts load (data-load="a|b|c", in order) and withdrawn
   when they have it (window.ROREngine and RORLabs.engine are deleted).
   Offline: the last answer (still encrypted) is kept in localStorage for 30 days. No answer at all: the scripts still
   load and the engine falls back to its built-in starting points. */
(function(){
  'use strict';
  var me=document.currentScript,list=((me&&me.getAttribute('data-load'))||'').split('|').filter(Boolean);
  var API=(window.ROR_API_BASE||'')+'/api/model',SALT='ror·model·v1',KEY='ror-m',DAY=864e5;

  /* the law calculation leaves its maker on this self, the engine its own: nothing reaches window */
  var parts=(function(){var self={__rorCore:1};
/*@ENGINE@*/
  ;return {engine:self.__rorFactory,law:self.__rorParts};})();

  /* ---------------- model */
  function bytes(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;}
  function open(p){
    var raw=bytes(p.d),sub=window.crypto&&crypto.subtle;
    if(!sub)return Promise.reject(new Error('crypto'));
    return sub.digest('SHA-256',new TextEncoder().encode(SALT+p.t))
      .then(function(h){return sub.importKey('raw',h,'AES-GCM',false,['decrypt']);})
      .then(function(k){return sub.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},k,raw.slice(12));})
      .then(function(b){return JSON.parse(new TextDecoder().decode(b));});
  }
  function fetchModel(){
    var ac=window.AbortController?new AbortController():null,tm=setTimeout(function(){if(ac)ac.abort();},6000);
    /* the English site scores on the U.S. table alone and asks for just that one; the Korean site needs every table */
    var korean=/^ko/i.test(document.documentElement.lang||'');
    return fetch(API+(korean?'':'?set=us'),{credentials:'omit',cache:'no-store',signal:ac?ac.signal:undefined})
      .then(function(r){clearTimeout(tm);if(!r.ok)throw new Error('http '+r.status);return r.json();});
  }
  function cached(){try{var c=JSON.parse(localStorage.getItem(KEY)||'null');return c&&c.t&&c.d&&Date.now()-(c.at||0)<30*DAY?c:null;}catch(e){return null;}}
  function keep(p){try{localStorage.setItem(KEY,JSON.stringify({v:p.v,t:p.t,d:p.d,at:Date.now()}));}catch(e){}}

  /* ---------------- facade */
  /* what each step may show: 1 = the user's own answer as given, [..] = these fields only (no coefficients) */
  var SHOW={age:1,sex:1,occ:1,house:1,health:1,housing:1,healthIns:1,carIns:1,empIns:1,owned:1,
    medAge:['from'],suicide:['from','sex'],district:['sido','sgg','level'],regionType:['cat'],hazard:['sido','sgg','level'],disaster:['sido'],
    court:['sido','part'],fraud:['band','agency'],roadAge:['from','to'],usFraudAge:['from','to'],usRoadAge:['from','to'],usOccJobs:['occ'],usOccInj:['occ','work'],usMedAge:['from','to','sex'],usAlone:['alone'],usOccRoad:['occ','work'],usOccMind:['occ'],usHouseJobs:['spouse'],usSelfHealth:['level'],usAccAge:['from','to','sex'],usFraudSex:['sex'],medCost:['level','sgg'],occInj:['occ','work'],hours:['band'],
    usFines:['st'],law:[],law2:[],   /* the errors are the engine's own; the amounts are in r.law */
    usHazard:['name','st','level'],usJobs:['name','st','level','u'],usHealth:['name','st','level'],usMind:['name','st','level'],usAir:['name','st','level','am','ab'],usAirPm:['name','st','level','pm','dpm'],usCrime:['name','st','level'],
    income:['income','p','st'],assets:['months','risky'],tenure:['i','p'],invest:['loss','us'],macro:['loss'],macro2:['loss'],
    assets2:['months'],invest2:['loss','us'],credit:['score'],dsr:['dsr'],debt:['ratio'],jobType:['jt'],jobYears:['years'],visits:['n'],chronic:['c'],
    pension:['monthly'],driving:['score'],accidents:['n'],steps:['n'],screen:['h'],
    usChronic:['c','year'],usCoverage:['kind','year'],usWorkClass:['wc','year'],usUI:['covered','year'],usTenure:['years','year','approx'],usPriorCrash:['n','year'],usCarIns:['insured','year','approx'],usCredit:['score','year','approx','assumed'],
    snsUse:['change','own','over'],snsNight:['change','own','over'],snsHarsh:['change','own'],snsBurden:['change','own'],snsCare:['change','own'],snsWidth:['change','own']};   /* own: from the person's own record, not a public statistic */
  var KEEP=['cal','stage','m','mi','idx','idxLo','idxHi','grade','band','el','elLo','elHi','elMonths','A','T','top','best','shares','version','months','risky','region','stage1Idx','m1','dsr','filled','fields','shared','law','macro'];   /* shared = the result without SNS steps: what leaves the device (api/engine.js serverPayload) */
  function step(s){
    var a=SHOW[s.f],x=s.x,o;
    if(a===1)o=x;
    else if(a&&x&&typeof x==='object'){o={};a.forEach(function(k){if(x[k]!=null)o[k]=x[k];});}
    return o===undefined?{f:s.f,v:s.v}:{f:s.f,v:s.v,x:o};
  }
  function trace(t){if(!t)return t;var o={};for(var k in t)o[k]=t[k].map(step);return o;}
  /* the law result, by name too: a field added to it in the engine stays there until it is named here */
  var LAW_OUT=['asOf','sum','used','over','single'],LAW_ITEM=['id','usd','day','change'];
  function only(x,keys){var o={};keys.forEach(function(k){if(x[k]!==undefined)o[k]=x[k];});return o;}
  function lawOut(l){var o=only(l,LAW_OUT);o.items=(l.items||[]).map(function(i){return only(i,LAW_ITEM);});o.missing=(l.missing||[]).slice();return o;}
  function clean(r){
    if(!r)return r;var o={};KEEP.forEach(function(k){if(k in r)o[k]=r[k];});
    if(o.law)o.law=lawOut(o.law);
    o.trace=trace(r.trace);if(r.trace2)o.trace2=trace(r.trace2);return o;
  }
  function facade(M){
    var calc=parts.law.RORUSLawCalc(),get=function(g){return g==='RORUSLawCalc'?calc:(M&&M[g])||null;},F=parts.engine(get);
    /* the month the rule changes are counted from, by this device's calendar. The answers the page saves never carry one */
    function month(){var d=new Date(),m=d.getMonth()+1;return d.getFullYear()+(m<10?'-0':'-')+m;}
    function dated(s){if(!s||s.asOf)return s;var o={},k;for(k in s)o[k]=s[k];o.asOf=month();return o;}
    /* the names and notes of the rules for the screen. null: a saved model without them */
    function lawInfo(){
      var L=get('RORUSLaw');if(!L)return null;var items={};
      L.items.forEach(function(i){items[i.id]=only(i,['name','law','note']);});
      function list(l,keys){return (l||[]).map(function(x){return only(x,keys);});}
      return {read:L.read,items:items,gaps:L.gaps||{},soon:list(L.soon,['name','state','when']),maybe:list(L.maybe,['name','who'])};
    }
    /* the dollar and loan rate table: not in a model saved before it */
    function hasMacro(){var c=get('RORUSCalib');return !!(c&&c.meta&&c.meta.macro);}
    function sources(k,t1,t2,country){
      var US=F.baseline(country)==='US',usc=get('RORUSCalib');
      var out=[],cal=get('RORCalib'),R=get('RORRegion'),Fd=get('RORFraud'),Rd=get('RORRoad'),H=get('RORHealth'),Wk=get('RORWork'),Fi=get('RORFire');
      var used=function(f){return (t1||[]).some(function(s){return s.f===f;});},used2=function(f){return used(f)||(t2||[]).some(function(s){return s.f===f;});};
      var push=function(t){if(t)out.push(String(t));};
      if(US&&usc&&usc.L&&usc.L[k])String(usc.L[k].agency||'').split(' · ').forEach(push);
      else if(cal&&cal.L&&cal.L[k])push(cal.L[k].source);
      if(R&&used('district')){var rs=R.meta.sources||[];push(rs[0]);if(k==='M3')push(rs[1]);if(k==='M7')push(rs[2]);}
      if(Fd&&(used('fraud')||(k==='M6'&&!US)))(Fd.meta.sources||[]).forEach(push);
      if(Rd&&k==='M3'&&(!US||used('roadAge')))push(Rd.meta.source);
      if(H&&((k==='M1'&&!US)||used('medCost')))(H.meta.sources||[]).forEach(push);
      if(cal&&(used('suicide')||used('tenure')))push('국가데이터처');
      if(Fi&&used('hazard'))push(Fi.meta.source);
      if(cal&&used('court'))push('법원행정처');
      var usInv=(t1||[]).concat(t2||[]).some(function(s){return s&&(s.f==='invest'||s.f==='invest2')&&s.x&&s.x.us;});
      if(usInv){push('NYU Stern School of Business');push('Coinbase');}
      else if(cal&&cal.invest&&(used2('invest')||used2('invest2')))(cal.invest.sources||[]).forEach(push);
      if(Wk&&(used('occInj')||(k==='M2'&&!US)))(Wk.meta.sources||[]).forEach(push);
      if(Wk&&used('hours'))push(Wk.meta.hoursSource);
      if(used('usHazard'))push('FEMA National Risk Index');
      if(used('usJobs'))push('U.S. Bureau of Labor Statistics');
      if(used('usHealth')||used('usMind'))push('CDC PLACES');
      if(used('usAir'))push('U.S. EPA AirData');
      if(used('usAirPm')){push('U.S. EPA AirData');push('U.S. EPA Toxics Release Inventory');push('World Health Organization');}
      if(used('usCrime'))push('Federal Bureau of Investigation');
      if(used('usFines'))push('U.S. Census Bureau');
      if(used('usFraudAge')){push('Federal Trade Commission');push('U.S. Census Bureau');}
      if(used('usRoadAge'))push('National Highway Traffic Safety Administration');
      if(used('usOccJobs')||used('usOccInj')||used('usOccRoad')||used('usHouseJobs'))push('U.S. Bureau of Labor Statistics');
      if(used('usMedAge'))push('Centers for Medicare & Medicaid Services');
      if(used('usAlone'))push('National Center for Health Statistics');
      if(used('usAccAge'))push('Centers for Disease Control and Prevention');
      if((t1||[]).some(function(s){return s.f==='usOccMind'&&s.x&&s.x.occ<8;})||(t1||[]).some(function(s){return s.f==='usOccMind'&&s.x&&s.x.occ===10;}))push('National Institute for Occupational Safety and Health');
      if((t1||[]).some(function(s){return s.f==='usOccMind'&&s.x&&(s.x.occ===8||s.x.occ>=11);}))push('Centers for Disease Control and Prevention');
      if(used('usFraudSex'))push('Bureau of Justice Statistics');
      if(used('usSelfHealth')||used2('usChronic')||used2('usCoverage'))push('Agency for Healthcare Research and Quality');
      if(used2('usWorkClass'))push('U.S. Bureau of Labor Statistics');
      if(used2('usUI'))push('U.S. Department of Labor');
      if(used2('usTenure'))push('National Bureau of Economic Research');
      if(used2('usPriorCrash'))push('California Department of Motor Vehicles');
      if(used2('usCarIns')){push('National Highway Traffic Safety Administration');push('Insurance Research Council');}
      if(used2('usCredit'))push('Board of Governors of the Federal Reserve System');
      if(US&&k==='M4'&&hasMacro()){push('Board of Governors of the Federal Reserve System');push('Federal Reserve Bank of Boston');push('U.S. Bureau of Labor Statistics');}
      if((t1||[]).concat(t2||[]).some(function(s){return s&&s.f==='income'&&s.x&&s.x.p;}))push('U.S. Bureau of Economic Analysis');
      return out;
    }
    /* reference figures for the information panels: national totals only, no table rows */
    function facts(name,arg){
      if(name==='road'){var Rd=get('RORRoad');if(!Rd)return null;var m=Rd.meta;
        return {totalWon:m.totalWon,totalPerCap:m.totalPerCap,natPerCap:m.natPerCap,perCasualty:m.perCasualty,year:m.year};}
      if(name==='work'){var Wk=get('RORWork');if(!Wk)return null;var o=Wk.occ[+arg||0];if(!o||!o.work)return null;var w=Wk.meta;
        return {ind:o.ind,pay:o.pay?{perHead:o.pay.perHead,cats:o.pay.cats}:null,year:w.year,payYear:w.payYear,allInjured:w.allInjured,allRate:w.allRate};}
      return null;
    }
    return Object.freeze({
      VERSION:F.VERSION,BASE:F.BASE,W:F.W,KR_REGIONS:F.KR_REGIONS,regionList:F.regionList,regionCat:F.regionCat,
      burden:F.burden,shares:F.shares,weights:F.weights,baseline:F.baseline,serverPayload:F.serverPayload,ageBand:F.ageBand,bucket:F.bucket,T:F.T,gradeOf:F.gradeOf,
      stage1:function(s){return clean(F.stage1(dated(s)));},
      stage2:function(a,b){return clean(F.stage2(dated(a),b));},   /* a = the first answers: stage 1 is worked out again with the same month */
      month:month,lawInfo:lawInfo,
      districtLevel:function(sido,sgg){var d=F.districtEffect(sido,sgg);return d?d.level:'type';},
      worksAt:function(occ){var w=F.workEffect(occ);return !!(w&&w.work);},
      regionYears:function(){var R=get('RORRegion');return R&&R.meta?R.meta.years:null;},
      s2Tables:F.s2Tables().concat(get('RORUSLaw')?['law']:[]).concat(hasMacro()?['macro']:[]),
      sources:sources,facts:facts
    });
  }

  /* ---------------- start the page scripts with the facade, then withdraw it */
  function start(E){
    window.ROREngine=E;
    var last=null;
    list.forEach(function(src){var s=document.createElement('script');s.src=src;s.async=false;document.head.appendChild(s);last=s;});
    var done=function(){try{delete window.ROREngine;}catch(e){window.ROREngine=undefined;}if(window.RORLabs&&'engine' in window.RORLabs){try{delete window.RORLabs.engine;}catch(e){}}};
    if(last){last.addEventListener('load',function(){setTimeout(done,0);});last.addEventListener('error',done);}else done();
  }
  var started=false;
  function go(M){if(started)return;started=true;start(facade(M));}
  fetchModel().then(function(p){keep(p);return open(p);}).then(go,function(){
    var c=cached();
    if(c)open(c).then(go,function(){go(null);});else go(null);
  });
})();