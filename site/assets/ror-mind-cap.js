/* staywith.tech — a screenshot of the phone's weekly screen time report, on the page: read it on this device
   (ror-ocr.js, English), let the person check or type the numbers, keep them as screen-time rows (ror-mind-week.js has
   the rules). ror-mind-ui.js calls it. Ported from rorlabs.ai (2026-12-22).

   RORMindCap(h) → {isCapture(file), read(blob, file, cx), guide(parent)}
     h   {I: the page's window opener, t, btn: element makers, isOn(), kept(): the rows of every device, keepRows(rows), eb: heading line}
     cx  {ask: may a window open, nth, of: this capture's place among those being read}; closed is set when the person
         closed the reading window, so the caller opens no more of them
     read → '' kept · 'week' waits for the person (nothing was read when !cx.ask) · 'skip' not wanted · 'off' screen time is off
   Words go on the page as text. The picture is shown from this device's memory only and is not kept. */
(function(){
  'use strict';
  var PIC_RE=/\.(?:png|jpe?g|webp)$/i,WHOLE_RE=/^\d{1,4}$/,HOUR=60,DAY_MS=86400000,OLD_DAYS=60,USAGE='screentime';
  var MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var T={
    title:'Check your weekly screen time',how:'We read the screenshot on this device only. If something was read wrong, fix it. Leave apps that aren\'t on the screenshot blank.',
    unread:'We couldn\'t read any app times from the screenshot. Please type them in from the picture.',
    waitT:'Reading your screenshot',waitP:'This happens on this device. The first time takes a little longer. If you close this, you can do it later.',pic:'Your screenshot',
    avg:function(h){return 'Whole phone: '+h+' a day on average';},change:function(n){return Math.abs(n)+'% '+(n<0?'less':'more')+' than the week before';},
    week:'Which week is it?',kind:{last:'Last week',now:'This week so far',read:'The week on the screenshot',past:''},had:' · already saved',
    per:'The times shown are',pers:{week:'The total for the week',day:'A daily average'},h:'h',m:'m',doubt:'Please double-check',
    save:'Save',later:'Not now',skip:'Don\'t use this picture',none:'Enter a time for at least one app.',much:'That adds up to more than 24 hours a day. Please check the times.',
    bad:'Use whole numbers for hours and minutes.',oneDay:'This looks like one day, not a week. On iPhone, tap Week at the top of Screen Time and take the screenshot again. If these really are times for a week, tap Save again.',moved:'The week we picked first already has different times saved, so we picked the week before. If that\'s right, tap Save again.',again:'These times are different from what you saved for this week. Check the week. To replace them, tap Save again.',
    repT:'Add screen time from your phone\'s weekly report',
    repP:'Once a week, take a screenshot of your weekly screen time and add it here. We start using it once there are 3 weeks. If last week\'s screen is still there, you can add that too.',
    steps:['iPhone: Settings > Screen Time > See All App & Website Activity, then tap Week.','Android: Settings > Digital Wellbeing & parental controls, then open the dashboard or your weekly report.','Take a screenshot that shows the app names with their times, then add it with "Add files".']};

  window.RORMindCap=function(h){
    var I=h.I,t=h.t,btn=h.btn,W=window.RORMindWeek;

    function isCapture(d){return !!W&&PIC_RE.test(d.name||'')&&(!d.src||d.src===USAGE);}
    function hm(min){var a=Math.floor(min/HOUR),b=min%HOUR;return (a?a+T.h+(b?' ':''):'')+(b||!a?b+T.m:'');}
    function dayWords(k){return MONTHS[+k.slice(5,7)-1]+' '+(+k.slice(8,10));}
    /* when the picture was made: weeks are counted back from there. A file with no usable date counts as today's */
    function shotAt(d){var now=Date.now(),at=d.mtime;return typeof at==='number'&&at<=now&&now-at<OLD_DAYS*DAY_MS?at:now;}
    /* the reader takes a real Blob only; the app's folder hands over a stand-in */
    function realBlob(b){
      if(typeof Blob==='undefined'||b instanceof Blob)return Promise.resolve(b);
      return b.arrayBuffer().then(function(ab){return new Blob([ab]);});
    }
    /* a window that says it is reading, so nothing else is opened over it. closed → 'week' at once when the person closes it */
    function waiting(cx){
      var mine=true,closed;
      var gone=new Promise(function(res){closed=res;});
      I.open(function(m){
        if(m.parentNode)m.parentNode._cleanup=function(){if(mine){cx.closed=true;closed('week');}};
        var body=t('div','ob-body mc');body.setAttribute('role','status');
        body.appendChild(t('div','ob-eb',h.eb));body.appendChild(t('h3','ob-q',T.waitT+(cx.of>1?' ('+cx.nth+' of '+cx.of+')':'')));body.appendChild(t('p','ob-h',T.waitP));
        m.appendChild(body);
      });
      return {closed:gone,end:function(){mine=false;}};
    }
    /* read once, in English (the only reading kept on this site). An empty reading when it cannot be read */
    function readText(b,at){
      var O=window.ROROcr;
      return (O?O.toText(b).then(null,function(){return '';}):Promise.resolve('')).then(function(text){return W.read(text,at);});
    }

    function pickOne(body,words,act,opts,val){
      var lab=t('label','mc-src mc-cap',words),sel=t('select','ob-sel');sel.setAttribute('data-act',act);
      opts.forEach(function(o){var op=t('option','',o[1]);op.value=o[0];sel.appendChild(op);});
      sel.value=val;lab.appendChild(sel);body.appendChild(lab);return sel;
    }
    function numBox(row,act,words,val){
      var inp=t('input','');inp.type='text';inp.setAttribute('inputmode','numeric');inp.setAttribute('maxlength','4');inp.setAttribute('data-act',act);inp.setAttribute('aria-label',words);
      inp.value=val;row.appendChild(inp);return inp;
    }
    function appRow(body,a,got){
      var row=t('div','mc-src mc-cap'),v=got.apps[a.id],has=v!==undefined;row.appendChild(t('span','',a.name));
      var x=numBox(row,'week-h:'+a.id,a.name+' hours',has?String(Math.floor(v/HOUR)):'');row.appendChild(t('small','',T.h));
      var y=numBox(row,'week-m:'+a.id,a.name+' minutes',has?String(v%HOUR):'');row.appendChild(t('small','',T.m));
      if(got.doubt[a.id])row.appendChild(t('small','mc-chk',T.doubt));
      body.appendChild(row);return {id:a.id,h:x,m:y};
    }
    /* {apps} typed so far, or {bad}: a blank app is left out */
    function typed(fields){
      var apps={},bad=false;
      fields.forEach(function(f){
        var x=String(f.h.value||'').trim(),y=String(f.m.value||'').trim();
        if(!x&&!y)return;
        if((x&&!WHOLE_RE.test(x))||(y&&!WHOLE_RE.test(y))){bad=true;return;}
        apps[f.id]=(+x||0)*HOUR+(+y||0);
      });
      return bad?{bad:true}:{apps:apps};
    }
    function picture(body,b){
      if(!window.URL||!URL.createObjectURL)return function(){};
      var url=URL.createObjectURL(b),img=t('img','mc-pic');img.alt=T.pic;img.src=url;body.appendChild(img);
      return function(){URL.revokeObjectURL(url);};
    }
    /* → {rows} · {skip} · null (Not now, × or Esc) */
    function check(got,b,d,cx,kept,at){
      return new Promise(function(res){
        var over=false,free=function(){};
        function end(v){if(over)return;over=true;free();res(v);}
        function done(v){var first=!over;end(v);if(first&&I.close)I.close();}
        I.open(function(m){
          if(m.parentNode)m.parentNode._cleanup=function(){end(null);};
          var body=t('div','ob-body mc'),some=Object.keys(got.apps).length>0,weeks=W.weeks(at,got.range),sure=null,first=got.range?0:W.likely(weeks,got.per,got.apps,kept),chosen=false,dayOk=!got.day;
          body.appendChild(t('div','ob-eb',h.eb));body.appendChild(t('h3','ob-q',T.title));body.appendChild(t('p','ob-h',some?T.how:T.unread));
          body.appendChild(t('p','ob-note',(cx.of>1?cx.nth+' of '+cx.of+' · ':'')+(d.name||'')));
          free=picture(body,b);
          var said=(got.avg===null?[]:[T.avg(hm(got.avg))]).concat(got.change===null?[]:[T.change(got.change)]);
          if(said.length)body.appendChild(t('p','ob-note',said.join(' · ')));
          if(got.day)body.appendChild(t('p','ob-note',T.oneDay));
          var wk=pickOne(body,T.week,'week-which',weeks.map(function(w,i){
            return [String(i),(T.kind[w.kind]?T.kind[w.kind]+': ':'')+dayWords(w.from)+' – '+dayWords(w.to)+(Object.keys(W.saved(kept,w)).length?T.had:'')];
          }),String(first));
          wk.onchange=function(){chosen=true;};
          var per=pickOne(body,T.per,'week-per',['week','day'].map(function(k){return [k,T.pers[k]];}),got.per);
          var fields=W.APPS.map(function(a){return appRow(body,a,got);});
          var err=t('p','ob-h','');err.setAttribute('role','alert');body.appendChild(err);
          var ft=t('div','ob-ft');
          btn(ft,'ob-b gh',T.later,'week-later',function(){done(null);});
          btn(ft,'ob-b gh',T.skip,'week-skip',function(){done({skip:true});});
          btn(ft,'ob-b pri',T.save,'week-save',function(){
            var x=typed(fields),w=weeks[+wk.value]||weeks[0];
            if(x.bad){err.textContent=T.bad;return;}
            if(!Object.keys(x.apps).length){err.textContent=T.none;return;}
            var rows=W.rows(w,per.value,x.apps,Date.now());
            if(!rows){err.textContent=T.much;return;}
            if(!dayOk){dayOk=true;err.textContent=T.oneDay;return;}   /* a one-day picture is saved only when asked twice */
            if(first>0&&!chosen&&sure!==w){sure=w;err.textContent=T.moved;return;}   /* the week was guessed from the numbers */
            if(W.differs(w,per.value,x.apps,kept)&&sure!==w){sure=w;err.textContent=T.again;return;}
            done({rows:rows});
          });
          body.appendChild(ft);m.appendChild(body);
        });
      });
    }

    function read(b,d,cx){
      if(!h.isOn())return Promise.resolve('off');
      if(!cx.ask)return Promise.resolve('week');
      var at=shotAt(d),wait=waiting(cx),real=null;
      var done=realBlob(b).then(function(x){real=x;return readText(x,at);}).then(function(got){
        if(cx.closed)return 'week';
        if(!h.isOn()){wait.end();if(I.close)I.close();return 'off';}
        return h.kept().then(function(kept){
          if(cx.closed)return null;
          wait.end();
          return check(got,real,d,cx,kept,at);
        }).then(function(v){
          if(!v)return 'week';
          if(v.skip)return 'skip';
          return h.isOn()?h.keepRows(v.rows).then(function(){return '';}):'off';   /* turned off meanwhile: nothing is kept */
        });
      });
      return Promise.race([done,wait.closed]);   /* what the reader finds after that is dropped */
    }
    function guide(parent){
      var box=t('div','mc-guide'),ol=t('ol','');box.appendChild(t('b','',T.repT));box.appendChild(t('p','ob-h',T.repP));
      T.steps.forEach(function(x){ol.appendChild(t('li','',x));});box.appendChild(ol);parent.appendChild(box);
    }
    return {isCapture:isCapture,read:read,guide:guide};
  };
})();
