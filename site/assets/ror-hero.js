/* ROR Labs — 첫 화면 위험 카드 터널 (CSS 3D). 사이트 기본 화면.
   카드 9장 = 계산 엔진의 위험 영역 M1~M9. 카메라는 수직 원통의 안쪽 벽 가까이에 서 있어서
   먼 벽(가운데)은 작게, 옆 벽은 크게 다가온다(Melius식 복도). 복도 끝에 내 지수 구슬.
   - 글자는 전부 HTML이라 늘 선명하다. Three.js 없음.
   - 지수·비중은 시작할 때 RORLabs._.cur()로, 이후에는 document의 'ror:score' 이벤트로 받는다.
   - 움직임 줄이기면 자동 회전하지 않는다. 화면 밖이거나 탭이 숨겨지면 멈춘다.
   순수 계산 함수(heroFit·cardAngle·cardOpacity)는 node에서도 쓰도록 module.exports로 내보낸다. */
(function(root){
  'use strict';

  var STEP=20;   /* degrees between neighbouring cards; 9 cards span 180° */

  /* sizes for a viewport: radius R, camera offset D, perspective pp, card width/height, vanishing-point height */
  function heroFit(width,height){
    /* size from the width, but never wider than 1.8x the height (16:9 monitors keep their full size): a phone held sideways is wide and very short */
    var w=Math.min(width,1920,height*1.8),mob=width<720,R=Math.round(w*(mob?1.3:1.05));
    var cw=Math.round(R*STEP*Math.PI/180*0.97);
    return {mob:mob,R:R,D:Math.round(R*0.06),pp:Math.round(R*0.22),cw:cw,ch:cw*2,vy:height<500?'56%':mob?'43%':'50%'};
  }
  /* card i of n, spun by `spin` degrees, folded into [-n*step/2, n*step/2) */
  function cardAngle(i,n,step,spin){
    var span=n*step,th=((i-(n-1)/2)*step+spin)%span;
    if(th>=span/2)th-=span;
    if(th<-span/2)th+=span;
    return th;
  }
  /* fully visible up to 78°, fades out by 84° (cards beside the camera) */
  function cardOpacity(theta){return Math.max(0,Math.min(1,(84-Math.abs(theta))/6));}
  /* how far above and below the vanishing point the cards reach, counting only cards that come within halfW
     of the middle (where the sign-up box and the text sit). Perspective scale at angle a is pp/(pp+D+R·cos a);
     a card's inner edge decides whether it is in the middle, its near edge how tall it looks. A card that only
     reaches the outer tenth of that width is left out: its far corner may tuck behind the box's corner. */
  function stageHalf(G,halfW){
    var half=0,edge=STEP*0.97/2,rad=Math.PI/180,reach=halfW*0.9;
    function scale(a){return G.pp/(G.pp+G.D+G.R*Math.cos(a*rad));}
    for(var th=0;th<=84;th+=2){
      var a=Math.max(0,th-edge),b=Math.min(90,th+edge);
      if(G.R*Math.sin(a*rad)*scale(a)>reach)break;
      half=Math.max(half,G.ch/2*scale(b));
    }
    return Math.ceil(half);
  }

  /* the ring is smaller on a phone, so the same degrees per second barely move the cards there (2-5 px/s against
     5-23 on a PC). Speed and drag are set per radius so the cards cover about the same ground as on a 1400 px ring. */
  var BASE_R=1400;
  function spinSpeed(R){return 2.4*Math.max(1,Math.min(3,BASE_R/R));}   /* degrees per second, automatic turn */
  function dragRate(R){return 120/R;}                                     /* degrees per pixel the finger or mouse moves */

  var api={heroFit:heroFit,cardAngle:cardAngle,cardOpacity:cardOpacity,stageHalf:stageHalf,spinSpeed:spinSpeed,dragRate:dragRate};
  if(typeof module==='object'&&module.exports){module.exports=api;}
  if(typeof document==='undefined')return;
  root.RORHero=api;
  var html=document.documentElement;

  /* ------------------------------------------------ nav: notch on the hero, frosted bar after it */
  function navState(){
    var hero=document.querySelector('.hero');
    if(!hero||!('IntersectionObserver' in root)){html.classList.add('nav-solid');return;}
    new IntersectionObserver(function(es){html.classList.toggle('nav-solid',!es[0].isIntersecting);},{rootMargin:'-64px 0px 0px 0px'}).observe(hero);
    /* phones: the page has moved, so the nav needs its bar even over the hero (CSS applies it only on narrow screens) */
    function up(){html.classList.toggle('nav-up',root.scrollY>4);}
    root.addEventListener('scroll',up,{passive:true});up();
  }
  navState();

  /* ------------------------------------------------ chapter bar: the section crossing 45% of the screen is current */
  function chapters(){
    var IDS=['today','feed','share','future','privacy'];
    var links=[].slice.call(document.querySelectorAll('.chap a'));
    if(!links.length||!('IntersectionObserver' in root))return;
    function mark(cur){links.forEach(function(a,i){var on=i===cur;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');});}
    var io=new IntersectionObserver(function(es){
      es.forEach(function(e){if(e.isIntersecting)mark(+e.target.getAttribute('data-chap'));});
    },{rootMargin:'-45% 0px -55% 0px'});
    IDS.forEach(function(id,i){
      [document.querySelector('.chap-intro[data-for="'+id+'"]'),document.getElementById(id)].forEach(function(el){
        if(el){el.setAttribute('data-chap',i);io.observe(el);}
      });
    });
    var hero=document.querySelector('.hero');   /* back on the first screen: nothing is current */
    if(hero){hero.setAttribute('data-chap',-1);io.observe(hero);}
    var foot=document.querySelector('footer');   /* at the very bottom the last section may never reach the 45% line */
    if(foot)new IntersectionObserver(function(es){if(es[0].isIntersecting)mark(IDS.length-1);},{threshold:.5}).observe(foot);
  }
  chapters();

  /* ------------------------------------------------ tunnel */
  var KO=/^ko/i.test(html.lang||'');
  var KEYS=['M1','M2','M3','M4','M5','M6','M7','M8','M9'];
  var NAMES=KO?{M1:'건강',M2:'사고',M3:'교통',M4:'돈',M5:'집',M6:'범죄·보안',M7:'재해·환경',M8:'마음·관계',M9:'법·제도'}
              :{M1:'Health',M2:'Accidents',M3:'Driving',M4:'Money',M5:'Home',M6:'Crime',M7:'Disaster',M8:'Mind',M9:'Legal'};
  var ICON={M1:'heartbeat',M2:'first-aid-kit',M3:'car',M4:'wallet',M5:'house-line',M6:'shield-check',M7:'cloud-lightning',M8:'chats-circle',M9:'scales'};
  /* two stops of the brand wave per card, so the nine cards read as one family */
  var ART={M1:['#DFF4FE','#7FD3FB'],M2:['#E3EEFF','#7FB5FD'],M3:['#E6E8FF','#8F8DFD'],M4:['#ECE6FF','#A68BFF'],M5:['#F4ECFF','#D8C4FE'],
           M6:['#E1F6FE','#5CC8FB'],M7:['#E8ECFF','#9BB7FF'],M8:['#EEE8FF','#B59BFF'],M9:['#F6F0FF','#EED5FE']};
  var T=KO?{loss:'1년 예상 손해 ',more:' · 자세히 보기',sample:'샘플',inc:function(p){return '연소득의 '+p+'% 손실위험';},idx:function(v){return '지수 '+v;},idxL:'지수',share:function(p){return '비중 '+p+'%';},rank:function(n){return '안전 순위 '+n.toLocaleString('ko-KR')+'위 / 1만 명';}}
          :{loss:'Expected yearly loss ',more:' · see details',sample:'sample',inc:function(p){return p+'% of yearly income at risk';},idx:function(v){return 'Index '+v;},idxL:'Index',share:function(p){return p+'% of total';},rank:function(n){return 'Safety rank '+n.toLocaleString('en-US')+' of 10,000';}};

  var box=document.getElementById('hero-tunnel');
  if(!box)return;
  var ring=box.querySelector('.ring'),numEl=box.querySelector('.score .num'),smpEl=box.querySelector('.score .smp'),incEl=box.querySelector('.score .inc'),rankEl=box.querySelector('.score .rank');
  var still=/[?&]still=1\b/.test(location.search);
  try{still=still||matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){}

  function curr(n){var I=root.RORLabs&&root.RORLabs._;return I&&I.T&&I.T.curr?I.T.curr(n):Math.round(n).toLocaleString();}
  var cards=KEYS.map(function(k){
    var b=document.createElement('button');b.type='button';b.className='hcard';b.setAttribute('data-k',k);
    b.innerHTML='<span class="art" style="background:radial-gradient(120% 70% at 100% 0%,'+ART[k][1]+' 0%,transparent 55%),radial-gradient(90% 60% at 0% 100%,'+ART[k][0]+' 0%,transparent 70%)"></span>'+
      '<i class="ph ph-'+ICON[k]+' ic" aria-hidden="true"></i><span><span class="pct"></span><span class="hidx"></span><span class="name"></span><span class="won"></span></span>'+
      '<span class="go" aria-hidden="true"><i class="ph ph-arrow-up-right"></i></span>';
    b.querySelector('.name').textContent=NAMES[k];
    ring.appendChild(b);
    return {k:k,el:b,pct:b.querySelector('.pct'),hidx:b.querySelector('.hidx'),won:b.querySelector('.won')};
  });

  /* index, shares and yearly loss: r = {idx, el, shares:{M1..M9}, stage} (stage 0 = sample); the orb also shows the share of yearly income and the safety rank */
  function set(r){
    if(!r)return;
    if(r.idx!=null){
      numEl.textContent=String(Math.round(r.idx));
      /* share of yearly income and safety rank come from ror-onboard.js, which holds the rank table */
      var I=root.RORLabs&&root.RORLabs._;
      if(I&&I.rankOf){if(incEl)incEl.textContent=T.inc(I.incPct(r));if(rankEl)rankEl.textContent=T.rank(I.rankOf(r.idx));}
    }
    if(smpEl){smpEl.textContent=r.stage?'':T.sample;smpEl.hidden=!!r.stage;}
    var sh=r.shares||{},mi=r.mi||{};
    cards.forEach(function(c){
      var s=+sh[c.k]||0,p=Math.round(s*100);
      var v=mi[c.k]!=null?(Math.round(+mi[c.k]*10)/10).toFixed(1):'';
      /* big number = this area's index, small pill = its share of the yearly loss */
      c.pct.textContent='';
      if(v){var lab=document.createElement('span');lab.className='plab';lab.textContent=T.idxL;c.pct.appendChild(lab);c.pct.appendChild(document.createTextNode(v));}
      else c.pct.textContent=p+'%';
      c.hidx.textContent=v?T.share(p):'';c.hidx.hidden=!v;
      c.won.textContent=r.el?T.loss+curr(r.el*s):'';
      c.el.setAttribute('aria-label',NAMES[c.k]+' '+(v?T.idx(v)+' · '+T.share(p):p+'%')+T.more);
    });
  }
  root.RORHero.set=set;
  /* ror-onboard.js loads first and may already have fired 'ror:score', so read the current result directly */
  try{set(root.RORLabs&&root.RORLabs._&&root.RORLabs._.cur());}catch(e){}
  document.addEventListener('ror:score',function(e){set(e.detail);});

  /* geometry */
  var G=heroFit(innerWidth,innerHeight);
  /* the cards and the orb get their own band between the heading and the text below (sign-up, lead, buttons);
     the hero grows when that band would be too short, so nothing covers the cards */
  var heroEl=box.closest('.hero'),headEl=heroEl&&heroEl.querySelector('.hero-head'),footEl=heroEl&&heroEl.querySelector('.hero-foot');
  var orbEl=box.querySelector('.orb');
  var GAP=12;
  function band(){
    if(!heroEl||!headEl||!footEl)return;
    var top=[].filter.call(footEl.children,function(e){return e.offsetHeight>0;})[0];
    var halfW=top?top.getBoundingClientRect().width/2:280;
    var half=Math.max(stageHalf(G,halfW),(orbEl?orbEl.offsetHeight/2:0))+GAP;
    var headB=headEl.offsetTop+headEl.offsetHeight,footH=footEl.offsetHeight;
    heroEl.style.setProperty('--hero-need',Math.ceil(headB+2*half+footH)+'px');
    var footT=heroEl.clientHeight-footH;
    box.style.setProperty('--vy',Math.round((headB+footT)/2)+'px');
  }
  function fit(){
    G=heroFit(innerWidth,innerHeight);
    var s=box.style;s.setProperty('--cw',G.cw+'px');s.setProperty('--ch',G.ch+'px');s.setProperty('--pp',G.pp+'px');s.setProperty('--vy',G.vy);
    band();
    draw();
  }
  /* the sign-up box appears, shrinks or goes away after the page loads */
  if('ResizeObserver' in root&&headEl&&footEl){var ro=new ResizeObserver(function(){band();});ro.observe(headEl);ro.observe(footEl);}
  /* spin in degrees; hover slows the automatic turn (mouse only); fling = extra degrees per second left by a swipe, fading out */
  var spin=0,hover=false,fling=0,dir=1,last=0,running=false,raf=0,drag=null,moved=false,kbd=false;
  function draw(){
    cards.forEach(function(c,i){
      var th=cardAngle(i,cards.length,STEP,spin),o=cardOpacity(th);
      c.el.style.transform='translateZ('+(-G.D)+'px) rotateY('+th+'deg) translateZ('+(-G.R)+'px)';
      /* opacity only: every card stays in the tab order, and focusing one swings it into view */
      c.el.style.opacity=o;c.el.style.pointerEvents=o>.5?'auto':'none';
    });
  }
  /* time-based, so a 120 Hz phone does not turn twice as fast as a 60 Hz screen */
  function loop(t){
    raf=0;if(!running){last=0;return;}
    var dt=last?Math.min(0.05,(t-last)/1000):0;last=t;
    if(!drag&&!kbd){
      spin+=(dir*spinSpeed(G.R)*(hover?0.25:1)+fling)*dt;
      fling*=Math.exp(-2.5*dt);if(Math.abs(fling)<0.1)fling=0;
    }
    draw();raf=requestAnimationFrame(loop);
  }
  var onScreen=true;
  function run(){
    running=!still&&onScreen&&!document.hidden;
    if(running&&!raf)raf=requestAnimationFrame(loop);
  }
  if('IntersectionObserver' in root)new IntersectionObserver(function(es){onScreen=es[0].isIntersecting;run();}).observe(box);
  document.addEventListener('visibilitychange',run);
  addEventListener('resize',fit);addEventListener('orientationchange',fit);

  /* hover slows the turn for a mouse only: a phone fires mouse events on a tap and never the matching leave */
  box.addEventListener('pointerenter',function(e){if(e.pointerType==='mouse')hover=true;});
  box.addEventListener('pointerleave',function(e){if(e.pointerType==='mouse')hover=false;});
  /* dragging: the cards follow the finger (finger right, cards right = smaller angle), and a swipe keeps them going */
  box.addEventListener('pointerdown',function(e){drag={x:e.clientX,s:spin,lx:e.clientX,lt:e.timeStamp,v:0};moved=false;fling=0;});
  addEventListener('pointermove',function(e){
    if(!drag)return;var dx=e.clientX-drag.x,k=dragRate(G.R);
    if(Math.abs(dx)>5){moved=true;box.classList.add('drag');}
    if(!moved)return;
    spin=drag.s-dx*k;
    var dt=(e.timeStamp-drag.lt)/1000;
    if(dt>0){drag.v=drag.v*0.5-(e.clientX-drag.lx)*k/dt*0.5;drag.lx=e.clientX;drag.lt=e.timeStamp;}
    if(!running)draw();
  });
  /* a vertical swipe scrolls the page and the browser sends pointercancel instead of pointerup */
  var FLING_MAX=180;   /* degrees per second */
  function endDrag(e){
    if(drag&&moved&&running&&e.type==='pointerup'&&e.timeStamp-drag.lt<100){
      fling=Math.max(-FLING_MAX,Math.min(FLING_MAX,drag.v));
      if(Math.abs(fling)>10)dir=fling<0?-1:1;   /* afterwards keep turning the way it was pushed */
    }
    drag=null;box.classList.remove('drag');
  }
  addEventListener('pointerup',endDrag);addEventListener('pointercancel',endDrag);
  cards.forEach(function(c,i){
    c.el.addEventListener('click',function(e){
      if(moved){e.preventDefault();moved=false;return;}   /* a drag is not a click */
      if(root.RORLabs&&root.RORLabs.openRisk)root.RORLabs.openRisk(c.k);
    });
    /* keyboard only: swing the focused card onto the near left wall (+62°), where it is large; the centre sits behind the orb.
       A mouse click also focuses the button, but swinging then would move the card out from under the pointer before mouseup. */
    c.el.addEventListener('focus',function(){
      var kb=false;try{kb=c.el.matches(':focus-visible');}catch(e){}
      kbd=kb;if(!kb)return;
      spin=62-(i-(cards.length-1)/2)*STEP;draw();
    });
  });
  box.addEventListener('focusout',function(){kbd=false;});
  fit();run();
})(typeof self!=='undefined'?self:this);
