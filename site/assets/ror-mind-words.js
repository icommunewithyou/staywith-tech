/* staywith.tech — Mind & relationships: English word lists. Pure functions: text in, numbers out. Nothing here
   touches the page, storage or the network, so the same file runs in the page (window.RORMindWords) and in the
   Node tests.

   The vocabulary was collected by hand for this site. No sentence or word list from any dataset or corpus was
   copied into it.

   Matching works on whitespace-separated words. Each word is lowercased, curly apostrophes become straight ones and
   the punctuation around it is dropped ("I'm," -> "i'm"). I-words and we-words match the whole word. Negative
   feelings match a short stem at the start of a word (so "worried" and "worrying" both match "worr") or a whole
   word where a stem would catch ordinary words ("pain" but not "painting"). Harsh words are first un-disguised
   (f*ck, sh1t, b!tch, a$$hole) and then matched as whole words, stems, or, for the few that never occur inside an
   ordinary word, anywhere in the word ("bullshit"). Phrases ("shut up", "kill yourself") are matched on the
   cleaned word sequence with apostrophes removed, so "i'll kill you" and "ill kill you" read the same.

   Choices worth knowing:
   - "hell", "damn" and "crap" on their own are everyday emphasis, not counted; "go to hell" is.
   - Words that are slurs in one sense and ordinary in another ("chink in the armor", "spic and span") are left out.
   - "us" written in capitals inside a lower-case message is read as the country, not as a we-word.
   - Negation is not handled: "not sad" still counts "sad". The measure compares a person with their own past, so a
     steady habit like this cancels out. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RORMindWords = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CURLY = /[\u2018\u2019\u02BC\u0060\u00B4]/g;
  var EDGE_PUNCT = /^[^a-z0-9]+|[^a-z0-9]+$/g;
  var APOSTROPHE = /'/g;
  /* trailing bits that may follow a question mark: space, ! . … ~ ) emoji, variation selectors, joiners */
  var TRAIL_FILLER = /[\s!.\u2026~)\]*\u2600-\u27BF\uFE0F\u200D]+$|(?:[\uD83C-\uDBFF][\uDC00-\uDFFF])+$/;
  var TRAIL_LAUGH = /(?:\s+(?:lol|lmao|lmfao|rofl|xd|ha(?:ha)+h?|he(?:he)+|:\)|:d|;\)))+$/i;
  var QUESTION_MARK = /[?\uFF1F]$/;
  var SENTENCE_END = /[.!?\u2026\n]+/;
  var MAX_FILLER_ROUNDS = 4;
  var MIN_SPELLED = 3;

  /* ---------------------------------------------------------------- I and we */
  /* "ill" (sick) and "id" are left out on purpose; "im" and "ive" are almost always I'm and I've in chat */
  var I_WORDS = ['i', 'me', 'my', 'mine', 'myself', "i'm", 'im', "i've", 'ive', "i'd", "i'll", "i'ma", 'imma'];
  /* "were", "well" and "wed" are other words; "lets" is nearly always let's in chat */
  var WE_WORDS = ['we', 'us', 'our', 'ours', 'ourselves', 'ourself', "we're", "we've", 'weve', "we'd", "we'll",
    "let's", 'lets'];

  /* ---------------------------------------------------------------- questions without a question mark */
  /* a wh-word alone opens a question ("how cool" slips through, which is fine); so does a casual "wanna ..." */
  var WH_WORDS = ['what', 'why', 'how', 'when', 'where', 'who', 'whom', 'whose', 'which',
    'whats', 'hows', 'wheres', 'whos', 'whens', 'whys', 'wanna'];
  var AUX = ['does', 'did', 'are', 'is', 'was', 'were', 'can', 'could', 'would', 'will', 'should', 'has', 'shall',
    'may', 'might', 'dont', 'didnt', 'doesnt', 'cant', 'wont', 'isnt', 'arent', 'wasnt', 'werent', 'wouldnt',
    'couldnt', 'shouldnt', 'hasnt', 'havent'];
  /* "do" and "have" also start orders ("do it now", "have fun"), so they need a person after them */
  var AUX_PERSON = ['do', 'have'];
  var PERSON = ['you', 'u', 'ya', 'yall', 'we', 'they', 'he', 'she', 'i', 'your', 'ur'];
  var SUBJECT = PERSON.concat(['it', 'there', 'this', 'that', 'the', 'anyone', 'anybody', 'someone', 'somebody',
    'everyone', 'everybody']);

  /* ---------------------------------------------------------------- negative feelings */
  var NEG_STEMS = ['sad', 'lonel', 'lonesome', 'depress', 'anxi', 'worr', 'afraid', 'scared', 'scary', 'fear',
    'hurt', 'hate', 'angry', 'angri', 'upset', 'tired', 'exhausted', 'exhausting', 'exhaustion', 'hopeless',
    'worthless', 'useless', 'miserab', 'misery', 'stress', 'awful', 'terribl', 'horribl', 'nervous', 'panic',
    'guilt', 'ashamed', 'shame', 'regret', 'heartbr', 'brokenheart', 'grief', 'griev', 'suffer', 'overwhelm',
    'frustrat', 'annoy', 'irritat', 'disappoint', 'sorrow', 'unhappy', 'devastat', 'desperat', 'despair',
    'helpless', 'furious', 'gloom', 'dread', 'insecur', 'heartache', 'agony', 'agoniz', 'tearful', 'teary',
    'cried', 'crying', 'jealous', 'resentful', 'resentment'];
  /* whole words only: their stems would catch "crypto", "tear paper", "painting", "number", "madison" */
  var NEG_WORDS = ['cry', 'cries', 'crybaby', 'tears', 'pain', 'pains', 'painful', 'painfully', 'mad', 'madder',
    'maddest', 'drained', 'empty', 'emptiness', 'numb', 'numbness', 'alone', 'bored', 'rage', 'sobbing', 'sob'];
  var NEG_EXCEPTIONS = ['saddl', 'saddam', 'sadhu', 'sadie', 'fearless', 'hurtl', 'shameless'];
  /* each counts once, on top of its words */
  var NEG_PHRASES = ['want to die', 'wanna die', 'kill myself', 'end it all', 'cant go on', 'cant cope',
    'give up on everything', 'hate myself', 'hate my life'];

  /* ---------------------------------------------------------------- harsh words */
  /* never inside an ordinary word, so they count anywhere in a word ("bullshit", "motherfucker") */
  var HARSH_INSIDE = ['fuck', 'shit', 'cunt', 'bitch', 'motherf'];
  var HARSH_INSIDE_EXCEPTIONS = ['scunthorpe', 'shiitake', 'shitake', 'mishit'];
  /* at the start of a word, so endings match ("fucking", "bastards", "pissed") */
  var HARSH_STEMS = ['fuk', 'fck', 'fcuk', 'fuq', 'phuck', 'btch', 'biatch', 'bastard', 'asshole', 'arsehole',
    'asshat', 'asswipe', 'assclown', 'dickhead', 'dickface', 'douche', 'slut', 'whore', 'twat', 'wanker',
    'bollock', 'piss', 'cocksuck', 'idiot', 'moron', 'imbecil', 'retard', 'scumbag', 'dipshit', 'jackass',
    'dumbass', 'smartass', 'fatass', 'faggot', 'nigger', 'nigga', 'tranny', 'kike', 'wetback'];
  var HARSH_STEM_EXCEPTIONS = ['retardant', 'pissarro'];
  /* whole words only: as stems they would catch "assess", "cocktail", "dickens", "classic" */
  var HARSH_WORDS = ['ass', 'arse', 'dick', 'dicks', 'cock', 'fk', 'fu', 'sht', 'ahole', 'stfu', 'gtfo', 'kys',
    'wtf', 'mf', 'mfer', 'mofo', 'fag', 'fags', 'dyke', 'skank', 'hoe', 'hoes', 'thot'];
  /* on the word sequence with apostrophes removed */
  var HARSH_PHRASES = ['shut up', 'shut your mouth', 'kill yourself', 'go die', 'hope you die', 'die in a fire',
    'drop dead', 'ill kill you', 'i will kill you', 'gonna kill you', 'going to kill you', 'ill hurt you',
    'kick your ass', 'beat your ass', 'beat you up', 'watch your back', 'youre dead', 'you are dead',
    'go to hell', 'burn in hell', 'screw you', 'eff you', 'f you', 'f u', 'piece of crap', 'piece of garbage',
    'piece of trash', 'you stupid', 'youre stupid', 'you are stupid', 'ur stupid', 'youre so stupid', 'you jerk',
    'such a jerk', 'you prick', 'such a prick', 'you loser', 'youre a loser', 'youre pathetic', 'you are pathetic',
    'youre disgusting', 'you disgust me', 'nobody likes you', 'no one likes you'];
  /* "kung fu", "hoe the garden": a whole word that is ordinary right after these */
  var HARSH_WORD_OK_AFTER = { fu: ['kung'], hoe: ['garden', 'a', 'the'], hoes: ['garden', 'the'] };
  /* leetspeak and masks inside a word: sh1t, b!tch, a$$hole, @ss, f*ck, f.u.c.k */
  var LEET = { '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '$': 's', '5': 's', '0': 'o', '7': 't', '+': 't' };
  var HARSH_EDGE = /^[\s"'(\[{<.,;:?!\u2026*_~-]+|[\s"')\]}>.,;:?!\u2026*_~-]+$/g;

  function toSet(list) {
    var out = {};
    for (var i = 0; i < list.length; i++) out[list[i]] = true;
    return out;
  }
  var I_SET = toSet(I_WORDS);
  var WE_SET = toSet(WE_WORDS);
  var WH_SET = toSet(WH_WORDS);
  var AUX_SET = toSet(AUX);
  var AUX_PERSON_SET = toSet(AUX_PERSON);
  var PERSON_SET = toSet(PERSON);
  var SUBJECT_SET = toSet(SUBJECT);
  var NEG_WORD_SET = toSet(NEG_WORDS);
  var HARSH_WORD_SET = toSet(HARSH_WORDS);

  function tokens(text) {
    if (typeof text !== 'string' || !text) return [];
    return text.split(/\s+/).filter(function (s) { return s.length > 0; });
  }

  /* "I'm," -> "i'm"; "“Hello”" -> "hello" */
  function plain(word) { return word.toLowerCase().replace(CURLY, "'").replace(EDGE_PUNCT, ''); }
  /* plain without apostrophes: "don't" -> "dont" */
  function bare(word) { return plain(word).replace(APOSTROPHE, ''); }

  /* harsh spelling: masks and leetspeak inside the word become letters, everything else but letters goes */
  function squeeze(word) {
    var w = word.toLowerCase().replace(CURLY, "'").replace(HARSH_EDGE, ''), out = '';
    for (var i = 0; i < w.length; i++) {
      var c = w.charAt(i);
      if (c >= 'a' && c <= 'z') out += c;
      else if (LEET[c]) out += LEET[c];
    }
    return out;
  }

  function startsWithAny(word, stems) {
    for (var i = 0; i < stems.length; i++) if (word.indexOf(stems[i]) === 0) return true;
    return false;
  }
  function containsAny(word, parts) {
    for (var i = 0; i < parts.length; i++) if (word.indexOf(parts[i]) !== -1) return true;
    return false;
  }

  /* the cleaned word sequence padded with spaces, for phrase lookups */
  function phraseLine(list) {
    var words = [];
    for (var i = 0; i < list.length; i++) {
      var b = bare(list[i]);
      if (b) words.push(b);
    }
    return ' ' + words.join(' ') + ' ';
  }
  function countPhrases(line, phrases) {
    var n = 0;
    for (var i = 0; i < phrases.length; i++) {
      var p = ' ' + phrases[i] + ' ', at = line.indexOf(p);
      while (at !== -1) { n++; at = line.indexOf(p, at + p.length - 1); }
    }
    return n;
  }

  /* ---------------------------------------------------------------- counts */
  function countI(text) {
    var list = tokens(text), n = 0;
    for (var i = 0; i < list.length; i++) if (I_SET[plain(list[i])] === true) n++;
    return n;
  }

  /* "US" in capitals inside a message that has lower-case letters is the country */
  function isCountry(letters, text) { return letters === 'US' && /[a-z]/.test(text); }

  function countWe(text) {
    var list = tokens(text), n = 0;
    for (var i = 0; i < list.length; i++) {
      if (WE_SET[plain(list[i])] === true && !isCountry(list[i].replace(/[^A-Za-z]/g, ''), text)) n++;
    }
    return n;
  }

  function countNeg(text) {
    var list = tokens(text), n = 0;
    for (var i = 0; i < list.length; i++) {
      var w = bare(list[i]);
      if (!w) continue;
      if (NEG_WORD_SET[w] === true) n++;
      else if (startsWithAny(w, NEG_STEMS) && !startsWithAny(w, NEG_EXCEPTIONS)) n++;
    }
    return n + countPhrases(phraseLine(list), NEG_PHRASES);
  }

  function words(text) { return tokens(text).length; }

  /* ---------------------------------------------------------------- questions */
  function stripTail(text) {
    var s = text, prev = null;
    for (var i = 0; i < MAX_FILLER_ROUNDS && s !== prev; i++) {
      prev = s;
      s = s.replace(TRAIL_FILLER, '').replace(TRAIL_LAUGH, '');
    }
    return s;
  }

  function startsLikeQuestion(sentence) {
    var list = tokens(sentence);
    if (!list.length) return false;
    var first = bare(list[0]), next = list.length > 1 ? bare(list[1]) : '';
    if (WH_SET[first] === true) return true;
    if (AUX_PERSON_SET[first] === true) return PERSON_SET[next] === true;
    return AUX_SET[first] === true && SUBJECT_SET[next] === true;
  }

  /* a question mark at the end (after emoji, "!", "lol"), or a last sentence that opens like a question and does
     not end with a full stop */
  function isQuestion(text) {
    if (typeof text !== 'string') return false;
    var s = stripTail(text);
    if (QUESTION_MARK.test(s)) return true;
    if (/\.\s*$/.test(text.replace(/\s+$/, '')) && !/\.\.+\s*$/.test(text)) return false;
    var parts = s.split(SENTENCE_END).filter(function (p) { return /\S/.test(p); });
    return parts.length > 0 && startsLikeQuestion(parts[parts.length - 1]);
  }

  /* ---------------------------------------------------------------- harsh */
  function wordOkAfter(w, prev) {
    var ok = HARSH_WORD_OK_AFTER[w];
    return !!ok && ok.indexOf(prev) !== -1;
  }

  function isHarshWord(w, prev) {
    if (!w) return false;
    if (HARSH_WORD_SET[w] === true) return !wordOkAfter(w, prev);
    if (startsWithAny(w, HARSH_STEMS) && !startsWithAny(w, HARSH_STEM_EXCEPTIONS)) return true;
    return containsAny(w, HARSH_INSIDE) && !containsAny(w, HARSH_INSIDE_EXCEPTIONS);
  }

  /* "f u c k" spelled out one letter at a time */
  function spelledOut(list) {
    var run = '';
    for (var i = 0; i <= list.length; i++) {
      var w = i < list.length ? squeeze(list[i]) : '';
      if (w.length === 1) { run += w; continue; }
      if (run.length >= MIN_SPELLED && isHarshWord(run, '')) return true;
      run = '';
    }
    return false;
  }

  function isHarsh(text) {
    var list = tokens(text);
    if (!list.length) return false;
    var prev = '';
    for (var i = 0; i < list.length; i++) {
      if (isHarshWord(squeeze(list[i]), prev)) return true;
      prev = bare(list[i]);
    }
    return spelledOut(list) || countPhrases(phraseLine(list), HARSH_PHRASES) > 0;
  }

  return { countI: countI, countWe: countWe, isQuestion: isQuestion, isHarsh: isHarsh, countNeg: countNeg, words: words };
});
