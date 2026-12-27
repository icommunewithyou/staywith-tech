/* ROR Labs: the calm card of each area, on a screen of its own that a button in the area's window opens (ror-risk.js): a painting to look at, one small thing to try, and the study behind it.
   Each area has four paintings: a new one every Monday, and a button to see the others.
   The idea comes from three books (named on the card). Nothing is copied from them: the words are our own and every painting
   is a public-domain work from The Met's open access collection (CC0), served from this site.
   What each study says is recorded in docs/care-sources.md. A card never changes the index, and each one says so. */
(function (root) {
  'use strict';
  var CARE = [
    { id: 'care-museum', area: 'M1', doi: '10.1136/bmj.l6377', journal: 'BMJ, 2019',
      en: { todo: 'See one exhibition or show this month', why: 'A study followed 6,710 people aged 50 and over in England for 14 years. Those who went to museums, galleries or shows every few months or more had a 31% lower risk of dying than those who never went.', limit: 'The two went together. It doesn’t show that going made people live longer.', safe: '' },
      art: [
      { img: '/assets/care/museum.jpg', w: 485, h: 583, met: 13124,
        en: { title: 'Interior View of the Metropolitan Museum of Art when in Fourteenth Street', artist: 'Frank Waller', year: '1881', look: 'Someone is leaning in to see one picture better. Which one would you stop at?', alt: 'A gallery with red walls full of paintings. One visitor leans in towards a picture on the right.' } },
      { img: '/assets/care/sideshow.jpg', w: 586, h: 387, met: 437654,
        en: { title: 'Circus Sideshow', artist: 'Georges Seurat', year: '1887–88', look: 'What do you think the music sounds like?', alt: 'A circus stage at night. One person plays a long horn in the middle, with the backs of the crowd in front.' } },
      { img: '/assets/care/jatte.jpg', w: 585, h: 393, met: 437658,
        en: { title: 'Study for “A Sunday on La Grande Jatte”', artist: 'Georges Seurat', year: '1884', look: 'Sun or shade? Where would you sit?', alt: 'People sit and stand on the grass by a river. On the right, a large figure holds a parasol.' } },
      { img: '/assets/care/piano.jpg', w: 452, h: 583, met: 459112,
        en: { title: 'Two Young Girls at the Piano', artist: 'Auguste Renoir', year: '1892', look: 'Which song do you think they’re playing?', alt: 'One girl sits at a piano with a hand on the sheet music. Another leans in to read it with her.' } }
      ] },
    { id: 'care-dance', area: 'M2', doi: '10.1001/jamanetworkopen.2020.17688', journal: 'JAMA Network Open, 2020',
      en: { todo: 'Dance slowly to one song you like', why: 'This one pools trials with healthy people aged 65 and over. Those who did balance activities set to music or a rhythm had a 37% lower risk of falling.', limit: 'Those were taught routines, done with other people. Nobody measured one song at home.', safe: 'If you feel unsteady, hold on to a wall or a chair.' },
      art: [
      { img: '/assets/care/dance.jpg', w: 551, h: 598, met: 438817,
        en: { title: 'The Dance Class', artist: 'Edgar Degas', year: '1874', look: 'Find someone dancing, someone resting and someone waiting.', alt: 'A green rehearsal room full of dancers in white skirts. One is dancing, some wait at the back, and a teacher with a tall stick looks on.' } },
      { img: '/assets/care/barre.jpg', w: 586, h: 542, met: 436139,
        en: { title: 'Dancers Practicing at the Barre', artist: 'Edgar Degas', year: '1877', look: 'What are the two dancers holding on to for balance?', alt: 'Two dancers hold a rail on the wall and stretch one leg. A watering can stands on the floor to the left.' } },
      { img: '/assets/care/whip.jpg', w: 573, h: 346, met: 11140,
        en: { title: 'Snap the Whip', artist: 'Winslow Homer', year: '1872', look: 'How would the grass feel under bare feet?', alt: 'Boys hold hands in a line and run across a field in front of a red schoolhouse.' } },
      { img: '/assets/care/steps.jpg', w: 587, h: 462, met: 436526,
        en: { title: 'First Steps, after Millet', artist: 'Vincent van Gogh', year: '1890', look: 'Who is the child walking to? Look at the open arms.', alt: 'In a garden, one person kneels with arms wide open. Across from them, another helps a small child take a step.' } }
      ] },
    { id: 'care-boulevard', area: 'M3', doi: '10.3390/ijerph16152766', journal: 'IJERPH, 2019',
      en: { todo: 'Pick calm music before you set off', why: 'Twenty people drove in a simulator. With rock music, their speed was less steady and they crossed the lane line more often than with light music or none.', limit: 'It was a small test. It doesn’t show that music is safer than silence.', safe: 'Don’t look at pictures or pick songs while you drive.' },
      art: [
      { img: '/assets/care/boulevard.jpg', w: 568, h: 453, met: 437310,
        en: { title: 'The Boulevard Montmartre on a Winter Morning', artist: 'Camille Pissarro', year: '1897', look: 'It’s a busy street. How does it feel from up here?', alt: 'A wide winter street seen from above. Carriages and people pass between bare trees.' } },
      { img: '/assets/care/carriage.jpg', w: 579, h: 415, met: 436095,
        en: { title: 'The Third-Class Carriage', artist: 'Honoré Daumier', year: '1864', look: 'They’re all travelling together. Where might each of them be going?', alt: 'A crowded train. In front sit a person with a baby and another with a basket, next to a sleeping child.' } },
      { img: '/assets/care/jalais.jpg', w: 589, h: 446, met: 437299,
        en: { title: 'Jalais Hill, Pontoise', artist: 'Camille Pissarro', year: '1867', look: 'Walk down the path with your eyes. Where would you stop for a rest?', alt: 'A dirt path runs down between green hills, with two people on it. A small village sits below.' } },
      { img: '/assets/care/bridge.jpg', w: 557, h: 424, met: 437680,
        en: { title: 'The Bridge at Villeneuve-la-Garenne', artist: 'Alfred Sisley', year: '1872', look: 'How many colors can you find in the water?', alt: 'A river on a clear day. A bridge crosses from the left, with a row of houses on the far bank.' } }
      ] },
    { id: 'care-harvesters', area: 'M4', doi: '10.1037/pag0000228', journal: 'Psychology and Aging, 2018',
      en: { todo: 'Excited or angry? Leave big money decisions until tomorrow', why: 'In an experiment, people who were excited or angry were keener to buy things from misleading ads. The researchers say waiting until you’re calm may help protect you.', limit: 'People were looking at ads in a lab. Waiting a day is our own rule of thumb.', safe: '' },
      art: [
      { img: '/assets/care/harvesters.jpg', w: 587, h: 430, met: 435809,
        en: { title: 'The Harvesters', artist: 'Pieter Bruegel the Elder', year: '1565', look: 'Some people are working and some are resting under the tree. Who do you notice first?', alt: 'A golden wheat field. People cut wheat on the left. On the right a group sits eating under a tree and one man lies resting.' } },
      { img: '/assets/care/bubbles.jpg', w: 590, h: 570, met: 435888,
        en: { title: 'Soap Bubbles', artist: 'Jean Siméon Chardin', year: 'about 1733–34', look: 'How long until the bubble pops? Breathe slowly while you look.', alt: 'A young man leans on a ledge and blows a soap bubble through a straw while a child looks on.' } },
      { img: '/assets/care/cypress.jpg', w: 564, h: 442, met: 436535,
        en: { title: 'Wheat Field with Cypresses', artist: 'Vincent van Gogh', year: '1889', look: 'Which way is the wind blowing?', alt: 'Clouds swirl over a yellow wheat field. Tall cypress trees stand on the right.' } },
      { img: '/assets/care/hostess.jpg', w: 586, h: 499, met: 436677,
        en: { title: 'Paying the Hostess', artist: 'Pieter de Hooch', year: 'about 1670', look: 'They’re settling the bill. What do you think they’re saying?', alt: 'In a dark barn, a man in red and the innkeeper stand together over the bill. People sit in a brighter room behind.' } }
      ] },
    { id: 'care-pitcher', area: 'M5', doi: '10.1080/17470218.2015.1094494', journal: 'Quarterly Journal of Experimental Psychology, 2016',
      en: { todo: 'Draw your home and mark the ways out', why: 'In seven experiments, people remembered words better when they drew them than when they wrote them down.', limit: 'Those were words, so we don’t know if it works the same way for an escape route.', safe: '' },
      art: [
      { img: '/assets/care/pitcher.jpg', w: 545, h: 614, met: 437881,
        en: { title: 'Young Woman with a Water Pitcher', artist: 'Johannes Vermeer', year: 'about 1662', look: 'Where is the light coming from? Think of the brightest spot in your home.', alt: 'A woman in a white hood holds a window on the left and a water pitcher in her other hand. Light comes in through the window.' } },
      { img: '/assets/care/couple.jpg', w: 581, h: 513, met: 436675,
        en: { title: 'Interior with a Young Couple', artist: 'Pieter de Hooch', year: 'about 1662–65', look: 'Which way would you leave this room?', alt: 'Two people in a room lit by tall windows, with a small dog on the floor. A doorway on the left leads to another room.' } },
      { img: '/assets/care/vase.jpg', w: 553, h: 441, met: 436121,
        en: { title: 'A Woman Seated beside a Vase of Flowers', artist: 'Edgar Degas', year: '1865', look: 'What did you see first, the flowers or the person?', alt: 'A huge vase of many-colored flowers. At the far right, a person sits with a hand to their mouth, looking away.' } },
      { img: '/assets/care/waterbed.jpg', w: 515, h: 611, met: 436676,
        en: { title: 'Woman with a Water Pitcher, and a Man by a Bed', artist: 'Pieter de Hooch', year: 'about 1667–70', look: 'Find the shape of the window on the wall. When does the sun reach your home?', alt: 'A woman carries a water pitcher across a room. Sunlight in the shape of a window falls on the wall, and a man and a dog are on the right.' } }
      ] },
    { id: 'care-maid', area: 'M6', doi: '10.1037/pag0000228', journal: 'Psychology and Aging, 2018',
      en: { todo: 'Hang up on anyone rushing you, take a breath, then check for yourself', why: 'In an experiment, people who were excited or angry were easier to win over with misleading ads. Stirring up feelings is a common trick in scams.', limit: 'People were looking at ads in a lab, not answering scam calls.', safe: '' },
      art: [
      { img: '/assets/care/maid.jpg', w: 534, h: 614, met: 437878,
        en: { title: 'A Maid Asleep', artist: 'Johannes Vermeer', year: 'about 1656–57', look: 'Is the door at the back open or closed? Look slowly and you’ll spot things you missed.', alt: 'A woman asleep at a table, her head on one hand. Behind her on the right, an open door leads to another room.' } },
      { img: '/assets/care/goldsmith.jpg', w: 502, h: 586, met: 459052,
        en: { title: 'A Goldsmith in his Shop', artist: 'Petrus Christus', year: '1449', look: 'Look at the round mirror on the right. Who is outside the shop?', alt: 'A goldsmith in red sits with a small scale while two customers stand behind him. A round mirror on the table reflects the street.' } },
      { img: '/assets/care/girl.jpg', w: 544, h: 611, met: 437879,
        en: { title: 'Study of a Young Woman', artist: 'Johannes Vermeer', year: 'about 1665–67', look: 'What is she feeling? Would you say the same a minute from now?', alt: 'A young woman in a pale blue wrap turns to look at us with a faint smile against a dark background.' } },
      { img: '/assets/care/lute.jpg', w: 534, h: 614, met: 437880,
        en: { title: 'Young Woman with a Lute', artist: 'Johannes Vermeer', year: 'about 1662–63', look: 'What is outside the window? Sort what you can see from what you’re guessing.', alt: 'A woman at a table tunes a lute and looks towards the window. A large map hangs on the wall behind her.' } }
      ] },
    { id: 'care-oxbow', area: 'M7', doi: '10.1080/0361073X.2018.1521432', journal: 'Experimental Aging Research, 2018',
      en: { todo: 'Draw a map together of where your family will meet', why: 'Younger and older adults both remembered words better when they drew them than when they wrote them. The gap was bigger for older adults.', limit: 'Those were words, so we don’t know if it works the same way in a disaster.', safe: '' },
      art: [
      { img: '/assets/care/oxbow.jpg', w: 584, h: 394, met: 10497,
        en: { title: 'View from Mount Holyoke after a Thunderstorm (The Oxbow)', artist: 'Thomas Cole', year: '1836', look: 'Move your eyes slowly from the dark clouds on the left to the clear fields on the right.', alt: 'Dark clouds and a broken tree on a hill to the left. To the right, a river bends through clear, sunny fields.' } },
      { img: '/assets/care/andes.jpg', w: 585, h: 316, met: 10481,
        en: { title: 'Heart of the Andes', artist: 'Frederic Edwin Church', year: '1859', look: 'Let your eyes climb slowly from the waterfall to the snowy peak.', alt: 'A small waterfall and forest in front, with brown mountains and a snow-covered peak far away.' } },
      { img: '/assets/care/rockies.jpg', w: 589, h: 349, met: 10154,
        en: { title: 'The Rocky Mountains, Lander’s Peak', artist: 'Albert Bierstadt', year: '1863', look: 'Where does the sunlight fall brightest?', alt: 'Snowy mountains above a waterfall and a lake. People, horses and tents gather on the grass in front.' } },
      { img: '/assets/care/lake.jpg', w: 586, h: 391, met: 11311,
        en: { title: 'Lake George', artist: 'John Frederick Kensett', year: '1869', look: 'Look at the still water and take three slow breaths.', alt: 'A wide, still lake with small islands and soft mountains in a light haze.' } }
      ] },
    { id: 'care-drawing', area: 'M8', doi: '10.1080/07421656.2016.1166832', journal: 'Art Therapy, 2016',
      en: { todo: 'Draw or make something for 45 minutes. It doesn’t have to be good', why: 'Thirty-nine adults spent 45 minutes making whatever they liked. Cortisol, a stress hormone, went down in about 75% of them, whether or not they had made art before.', limit: 'It was a small study with no comparison group.', safe: 'This doesn’t replace treatment. If you’re struggling, call or text 988 first, any time.' },
      art: [
      { img: '/assets/care/drawing.jpg', w: 490, h: 615, met: 437903,
        en: { title: 'Marie Joséphine Charlotte du Val d’Ognes', artist: 'Marie Denise Villers', year: '1801', look: 'She looks up from her drawing, straight at you. What was she drawing?', alt: 'A woman in white sits by a window with a drawing board on her lap, looking straight at us.' } },
      { img: '/assets/care/irises.jpg', w: 585, h: 461, met: 436528,
        en: { title: 'Irises', artist: 'Vincent van Gogh', year: '1890', look: 'Every blue is a little different. Which one do you like best?', alt: 'A white jug overflowing with blue irises, on a green table against a pale background.' } },
      { img: '/assets/care/seashore.jpg', w: 464, h: 589, met: 437430,
        en: { title: 'By the Seashore', artist: 'Auguste Renoir', year: '1883', look: 'Imagine the sound of the waves. Are they near or far away?', alt: 'A person in blue sits in a wicker chair by the sea with some needlework, looking at us.' } },
      { img: '/assets/care/reading.jpg', w: 378, h: 551, met: 435991,
        en: { title: 'A Woman Reading', artist: 'Camille Corot', year: '1869–70', look: 'She is lost in her book. What do you get lost in?', alt: 'A woman sits in a field with her chin on her hand, reading a book on her lap.' } }
      ] },
    { id: 'care-letter', area: 'M9', doi: '10.1037/0033-2909.132.6.823', journal: 'Psychological Bulletin, 2006',
      en: { todo: 'Before you reply to something unfair, write it out for your eyes only', why: 'A review of 146 studies found that putting personal thoughts and feelings into words helped people’s health and mood.', limit: 'On average, the effect was small.', safe: 'If a letter has a deadline, don’t wait. The legal aid link is just above.' },
      art: [
      { img: '/assets/care/letter.jpg', w: 492, h: 611, met: 435714,
        en: { title: 'Curiosity', artist: 'Gerard ter Borch', year: 'about 1660–62', look: 'One person writes a letter and another looks over her shoulder. What is each of them feeling?', alt: 'A woman writes a letter at a table while another looks over her shoulder. A third stands on the left, and a small dog sits on a stool.' } },
      { img: '/assets/care/loveletter.jpg', w: 491, h: 611, met: 436322,
        en: { title: 'The Love Letter', artist: 'Jean Honoré Fragonard', year: 'early 1770s', look: 'Has she just received this letter, or is she about to send it?', alt: 'A woman at a desk holds flowers and a note and turns to look at us. A small white dog sits beside her.' } },
      { img: '/assets/care/ochter.jpg', w: 550, h: 614, met: 437227,
        en: { title: 'The Love Letter', artist: 'Jacob Ochtervelt', year: 'early 1670s', look: 'Look at her hands as she reads. What kind of news is it?', alt: 'A woman in white satin reads a letter while someone does her hair. A small dog lies on the floor.' } },
      { img: '/assets/care/aristotle.jpg', w: 578, h: 610, met: 437394,
        en: { title: 'Aristotle with a Bust of Homer', artist: 'Rembrandt', year: '1653', look: 'This is the face of someone taking their time to think. What is on his mind?', alt: 'A man in a black hat and a gold chain rests one hand on a stone bust, deep in thought.' } }
      ] }
  ];
  var MAX_HEIGHT = 340;   /* px; tall paintings stay on one screen */
  var MAX_SCALE = 1.5;    /* the large view goes no further than this beyond the file's own size, where it would blur */
  var MINUTE = 60000, DAY = 86400000;
  var MET_MORE = 'https://www.metmuseum.org/art/collection/search?showOnly=openAccess&material=Paintings';
  var VIEW_DOI = '10.1136/bmjopen-2020-043549';   /* the review on looking at art and stress, the same for every card */
  var WORDS = {
    en: { head: 'Take a calm minute',
      lead: 'Time for a short breather. Look at a painting for one minute, then try one small thing.',
      week: 'This week’s painting',
      other: 'Another painting',
      next: 'Show another',
      zoom: 'View larger',
      close: 'Close',
      more: 'See more at The Met',
      fail: 'The painting didn’t load. Check your connection and try again.',
      rotate: 'The painting changes every Monday.',
      look: 'Look for one minute',
      do: 'Try this',
      why: 'The evidence and the painting',
      study: 'Study: ',
      art: 'Painting: ',
      met: 'The Met, open access (CC0)',
      noChange: 'This doesn’t change your index. The model has no input for it.',
      add: 'Add to my list',
      view: 'In 13 of 14 studies on looking at art and stress, people said they felt less stressed afterwards. Only four of the studies were randomized trials.',
      viewSrc: 'BMJ Open, 2021',
      books: 'The idea comes from the themes of Your Brain on Art by Susan Magsamen and Ivy Ross, and a two-volume Korean book by Kim Sun-hyun on how paintings help us. We wrote the words and chose the paintings ourselves. Nothing is copied from the books.' }
  };
  function careFor(area) { for (var i = 0; i < CARE.length; i++) if (CARE[i].area === area) return CARE[i]; return null; }
  /* weeks since 1970, starting on Monday in the reader's own time zone */
  function weekNo(t) { var d = new Date(t); return Math.floor((Math.floor((t - d.getTimezoneOffset() * MINUTE) / DAY) + 3) / 7); }
  function artAt(c, t, step) { return c.art[(weekNo(t) + (step || 0)) % c.art.length]; }
  function doiUrl(doi) { return 'https://doi.org/' + doi; }
  function metUrl(id) { return 'https://www.metmuseum.org/art/collection/search/' + id; }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { CARE: CARE, WORDS: WORDS, VIEW_DOI: VIEW_DOI, MET_MORE: MET_MORE, careFor: careFor, weekNo: weekNo, artAt: artAt, doiUrl: doiUrl, metUrl: metUrl }; return; }

  /* ================= page part ================= */
  var doc = root.document, R = root.RORLabs;
  if (!doc || !R || !R._) return;
  var el = R._.el, esc = R._.esc || function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var L = 'en', W = WORDS.en;

  function link(url, words) { var a = el('a', '', esc(words)); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; }
  function sourceLine(label, url, words) { var p = el('p', 'rc-src', esc(label)); p.appendChild(link(url, words)); return p; }
  function altOf(t) { return t.title + ', ' + t.artist + '. ' + t.alt; }
  function nameOf(t) { return t.title + ' · ' + t.artist + ', ' + t.year; }
  /* the painting over the whole screen. Its button, a tap anywhere, Escape and the phone's back close it, and only it */
  function openLarge(a, from) {
    var t = a[L], over = doc.querySelector('.ob-ov'), m = over && over.querySelector('.ob-m'); if (!m) return;
    var v = el('div', 'rc-view'), x = el('button', 'rc-x', esc(W.close) + ' <b aria-hidden="true">×</b>'), img = el('img'), back = m._onBack, ratio = a.w / a.h;
    function shut() { v.remove(); doc.removeEventListener('keydown', key, true); m.inert = false; m._onBack = back; if (from.focus) from.focus({ preventScroll: true }); }
    function key(e) {
      if (doc.querySelector('.rc-view') !== v) { doc.removeEventListener('keydown', key, true); return; }   /* the window went away with it */
      if (e.key !== 'Escape' && e.key !== 'Tab') return;
      e.preventDefault(); e.stopImmediatePropagation();   /* Tab: there is one button here. Escape: the window behind stays */
      if (e.key === 'Escape') shut(); else x.focus();
    }
    v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', t.title); x.type = 'button';
    img.alt = altOf(t); img.src = a.img; img.width = a.w; img.height = a.h;
    img.style.width = 'min(100%, ' + Math.round(a.w * MAX_SCALE) + 'px, calc((var(--rc-h) - var(--rc-room) - var(--t) - var(--b)) * ' + ratio.toFixed(4) + '))';
    x.onclick = function (e) { e.stopPropagation(); shut(); }; v.onclick = shut;
    v.appendChild(x); v.appendChild(img); v.appendChild(el('p', '', esc(nameOf(t))));
    over.appendChild(v); m.inert = true; m._onBack = function () { shut(); return true; };
    doc.addEventListener('keydown', key, true); x.focus();
  }
  function picture(a, onFail) {
    var t = a[L], fig = el('figure', 'rc-fig'), zoom = el('button', 'rc-zoom'), img = el('img'), fit = Math.min(1, MAX_HEIGHT / a.h);   /* the size is known before it loads */
    img.alt = altOf(t); img.width = Math.round(a.w * fit); img.height = Math.round(a.h * fit); img.loading = 'lazy'; img.decoding = 'async';
    img.onerror = onFail;
    img.src = a.img; zoom.type = 'button'; zoom.setAttribute('data-act', 'care-zoom'); zoom.onclick = function () { openLarge(a, zoom); };
    zoom.appendChild(img); zoom.appendChild(el('span', '', esc(W.zoom))); fig.appendChild(zoom);
    fig.appendChild(el('figcaption', '', esc(nameOf(t))));
    return fig;
  }
  /* the painting and its question; when the picture can't load (offline) a short note takes their place, the action below stays */
  function lookAt(a) {
    var see = el('div', 'rc-see');
    see.appendChild(picture(a, function () { see.textContent = ''; see.appendChild(el('p', 'rc-look', esc(W.fail))); }));
    see.appendChild(el('div', 'rc-k', esc(W.look))); see.appendChild(el('p', 'rc-look', esc(a[L].look)));
    return see;
  }
  /* the button sits above the painting, so it stays in place when a painting of another height comes in */
  function gallery(c, now, onChange) {
    var box = el('div', 'rc-gal'), bar = el('div', 'rc-bar'), label = el('span', 'rc-k'), next = el('button', 'ob-b gh sm', esc(W.next)), view = el('div', ''), step = 0;
    function show() {
      var a = artAt(c, now, step);
      label.innerHTML = esc((step ? W.other : W.week) + ' ' + (step + 1) + '/' + c.art.length) + '<span class="rc-sr">. ' + esc(a[L].title) + '</span>';   /* a screen reader hears which painting came in */
      view.textContent = ''; view.appendChild(lookAt(a)); onChange(a);
    }
    label.setAttribute('aria-live', 'polite'); next.type = 'button'; next.setAttribute('data-act', 'care-next');
    next.onclick = function () { step = (step + 1) % c.art.length; show(); };
    bar.appendChild(label); bar.appendChild(next); box.appendChild(bar); box.appendChild(view); show();
    return box;
  }
  function evidence(c, t, art) {
    var d = el('details', 'rc-why'); d.appendChild(el('summary', '', esc(W.why)));
    d.appendChild(el('p', '', esc(t.why + ' ' + t.limit))); d.appendChild(sourceLine(W.study, doiUrl(c.doi), c.journal));
    d.appendChild(el('p', '', esc(W.view))); d.appendChild(sourceLine(W.study, doiUrl(VIEW_DOI), W.viewSrc));
    d.appendChild(art);
    d.appendChild(el('p', '', esc(W.books)));
    return d;
  }
  function addButton(c, t) {
    var b = el('button', 'ob-b gh sm', esc(W.add)); b.type = 'button'; b.setAttribute('data-act', 'care:' + c.id);
    b.onclick = function () { root.RORActions.addItem({ id: c.id, kind: 'check', title: t.todo, area: c.area }); };
    return b;
  }
  function block(area) {
    var c = careFor(area); if (!c) return null;
    var t = c[L], box = el('div', 'rc-block'), card = el('div', 'rc-card');
    box.appendChild(el('p', 'rk-p', esc(W.lead)));
    var art = sourceLine(W.art, '', W.met), artLink = art.children[0];
    card.appendChild(gallery(c, Date.now(), function (a) { artLink.href = metUrl(a.met); }));
    var more = el('p', 'rc-src rc-more', esc(W.rotate + ' ')); more.appendChild(link(MET_MORE, W.more)); card.appendChild(more);
    card.appendChild(el('div', 'rc-k', esc(W.do))); card.appendChild(el('b', 'rc-do', esc(t.todo)));
    if (t.safe) card.appendChild(el('p', 'rc-safe', esc(t.safe)));
    if (root.RORActions && root.RORActions.addItem) card.appendChild(addButton(c, t));
    card.appendChild(el('div', 'ob-note', esc(W.noChange))); card.appendChild(evidence(c, t, art));
    box.appendChild(card); return box;
  }

  var css = el('style', '');
  css.textContent = '.rc-block{text-align:left}.rc-card{background:var(--surface-2,#F6F6F6);border-radius:14px;padding:12px;margin-top:8px;display:grid;gap:6px;justify-items:start}' +
    '.rc-gal{width:100%;display:grid;gap:6px}.rc-bar{display:flex;align-items:center;justify-content:space-between;gap:8px}.rc-more{font-size:13px;color:var(--muted,#5C5C66)}' +
    '.rc-fig{margin:0 0 6px;width:100%}.rc-fig img{display:block;max-width:100%;height:auto;border-radius:8px}' +
    '.rc-zoom{position:relative;display:block;width:fit-content;max-width:100%;margin:0 auto;padding:0;border:0;border-radius:8px;background:none;font:inherit;cursor:zoom-in}.rc-zoom span{position:absolute;right:8px;bottom:8px;padding:5px 9px;border-radius:6px;background:rgba(20,20,20,.78);color:#fff;font-size:12px;font-weight:700;line-height:1.3}.rc-zoom:focus-visible{outline:3px solid var(--blue,#3F39FC);outline-offset:2px}' +
    /* --rc-room: the height kept for the button and the name. A phone on its side has little: the button goes
       beside the painting. --t, --r, --b, --l: the notch and the bars in the app, where the page goes under them */
    '.rc-view{--t:env(safe-area-inset-top,var(--safe-area-inset-top,0px));--r:env(safe-area-inset-right,var(--safe-area-inset-right,0px));--b:env(safe-area-inset-bottom,var(--safe-area-inset-bottom,0px));--l:env(safe-area-inset-left,var(--safe-area-inset-left,0px));--rc-h:100vh;--rc-room:150px;position:fixed;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:calc(64px + var(--t)) calc(12px + var(--r)) calc(16px + var(--b)) calc(12px + var(--l));box-sizing:border-box;background:#141414;color:#fff;cursor:zoom-out;overflow:auto}.rc-view img{display:block;height:auto;max-width:100%}.rc-view p{margin:0;font-size:14px;line-height:1.5;text-align:center}@supports (height:100dvh){.rc-view{--rc-h:100dvh}}@media (max-height:520px){.rc-view{--rc-room:44px;padding:calc(8px + var(--t)) calc(100px + var(--r)) calc(8px + var(--b)) calc(100px + var(--l));gap:6px}.rc-view p{font-size:12px}}' +
    '.rc-x{position:absolute;top:calc(12px + var(--t));right:calc(12px + var(--r));height:var(--btn-h,40px);padding:0 14px;display:inline-flex;align-items:center;gap:6px;border:1px solid rgba(255,255,255,.5);border-radius:var(--radius-btn,10px);background:transparent;color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer}.rc-x b{font-size:18px;font-weight:400}.rc-x:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
    '.rc-see{display:grid;gap:6px;width:100%}.rc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}' +
    '.rc-fig figcaption{font-size:12px;color:var(--muted,#5C5C66);margin-top:6px;text-align:center}' +
    '.rc-k{font-size:12px;font-weight:700;color:var(--muted,#5C5C66);margin-top:4px}.rc-card p{margin:0}.rc-look{font-size:14px;line-height:1.55}.rc-do{font-size:15px}' +
    '.rc-safe{font-size:13px;line-height:1.5}.rc-card .ob-note{margin-top:4px;width:100%;box-sizing:border-box;background:var(--surface,#fff)}' +
    '.rc-why{width:100%;font-size:13px;line-height:1.6;color:var(--muted,#5C5C66)}.rc-why summary{cursor:pointer;font-weight:700;padding:10px 0}.rc-why p{margin:0 0 6px}.rc-src a{color:inherit;text-decoration:underline}';
  if (doc.head && doc.head.appendChild) doc.head.appendChild(css);

  root.RORCare = { title: W.head, block: block };
})(typeof window !== 'undefined' ? window : globalThis);
