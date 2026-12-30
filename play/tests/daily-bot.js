'use strict';
/* A robot player for the Daily Challenge.  It plays today's remaining boards the way a child does: it looks at its hand and
   dummy, picks a contract, then plays all 13 tricks with the app's own card-play engine (the same smart defenders a child faces),
   and sends the contract and number of tricks to the server.

     node tests/daily-bot.js <Username> [--style=normal|careful] [--server=https://...]

   The daily robots (run every day by .github/workflows/daily-bots.yml):
     RoboRita  --style=normal    bids what the app's own contract helper suggests (game on 25+ points, slam on 33+)
     RoboRandy --style=careful   bids more conservatively: wants 2 extra points before bidding game, 36+ for a slam, and takes
                                 one level off a part-score
   The server knows both names are robots, so everybody can leave them out of their own comparisons.

   TO MAKE A ROBOT BETTER: change chooseContract() (the bidding side) or playBoard() (the card play), then run
        node tests/robot-study.js 300          (plays 300 random boards and prints the average MiniBridge score per style)
   to see whether your change really scores more.  Any new name that starts with "Robo" needs adding to the server's robot list
   (BOTS setting in Railway, or BOT_KEYS in server.js) so it is marked as a robot. */
const path = require('path');
const { loadEngine } = require('./engine-load');

/* ---------- the bidding side: one table of "personalities" ---------- */
const STYLES = {
  normal:  { name: 'normal',  gameExtra: 0, slamHcp: 33, shave: 0 },
  careful: { name: 'careful', gameExtra: 2, slamHcp: 36, shave: 1 },
};
const GAME_HCP = { major: 25, notrump: 25, minor: 28 };     // the app's own rule of thumb for game
const gameLevel = (strain) => (strain === 'N' ? 3 : 'SH'.includes(strain) ? 4 : 5);
const kind = (strain) => (strain === 'N' ? 'notrump' : 'SH'.includes(strain) ? 'major' : 'minor');

/* hands = { N, E, S, W } (arrays of cards); returns { level, strain, why }.  P = the card-play engine from the app. */
function chooseContract(P, declarerHand, dummyHand, style) {
  const sug = P.suggestContract(declarerHand, dummyHand), p = sug.hcp, strain = sug.strain;
  let level = sug.level;
  if (level >= 6 && p < style.slamHcp) level = gameLevel(strain);                       // no slam without enough points
  if (level >= gameLevel(strain) && level < 6 && p < GAME_HCP[kind(strain)] + style.gameExtra) level = Math.max(1, gameLevel(strain) - 1);   // not quite game
  else if (level < gameLevel(strain)) level = Math.max(1, level - style.shave);                                             // part-score: stay low
  return { level, strain, why: sug.why };
}

/* ---------- the card-play side ---------- */
function playBoard(P, hands, style) {
  const m = P.miniSetup(hands, 'S');
  if (m.redeal || m.side !== 'NS') throw new Error('board is not a normal MiniBridge deal');
  const c = chooseContract(P, hands[m.declarer], hands[m.dummy], style);
  const contract = { level: c.level, strain: c.strain };
  const st = P.newPlay(hands, contract, m.declarer, { smart: true, mini: true });
  for (let guard = 0; st.history.length < 13 && guard < 80; guard++) { const seat = P.turnOf(st); P.playCard(st, seat, P.botPlay(st, seat)); }
  return { contract, tricks: st.tricks.NS };
}

module.exports = { STYLES, chooseContract, playBoard };

/* ---------- talking to the server (only when run directly) ---------- */
if (require.main === module) {
  const { execFileSync } = require('child_process');
  const args = process.argv.slice(2), opt = (n, d) => { const a = args.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
  const user = args.find((a) => !a.startsWith('--')), SERVER = opt('server', process.env.BQ_SERVER || 'https://bridgequest-server-production.up.railway.app').replace(/\/+$/, '');
  const style = STYLES[opt('style', 'normal')];
  if (!/^[A-Za-z0-9]{1,20}$/.test(user || '') || !style) { console.error('Usage: node tests/daily-bot.js <Username> [--style=normal|careful] [--server=url]'); process.exit(1); }
  const P = loadEngine(path.join(__dirname, '..', 'index.html'));
  // node's own fetch is blocked on some networks, so curl does the talking
  const api = (p, body) => {
    const a = ['-sS', '-m', '30', '-H', 'Content-Type: application/json'].concat(body ? ['-X', 'POST', '--data-binary', '@-'] : []).concat([SERVER + p]);
    const d = JSON.parse(execFileSync('curl', a, { input: body ? JSON.stringify(body) : undefined, encoding: 'utf8' }));
    if (d.error) throw new Error(d.error); return d;
  };
  try {
    for (;;) {
      const d = api('/api/next', { user, game: 'daily' });
      if (d.done) { console.log(`${user} has finished all ${d.total} boards today.`); break; }
      const hands = {}; P.SEATS.forEach((s) => (hands[s] = P.sortHand(d.board.hands[s])));
      const r = playBoard(P, hands, style), c = r.contract.level + r.contract.strain;
      const res = api('/api/result', { user, boardId: d.board.id, contract: c, tricks: r.tricks });
      console.log(`${user} (${style.name}) board ${d.board.number}: ${c}, ${r.tricks} tricks (needed ${r.contract.level + 6}) -> saved=${res.saved}`);
    }
  } catch (e) { console.error('FAILED:', e.message); process.exit(1); }
}
