/* ROR Labs — 이 건물 확인 (building check).
   주소·건물명 검색 또는 지금 위치 → /api/building/search (도로명주소) → /api/building/info (건축물대장 표제부).
   The server gets an address, never coordinates, and stores nothing. The card shows the building register facts
   (용도·구조·층수·사용승인·내진설계) and the 소방청 casualties-per-fire multiple for its structure. Not part of the safety score.
   Lodging (숙박시설) data and lodging alerts were removed on 2026-09-29; the app's geofence bridge stays unused.
   Public: RORLabs.openBuilding(). */
(function(){
  'use strict';
  var R=window.RORLabs;if(!R||!R._)return;
  var _=R._,el=_.el,esc=_.esc;
  var KO=/^ko/i.test(document.documentElement.lang||'');
  var API=(window.ROR_API_BASE||'')+'/api';
  var T=KO?{
    title:'이 건물 확인',lead:'주소나 건물 이름을 넣거나, 지금 있는 곳으로 찾아요. 이 카드는 안전점수에 들어가지 않아요.',
    ph:'예: 해운대해변로 296, 세종대로 175',go:'찾기',here:'지금 위치로',busy:'찾는 중…',none:'찾은 건물이 없어요. 도로명 주소로 다시 넣어 보세요.',
    fail:'지금은 건물 정보를 가져오지 못했어요. 잠시 뒤 다시 해 주세요.',denied:'위치 권한이 없어요. 주소로 찾아 주세요.',pick:'이 중에서 고르세요',
    floors:function(g,b){return '지상 '+g+'층'+(b?' · 지하 '+b+'층':'');},
    approved:function(y,a){return y+'년 사용승인 · 지은 지 '+a+'년';},old:'지은 지 30년이 넘었어요',
    quakeY:'건축물대장에 내진설계 적용으로 적혀 있어요',quakeN:'건축물대장에 내진설계 적용 표시가 없어요 (의무가 생기기 전 건물이거나 기록이 비어 있을 수 있어요)',
    strFire:function(n,rr,y){return n+' 건물은 불이 났을 때 사상자가 전체 건물 화재 평균의 '+rr+'배예요 (소방청 '+y+'). 구조별 차이는 크지 않아요.';},
    empty:'건축물대장에서 이 건물의 표제부를 찾지 못했어요.',info:'정보',src:'자료',
    srcReg:'국토교통부 건축HUB 건축물대장 · 도로명주소 API (행정안전부)',btn:'이 건물 확인',close:'닫기'
  }:{
    title:'Check this building',lead:'Enter an address or building name, or use your current location. This card doesn’t affect your safety score.',
    ph:'e.g. 296 Haeundaehaebyeon-ro',go:'Search',here:'Use my location',busy:'Searching…',none:'No building found. Try the street address.',
    fail:'We couldn’t get building data right now. Please try again in a moment.',denied:'Location permission is off. Search by address instead.',pick:'Choose one',
    floors:function(g,b){return g+' floors'+(b?' · '+b+' below ground':'');},
    approved:function(y,a){return 'Occupancy approved '+y+' · '+a+' years old';},old:'Over 30 years old',
    quakeY:'Register shows seismic design',quakeN:'No seismic design on record (may predate the requirement, or the record may be blank)',
    strFire:function(n,rr,y){return 'When buildings of this structure type ('+n+') catch fire, casualties are '+rr+'x the average building fire (Korea NFA '+y+'). Differences by structure type are small.';},
    empty:'No building-register record found for this building.',info:'Info',src:'Sources',
    srcReg:'MOLIT building register · street-address API (MOIS)',btn:'Check a building',close:'Close'
  };

  /* lodging alerts were switched off: stop geofences an earlier version may have registered, drop its settings */
  try{if(localStorage.getItem('ror-bld-alert')){localStorage.removeItem('ror-bld-alert');localStorage.removeItem('ror-bld-log');var NG=window.RORNative&&window.RORNative.geofence;if(NG)NG.disable().catch(function(){});}}catch(e){}

  function api(p){return fetch(API+p).then(function(r){return r.json();});}
  function structClass(name){var B=window.RORBuilding;if(!B||!name)return null;for(var i=0;i<B.map.length;i++)if(name.indexOf(B.map[i][0])>-1)return B.classes[B.map[i][1]]?B.map[i][1]:null;return null;}

  function sig(text){return el('li','bc-i','<b>'+esc(T.info)+'</b><span>'+esc(text)+'</span>');}
  function card(item,info){
    var box=el('div','bc-card');
    box.appendChild(el('div','bc-h',esc(item.name||((info[0]||{}).name)||'')+'<small>'+esc(item.road||'')+'</small>'));
    if(!info.length){box.appendChild(el('p','ob-h',esc(T.empty)));}
    var ul=el('ul','bc-sig'),now=new Date().getFullYear();
    info.slice(0,3).forEach(function(b){
      ul.appendChild(sig([b.dong||b.name,b.purpose,b.structure,T.floors(b.floors,b.basement)].filter(Boolean).join(' · ')));
      if(b.approved){var y=+b.approved.slice(0,4);ul.appendChild(sig(T.approved(y,now-y)+(now-y>=30?' · '+T.old:'')));}
      var sc=structClass(b.structure),B=window.RORBuilding;if(sc)ul.appendChild(sig(T.strFire(B.classes[sc].name,B.classes[sc].rr,B.meta.year)));
      if(b.quake!=null)ul.appendChild(sig(b.quake?T.quakeY:T.quakeN));
    });
    box.appendChild(ul);
    box.appendChild(el('p','bc-src',esc(T.src+': '+T.srcReg+(window.RORBuilding?' · '+window.RORBuilding.meta.source:''))));
    return box;
  }

  var css=document.createElement('style');
  css.textContent='.bc-row{display:flex;gap:8px;margin-top:10px}.bc-row input{flex:1;min-width:0;height:44px;border:1.5px solid var(--line,#E4E4EA);border-radius:12px;padding:0 12px;font:inherit;background:var(--surface,#fff);color:inherit}'+
    '.bc-list{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px}.bc-list button{width:100%;text-align:left;border:1px solid var(--line,#E4E4EA);background:var(--surface,#fff);color:inherit;border-radius:12px;padding:10px 12px;font:inherit;font-size:14px;cursor:pointer}.bc-list small{display:block;color:var(--muted,#5C5C66);font-size:12px}'+
    '.bc-card{margin-top:14px;border:1px solid var(--line,#E4E4EA);border-radius:16px;padding:14px}.bc-h{font-weight:800;font-size:16px}.bc-h small{display:block;font-weight:500;font-size:12px;color:var(--muted,#5C5C66);margin-top:2px}'+
    '.bc-sig{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px}.bc-sig li{display:grid;grid-template-columns:auto 1fr;gap:8px;font-size:14px;line-height:1.45}.bc-sig b{font-size:11px;border-radius:999px;padding:2px 8px;height:fit-content;white-space:nowrap}'+
    '.bc-i b{background:var(--surface-2,#F6F6F6);color:var(--muted,#5C5C66)}.bc-src{font-size:11px;color:var(--muted,#5C5C66);margin-top:10px;line-height:1.5}';
  document.head.appendChild(css);

  function openBuilding(){
    _.open(function(m){
      var body=el('div','ob-body');m._onBack=null;
      body.appendChild(el('div','ob-eb','<i class="ph ph-buildings" aria-hidden="true"></i>'));body.appendChild(el('h3','ob-q',esc(T.title)));body.appendChild(el('p','ob-h',esc(T.lead)));
      var row=el('div','bc-row'),inp=document.createElement('input');inp.type='search';inp.placeholder=T.ph;inp.maxLength=80;inp.setAttribute('aria-label',T.title);
      var go=el('button','ob-b pri sm',esc(T.go));go.type='button';row.appendChild(inp);row.appendChild(go);body.appendChild(row);
      var hb=el('button','ob-b gh sm','<i class="ph ph-map-pin" aria-hidden="true"></i> '+esc(T.here));hb.type='button';hb.style.marginTop='8px';body.appendChild(hb);
      var out=el('div','');body.appendChild(out);
      function msg(t,warn){out.innerHTML='';out.appendChild(el('div','ob-note'+(warn?' warn':''),esc(t)));}
      function show(item){
        msg(T.busy);
        api('/building/info?'+new URLSearchParams({adm:item.adm,bun:item.bun,ji:item.ji||'0',mt:item.mt?'1':'0'})).then(function(j){
          if(!j||!j.ok)throw 'info';out.innerHTML='';out.appendChild(card(item,j.items||[]));
        }).catch(function(){msg(T.fail,true);});
      }
      function find(q,auto){
        if(!q||q.length<2)return;msg(T.busy);
        api('/building/search?q='+encodeURIComponent(q)).then(function(j){
          if(!j||!j.ok)throw 'search';if(!j.items.length){msg(T.none,true);return;}
          if(j.items.length===1||auto){show(j.items[0]);return;}
          out.innerHTML='';out.appendChild(el('div','ob-lbl',esc(T.pick)));var ul=el('ul','bc-list');
          j.items.forEach(function(it){var b=el('button','',it.name?esc(it.name)+'<small>'+esc(it.road)+'</small>':esc(it.road));b.type='button';b.onclick=function(){show(it);};var li=el('li');li.appendChild(b);ul.appendChild(li);});out.appendChild(ul);
        }).catch(function(){msg(T.fail,true);});
      }
      go.onclick=function(){find(inp.value.trim(),false);};
      inp.onkeydown=function(e){if(e.key==='Enter')find(inp.value.trim(),false);};
      hb.onclick=function(){
        if(!navigator.geolocation){msg(T.denied,true);return;}msg(T.busy);
        navigator.geolocation.getCurrentPosition(function(p){
          var c=p.coords;
          /* the street address comes from OpenStreetMap on the device; only that address goes to our server */
          fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=ko&lat='+c.latitude.toFixed(5)+'&lon='+c.longitude.toFixed(5),{headers:{'Accept':'application/json'}})
            .then(function(r){return r.json();}).then(function(a){var d=a&&a.address||{};var q=[d.borough||d.city_district||d.county||d.city,d.road,d.house_number].filter(Boolean).join(' ');if(!d.road)q=(a.display_name||'').split(',').slice(0,3).reverse().join(' ');find(q.trim(),true);})
            .catch(function(){msg(T.fail,true);});
        },function(){msg(T.denied,true);},{enableHighAccuracy:true,timeout:15000,maximumAge:30000});
      };
      var ft=el('div','ob-ft');ft.style.justifyContent='flex-end';var cl=el('button','ob-b gh',esc(T.close));cl.type='button';cl.onclick=function(){_.close();};ft.appendChild(cl);body.appendChild(ft);
      m.appendChild(body);setTimeout(function(){try{inp.focus({preventScroll:true});}catch(e){}},50);
    });
  }
  R.openBuilding=openBuilding;
  window.RORBuildingUI={button:function(){var b=el('button','ob-b gh sm','<i class="ph ph-buildings" aria-hidden="true"></i> '+esc(T.btn));b.type='button';b.style.marginTop='8px';b.onclick=function(){_.close();setTimeout(openBuilding,60);};return b;}};
})();