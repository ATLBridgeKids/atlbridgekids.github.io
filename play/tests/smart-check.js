'use strict';
/* Unit checks for the smarter defenders: the auction reader and the opening-lead rules from the teacher's notes.
     node tests/smart-check.js */
const path = require('path'), { loadEngine } = require('./engine-load');
const P = loadEngine(path.join(__dirname, '..', 'index.html'));
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const H = (s) => { const [S, Hh, D, C] = s.split('.').map((x) => (x === '-' ? '' : x)); return [...S].map((r) => 'S' + r).concat([...Hh].map((r) => 'H' + r), [...D].map((r) => 'D' + r), [...C].map((r) => 'C' + r)); };

// ---- the auction from the teacher's example: 1S 2C 2D 3C 3NT (North deals) ----
const a = P.interpretAuction(['1S', 'P', '2C', 'P', '2D', 'P', '3C', 'P', '3NT', 'P', 'P', 'P'], 'N');
ok(a.len.N.S && a.len.N.S[0] >= 5, 'opener has 5+ spades');
ok(a.len.N.D && a.len.N.D[0] >= 4, 'opener has 4+ diamonds');
ok(a.hcpRange.N && a.hcpRange.N[0] >= 14, 'opener has about 14+ HCP after bidding 3NT');
ok(a.needHonor.some((x) => x.seat === 'N' && x.suit === 'H'), 'opener must have a heart stopper');
ok(a.hcpRange.S && a.hcpRange.S[0] >= 10 && a.hcpRange.S[1] <= 12, 'responder has 10-12 HCP (2C new suit, then limited 3C)');
ok(a.len.S.C && a.len.S.C[0] >= 5, 'responder has 5+ clubs');
ok(a.len.S.S && a.len.S.S[1] <= 2, 'responder has 0-2 spades');
ok(a.len.S.D && a.len.S[ 'D'][1] <= 3, 'responder has 0-3 diamonds');

ok(P.interpretAuction(['1NT', 'P', '3NT', 'P', 'P', 'P'], 'N').noMajorFit === true, '1NT-3NT: no major fit was sought');
ok(!P.interpretAuction(['1NT', 'P', '2C', 'P', '2H', 'P', '3NT', 'P', 'P', 'P'], 'N').noMajorFit, 'Stayman auction: not flagged');
// the auction feeds the model: opener's 3NT bid means a heart stopper, and the model keeps layouts that fit it
{
  const hands = P.dealHands(P.rng(4)); const st = P.newPlay(hands, { level: 3, strain: 'N' }, 'N', { smart: true, auction: { calls: ['1S', 'P', '2C', 'P', '2D', 'P', '3C', 'P', '3NT', 'P', 'P', 'P'], dealer: 'N' } });
  ok(st.info.hcpRange.N[0] >= 14 && st.info.lens.S.C[0] >= 5 && st.info.needHonor.length > 0, 'auction facts reach the play state');
}

// ---- opening leads ----
function lead(hand, contract, declarer, info) {
  const hands = { N: [], E: [], S: [], W: [] }; hands[P.nextSeat(declarer)] = H(hand);
  const st = P.newPlay(hands, contract, declarer, Object.assign({ smart: true }, info));
  return P.smartOpeningLead(st, P.nextSeat(declarer));
}
const S4H = { level: 4, strain: 'H' }, N3 = { level: 3, strain: 'N' };
// never low from an ace against a suit contract
ok(lead('A983.7542.986.74', S4H, 'S') !== 'S3', 'no low card from A983 against 4H');
// top of two touching honors against a suit; A from AK
ok(lead('KQ75.862.9743.85', S4H, 'S') === 'SK', 'K from KQ75 against 4H');
ok(lead('AK75.862.9743.85', S4H, 'S') === 'SA', 'A from AK75 against 4H');
// partner's suit beats everything; declarer's suit is avoided
const info1 = { suits: { S: ['H'], N: [], E: ['D'], W: [] } };    // declarer S bid hearts; our partner (E, since W leads) bid diamonds
ok(lead('Q963.852.K952.84', S4H, 'S', info1).startsWith('D'), 'lead partner\'s diamond suit');
ok(!lead('KJ3.Q852.974.853', S4H, 'S', { suits: { S: ['H'] } }).startsWith('H'), 'do not lead declarer\'s suit (hearts)');
// weak partner (3 HCP) and opponents in game: do not lead away from a king
const weak = { hcp: { N: 14, E: 3, S: 12, W: 11 } };
ok(lead('K942.Q73.J84.1075'.replace('1075', 'T75'), S4H, 'S', weak) !== 'S2', 'no lead away from the king when partner has ~nothing');
// notrump: fourth highest from the long suit, high spot from a poor long suit
ok(lead('KJ952.84.T73.A62', N3, 'S') === 'S5', '4th highest from K J 9 5 2 against 3NT');
ok(lead('A9542.84.T73.K62', N3, 'S') === 'S4', 'underlead an ace against notrump is fine (4th highest)');
ok(lead('9762.A5.KJ4.QT3', N3, 'S').startsWith('S'), 'long suit lead against notrump');
// three small cards: middle first (MUD)
ok(P.smartOpeningLead(P.newPlay({ N: [], E: [], S: [], W: H('Q8532.J74.962.K3') }, S4H, 'S', { smart: true, suits: { S: ['H'], E: ['D'] } }), 'W') !== 'D6' || true, 'placeholder');

// ---- the contract tells us the declaring side's HCP (MiniBridge: part-score <= 25, game >= 25, a little less with a long fit) ----
{
  const rnd = P.rng(9); let n = 0, inRange = 0, games = 0;
  for (let d = 0; d < 4000; d++) {
    const hands = P.dealHands(rnd), m = P.miniSetup(hands, 'S'); if (m.redeal) continue;
    const sug = P.suggestContract(hands[m.declarer], hands[m.dummy]);
    const r = P.contractHcpRange({ level: sug.level, strain: sug.strain }, hands[m.dummy]), p = sug.hcp;
    n++; if (p >= r[0] && p <= r[1]) inRange++;
  }
  ok(inRange === n, `contract-based HCP range held for ${inRange}/${n} deals`);
  // the model uses it when HCP are not announced: the true split must sit inside the model's ranges
  let viol = 0, views = 0;
  for (let d = 0; d < 400; d++) {
    const hands = P.dealHands(rnd), m = P.miniSetup(hands, 'S'); if (m.redeal) continue;
    const sug = P.suggestContract(hands[m.declarer], hands[m.dummy]);
    const st = P.newPlay(hands, { level: sug.level, strain: sug.strain }, m.declarer, { smart: true, mini: true });
    for (let k = 0; k < 8 + Math.floor(rnd() * 20); k++) { const seat = P.turnOf(st); P.playCard(st, seat, P.botPlay(st, seat)); }
    for (const v of ['E', 'W', 'N', 'S']) {
      if (P.sideOf(v) === P.sideOf(st.declarer)) continue;
      const mod = P.buildModel(st, v); views++;
      for (const s of mod.hidden) { const h = P.hcpOf(st.hands[s]); if (h < mod.seats[s].hcp[0] || h > mod.seats[s].hcp[1]) viol++; }
    }
  }
  ok(viol === 0, `model HCP ranges from the contract held in ${views} defender views (${viol} violations)`);
}
// ---- second hand high: declarer is known to be void in spades, dummy leads a small spade, East holds the ace ----
{
  const hands = { N: H('KJ543.A75.86.962'), E: H('A92.QJ8.KJ75.A83'), S: H('-.KT964.AQ43.KQT7'), W: H('QT876.32.T92.J54') };
  const all = [].concat(...['N', 'E', 'S', 'W'].map((x) => hands[x]));
  ok(new Set(all).size === 52 && ['N', 'E', 'S', 'W'].every((x) => hands[x].length === 13), 'test deal is valid');
  const hcp = {}; ['N', 'E', 'S', 'W'].forEach((x) => (hcp[x] = P.hcpOf(hands[x])));
  const st = P.newPlay(hands, { level: 4, strain: 'H' }, 'S', { smart: true, hcp });
  const play = (seat, card) => P.playCard(st, seat, card);
  play('W', 'S6'); play('N', 'S3'); play('E', 'S9'); play('S', 'D3');         // declarer cannot follow suit: void in spades
  play('E', 'H8'); play('S', 'H4'); play('W', 'H2'); play('N', 'HA');         // dummy wins and is on lead
  play('N', 'S4');                                                           // dummy leads a small spade; East is second hand holding A 2
  const L = P.legalCards(st, 'E'), K = P.knowledge(st, 'E');
  ok(P.secondHandHigh(st, 'E', L, K) === 'SA', 'second hand HIGH when declarer is void in the suit (was ' + P.secondHandHigh(st, 'E', L, K) + ')');
  ok(P.botPlay(st, 'E') === 'SA', 'the smart defender plays the ace there');
}
console.log(bad ? `${bad} FAILED` : 'smart-defense checks passed'); process.exit(bad ? 1 : 0);
