'use strict';
/* A test player for the Daily Challenge that really tries: it picks the contract with the app's own contract suggester and plays
   all four hands with the app's own card-play engine (the same smart defenders a child faces), then sends the result to the server.
     node tests/daily-bot.js <Username> [serverUrl]
   Plays today's remaining boards for that username.  Use a name that is clearly a robot (e.g. RoboRita). */
const path = require('path');
const { loadEngine } = require('./engine-load');
const P = loadEngine(path.join(__dirname, '..', 'index.html'));
const user = process.argv[2], SERVER = (process.argv[3] || 'https://bridgequest-server-production.up.railway.app').replace(/\/+$/, '');
if (!/^[A-Za-z0-9]{1,20}$/.test(user || '')) { console.error('Usage: node tests/daily-bot.js <Username> [serverUrl]'); process.exit(1); }
// talks to the server with curl (node's own fetch is blocked on some networks)
const { execFileSync } = require('child_process');
async function api(p, body) {
  const args = ['-s', '-m', '30', '-H', 'Content-Type: application/json'].concat(body ? ['-X', 'POST', '--data-binary', '@-'] : []).concat([SERVER + p]);
  const d = JSON.parse(execFileSync('curl', args, { input: body ? JSON.stringify(body) : undefined, encoding: 'utf8' }));
  if (d.error) throw new Error(d.error); return d;
}
function playBoard(hands) {
  const m = P.miniSetup(hands, 'S');
  if (m.redeal || m.side !== 'NS') throw new Error('board is not a normal MiniBridge deal');
  const sug = P.suggestContract(hands[m.declarer], hands[m.dummy]);
  const contract = { level: sug.level, strain: sug.strain };
  const st = P.newPlay(hands, contract, m.declarer, { smart: true, mini: true });
  for (let guard = 0; st.history.length < 13 && guard < 80; guard++) { const seat = P.turnOf(st); P.playCard(st, seat, P.botPlay(st, seat)); }
  return { contract, tricks: st.tricks.NS };
}
(async () => {
  for (;;) {
    const d = await api('/api/next', { user, game: 'daily' });
    if (d.done) { console.log(`${user} has finished all ${d.total} boards.`); break; }
    const hands = {}; P.SEATS.forEach((s) => (hands[s] = P.sortHand(d.board.hands[s])));
    const r = playBoard(hands), c = r.contract.level + r.contract.strain;
    const res = await api('/api/result', { user, boardId: d.board.id, contract: c, tricks: r.tricks });
    console.log(`board ${d.board.number}: ${c}, ${r.tricks} tricks (needed ${r.contract.level + 6}) -> saved=${res.saved}`);
  }
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
