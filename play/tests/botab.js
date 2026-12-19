'use strict';
/* A/B test of DEFENDERS.  Same random deals, same declarer play (always the baseline engine); only the defenders differ.
     node tests/botab.js [deals=3000] [seed=1] [candidateHtml=index.html]
   Prints how often the defense beat the contract and the average number of tricks the defenders took, for the old
   defenders (tests/baseline-engine.js) and the new ones (the engine inside index.html).  Both play the SAME deals. */
const fs = require('fs'), path = require('path');
const { loadEngine, loadEngineFromSource } = require('./engine-load');
const N = +process.argv[2] || 3000, SEED = +process.argv[3] || 1;
const candFile = process.argv[4] || path.join(__dirname, '..', 'index.html');
const OLD = loadEngineFromSource(fs.readFileSync(path.join(__dirname, 'baseline-engine.js'), 'utf8'));
const NEW = loadEngine(candFile);

function playDeal(hands, contract, declarer, defenders) {
  // the same play is kept on two states (old and new engine); the declarer side always thinks with the OLD engine
  const hcp = {}; OLD.SEATS.forEach((x) => (hcp[x] = OLD.hcpOf(hands[x])));       // MiniBridge: everyone's HCP is announced at the table
  const a = OLD.newPlay(hands, contract, declarer), b = NEW.newPlay(hands, contract, declarer, { smart: true, mini: true, signals: process.env.SIG === '1', reads: process.env.READS === '1', hcp: process.env.HCP === 'none' ? undefined : hcp, ddTricks: process.env.DD ? +process.env.DD : undefined, off: (process.env.OFF || '').split(',').filter(Boolean) });
  const declSide = OLD.sideOf(declarer);
  let guard = 0;
  while (a.history.length < 13 && guard++ < 80) {
    const seat = OLD.turnOf(a);
    const useNew = defenders === 'new' && OLD.sideOf(seat) !== declSide;
    const card = useNew ? NEW.botPlay(b, seat) : OLD.botPlay(a, seat);
    OLD.playCard(a, seat, card); NEW.playCard(b, seat, card);
  }
  return a.tricks;
}
function run() {
  const rnd = OLD.rng(SEED);
  const res = { old: { n: 0, set: 0, def: 0 }, new: { n: 0, set: 0, def: 0 } }, by = { old: {}, new: {} };
  let done = 0, tries = 0;
  while (done < N && tries++ < N * 3) {
    const hands = OLD.dealHands(rnd), dealer = 'NESW'[Math.floor(rnd() * 4)];
    const m = OLD.miniSetup(hands, dealer); if (m.redeal) continue;
    const sug = OLD.suggestContract(hands[m.declarer], hands[m.dummy]);
    const contract = { level: sug.level, strain: sug.strain };
    for (const who of ['old', 'new']) {
      const t = playDeal(hands, contract, m.declarer, who), declT = t[OLD.sideOf(m.declarer)], defT = 13 - declT;
      const r = res[who]; r.n++; r.def += defT; const isSet = declT < contract.level + 6; if (isSet) r.set++;
      const key = contract.strain === 'N' ? 'NT' : 'suit', b = (by[who][key] = by[who][key] || { n: 0, set: 0 }); b.n++; if (isSet) b.set++;
    }
    done++;
  }
  res.by = by; return res;
}
const r = run();
const line = (k) => `${k.padEnd(5)} defenders: contract set ${(100 * r[k].set / r[k].n).toFixed(1)}%   avg defender tricks ${(r[k].def / r[k].n).toFixed(3)}   (${r[k].n} deals)`;
console.log(line('old')); console.log(line('new'));
for (const k of ['NT', 'suit']) console.log(`  ${k.padEnd(5)} set: old ${(100 * r.by.old[k].set / r.by.old[k].n).toFixed(1)}%  new ${(100 * r.by.new[k].set / r.by.new[k].n).toFixed(1)}%  (${r.by.old[k].n} deals)`);
console.log(`difference: set rate ${(100 * (r.new.set - r.old.set) / r.old.n).toFixed(1)} points, tricks ${((r.new.def - r.old.def) / r.old.n).toFixed(3)}`);
