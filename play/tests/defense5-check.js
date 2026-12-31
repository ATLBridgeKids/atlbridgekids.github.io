'use strict';
/* Checks the "Defense 5: Counting as a Defender" lesson inside index.html: the deal is a real deal, every card answer is a card the player
   really holds, every multiple-choice answer exists, and every number in the right answers is re-derived from the deal.
   (The bridge claims - which card is best at each trick - were checked once with a double-dummy solver; see the comment at the top of the lesson.)
       node tests/defense5-check.js */
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const i = html.indexOf('BQ_LESSONS.defense5 ='); if (i < 0) throw new Error('lesson not found');
const start = html.lastIndexOf('<script>', i) + 8, end = html.indexOf('</script>', i);
const ctx = { BQ_LESSONS: {} }; vm.runInNewContext(html.slice(start, end), ctx);
const L = ctx.BQ_LESSONS.defense5, DEAL = L._deal;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const parse = (h) => { const p = h.split('.'); return { S: p[0], H: p[1], D: p[2], C: p[3] }; };
const H = {}; 'NESW'.split('').forEach((s) => (H[s] = parse(DEAL[s])));
const all = []; 'NESW'.split('').forEach((s) => { ok(Object.values(H[s]).join('').length === 13, s + ' has 13 cards'); 'SHDC'.split('').forEach((su) => H[s][su].split('').forEach((r) => all.push(su + r))); });
ok(new Set(all).size === 52, '52 different cards');
const PTS = { A: 4, K: 3, Q: 2, J: 1 }, hcp = (h) => Object.values(h).join('').split('').reduce((t, r) => t + (PTS[r] || 0), 0);
const RK = 'AKQJT98765432', rank = (r) => RK.indexOf(r);
ok(hcp(H.N) === 8 && hcp(H.E) === 9 && hcp(H.S) === 16 && hcp(H.W) === 7, 'HCP 8 / 9 / 16 / 7');
ok(40 - hcp(H.N) - hcp(H.E) === 23 && 23 - 17 === 6 && 23 - 15 === 8, '40 - 8 - 9 = 23; partner 6 to 8 after a 1NT opening');
ok(hcp(H.S) >= 15 && hcp(H.S) <= 17, 'South can open 1NT');
// the lead: West's fourth-best spade is the 2; Rule of 11
const ws = H.W.S.split(''); ok(ws.length === 4 && ws[3] === '2', 'the ♠2 is West’s fourth best');
const higher = (r, cards) => cards.split('').filter((x) => rank(x) < rank(r)).length;
ok(higher('2', H.N.S) + higher('2', H.E.S) + higher('2', H.S.S) === 9, 'Rule of 11: 11 - 2 = 9 higher spades in N+E+S');
ok(H.N.S.length === 3 && H.E.S.length === 3 && H.S.S.length === 3 && H.W.S.length === 4, 'spade lengths 3 / 3 / 3 / 4');
// step by step
const find = (txt) => { const s = L.steps.find((x) => x.q && x.q.includes(txt)); if (!s) throw new Error('no step: ' + txt); return s; };
const ans = (s) => (s.choices ? String(s.choices[s.a]) : s.a);
ok(ans(find('♥6 against 3NT')) === '5' && 11 - 6 === 5, 'rule of 11 with the 6');
ok(ans(find('leads the ♣4')) === '7' && 11 - 4 === 7, 'rule of 11 with the 4');
ok(ans(find('J 10 3 and you hold ♠ K 8 7')) === '1' && 11 - 5 - 2 - 3 === 1, 'example: declarer has one higher card');
ok(ans(find('How many tricks must the defenders win')) === '5' && 13 - 8 === 5, 'defenders need 5 tricks');
ok(ans(find('There are 40 HCP')) === '23', '23 points');
ok(ans(find('How many spades higher than the 2')) === '9', '9 higher spades');
ok(ans(find('How many spades does declarer have?')) === '3', 'declarer has 3 spades');
ok(ans(find('How many spades does PARTNER have')) === '4', 'partner has 4 spades');
ok(ans(find('How many spades does declarer have LEFT')) === '1' && 3 - 2 === 1, 'one spade left');
ok(ans(find('How many MORE tricks')) === '2' && 5 - 3 === 2, '2 more tricks');
ok(ans(find('diamonds does DECLARER have')) === '2', 'challenge answer');
// the ♦3 challenge deal: partner 4, dummy 4, you 3, declarer 2; 11 - 3 = 8 higher; you see 6
ok(11 - 3 - 3 - 3 === 2 && 13 - 4 - 4 - 3 === 2, 'challenge numbers');
// every pick/lead step: the right cards are in the hand shown, and the hand is East's own cards
let picks = 0;
L.steps.forEach((s, k) => {
  if (s.t === 'mc') { ok(Number.isInteger(s.a) && s.a >= 0 && s.a < s.choices.length, `step ${k}: mc answer exists`); ok(s.why && s.why.length > 10, `step ${k}: has an explanation`); }
  if (s.t === 'pickcard' || s.t === 'lead') {
    picks++; const hand = parse(s.cards);
    (Array.isArray(s.a) ? s.a : [s.a]).forEach((c) => ok(hand[c[0]].includes(c[1]), `step ${k}: ${c} is in the hand shown`));
    'SHDC'.split('').forEach((su) => hand[su].split('').forEach((r) => ok(H.E[su].includes(r), `step ${k}: ${su}${r} is one of East's cards`)));
    if (s.t === 'pickcard') { ok(s.trick.play.length >= 1, `step ${k}: a trick is in progress`); s.trick.play.forEach((c) => ok(all.includes(c), `step ${k}: played card ${c} exists`)); }
  }
});
ok(picks === 3, 'three card-play decisions');
// the played cards come from the right hands
const t1 = find('Partner leads the ♠2 and dummy plays the ♠3'); ok(t1.a[0] === 'SQ' && H.E.S.includes('Q') && H.W.S.includes('2') && H.N.S.includes('3'), 'trick 1 cards');
const t3 = find('switches to the ♥5'); ok(H.W.H.includes('5') && H.N.H.includes('K') && t3.a[0] === 'HA' && H.E.H.includes('A'), 'trick 3 cards');
ok(L.steps.filter((s) => s.challenge).length === 1, 'one challenge');
const graded = L.steps.filter((s) => s.t !== 'teach').length; ok(graded >= 17, `at least 17 graded steps (${graded})`);
console.log(`defense5: ${n - bad}/${n} checks passed (${graded} graded steps)`);
process.exit(bad ? 1 : 0);
