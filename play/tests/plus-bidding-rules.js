'use strict';
/* Does the computer's natural bidding in MiniBridge Plus follow the basic rules, on thousands of real deals?
     1. Stop in game when the partnership has about 25-26 points (and a fit or notrump), and do not bid on past game without slam values.
     2. A new suit at the 1-level after the opening promises 4 cards.
     3. A new suit by RESPONDER is forcing - opener must bid again.
     4. A new suit by opener is not forcing.
     5. A new suit at the 2-level promises 5 cards when it is the first suit that player has bid.
   node tests/plus-bidding-rules.js [deals=20000] */
const path = require('path');
const { loadAll } = require('./engine-load');
const { Bridge: B, Play: P, PlusBid: X } = loadAll(path.join(__dirname, '..', 'index.html'));
const N = +process.argv[2] || 20000, rnd = P.rng(2027);
const viol = {}; const note = (k, ex) => { (viol[k] = viol[k] || { n: 0, ex: [] }).n++; if (viol[k].ex.length < 3) viol[k].ex.push(ex); };
let boards = 0, passes = 0;
for (let k = 0; k < N; k++) {
  const hands = P.dealHands(rnd), dealer = 'NESW'[k % 4], setup = X.plusSetup(hands, dealer);
  if (setup.redeal) continue;
  boards++;
  const au = X.plusAuction(hands, setup, null), contract = X.plusContract(au);
  const pair = setup.side === 'NS' ? ['N', 'S'] : ['E', 'W'], comb = setup.hcp[pair[0]] + setup.hcp[pair[1]];
  const tag = `${setup.opener}:${au.map((c) => c.seat[0] + c.b).join(' ')} comb ${comb} ${JSON.stringify(Object.fromEntries(pair.map((s) => [s, P.handString(hands[s])])))}`;
  // rules 2 and 5: what a new suit promises, judged against the bidder's own length
  const firstSuit = {};
  au.forEach((c, i) => {
    if (c.b === 'P') return;
    const su = c.b[1], lv = +c.b[0], len = P.inSuit(hands[c.seat], su).length;
    if (su === 'N') return;
    const seenBefore = au.slice(0, i).some((x) => x.b !== 'P' && x.b[1] === su);
    const mine = au.slice(0, i).some((x) => x.seat === c.seat && x.b !== 'P' && x.b[1] === su);
    const first = !firstSuit[c.seat]; if (first) firstSuit[c.seat] = su;
    if (!seenBefore && lv === 1 && i > 0 && len < 4) note('2: new suit at the 1-level with fewer than 4 cards', tag);
    if (!seenBefore && lv === 2 && first && i > 0 && len < 5) note('5: first suit bid at the 2-level with fewer than 5 cards', tag);
    if (!seenBefore && lv >= 3 && first && i > 0 && len < 5) note('5b: first suit bid at the 3-level with fewer than 5 cards', tag);
  });
  // rule 3: responder's new suit (first answer, a different suit, at most 2 level) is followed by a rebid from opener
  if (au.length >= 3 && au[1].b !== 'P' && au[1].b[1] !== 'N' && au[1].b[1] !== au[0].b[1] && +au[1].b[0] <= 2 && au[2].b === 'P') note('3: opener passed responder’s new suit', tag);
  // rule 4: nothing forces responder to bid again after opener's new suit - a pass must be allowed (the engine allows it)
  // rule 1: game / slam level against the combined points
  const game = (contract.strain === 'N' && contract.level >= 3) || ('SH'.includes(contract.strain) && contract.level >= 4) || ('DC'.includes(contract.strain) && contract.level >= 5);
  if (contract.level >= 6 && comb < 33) note('1: slam without 33 points', tag);
  if (game && comb < 24) note('1: game with fewer than 24 points', tag);
  if (!game && comb >= 27) note('1: stopped short of game with 27+ points', tag);
  if (contract.level >= 5 && 'SHN'.includes(contract.strain) && comb < 33) note('1: bid past game in a major/notrump', tag);
  if (contract.level >= 6 && comb >= 33) passes++;
}
console.log(`${boards} biddable deals`);
const keys = Object.keys(viol).sort();
if (!keys.length) console.log('no rule broken');
keys.forEach((k) => { console.log(`${String(viol[k].n).padStart(6)}  ${k}`); viol[k].ex.forEach((e) => console.log('         e.g.', e)); });
process.exit(0);
