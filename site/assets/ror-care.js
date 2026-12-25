/* ROR Labs: the calm card in each area's window: one painting to look at, one small thing to try, and the study behind it.
   The idea comes from three books (named on the card). Nothing is copied from them: the words are our own and every painting
   is a public-domain work from The Met's open access collection (CC0), served from this site.
   What each study says is recorded in docs/care-sources.md. A card never changes the index, and each one says so. */
(function (root) {
  'use strict';
  var CARE = [
    { id: 'care-museum', area: 'M1', img: '/assets/care/museum.jpg', w: 485, h: 583, met: 13124, doi: '10.1136/bmj.l6377', journal: 'BMJ, 2019',
      en: { artist: 'Frank Waller', title: 'Interior View of the Metropolitan Museum of Art when in Fourteenth Street', year: '1881', look: 'Someone is leaning in to see one picture better. Which one would you stop at?', todo: 'See one exhibition or show this month', why: 'A study followed 6,710 people aged 50 and over in England for 14 years. Those who went to museums, galleries or shows every few months or more had a 31% lower risk of dying than those who never went.', limit: 'The two went together. It doesn’t show that going made people live longer.', safe: '', alt: 'A gallery with red walls full of paintings. One visitor leans in towards a picture on the right.' } },
    { id: 'care-dance', area: 'M2', img: '/assets/care/dance.jpg', w: 551, h: 598, met: 438817, doi: '10.1001/jamanetworkopen.2020.17688', journal: 'JAMA Network Open, 2020',
      en: { artist: 'Edgar Degas', title: 'The Dance Class', year: '1874', look: 'Find someone dancing, someone resting and someone waiting.', todo: 'Dance slowly to one song you like', why: 'This one pools trials with healthy people aged 65 and over. Those who did balance activities set to music or a rhythm had a 37% lower risk of falling.', limit: 'Those were taught routines, done with other people. Nobody measured one song at home.', safe: 'If you feel unsteady, hold on to a wall or a chair.', alt: 'A green rehearsal room full of dancers in white skirts. One is dancing, some wait at the back, and a teacher with a tall stick looks on.' } },
    { id: 'care-boulevard', area: 'M3', img: '/assets/care/boulevard.jpg', w: 568, h: 453, met: 437310, doi: '10.3390/ijerph16152766', journal: 'IJERPH, 2019',
      en: { artist: 'Camille Pissarro', title: 'The Boulevard Montmartre on a Winter Morning', year: '1897', look: 'It’s a busy street. How does it feel from up here?', todo: 'Pick calm music before you set off', why: 'Twenty people drove in a simulator. With rock music, their speed was less steady and they crossed the lane line more often than with light music or none.', limit: 'It was a small test. It doesn’t show that music is safer than silence.', safe: 'Don’t look at pictures or pick songs while you drive.', alt: 'A wide winter street seen from above. Carriages and people pass between bare trees.' } },
    { id: 'care-harvesters', area: 'M4', img: '/assets/care/harvesters.jpg', w: 587, h: 430, met: 435809, doi: '10.1037/pag0000228', journal: 'Psychology and Aging, 2018',
      en: { artist: 'Pieter Bruegel the Elder', title: 'The Harvesters', year: '1565', look: 'Some people are working and some are resting under the tree. Who do you notice first?', todo: 'Excited or angry? Leave big money decisions until tomorrow', why: 'In an experiment, people who were excited or angry were keener to buy things from misleading ads. The researchers say waiting until you’re calm may help protect you.', limit: 'People were looking at ads in a lab. Waiting a day is our own rule of thumb.', safe: '', alt: 'A golden wheat field. People cut wheat on the left. On the right a group sits eating under a tree and one man lies resting.' } },
    { id: 'care-pitcher', area: 'M5', img: '/assets/care/pitcher.jpg', w: 545, h: 614, met: 437881, doi: '10.1080/17470218.2015.1094494', journal: 'Quarterly Journal of Experimental Psychology, 2016',
      en: { artist: 'Johannes Vermeer', title: 'Young Woman with a Water Pitcher', year: 'about 1662', look: 'Where is the light coming from? Think of the brightest spot in your home.', todo: 'Draw your home and mark the ways out', why: 'In seven experiments, people remembered words better when they drew them than when they wrote them down.', limit: 'Those were words, so we don’t know if it works the same way for an escape route.', safe: '', alt: 'A woman in a white hood holds a window on the left and a water pitcher in her other hand. Light comes in through the window.' } },
    { id: 'care-maid', area: 'M6', img: '/assets/care/maid.jpg', w: 534, h: 614, met: 437878, doi: '10.1037/pag0000228', journal: 'Psychology and Aging, 2018',
      en: { artist: 'Johannes Vermeer', title: 'A Maid Asleep', year: 'about 1656–57', look: 'Is the door at the back open or closed? Look slowly and you’ll spot things you missed.', todo: 'Hang up on anyone rushing you, take a breath, then check for yourself', why: 'In an experiment, people who were excited or angry were easier to win over with misleading ads. Stirring up feelings is a common trick in scams.', limit: 'People were looking at ads in a lab, not answering scam calls.', safe: '', alt: 'A woman asleep at a table, her head on one hand. Behind her on the right, an open door leads to another room.' } },
    { id: 'care-oxbow', area: 'M7', img: '/assets/care/oxbow.jpg', w: 584, h: 394, met: 10497, doi: '10.1080/0361073X.2018.1521432', journal: 'Experimental Aging Research, 2018',
      en: { artist: 'Thomas Cole', title: 'View from Mount Holyoke after a Thunderstorm (The Oxbow)', year: '1836', look: 'Move your eyes slowly from the dark clouds on the left to the clear fields on the right.', todo: 'Draw a map together of where your family will meet', why: 'Younger and older adults both remembered words better when they drew them than when they wrote them. The gap was bigger for older adults.', limit: 'Those were words, so we don’t know if it works the same way in a disaster.', safe: '', alt: 'Dark clouds and a broken tree on a hill to the left. To the right, a river bends through clear, sunny fields.' } },
    { id: 'care-drawing', area: 'M8', img: '/assets/care/drawing.jpg', w: 490, h: 615, met: 437903, doi: '10.1080/07421656.2016.1166832', journal: 'Art Therapy, 2016',
      en: { artist: 'Marie Denise Villers', title: 'Marie Joséphine Charlotte du Val d’Ognes', year: '1801', look: 'She looks up from her drawing, straight at you. What was she drawing?', todo: 'Draw or make something for 45 minutes. It doesn’t have to be good', why: 'Thirty-nine adults spent 45 minutes making whatever they liked. Cortisol, a stress hormone, went down in about 75% of them, whether or not they had made art before.', limit: 'It was a small study with no comparison group.', safe: 'This doesn’t replace treatment. If you’re struggling, call or text 988 first, any time.', alt: 'A woman in white sits by a window with a drawing board on her lap, looking straight at us.' } },
    { id: 'care-letter', area: 'M9', img: '/assets/care/letter.jpg', w: 492, h: 611, met: 435714, doi: '10.1037/0033-2909.132.6.823', journal: 'Psychological Bulletin, 2006',
      en: { artist: 'Gerard ter Borch', title: 'Curiosity', year: 'about 1660–62', look: 'One person writes a letter and another looks over her shoulder. What is each of them feeling?', todo: 'Before you reply to something unfair, write it out for your eyes only', why: 'A review of 146 studies found that putting personal thoughts and feelings into words helped people’s health and mood.', limit: 'On average, the effect was small.', safe: 'If a letter has a deadline, don’t wait. The legal aid link is just above.', alt: 'A woman writes a letter at a table while another looks over her shoulder. A third stands on the left, and a small dog sits on a stool.' } }
  ];
  var MAX_HEIGHT = 340;   /* px; tall paintings stay on one screen */
  var VIEW_DOI = '10.1136/bmjopen-2020-043549';   /* the review on looking at art and stress, the same for every card */
  var WORDS = {
    en: { head: 'Take a calm minute',
      lead: 'Time for a short breather. Look at a painting for one minute, then try one small thing.',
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
  function doiUrl(doi) { return 'https://doi.org/' + doi; }
  function metUrl(id) { return 'https://www.metmuseum.org/art/collection/search/' + id; }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { CARE: CARE, WORDS: WORDS, VIEW_DOI: VIEW_DOI, careFor: careFor, doiUrl: doiUrl, metUrl: metUrl }; return; }

  /* ================= page part ================= */
  var doc = root.document, R = root.RORLabs;
  if (!doc || !R || !R._) return;
  var el = R._.el, esc = R._.esc || function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var L = 'en', W = WORDS.en;

  function link(url, words) { var a = el('a', '', esc(words)); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; }
  function sourceLine(label, url, words) { var p = el('p', 'rc-src', esc(label)); p.appendChild(link(url, words)); return p; }
  function picture(c, t, onFail) {
    var fig = el('figure', 'rc-fig'), img = el('img'), fit = Math.min(1, MAX_HEIGHT / c.h);   /* the size is known before it loads, so nothing jumps */
    img.alt = t.title + ', ' + t.artist + '. ' + t.alt; img.width = Math.round(c.w * fit); img.height = Math.round(c.h * fit); img.loading = 'lazy'; img.decoding = 'async';
    img.onerror = onFail;
    img.src = c.img; fig.appendChild(img);
    fig.appendChild(el('figcaption', '', esc(t.title + ' · ' + t.artist + ', ' + t.year)));
    return fig;
  }
  function evidence(c, t) {
    var d = el('details', 'rc-why'); d.appendChild(el('summary', '', esc(W.why)));
    d.appendChild(el('p', '', esc(t.why + ' ' + t.limit))); d.appendChild(sourceLine(W.study, doiUrl(c.doi), c.journal));
    d.appendChild(el('p', '', esc(W.view))); d.appendChild(sourceLine(W.study, doiUrl(VIEW_DOI), W.viewSrc));
    d.appendChild(sourceLine(W.art, metUrl(c.met), W.met));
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
    box.appendChild(el('div', 'rk-h', esc(W.head))); box.appendChild(el('p', 'rk-p', esc(W.lead)));
    var look = el('div', 'rc-see');
    look.appendChild(picture(c, t, function () { look.hidden = true; }));   /* offline: no picture, so no question about it; the action stays */
    look.appendChild(el('div', 'rc-k', esc(W.look))); look.appendChild(el('p', 'rc-look', esc(t.look)));
    card.appendChild(look);
    card.appendChild(el('div', 'rc-k', esc(W.do))); card.appendChild(el('b', 'rc-do', esc(t.todo)));
    if (t.safe) card.appendChild(el('p', 'rc-safe', esc(t.safe)));
    if (root.RORActions && root.RORActions.addItem) card.appendChild(addButton(c, t));
    card.appendChild(el('div', 'ob-note', esc(W.noChange))); card.appendChild(evidence(c, t));
    box.appendChild(card); return box;
  }

  var css = el('style', '');
  css.textContent = '.rc-block{text-align:left}.rc-card{background:var(--surface-2,#F6F6F6);border-radius:14px;padding:12px;margin-top:8px;display:grid;gap:6px;justify-items:start}' +
    '.rc-fig{margin:0 0 6px;width:100%}.rc-fig img{display:block;max-width:100%;height:auto;margin:0 auto;border-radius:8px}.rc-see{display:grid;gap:6px;width:100%}.rc-see[hidden]{display:none}' +
    '.rc-fig figcaption{font-size:12px;color:var(--muted,#5C5C66);margin-top:6px;text-align:center}' +
    '.rc-k{font-size:12px;font-weight:700;color:var(--muted,#5C5C66);margin-top:4px}.rc-card p{margin:0}.rc-look{font-size:14px;line-height:1.55}.rc-do{font-size:15px}' +
    '.rc-safe{font-size:13px;line-height:1.5}.rc-card .ob-note{margin-top:4px;width:100%;box-sizing:border-box;background:var(--surface,#fff)}' +
    '.rc-why{width:100%;font-size:13px;line-height:1.6;color:var(--muted,#5C5C66)}.rc-why summary{cursor:pointer;font-weight:700;padding:10px 0}.rc-why p{margin:0 0 6px}.rc-src a{color:inherit;text-decoration:underline}';
  if (doc.head && doc.head.appendChild) doc.head.appendChild(css);

  root.RORCare = { block: block };
})(typeof window !== 'undefined' ? window : globalThis);
