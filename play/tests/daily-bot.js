'use strict';
/* A robot player for the Daily Challenge.  It plays today's remaining boards the way a child does: it looks at its hand and
   dummy, picks a contract, then plays all 13 tricks with the app's own card-play engine (the same smart defenders a child faces),
   and sends the contract and number of tricks to the server.

     node tests/daily-bot.js <Username> [--style=normal|careful|aggressive] [--game=daily|plusdaily] [--server=https://...]

   Only RoboRita is scheduled (every few hours by .github/workflows/daily-robots.yml).  The other styles below are kept for experiments
   with robot-study.js - to run one for real, give it a name that starts with Robo AND add that name to the server's robot list (BOTS setting).
   Styles:
     RoboRita   --style=normal      bids what the app's own contract helper suggests (game on 25+ points, slam on 33+)
     RoboRandy  --style=careful     bids more conservatively: on about half of the boards he wants 2 extra points before bidding GAME
                                    (the other half he bids like RoboRita), and he needs 36+ for a slam
     RoboWillie --style=aggressive  bids aggressively: he adds distribution points for every singleton, doubleton, void and long suit, always,
                                    even when they are redundant (a void opposite partner's long suit, a singleton king that is
                                    counted twice...), then bids on the inflated total
   The server knows RoboRita is a robot, so everybody can leave her out of their own comparisons.

   TO MAKE A ROBOT BETTER: change chooseContract() (the bidding side) or playBoard() (the card play), then run
        node tests/robot-study.js 300          (plays 300 random boards and prints the average MiniBridge score per style)
   to see whether your change really scores more.  Any new name that starts with "Robo" needs adding to the server's robot list
   (BOTS setting in Railway, or BOT_KEYS in server.js) so it is marked as a robot. */
const path = require('path');
const { loadEngine } = require('./engine-load');

/* ---------- the bidding side: one table of "personalities" ---------- */
const STYLES = {
  normal:     { name: 'normal',     gameExtra: 0, extraChance: 0,   slamHcp: 33 },
  careful:    { name: 'careful',    gameExtra: 2, extraChance: 0.5, slamHcp: 36 },     // the 2 extra points are needed on SOME boards, and only for game
  aggressive: { name: 'aggressive', gameExtra: 0, extraChance: 0,   slamHcp: 33, distribution: true },
};
const GAME_HCP = { major: 25, notrump: 25, minor: 28 };     // the app's own rule of thumb for game
const gameLevel = (strain) => (strain === 'N' ? 3 : 'SH'.includes(strain) ? 4 : 5);
const kind = (strain) => (strain === 'N' ? 'notrump' : 'SH'.includes(strain) ? 'major' : 'minor');
// the same level table the app's contract helper uses, for any point total
function levelFor(strain, p) {
  if (p >= 33) return 6;
  if (strain === 'N') return p >= 25 ? 3 : p >= 23 ? 2 : 1;
  if ('SH'.includes(strain)) return p >= 25 ? 4 : p >= 23 ? 3 : 2;
  return p >= 28 ? 5 : p >= 23 ? 3 : 2;
}
// "some of the time": a repeatable coin flip for a board (the same board always gives the same answer), so runs can be compared
function coin(seed, chance) { let h = 2166136261; for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000 < chance; }
// HCP plus distribution the naive way: void 3, singleton 2, doubleton 1, and 1 for every card past four in a suit - ALWAYS,
// with no check for the usual traps (a void opposite partner's long suit, a singleton king that is counted as honours AND shortness...)
function distributionPoints(P, hand) {
  let pts = P.hcpOf(hand);
  for (const su of 'SHDC') { const n = P.inSuit(hand, su).length; pts += n === 0 ? 3 : n === 1 ? 2 : n === 2 ? 1 : 0; if (n >= 5) pts += n - 4; }
  return pts;
}

/* declarerHand / dummyHand = arrays of cards; seed = any text that is the same for the same board; returns { level, strain, why }.
   P = the card-play engine from the app. */
function chooseContract(P, declarerHand, dummyHand, style, seed) {
  const sug = P.suggestContract(declarerHand, dummyHand), strain = sug.strain;
  if (style.distribution) {
    const p = distributionPoints(P, declarerHand) + distributionPoints(P, dummyHand);
    return { level: levelFor(strain, p), strain, why: `${p} points counting distribution` };
  }
  const p = sug.hcp;
  let level = sug.level;
  if (level >= 6 && p < style.slamHcp) level = gameLevel(strain);                       // no slam without enough points
  const extra = style.gameExtra && coin(seed || '', style.extraChance) ? style.gameExtra : 0;     // sometimes: 2 more points for GAME
  if (level >= gameLevel(strain) && level < 6 && p < GAME_HCP[kind(strain)] + extra) level = Math.max(1, gameLevel(strain) - 1);   // not quite game
  return { level, strain, why: sug.why };
}

/* ---------- the card-play side ---------- */
function playBoard(P, hands, style) {
  const m = P.miniSetup(hands, 'S');
  if (m.redeal || m.side !== 'NS') throw new Error('board is not a normal MiniBridge deal');
  const c = chooseContract(P, hands[m.declarer], hands[m.dummy], style, P.SEATS.map((x) => hands[x].join('')).join('/'));
  const contract = { level: c.level, strain: c.strain };
  const st = P.newPlay(hands, contract, m.declarer, { smart: true, mini: true });
  for (let guard = 0; st.history.length < 13 && guard < 80; guard++) { const seat = P.turnOf(st); P.playCard(st, seat, P.botPlay(st, seat)); }
  return { contract, tricks: st.tricks.NS };
}

/* ---------- MiniBridge Plus Daily: a real auction first ----------
   The bidding side's two hands bid with the app's own natural bidding (PlusBid.plusCall), knowing the announced HCP of partner - exactly what
   a child's computer partner does.  Then the contract is played with the same engine.  The result is scored from North-South's side, so the
   robot sends the declaring SIDE's tricks plus who declared. */
function playPlusBoard(E, hands, dealer) {
  const { Play: P, PlusBid: X } = E;
  const setup = X.plusSetup(hands, dealer);
  if (setup.redeal) throw new Error('board can not be bid');
  const auction = X.plusAuction(hands, setup, null);
  const k = X.plusContract(auction);
  const contract = { level: k.level, strain: k.strain };
  const st = P.newPlay(hands, contract, k.declarer, { smart: true, mini: true });
  for (let guard = 0; st.history.length < 13 && guard < 80; guard++) { const seat = P.turnOf(st); P.playCard(st, seat, P.botPlay(st, seat)); }
  return { contract, tricks: st.tricks[k.side], declarer: k.declarer, auction: auction.map((x) => ({ seat: x.seat, b: x.b })) };
}

module.exports = { STYLES, chooseContract, playBoard, playPlusBoard };

/* ---------- talking to the server (only when run directly) ---------- */
if (require.main === module) {
  const { execFileSync } = require('child_process');
  const args = process.argv.slice(2), opt = (n, d) => { const a = args.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
  const user = args.find((a) => !a.startsWith('--')), SERVER = opt('server', process.env.BQ_SERVER || 'https://bridgequest-server-production.up.railway.app').replace(/\/+$/, '');
  const style = STYLES[opt('style', 'normal')];
  if (!/^[A-Za-z0-9]{1,20}$/.test(user || '') || !style) { console.error('Usage: node tests/daily-bot.js <Username> [--style=normal|careful|aggressive] [--game=daily|plusdaily] [--server=url]'); process.exit(1); }
  const game = opt('game', 'daily');
  if (!['daily', 'plusdaily'].includes(game)) { console.error('--game must be daily or plusdaily'); process.exit(1); }
  const E = require('./engine-load').loadAll(path.join(__dirname, '..', 'index.html')), P = E.Play;
  // node's own fetch is blocked on some networks, so curl does the talking
  const api = (p, body) => {
    const a = ['-sS', '-m', '30', '-H', 'Content-Type: application/json'].concat(body ? ['-X', 'POST', '--data-binary', '@-'] : []).concat([SERVER + p]);
    const d = JSON.parse(execFileSync('curl', a, { input: body ? JSON.stringify(body) : undefined, encoding: 'utf8' }));
    if (d.error) throw new Error(d.error); return d;
  };
  try {
    for (;;) {
      const d = api('/api/next', { user, game });
      if (d.done) { console.log(`${user} has finished all ${d.total} ${game} boards today.`); break; }
      const hands = {}; P.SEATS.forEach((s) => (hands[s] = P.sortHand(d.board.hands[s])));
      if (game === 'plusdaily') {
        const r = playPlusBoard(E, hands, d.board.dealer), c = r.contract.level + r.contract.strain;
        const res = api('/api/result', { user, boardId: d.board.id, contract: c, tricks: r.tricks, declarer: r.declarer, auction: r.auction });
        console.log(`${user} plus board ${d.board.number}: ${r.auction.map((x) => x.b).join(' ')} -> ${c} by ${r.declarer}, ${r.tricks} tricks (needed ${r.contract.level + 6}) -> saved=${res.saved}`);
        continue;
      }
      const r = playBoard(P, hands, style), c = r.contract.level + r.contract.strain;
      const res = api('/api/result', { user, boardId: d.board.id, contract: c, tricks: r.tricks });
      console.log(`${user} (${style.name}) board ${d.board.number}: ${c}, ${r.tricks} tricks (needed ${r.contract.level + 6}) -> saved=${res.saved}`);
    }
  } catch (e) { console.error('FAILED:', e.message); process.exit(1); }
}
