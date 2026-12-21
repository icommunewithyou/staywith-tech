/* Mind & relationships: the English word lists. Pure functions, text in, numbers out.
   Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert');

const W = require('../../site/assets/ror-mind-words.js');

test('the API is the same six functions', () => {
  assert.deepStrictEqual(Object.keys(W).sort(), ['countI', 'countNeg', 'countWe', 'isHarsh', 'isQuestion', 'words']);
});

test('countI counts first person singular words, with or without apostrophes', () => {
  assert.strictEqual(W.countI('I hate that I did it myself'), 3);
  assert.strictEqual(W.countI("I'm tired, my head hurts"), 2);
  assert.strictEqual(W.countI('im home and ive eaten'), 2);
  assert.strictEqual(W.countI('I\u2019ll call, I\u2019d like that'), 2, 'curly apostrophes');
  assert.strictEqual(W.countI('"Me?" Mine!'), 2);
  assert.strictEqual(W.countI('imma head out'), 1);
});

test('regression: countI skips words that only look like I-words', () => {
  ['I feel ill today', 'show your id', 'it is', 'mean time', 'mimes', 'item'].forEach((t) => {
    assert.strictEqual(W.countI(t), t === 'I feel ill today' ? 1 : 0, t);
  });
});

test('countWe counts we-words and let\u2019s', () => {
  assert.strictEqual(W.countWe("we should go, it's our turn"), 2);
  assert.strictEqual(W.countWe("Let's go! lets eat with us"), 3);
  assert.strictEqual(W.countWe("we're fine, we've been, we'll see, we'd love it"), 4);
  assert.strictEqual(W.countWe('ourselves and ours'), 2);
});

test('regression: countWe skips were, well, wed and US the country', () => {
  assert.strictEqual(W.countWe('we were well, wed in May'), 1);
  assert.strictEqual(W.countWe('I moved to the US last year'), 0);
  assert.strictEqual(W.countWe('COME WITH US'), 1, 'an all-caps message keeps us');
});

test('isQuestion by a question mark, even with emoji, laughter or ! after it', () => {
  assert.strictEqual(W.isQuestion('you ok?'), true);
  assert.strictEqual(W.isQuestion('you ok? \uD83D\uDE02'), true);
  assert.strictEqual(W.isQuestion('really?! lol'), true);
  assert.strictEqual(W.isQuestion('coming tonight? haha'), true);
  assert.strictEqual(W.isQuestion('see you tonight'), false);
  assert.strictEqual(W.isQuestion(''), false);
  assert.strictEqual(W.isQuestion(null), false);
});

test('isQuestion by the way the last sentence opens', () => {
  ['how are you', 'what time works', "where's the party", 'whats up', 'are you coming', 'can I call you',
    'did you eat', 'do you want pizza', 'is it raining', 'have you seen it', 'would they mind', "don't you think so",
    'ok. where are you', 'wanna grab lunch', 'is anyone up'].forEach((t) => assert.strictEqual(W.isQuestion(t), true, t));
});

test('regression: isQuestion does not take orders or statements as questions', () => {
  ['I can do it', 'do it now', 'have fun', 'have a good one', 'do the dishes', "don't worry", 'you are coming',
    'Can you send it.', 'is good', 'are fine', 'Are you coming? I am outside', 'thanks so much'].forEach((t) => {
    assert.strictEqual(W.isQuestion(t), false, t);
  });
});

test('isHarsh: profanity, insults and their disguised spellings', () => {
  ['fuck this', 'this is fucking stupid', 'f*ck off', 'what the fck', 'fuk u', 'sh1t', 'b!tch please', 'you a$$hole',
    'bullshit', 'motherfucker', 'stfu', 'gtfo', 'kys', 'f u c k you', 'you idiot', 'such a moron', 'dumbass',
    'piss off', "you're a bastard", 'SHIT!!!', '@ss', 'f.u.c.k'].forEach((t) => assert.strictEqual(W.isHarsh(t), true, t));
});

test('isHarsh: threats and phrases', () => {
  ['shut up', 'Shut UP already', 'kill yourself', 'go die', "I'll kill you", 'ill kill you', 'i will kill you',
    'go to hell', 'piece of shit', 'piece of crap', 'screw you', "you're stupid", 'f u', 'watch your back',
    'nobody likes you'].forEach((t) => assert.strictEqual(W.isHarsh(t), true, t));
});

test('regression: isHarsh leaves ordinary words alone', () => {
  ['Scunthorpe United won', 'a cocktail at the bar', 'please assess the class', 'a classic novel', 'reading Dickens',
    'shiitake mushrooms', 'shitake soup', 'hell yeah', 'what the hell', 'damn that is good', 'crap, I forgot',
    'kung fu panda', 'flame retardant', 'a passing grade', 'grasshopper', 'Massachusetts', 'assume nothing',
    'cockpit view', 'button up', 'shut the door', 'I could kill for a burger', 'this song kills', 'the US election',
    'hello there', 'pass the salt', 'title', 'analysis', 'therapist', 'mishit the ball', ''].forEach((t) => {
    assert.strictEqual(W.isHarsh(t), false, t);
  });
});

test('countNeg counts negative feeling words by stem', () => {
  assert.strictEqual(W.countNeg('so sad and lonely'), 2);
  assert.strictEqual(W.countNeg("I'm stressed, exhausted and worried"), 3);
  assert.strictEqual(W.countNeg('feeling anxious, depressed, hopeless'), 3);
  assert.strictEqual(W.countNeg('it hurts, I cried, tears everywhere'), 3);
  assert.strictEqual(W.countNeg('such a good day'), 0);
});

test('countNeg counts a few phrases on top of words', () => {
  assert.strictEqual(W.countNeg('I want to die'), 1);
  assert.strictEqual(W.countNeg('I hate myself'), 2, 'hate and the phrase');
});

test('regression: countNeg keeps look-alike words out', () => {
  ['a saddle for the horse', 'Madison Square', 'a painting class', 'crypto prices', 'phone number', 'fearless',
    'tear the paper', 'made it', 'hurtling down', 'Saddam', 'shameless plug'].forEach((t) => {
    assert.strictEqual(W.countNeg(t), 0, t);
  });
  assert.strictEqual(W.countNeg("I'm so mad"), 1);
});

test('words counts whitespace separated words', () => {
  assert.strictEqual(W.words('I ate  lunch\ntoday'), 4);
  assert.strictEqual(W.words('   '), 0);
  assert.strictEqual(W.words(''), 0);
  assert.strictEqual(W.words(null), 0);
});
