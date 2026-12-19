'use strict';
/* Checks the table model: (1) the true hidden hands always fit what the model says, (2) sampled layouts fit too,
   (3) the model is better than guessing: it gives the true holder of each unseen honor a higher chance than "split evenly".
     node tests/model-check.js [deals=300] [seed=3] */
const path = require('path'), { loadEngine } = require('./engine-load');
const P = loadEngine(path.join(__dirname, '..', 'index.html'));
const N = +process.argv[2] || 300, rnd = P.rng(+process.argv[3] || 3);
let bad = 0; const fail = (m) => { bad++; if (bad < 8) console.log('FAIL', m); };
let checks = 0, pos = 0, brierModel = 0, brierEven = 0, nHon = 0, sampled = 0, sampleFail = 0, probSumBad = 0;
for (let d = 0; d < N; d++) {
  const hands = P.dealHands(rnd), m0 = P.miniSetup(hands, 'S'); if (m0.redeal) continue;
  const sug = P.suggestContract(hands[m0.declarer], hands[m0.dummy]);
  const hcp = {}; P.SEATS.forEach((s) => (hcp[s] = P.hcpOf(hands[s])));
  const st = P.newPlay(hands, { level: sug.level, strain: sug.strain }, m0.declarer, { hcp });
  const stopAt = 2 + Math.floor(rnd() * 40);                      // look at the table part-way through the play
  while (st.history.length < 13 && st.played.length < stopAt) { const seat = P.turnOf(st); P.playCard(st, seat, P.botPlay(st, seat)); }
  for (const viewer of P.SEATS) {
    const m = P.buildModel(st, viewer); checks++;
    // truth: where each unseen card really is
    const truth = {}; m.hidden.forEach((s) => st.hands[s].forEach((c) => (truth[c] = s)));
    if (Object.keys(truth).length !== m.unseen.length) fail('unseen cards do not equal the hidden hands');
    for (const s of m.hidden) {
      const sm = m.seats[s], cs = st.hands[s], h = P.hcpOf(cs);
      if (cs.length !== sm.count) fail(`count ${s}`);
      if (h < sm.hcp[0] || h > sm.hcp[1]) fail(`hcp ${s}: has ${h}, model ${sm.hcp}`);
      sm.voids.forEach((su) => { if (cs.some((c) => c[0] === su)) fail(`void ${s} ${su}`); });
    }
    if (m.hidden.length < 2) continue;
    const ls = P.sampleLayouts(m, 12, rnd); sampled += 12; sampleFail += 12 - ls.length;
    for (const l of ls) {
      if (P.layoutMisfit(m, l) !== 0) fail('sample does not fit');
      const all = m.hidden.flatMap((s) => l[s]); if (new Set(all).size !== m.unseen.length) fail('sample lost/duplicated cards');
    }
    if (viewer === 'E' || viewer === 'W') {                       // a defender: compare with an even split on the honors
      const { odds } = P.cardOdds(m, 80, rnd);
      for (const c of m.unseen) {
        if (!'AKQJ'.includes(c[1])) continue;
        const tot = m.hidden.reduce((n, s) => n + m.seats[s].count, 0);
        for (const s of m.hidden) {
          const t = truth[c] === s ? 1 : 0;
          brierModel += (odds[c][s] - t) ** 2; brierEven += (m.seats[s].count / tot - t) ** 2;
        }
        nHon++;
      }
    }
  }
}
console.log(`${checks} table views checked; ${sampled - sampleFail}/${sampled} sampled layouts found (all fit the facts)`);
console.log(`honor-location error (Brier, lower is better): model ${(brierModel / nHon).toFixed(4)}  vs even-split guess ${(brierEven / nHon).toFixed(4)}  over ${nHon} honors`);
if (brierModel >= brierEven) fail('model is no better than guessing');
console.log(bad ? `${bad} FAILED` : 'model checks passed'); process.exit(bad ? 1 : 0);
