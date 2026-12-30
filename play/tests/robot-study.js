'use strict';
/* Which robot style scores more?  Plays the same random MiniBridge boards with every style in daily-bot.js and prints the average
   score (the app's own MiniBridge scoring) and how often the contract made.
       node tests/robot-study.js [boards=200]
   Use it after changing chooseContract() / playBoard() in daily-bot.js to see whether the change really helps. */
const path = require('path');
const { loadEngine } = require('./engine-load');
const { STYLES, playBoard } = require('./daily-bot');
const P = loadEngine(path.join(__dirname, '..', 'index.html'));
const N = +process.argv[2] || 200;
const stats = {}; Object.keys(STYLES).forEach((k) => (stats[k] = { score: 0, made: 0, game: 0, slam: 0 }));
let done = 0;
while (done < N) {
  const hands = P.dealHands(), m = P.miniSetup(hands, 'S');
  if (m.redeal || m.side !== 'NS') continue;
  for (const k of Object.keys(STYLES)) {
    const r = playBoard(P, hands, STYLES[k]), sc = P.miniScore(r.contract, r.tricks), s = stats[k];
    s.score += sc.made ? sc.declarer : -sc.defenders; if (sc.made) s.made++;
    if (sc.game || (r.contract.level >= 4)) s.game++; if (r.contract.level >= 6) s.slam++;
  }
  done++;
}
console.log(`${N} boards, same deals for every style`);
for (const k of Object.keys(stats)) { const s = stats[k]; console.log(`${k.padEnd(8)} avg score ${(s.score / N).toFixed(1).padStart(7)}   made ${(100 * s.made / N).toFixed(0)}%   game-level ${(100 * s.game / N).toFixed(0)}%   slams ${s.slam}`); }
