/* ROR Labs — covering what should not be in a public photo, on this device, before it is sent anywhere:
   house numbers (found with the text reader already kept on this site under /assets/ocr/) and faces (found with the
   face finder kept on this site under /assets/face/, or the browser's own where that one cannot start). What is found is only a start: the person sees every photo with the
   covered areas marked, can drag over anything that was missed and tap a cover to take it away.
   A cover is one flat colour (the area's own average), painted into the picture itself: nothing under it is sent.
   window.RORRedact: find(canvas) → Promise<{boxes, faces, numbers}>, editor(canvas, boxes, lang) → {node, boxes()}, apply(canvas, boxes). */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RORRedact = api;
})(typeof window !== 'undefined' ? window : this, function (win) {
  'use strict';
  var OCR = '/assets/ocr/';
  var FACE_PATHS = { bundle: '/assets/face/vision_bundle.esm.js', loader: '/assets/face/wasm/vision_wasm_internal.js', binary: '/assets/face/wasm/vision_wasm_internal.wasm', model: '/assets/face/blaze_face_short_range.tflite' };
  var TEXT_PATHS = { lib: '/assets/text/ort.wasm.min.esm.js', glue: '/assets/text/ort-wasm-simd-threaded.esm.js', binary: '/assets/text/ort-wasm-simd-threaded.wasm', model: '/assets/text/text-det.onnx' };
  var TEXT_SIDE = 960, TEXT_STEP = 32;      /* what the text finder was made for: long side up to 960, sides in steps of 32 */
  var TEXT_CUT = 0.3, TEXT_SURE = 0.5;      /* a point counts as writing from 0.3; a patch is kept when its points average 0.5 */
  var TEXT_MIN_AREA = 10, TEXT_GROW = 1.6;  /* the finder marks the core of a line: the patch is grown back by area × 1.6 / edge */
  var TEXT_MEAN = [0.485, 0.456, 0.406], TEXT_STD = [0.229, 0.224, 0.225];
  var READ_SURE = 70, WORD_LETTERS = 3;     /* a line stays uncovered only when read this surely and holding this many letters */
  var TEXT_MAX = 30;                        /* patches read per photo, largest first */
  var LINE_HEIGHT = 64, LINE_MAX_WIDTH = 1600, LINE_PAD = 0.15, GROW_LINE = 0.08;
  var FACE_SURE = 0.75, FACE_PAIR = 0.5, FACE_MANY = 0.4;   /* the surest score needed when 1, 2, 3 or more parts found it */
  var FACE_MIN = 0.3;           /* the finder's own 0–1 score; a cover too many is only one tap to remove */
  var SAME_SHARE = 0.5;         /* two boxes sharing this much of their joint area are one face */
  var TILE_SPLITS = [2, 4];
  var TILE_FROM = 640;          /* a picture with a side this long is also looked over in parts */
  var MIN_CONF = 60;            /* the reader's own 0–100 score; below this a "number" is more often a crack or a shadow */
  var WORD_MAX = 8;
  var GROW_NUMBER = 0.3, GROW_FACE = 0.25;
  var TOO_BIG = 0.25;           /* a "word" over a quarter of the picture is a misread, not a house number */
  var BLOCKS = 1;               /* one flat colour: a mosaic of a short number can still be guessed */
  var KEY_STEP = 0.02, KEY_BOX = [0.3, 0.2];
  var MIN_DRAG = 12;
  var READ_MS = 45000;

  var TEXT = {
    en: {
      looking: function (i, n) { return 'Looking for faces and house numbers in photo ' + i + ' of ' + n + '…'; },
      found: function (n) { return n === 0 ? 'Nothing was covered automatically.' : n === 1 ? '1 area was covered automatically.' : n + ' areas were covered automatically.'; },
      noFaces: 'Faces could not be looked for on this device. Cover any face yourself.',
      failed: 'The automatic check did not run. Cover faces and house numbers yourself.',
      how: 'Check every photo. To cover a face, a house number or a licence plate, press “Cover an area” and drag over it. Tap a cover to remove it.',
      draw: 'Cover an area', drawing: 'Drag on the photo', add: 'Add a cover in the middle', keys: 'Cover. Arrow keys move it, Shift and arrow keys change its size, Enter removes it.',
      remove: 'Remove this cover', photo: function (i) { return 'Photo ' + i; }
    },
    ko: {
      looking: function (i, n) { return '사진 ' + n + '장 중 ' + i + '번째에서 얼굴과 번지수를 찾는 중…'; },
      found: function (n) { return n === 0 ? '자동으로 가린 곳이 없어요.' : '자동으로 ' + n + '곳을 가렸어요.'; },
      noFaces: '이 기기에서는 얼굴을 찾아보지 못했어요. 얼굴은 직접 가려 주세요.',
      failed: '자동 확인이 되지 않았어요. 얼굴과 번지수를 직접 가려 주세요.',
      how: '사진을 모두 확인해 주세요. 얼굴, 번지수, 번호판을 가리려면 “가릴 곳 그리기”를 누르고 그 위를 끌어 주세요. 가린 곳을 누르면 지워져요.',
      draw: '가릴 곳 그리기', drawing: '사진 위를 끌어 주세요', add: '가운데에 가림 추가', keys: '가림. 방향키로 옮기고, Shift와 방향키로 크기를 바꾸고, Enter로 지워요.',
      remove: '이 가림 지우기', photo: function (i) { return '사진 ' + i; }
    }
  };

  /* ---- pure helpers ---- */
  function numberWord(text) {
    if (typeof text !== 'string') return false;
    var s = text.replace(/[^0-9A-Za-z]/g, '');
    if (!s.length || s.length > WORD_MAX) return false;
    var digits = s.replace(/[^0-9]/g, '').length;
    return digits === s.length || (digits >= 2 && digits * 2 >= s.length);
  }
  function wordsOf(data) {
    var out = [];
    var blocks = data && Array.isArray(data.blocks) ? data.blocks : [];
    blocks.forEach(function (b) { (b && Array.isArray(b.paragraphs) ? b.paragraphs : []).forEach(function (p) { (p && Array.isArray(p.lines) ? p.lines : []).forEach(function (l) { (l && Array.isArray(l.words) ? l.words : []).forEach(function (w) {
      var bb = w && w.bbox;
      if (!bb || typeof w.text !== 'string') return;
      var width = bb.x1 - bb.x0, height = bb.y1 - bb.y0;
      if (!(width > 0) || !(height > 0)) return;
      out.push({ text: w.text, conf: +w.confidence || 0, x: bb.x0, y: bb.y0, w: width, h: height });
    }); }); }); });
    return out;
  }
  function grow(box, w, h, ratio) {
    if (!box || !isFinite(box.x) || !isFinite(box.y) || !(box.w > 0) || !(box.h > 0)) return null;
    var x0 = Math.max(0, Math.floor(box.x - box.w * ratio)), y0 = Math.max(0, Math.floor(box.y - box.h * ratio));
    var x1 = Math.min(w, Math.ceil(box.x + box.w + box.w * ratio)), y1 = Math.min(h, Math.ceil(box.y + box.h + box.h * ratio));
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }
  function numberBoxes(words, w, h) {
    return words.filter(function (x) { return x.conf >= MIN_CONF && numberWord(x.text) && x.w * x.h <= TOO_BIG * w * h; })
      .map(function (x) { var g = grow(x, w, h, GROW_NUMBER); return g ? { x: g.x, y: g.y, w: g.w, h: g.h, kind: 'number' } : null; }).filter(Boolean);
  }
  function textInputSize(w, h) {
    var k = Math.min(1, TEXT_SIDE / Math.max(w, h));
    var fit = function (v) { return Math.max(TEXT_STEP, Math.round(v * k / TEXT_STEP) * TEXT_STEP); };
    return [fit(w), fit(h)];
  }
  /* prob: the finder's answer, one value per point of its W × H picture. Touching points over the cut are one patch. */
  function textRegions(prob, W, H, kx, ky) {
    var seen = new Uint8Array(W * H), out = [], stack = [];
    for (var start = 0; start < W * H; start++) {
      if (seen[start] || !(prob[start] >= TEXT_CUT)) continue;
      var x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0, sum = 0;
      stack.push(start); seen[start] = 1;
      while (stack.length) {
        var i = stack.pop(), x = i % W, y = (i - x) / W;
        n++; sum += prob[i];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        var next = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
        for (var j = 0; j < 4; j++) { var q = next[j]; if (q >= 0 && !seen[q] && prob[q] >= TEXT_CUT) { seen[q] = 1; stack.push(q); } }
      }
      if (n < TEXT_MIN_AREA || sum / n < TEXT_SURE) continue;
      var bw = x1 - x0 + 1, bh = y1 - y0 + 1, d = bw * bh * TEXT_GROW / (2 * (bw + bh));
      var g = grow({ x: (x0 - d) * kx, y: (y0 - d) * ky, w: (bw + 2 * d) * kx, h: (bh + 2 * d) * ky }, Math.round(W * kx), Math.round(H * ky), 0);
      if (g) out.push(g);
    }
    return out;
  }
  /* The reader often misreads writing on walls and signs, so a line is covered unless it was read with confidence as plain
     words: a house number read wrongly is covered too. The person can take a cover off again. */
  function coverLine(text, confidence) {
    if (typeof text !== 'string' || !(confidence >= READ_SURE)) return true;
    return /[0-9]/.test(text) || text.replace(/[^A-Za-z]/g, '').length < WORD_LETTERS;
  }
  /* the area becomes one flat colour, the average of what was there */
  function cover(ctx, box) {
    var cols = Math.min(BLOCKS, box.w), rows = Math.min(BLOCKS, box.h);
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var x0 = box.x + Math.round(c * box.w / cols), x1 = box.x + Math.round((c + 1) * box.w / cols);
      var y0 = box.y + Math.round(r * box.h / rows), y1 = box.y + Math.round((r + 1) * box.h / rows);
      if (x1 <= x0 || y1 <= y0) continue;
      var d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data, n = d.length / 4, sr = 0, sg = 0, sb = 0;
      for (var i = 0; i < d.length; i += 4) { sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; }
      ctx.fillStyle = 'rgb(' + Math.round(sr / n) + ',' + Math.round(sg / n) + ',' + Math.round(sb / n) + ')';
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }
  /* the whole picture, then half-size and quarter-size parts, each row and column overlapping the next by half: the finder
     is made for faces that fill much of what it sees, and a face on a seam is whole in the neighbouring part */
  function faceTiles(w, h) {
    var all = [{ x: 0, y: 0, w: w, h: h }];
    if (Math.max(w, h) < TILE_FROM) return all;
    TILE_SPLITS.forEach(function (n) {
      var tw = Math.round(w / n), th = Math.round(h / n), steps = 2 * n - 1;
      for (var r = 0; r < steps; r++) for (var c = 0; c < steps; c++) all.push({ x: Math.round(c * (w - tw) / (steps - 1)), y: Math.round(r * (h - th) / (steps - 1)), w: tw, h: th });
    });
    return all;
  }
  /* a face found inside a part, as a cover in the whole picture */
  function faceBox(b, tile, w, h) {
    if (!b || !tile) return null;
    var g = grow({ x: tile.x + b.originX, y: tile.y + b.originY, w: b.width, h: b.height }, w, h, GROW_FACE);
    return g ? { x: g.x, y: g.y, w: g.w, h: g.h, kind: 'face' } : null;
  }
  /* the parts overlap, so one face is often found more than once: a box that mostly lies on one already kept is dropped */
  function distinct(boxes) {
    var kept = [];
    boxes.forEach(function (b) {
      var isRepeat = kept.some(function (k) {
        var w = Math.min(k.x + k.w, b.x + b.w) - Math.max(k.x, b.x), h = Math.min(k.y + k.h, b.y + b.h) - Math.max(k.y, b.y);
        if (w <= 0 || h <= 0) return false;
        return w * h >= SAME_SHARE * (k.w * k.h + b.w * b.h - w * h);
      });
      if (!isRepeat) kept.push(b);
    });
    return kept;
  }
  /* The finder also "finds" faces in round ornaments and carved stone, usually once and without much certainty. A find is
     kept when the finder is sure of it, or when overlapping parts of the photo agree on it. The surest box of each is used. */
  function sureFaces(hits) {
    var groups = [];
    hits.filter(function (h) { return h && h.box && isFinite(h.score); })
      .sort(function (a, b) { return b.score - a.score; })
      .forEach(function (h) {
        var mine = groups.filter(function (g) { return distinct([g.best.box, h.box]).length === 1; })[0];
        if (mine) mine.seen += 1; else groups.push({ best: h, seen: 1 });
      });
    return groups.filter(function (g) {
      return g.best.score >= FACE_SURE || (g.seen >= 2 && g.best.score >= FACE_PAIR) || (g.seen >= 3 && g.best.score >= FACE_MANY);
    }).map(function (g) { return g.best.box; });
  }
  function apply(canvas, boxes) { var ctx = canvas.getContext('2d'); (boxes || []).forEach(function (b) { cover(ctx, b); }); }

  var api = { TEXT: TEXT, TEXT_PATHS: TEXT_PATHS, textInputSize: textInputSize, textRegions: textRegions, coverLine: coverLine, sortLines: sortLines, FACE_PATHS: FACE_PATHS, faceTiles: faceTiles, faceBox: faceBox, distinct: distinct, sureFaces: sureFaces, numberWord: numberWord, wordsOf: wordsOf, grow: grow, numberBoxes: numberBoxes, cover: cover, apply: apply };
  var doc = win && win.document;
  if (!doc || !doc.createElement) return api;

  /* ---- finding ---- */
  var loading = null, worker = null;
  function within(p, ms) { return new Promise(function (res, rej) { var t = win.setTimeout(function () { rej(new Error('timeout')); }, ms); p.then(function (v) { win.clearTimeout(t); res(v); }, function (e) { win.clearTimeout(t); rej(e); }); }); }
  function reader(mode) { return readerWorker().then(function (w) { return Promise.resolve(w.setParameters({ tessedit_pageseg_mode: mode })).then(function () { return w; }); }); }
  function readerWorker() {
    if (worker) return Promise.resolve(worker);
    if (!loading) loading = new Promise(function (res, rej) {
      if (win.Tesseract) return res();
      var s = doc.createElement('script'); s.src = OCR + 'tesseract.min.js'; s.onload = function () { res(); }; s.onerror = function () { rej(new Error('load')); };
      doc.head.appendChild(s);
    }).then(function () {
      if (!win.Tesseract) throw new Error('load');
      return within(win.Tesseract.createWorker('eng', 1, { workerPath: OCR + 'worker.min.js', corePath: OCR + 'core', langPath: OCR + 'lang', workerBlobURL: false }), READ_MS);
    }).then(function (w) { worker = w; return w; });
    loading.catch(function () { loading = null; });
    return loading;
  }
  var finding = null, texting = null;
  function done() {
    var w = worker; worker = null; loading = null; if (w) Promise.resolve(w.terminate()).catch(function () { /* it is gone either way */ });
    var t = texting; texting = null; if (t) t.then(function (x) { return x.session.release(); }).catch(function () { /* it never started */ });
    var f = finding; finding = null; if (f) f.then(function (d) { d.close(); }).catch(function () { /* it never started */ });
  }
  /* the face finder: its code, its engine and its model all come from this site */
  function finder() {
    if (!finding) {
      finding = within(import(FACE_PATHS.bundle).then(function (m) {
        return m.FaceDetector.createFromOptions({ wasmLoaderPath: FACE_PATHS.loader, wasmBinaryPath: FACE_PATHS.binary },
          { baseOptions: { modelAssetPath: FACE_PATHS.model, delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: FACE_MIN });
      }), READ_MS);
      finding.catch(function () { finding = null; });
    }
    return finding;
  }
  function part(canvas, t) {
    if (t.w === canvas.width && t.h === canvas.height) return canvas;
    var c = doc.createElement('canvas'); c.width = t.w; c.height = t.h;
    c.getContext('2d').drawImage(canvas, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
    return c;
  }
  function facesHere(canvas) {
    return finder().then(function (d) {
      var out = [];
      faceTiles(canvas.width, canvas.height).forEach(function (t) {
        var r = d.detect(part(canvas, t));
        ((r && r.detections) || []).forEach(function (x) {
          var b = faceBox(x && x.boundingBox, t, canvas.width, canvas.height), c = x && x.categories && x.categories[0];
          if (b) out.push({ box: b, score: c ? c.score : NaN });
        });
      });
      return sureFaces(out);
    });
  }
  /* the text finder: says where writing is in a photo of a street or a wall; its code, engine and model come from this site */
  function textFinder() {
    if (!texting) {
      texting = within(import(TEXT_PATHS.lib).then(function (ort) {
        ort.env.wasm.wasmPaths = { mjs: TEXT_PATHS.glue, wasm: TEXT_PATHS.binary };
        ort.env.wasm.numThreads = 1;
        return ort.InferenceSession.create(TEXT_PATHS.model, { executionProviders: ['wasm'] }).then(function (session) { return { ort: ort, session: session }; });
      }), READ_MS);
      texting.catch(function () { texting = null; });
    }
    return texting;
  }
  function scaled(source, sx, sy, sw, sh, w, h) {
    var c = doc.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    return c;
  }
  function linesIn(canvas) {
    return textFinder().then(function (t) {
      var size = textInputSize(canvas.width, canvas.height), W = size[0], H = size[1], n = W * H;
      var px = scaled(canvas, 0, 0, canvas.width, canvas.height, W, H).getContext('2d').getImageData(0, 0, W, H).data;
      /* the model was taught on pictures in blue-green-red order */
      var input = new Float32Array(3 * n);
      for (var i = 0; i < n; i++) for (var ch = 0; ch < 3; ch++) input[ch * n + i] = (px[i * 4 + (2 - ch)] / 255 - TEXT_MEAN[ch]) / TEXT_STD[ch];
      var feeds = {}; feeds[t.session.inputNames[0]] = new t.ort.Tensor('float32', input, [1, 3, H, W]);
      return within(t.session.run(feeds), READ_MS).then(function (out) {
        var map = out[t.session.outputNames[0]];
        return textRegions(map.data, W, H, canvas.width / W, canvas.height / H);
      });
    });
  }
  function sortLines(lines, max) {
    var bySize = lines.slice().sort(function (a, b) { return b.w * b.h - a.w * a.h; });
    return { read: bySize.slice(0, max), unread: bySize.slice(max) };
  }
  /* each line the finder marked is cut out, made a readable size and read as one line. A line that is not read, because
     there are too many or the reader failed on it, is covered. Where the finder sees no writing at all the old way looks. */
  function numbersByLine(canvas) {
    return linesIn(canvas).then(function (lines) {
      if (!lines.length) return numbersLoose(canvas);
      var parts = sortLines(lines, TEXT_MAX), out = [];
      var cover = function (line) { var g = grow(line, canvas.width, canvas.height, GROW_LINE); if (g) out.push({ x: g.x, y: g.y, w: g.w, h: g.h, kind: 'number' }); };
      parts.unread.forEach(cover);
      return reader('7').then(function (w) {
        return parts.read.reduce(function (p, line) {
          return p.then(function () {
            var cut = grow(line, canvas.width, canvas.height, LINE_PAD) || line, k = LINE_HEIGHT / cut.h;
            var crop = scaled(canvas, cut.x, cut.y, cut.w, cut.h, Math.max(1, Math.min(LINE_MAX_WIDTH, Math.round(cut.w * k))), LINE_HEIGHT);
            return within(w.recognize(crop), READ_MS).then(function (r) {
              if (coverLine(String((r && r.data && r.data.text) || '').trim(), r && r.data && r.data.confidence)) cover(line);
            }, function () { cover(line); });
          });
        }, Promise.resolve()).then(function () { return out; });
      });
    });
  }
  /* without the text finder: the reader looks at the whole photo for loose words, which it often misses */
  function numbersLoose(canvas) {
    return reader('11').then(function (w) { return within(w.recognize(canvas, {}, { blocks: true }), READ_MS); })
      .then(function (r) { return numberBoxes(wordsOf(r && r.data), canvas.width, canvas.height); });
  }
  function numbersIn(canvas) { return numbersByLine(canvas).then(null, function () { return numbersLoose(canvas); }); }
  function facesIn(canvas) { return facesHere(canvas).then(null, function () { return browserFaces(canvas); }); }
  function browserFaces(canvas) {
    if (typeof win.FaceDetector !== 'function') return Promise.resolve(null);
    return Promise.resolve().then(function () { return new win.FaceDetector({ fastMode: false, maxDetectedFaces: 20 }).detect(canvas); })
      .then(function (list) {
        return (list || []).map(function (f) { var b = f && f.boundingBox; var g = b ? grow({ x: b.x, y: b.y, w: b.width, h: b.height }, canvas.width, canvas.height, GROW_FACE) : null; return g ? { x: g.x, y: g.y, w: g.w, h: g.h, kind: 'face' } : null; }).filter(Boolean);
      }, function () { return null; });
  }
  /* boxes found in this picture; `faces` and `numbers` say whether each finder could run at all */
  function find(canvas) {
    return Promise.all([facesIn(canvas), numbersIn(canvas).then(function (b) { return b; }, function () { return null; })]).then(function (r) {
      return { boxes: (r[0] || []).concat(r[1] || []), faces: r[0] !== null, numbers: r[1] !== null };
    });
  }

  /* ---- looking and correcting ---- */
  var styled = false;
  function style() {
    if (styled) return; styled = true;
    var s = doc.createElement('style');
    s.textContent = '.rd{position:relative;user-select:none;-webkit-user-select:none;border-radius:12px;overflow:hidden;background:var(--surface-2,#eee)}.rd.rd-on{touch-action:none;cursor:crosshair;outline:3px solid var(--blue,#3F39FC)}.rd-tools{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px}' +
      '.rd canvas{display:block;width:100%;height:auto}' +
      '.rd-box{position:absolute;border:2px solid #fff;outline:2px solid #141414;background:rgba(20,20,20,.72);padding:0;margin:0;cursor:pointer;min-width:0;min-height:0}' +
      '.rd-box:focus-visible{outline:3px solid var(--blue,#3F39FC)}.rd-draw{position:absolute;border:2px dashed #fff;outline:1px solid #141414;pointer-events:none}';
    doc.head.appendChild(s);
  }
  /* The page scrolls over a photo as usual. Drawing with a finger starts only after “Cover an area” is pressed (a mouse can
     always draw); “Add a cover in the middle” and the arrow keys do the same without dragging. */
  function editor(canvas, found, lang, label) {
    style();
    var T = TEXT[lang === 'ko' ? 'ko' : 'en'], boxes = (found || []).slice(), wrap = doc.createElement('div'), node = doc.createElement('div'), tools = doc.createElement('div');
    wrap.className = 'rd'; wrap.appendChild(canvas);
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', label || '');
    tools.className = 'rd-tools'; node.appendChild(tools); node.appendChild(wrap);
    var isDrawing = false;
    function tool(text, onTap) { var b = doc.createElement('button'); b.type = 'button'; b.className = 'hz-btn'; b.textContent = text; b.addEventListener('click', onTap); tools.appendChild(b); return b; }
    var drawB = tool(T.draw, function () { setDrawing(!isDrawing); });
    function setDrawing(on) { isDrawing = on; wrap.classList.toggle('rd-on', on); drawB.setAttribute('aria-pressed', on ? 'true' : 'false'); drawB.textContent = on ? T.drawing : T.draw; }
    setDrawing(false);
    tool(T.add, function () {
      var w = Math.round(canvas.width * KEY_BOX[0]), h = Math.round(canvas.height * KEY_BOX[1]);
      var made = { x: Math.round((canvas.width - w) / 2), y: Math.round((canvas.height - h) / 2), w: w, h: h, kind: 'hand' };
      boxes.push(made); draw(made);
    });
    function nudged(b, e) {
      var dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!dx && !dy) return null;
      var sx = Math.max(1, Math.round(canvas.width * KEY_STEP)), sy = Math.max(1, Math.round(canvas.height * KEY_STEP));
      var next = e.shiftKey ? { x: b.x, y: b.y, w: b.w + dx * sx, h: b.h + dy * sy } : { x: Math.min(Math.max(0, b.x + dx * sx), canvas.width - b.w), y: Math.min(Math.max(0, b.y + dy * sy), canvas.height - b.h), w: b.w, h: b.h };
      var g = grow(next, canvas.width, canvas.height, 0);
      return g && g.w >= sx && g.h >= sy ? { x: g.x, y: g.y, w: g.w, h: g.h, kind: b.kind } : b;
    }
    function pct(v, of) { return (100 * v / of) + '%'; }
    function draw(focusOn) {
      Array.prototype.slice.call(wrap.querySelectorAll('.rd-box')).forEach(function (n) { n.remove(); });
      boxes.forEach(function (b) {
        var n = doc.createElement('button'); n.type = 'button'; n.className = 'rd-box'; n.setAttribute('aria-label', T.keys);
        n.addEventListener('keydown', function (e) { var next = nudged(b, e); if (!next) return; e.preventDefault(); boxes = boxes.map(function (x) { return x === b ? next : x; }); draw(next); });
        n.style.left = pct(b.x, canvas.width); n.style.top = pct(b.y, canvas.height); n.style.width = pct(b.w, canvas.width); n.style.height = pct(b.h, canvas.height);
        n.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        n.addEventListener('click', function (e) { e.stopPropagation(); boxes = boxes.filter(function (x) { return x !== b; }); draw(); });
        wrap.appendChild(n);
        if (b === focusOn) n.focus();
      });
    }
    var from = null, ghost = null;
    function at(e) { var r = wrap.getBoundingClientRect(); return { x: Math.min(r.width, Math.max(0, e.clientX - r.left)), y: Math.min(r.height, Math.max(0, e.clientY - r.top)), w: r.width, h: r.height }; }
    wrap.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (!isDrawing && e.pointerType !== 'mouse') return;
      from = at(e); ghost = doc.createElement('div'); ghost.className = 'rd-draw'; wrap.appendChild(ghost);
      try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* the drag still works inside the picture */ }
      e.preventDefault();
    });
    wrap.addEventListener('pointermove', function (e) {
      if (!from) return;
      var p = at(e); ghost.style.left = Math.min(from.x, p.x) + 'px'; ghost.style.top = Math.min(from.y, p.y) + 'px'; ghost.style.width = Math.abs(p.x - from.x) + 'px'; ghost.style.height = Math.abs(p.y - from.y) + 'px';
    });
    function end(e) {
      if (!from) return;
      var p = at(e), a = from; from = null; if (ghost) { ghost.remove(); ghost = null; }
      if (Math.abs(p.x - a.x) < MIN_DRAG || Math.abs(p.y - a.y) < MIN_DRAG) return;
      var k = canvas.width / p.w;
      var g = grow({ x: Math.min(a.x, p.x) * k, y: Math.min(a.y, p.y) * k, w: Math.abs(p.x - a.x) * k, h: Math.abs(p.y - a.y) * k }, canvas.width, canvas.height, 0);
      if (g) { boxes.push({ x: g.x, y: g.y, w: g.w, h: g.h, kind: 'hand' }); draw(); }
      setDrawing(false);
    }
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', function () { from = null; if (ghost) { ghost.remove(); ghost = null; } });
    draw();
    return { node: node, boxes: function () { return boxes.slice(); } };
  }

  api.find = find; api.done = done; api.editor = editor;
  return api;
});
