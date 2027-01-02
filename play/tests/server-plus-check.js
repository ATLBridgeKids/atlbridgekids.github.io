'use strict';
/* The results server deals MiniBridge Plus boards with its own copy of the "who gets the auction" rules (BridgeQuest-server/lib.js).
   This checks that copy against the app's real engine on many random deals, so the two cannot drift apart.
       node tests/server-plus-check.js [deals=20000]
   Skipped (with a note) when the server repo is not next to this one. */
const path = require('path'), fs = require('fs');
const libPath = path.join(__dirname, '..', '..', '..', 'BridgeQuest-server', 'lib.js');
if (!fs.existsSync(libPath)) { console.log('server repo not found next to this one - skipped'); process.exit(0); }
const L = require(libPath);
const { loadAll } = require('./engine-load');
const { Bridge: B, Play: P, PlusBid: X } = loadAll(path.join(__dirname, '..', 'index.html'));
const N = +process.argv[2] || 20000, rnd = P.rng(99);
let bad = 0, redeals = 0;
for (let k = 0; k < N; k++) {
  const hands = P.dealHands(rnd), dealer = 'NESW'[k % 4], mine = {};
  P.SEATS.forEach((s) => (mine[s] = hands[s].slice()));
  for (const s of P.SEATS) { const a = L.openingBid(mine[s]), b = B.openingBid(P.handString(hands[s])); if (a !== b) { if (++bad < 10) console.log('opening bid differs', s, a, b); } }
  const a = L.plusSetup(mine, dealer), b = X.plusSetup(hands, dealer);
  if (!!a.redeal !== !!b.redeal || (!a.redeal && (a.side !== b.side || a.opener !== b.opener || a.responder !== b.responder))) { if (++bad < 10) console.log('setup differs', dealer, JSON.stringify(a), JSON.stringify(b)); }
  if (a.redeal) redeals++;
  // the contract helper used for defense days (the computer is declarer)
  for (const [x, y] of [['S', 'N'], ['N', 'S'], ['E', 'W'], ['W', 'E']]) {
    const c1 = L.suggestContract(mine[x], mine[y]), c2 = P.suggestContract(hands[x], hands[y]);
    if (c1.level !== c2.level || c1.strain !== c2.strain) { if (++bad < 10) console.log('contract differs', x, y, c1, c2.level + c2.strain); }
  }
}
console.log(`${N} deals compared, ${redeals} redeals, ${bad} differences`);
process.exit(bad ? 1 : 0);
