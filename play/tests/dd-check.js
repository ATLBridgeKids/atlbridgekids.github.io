'use strict';
/* The endgame solver (ddSolve) must agree with a plain brute-force search on random endings.   node tests/dd-check.js */
const path = require('path'), { loadEngine } = require('./engine-load');
const P = loadEngine(path.join(__dirname, '..', 'index.html'));
function brute(hands, trump, leader, declSide) {
  const h = {}; P.SEATS.forEach((s) => (h[s] = hands[s].slice()));
  function play(ld, tr) {
    if (!tr.length && !h[ld].length) return 0;
    const seat = tr.length ? P.nextSeat(tr[0].seat, tr.length) : ld;
    const led = tr.length ? tr[0].card[0] : null;
    let L = led ? h[seat].filter((c) => c[0] === led) : []; if (!L.length) L = h[seat].slice();
    const isDecl = P.sideOf(seat) === declSide; let best = isDecl ? -1 : 99;
    for (const c of L) {
      const i = h[seat].indexOf(c); h[seat].splice(i, 1);
      const t2 = tr.concat({ seat, card: c });
      let v;
      if (t2.length === 4) { const w = P.currentWinner(t2, trump); v = (P.sideOf(w.seat) === declSide ? 1 : 0) + play(w.seat, []); } else v = play(0, t2);
      h[seat].splice(i, 0, c);
      if (isDecl ? v > best : v < best) best = v;
    }
    return best;
  }
  return play(leader, []);
}
const rnd = P.rng(77); let bad = 0, n = 0;
for (let d = 0; d < 300; d++) {
  const k = 2 + Math.floor(rnd() * 3);                          // 2 to 4 cards each
  const deck = P.dealHands(rnd); const all = [].concat(...P.SEATS.map((s) => deck[s]));
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  const hands = {}; P.SEATS.forEach((s, i) => (hands[s] = all.slice(i * k, i * k + k)));
  const trump = [null, 'S', 'H', 'D', 'C'][Math.floor(rnd() * 5)], leader = P.SEATS[Math.floor(rnd() * 4)], side = rnd() < 0.5 ? 'NS' : 'EW';
  const a = P.ddSolve(hands, trump, leader, [], side), b = brute(hands, trump, leader, side); n++;
  if (a !== b) { bad++; if (bad < 4) console.log('MISMATCH', JSON.stringify(hands), trump, leader, side, a, b); }
}
console.log(bad ? `${bad}/${n} FAILED` : `solver matches brute force on ${n} random endings`); process.exit(bad ? 1 : 0);
