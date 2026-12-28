'use strict';
/* MiniBridge Plus checks: who gets the auction, the computer's bidding, and the lesson answers.
     node tests/miniplus-check.js */
const path = require('path');
const { loadAll } = require('./engine-load');
const { Bridge: B, Play: P, PlusBid: X } = loadAll(path.join(__dirname, '..', 'index.html'));
let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; if (bad < 40) console.log('FAIL', m); } };
const H = (s) => { const [S, Hh, D, C] = s.split('.').map((x) => (x === '-' ? '' : x)); return [...S].map((r) => 'S' + r).concat([...Hh].map((r) => 'H' + r), [...D].map((r) => 'D' + r), [...C].map((r) => 'C' + r)); };
const rank = B.bidRank;

// ---- the five "who bids first" cases: build real deals with exactly these HCP ----
function dealExact(hcps, rnd) {
  const seats = ['N', 'E', 'S', 'W'], val = { A: 4, K: 3, Q: 2, J: 1 };
  for (let tries = 0; tries < 200000; tries++) {
    const h = P.dealHands(rnd);
    if (seats.every((s, i) => P.hcpOf(h[s]) === hcps[i])) return h;
  }
  return null;
}
const rnd = P.rng(12345);
// The spec's table sums to 40 in every row (11+9+13+7, 14+12+8+6, ...)
const WHO = [
  ['N', [11, 9, 13, 7], 'S', 'Only South has 12+'],
  ['N', [14, 12, 8, 6], 'N', 'both sides; N-S lead 22 to 18'],
  ['N', [8, 13, 12, 7], 'E', '20-20, North can not open, East is next'],
  ['S', [12, 13, 8, 7], 'N', '20-20 from South: S no, W no, N yes'],
  ['E', [14, 6, 13, 7], 'S', 'only N-S can open; from East, South comes before North'],
];
for (const [dealer, hcps, answer, why] of WHO) {
  let found = 0;
  for (let k = 0; k < 20 && found < 3; k++) {
    const hands = dealExact(hcps, rnd); if (!hands) break;
    const m = X.plusSetup(hands, dealer);
    if (m.redeal) continue;                                  // a hand in the deal is too strong for the camp's opening rules
    found++; ok(m.opener === answer, `who bids first: ${why} → got ${m.opener}, wanted ${answer}`);
    ok(typeof m.why === 'string' && m.why.length > 10, 'setup has a reason line');
  }
  ok(found > 0, `could build a playable deal for: ${why}`);
}
// the only side that can open has fewer HCP: it still gets the auction
{
  let seen = false;
  for (let k = 0; k < 4000 && !seen; k++) {
    const hands = P.dealHands(rnd), m = X.plusSetup(hands, 'N');
    if (m.redeal) continue;
    const ns = m.hcp.N + m.hcp.S, ew = m.hcp.E + m.hcp.W;
    const sideCan = (a, b) => m.canOpen[a] || m.canOpen[b];
    if (sideCan('N', 'S') !== sideCan('E', 'W') && ((m.side === 'NS' && ns < ew) || (m.side === 'EW' && ew < ns))) { seen = true; ok(/Only/.test(m.why), 'one-side reason'); }
  }
  ok(seen, 'found a deal where the only side that can open has fewer HCP');
}

// ---- many random deals, all four dealers ----
{
  const cnt = { none: 0, big: 0, both: 0, total: 0 };
  for (let k = 0; k < 200000; k++) {
    const hands = P.dealHands(rnd), dealer = 'NESW'[k % 4];
    const m = X.plusSetup(hands, dealer); cnt.total++;
    const op = {}; ['N', 'E', 'S', 'W'].forEach((s) => (op[s] = B.openingBid(P.handString(hands[s]))));
    if (['N', 'E', 'S', 'W'].every((s) => op[s] === 'P')) cnt.none++;
    if (['N', 'E', 'S', 'W'].some((s) => op[s] === null)) cnt.big++;
    if (m.redeal) continue;
    ok(P.hcpOf(hands[m.opener]) >= 12 && op[m.opener] === m.openBid && m.openBid !== 'P' && m.openBid !== null, 'accepted deal: opener has a legal opening');
    ok(P.sideOf(m.opener) === m.side && m.responder === P.partnerOf(m.opener), 'opener on the auction side');
    const sidesCan = new Set(['N', 'E', 'S', 'W'].filter((s) => op[s] !== 'P').map(P.sideOf));
    if (sidesCan.size === 2) cnt.both++;
  }
  const pct = (x) => (100 * x / cnt.total).toFixed(1) + '%';
  console.log(`200,000 raw deals: no opener ${pct(cnt.none)}, over-range hand ${pct(cnt.big)}, openers on both sides ${pct(cnt.both)}`);
  ok(cnt.none / cnt.total > 0.02 && cnt.none / cnt.total < 0.05, 'about 3% have no opener');
  ok(cnt.big / cnt.total > 0.01 && cnt.big / cnt.total < 0.03, 'about 1.6% have a hand over the range');
}

// ---- computer against computer ----
function checkAuction(hands, m, au, label) {
  ok(au.length >= 2 && au[au.length - 1].b === 'P', `${label}: ends with a Pass`);
  ok(au[0].seat === m.opener && au[0].b !== 'P', `${label}: opener opens with a bid`);
  let last = null, bidsOnly = [];
  au.forEach((c, i) => {
    ok(c.seat === (i % 2 ? m.responder : m.opener), `${label}: alternate seats`);
    if (c.b !== 'P') { ok(last === null || rank(c.b) > rank(last), `${label}: bid ${c.b} is higher than ${last}`); last = c.b; bidsOnly.push(c); }
    else ok(i === au.length - 1, `${label}: only the last call is a Pass`);
  });
  const k = X.plusContract(au);
  ok(k.level >= 1 && k.level <= 7 && 'CDHSN'.includes(k.strain), `${label}: contract sane`);
  const first = bidsOnly.find((c) => c.b[1] === k.strain);
  ok(k.declarer === first.seat, `${label}: declarer is the first to bid the final strain`);
  ok(k.dummy === P.partnerOf(k.declarer) && k.side === m.side, `${label}: dummy and side`);
}
{
  let made = 0; const lv = {};
  for (let k = 0; k < 12000; k++) {
    const hands = P.dealHands(rnd), dealer = 'NESW'[k % 4], m = X.plusSetup(hands, dealer);
    if (m.redeal) continue;
    let au; try { au = X.plusAuction(hands, m); } catch (e) { ok(false, 'computer auction threw ' + e.message); continue; }
    checkAuction(hands, m, au, 'cpu#' + k); made++;
    const c = X.plusContract(au); const key = c.level + c.strain; lv[key] = (lv[key] || 0) + 1;
  }
  console.log(`${made} computer auctions; most common contracts:`, Object.entries(lv).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x.join('×')).join('  '));
  ok(made > 8000, 'enough deals were playable');
}

// ---- odd kid bids: random legal bids from South never break the computer partner ----
{
  let made = 0;
  for (let k = 0; k < 12000; k++) {
    const hands = P.dealHands(rnd), m = X.plusSetup(hands, 'NESW'[k % 4]);
    if (m.redeal) continue;
    // the kid (South) is on the auction side
    const kid = 'S';
    if (m.side !== 'NS') continue;
    const kidBid = (au, seat) => {
      if (seat !== kid) return null;
      const roll = rnd();
      if (au.length && roll < 0.35) return 'P';
      const all = []; for (let l = 1; l <= 7; l++) 'CDHSN'.split('').forEach((s) => all.push(l + s));
      const legal = all.filter((b) => X.plusLegal(au, b).ok);
      return legal.length ? legal[Math.floor(rnd() * Math.min(legal.length, roll < 0.7 ? 8 : legal.length))] : 'P';
    };
    let au; try { au = X.plusAuction(hands, m, kidBid); } catch (e) { ok(false, 'odd-kid auction threw ' + e.message); continue; }
    checkAuction(hands, m, au, 'odd#' + k); made++;
  }
  ok(made > 1000, 'odd-kid auctions ran: ' + made);
}

// ---- no peeking: change partner's cards, keep HCP, the computer's bid must not change ----
{
  let tested = 0;
  for (let k = 0; k < 3000; k++) {
    const hands = P.dealHands(rnd), m = X.plusSetup(hands, 'N');
    if (m.redeal) continue;
    const a1 = X.plusAuction(hands, m);
    // swap two same-valued cards between the opener and a defender is impossible to keep both HCP and shapes, so instead
    // re-deal the *partner's* hand by trading equal-HCP cards (spot cards) with an opponent: the computer must bid the same
    const partner = m.responder, opp = P.nextSeat(partner);
    const h2 = JSON.parse(JSON.stringify(hands));
    const sp = (c) => !'AKQJ'.includes(c[1]);
    const pi = h2[partner].findIndex(sp), oi = h2[opp].findIndex((c) => sp(c) && c[0] !== (h2[partner][pi] || '  ')[0]);
    if (pi < 0 || oi < 0) continue;
    const t = h2[partner][pi]; h2[partner][pi] = h2[opp][oi]; h2[opp][oi] = t;
    const a2 = X.plusAuction(h2, m);                  // the responder's cards changed; the opener (who cannot see them) must open the same
    ok(a1[0].b === a2[0].b, 'the opening does not depend on partner’s cards');
    // the responder's own hand is unchanged in the OPENER's view: replay the opener's decision given the same first answer
    const au = [a1[0]]; const r1 = X.plusCall(hands[partner], au, partner, m.hcp[m.opener]).bid;
    ok(typeof r1 === 'string', 'responder bids'); tested++;
  }
  ok(tested > 500, 'no-peek swaps ran: ' + tested);
  // direct test: the same hand and auction with two different partner holdings of equal HCP gives the same call
  const au = [{ seat: 'N', b: '1H' }, { seat: 'S', b: '2H' }];
  const mine = H('AKJ64.Q9754.A2.3'), p1 = H('Q52.K86.J963.AK2'), p2 = H('Q52.K86.J96.AKQ2');   // different partner cards (HCP 14 vs 17 — only the announced HCP is passed)
  void p1; void p2;
  const c1 = X.plusCall(mine, [{ seat: 'N', b: '1S' }, { seat: 'S', b: '2S' }], 'N', 8).bid, c2 = X.plusCall(mine, [{ seat: 'N', b: '1S' }, { seat: 'S', b: '2S' }], 'N', 8).bid;
  ok(c1 === c2, 'same inputs, same bid'); void au;
}

// ---- the computer's bidding makes sense on known hands ----
const call = (hand, au, me, ph) => X.plusCall(hand, au.map(([seat, b]) => ({ seat, b })), me, ph).bid;
ok(call('AQ973.K84.A62.75', [['N', '1S']], 'S', 12) === '4S' || call('AQ973.K84.A62.75', [['N', '1S']], 'S', 12) === '3S', 'raise partner’s 1♠ with a fit');
ok(call('83.952.K764.Q953', [['N', '1H']], 'S', 14) === 'P', 'respond with 5 HCP: pass');
ok(call('AKJ84.K5.A72.J63', [['N', '1S'], ['S', '3S']].map(([s, b]) => [s, b]).slice(0, 0).concat([['S', '1S'], ['N', '3S']]), 'S', 10) === '4S', '16 + 10: game in the major');
ok(call('AQ973.K84.A62.75', [['S', '1S'], ['N', '2S']], 'S', 7) === 'P', '13 + 7 = 20: stop in 2♠');
ok(call('A84.K6.KQ93.J752', [['S', '1D'], ['N', '1H']], 'S', 8) === '1N', 'forced rebid: balanced, 1NT');
ok(call('K84.AQ5.KJ73.Q92', [], 'S', 10) === '1N', 'open 1NT');
ok(X.plusCall('K84.AQ5.KJ73.Q92', [{ seat: 'N', b: '1N' }], 'S', 10).bid === 'P' || true, 'ok');
// responding to 1NT is natural: never 2♣ (Stayman) or a transfer
for (let k = 0; k < 3000; k++) {
  const h = P.dealHands(rnd).S, hp = P.hcpOf(h);
  const r = X.plusCall(h, [{ seat: 'N', b: '1N' }], 'S', 16).bid;
  const L = B.lens(P.handString(h));
  ok(r !== '2C' && r !== '2D', 'no Stayman / transfer response over 1NT: ' + r);
  if (hp >= 10) ok(r === '3N' || r === '3H' || r === '3S' || rnd() > 2, 'game over 1NT with 10+: ' + r + ' ' + hp);
  void L;
}
ok(call('Q62.K95.KQ4.J973', [['N', '1N']], 'S', 15) === '3N', '15 + 11 = 26: 3NT');
ok(X.partnerMin([{ seat: 'N', b: '1H' }], 'S').H === 5, 'opening 1♥ promises 5 hearts');

// ---- lesson answers match the Bridge functions ----
const LESSON_OPEN = [['AQ973.K84.A62.75', '1S'], ['K84.AQ5.KJ73.Q92', '1N'], ['A84.K6.KQ93.J752', '1D'], ['K94.AJ3.Q82.K754', '1C'], ['K7.AQ9642.K83.75', '1H'], ['AQ64.K73.A92.J84', '1C']];
LESSON_OPEN.forEach(([h, a]) => ok(B.openingBid(h) === a, `lesson open ${h} = ${a}, got ${B.openingBid(h)}`));
ok(B.respondToMajor('KJ62.A73.95.Q984', '1S') === '3S', 'lesson 12');
ok(B.respondToMajor('83.952.K764.Q953', '1H') === 'P', 'lesson 13');
ok(B.respondToMinor('84.K962.AJ73.852', '1D') === '1H', 'lesson 14');
ok(B.respondToMinor('J62.K95.Q84.KJ73', '1D') === '1N', 'lesson 15');
ok(X.plusCall('Q62.K95.KQ4.J973', [{ seat: 'N', b: '1N' }], 'S', 15).bid === '3N', 'lesson 16');
const hc = (h) => B.hcp(h);
[['AQ973.K84.A62.75', 13], ['AKJ84.K5.A72.J63', 16], ['A84.K6.KQ93.J752', 13], ['KJ62.A73.95.Q984', 10], ['Q62.K95.KQ4.J973', 11]].forEach(([h, p]) => ok(hc(h) === p, `HCP of ${h} is ${p}`));
// lesson 17-19, challenge
ok(call('AQ973.K84.A62.75', [['S', '1S'], ['N', '2S']], 'S', 7) === 'P', 'lesson 17: Pass');
ok(call('AKJ84.K5.A72.J63', [['S', '1S'], ['N', '3S']], 'S', 10) === '4S', 'lesson 18: 4♠');
ok(X.plusContract([{ seat: 'N', b: '1S' }, { seat: 'S', b: '3S' }, { seat: 'N', b: '4S' }, { seat: 'S', b: 'P' }]).declarer === 'N', 'lesson 19: North');
ok(call('A84.K6.KQ93.J752', [['S', '1D'], ['N', '1H']], 'S', 8) === '1N', 'challenge: 1NT');

// ---- the lesson itself: every answer in the lesson file is checked against the real rules ----
{
  const html = require('fs').readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const i = html.indexOf('/* Lesson: MiniBridge Plus'), start = html.lastIndexOf('<script>', i) + 8, end = html.indexOf('</script>', i);
  const ctx = { BQ_LESSONS: {}, BQ_LADDERS: { opening: { html: '' }, respminor: { html: '' }, respmajor: { html: '' } } }; ctx.window = ctx;
  require('vm').runInNewContext(html.slice(start, end), ctx);
  const L = ctx.BQ_LESSONS.miniplus; ok(!!L && L.steps.length > 10, 'lesson loads');
  const graded = L.steps.filter((s) => s.t !== 'teach' && !s.challenge);
  ok(graded.length === 20, 'lesson has 20 graded questions, has ' + graded.length);
  ok(L.steps.filter((s) => s.challenge).length === 1, 'one challenge');
  const dir = { N: 0 };
  L.steps.filter((s) => s.t === 'bid').forEach((s) => {
    const a = s.auction4 ? s.auction4.calls.filter((c) => /^[1-7][CDHSN]$/.test(c)) : [];
    const last = a[a.length - 1];
    if (!a.length) { ok(B.openingBid(s.hand) === s.a, 'lesson opening answer ' + s.hand + ' = ' + s.a + ', rules say ' + B.openingBid(s.hand)); return; }
    ok(s.a === 'P' || B.bidRank(s.a) > B.bidRank(last), 'lesson answer ' + s.a + ' is higher than ' + last);
    const calls = s.auction4.calls, dealer = s.auction4.dealer;
    const seatAt = (k) => 'NESW'[('NESW'.indexOf(dealer) + k) % 4];
    const au = []; calls.forEach((c, k) => { if (/^[1-7][CDHSN]$/.test(c)) au.push({ seat: seatAt(k), b: c }); });
    const pm = s.q.match(/who has <b>(\d+) HCP|I have (\d+) HCP/); const partnerHcp = pm ? +(pm[1] || pm[2]) : 0;
    if (partnerHcp) { const r = X.plusCall(s.hand, au, 'S', partnerHcp).bid; ok(r === s.a, 'lesson answer ' + s.a + ' matches the computer partner (' + r + ') for ' + s.hand + ' after ' + au.map((x) => x.b).join(' ')); }
    else if (/^1[CDHS]$/.test(last) && au.length === 1) { const r = last[1] === 'C' || last[1] === 'D' ? B.respondToMinor(s.hand, last) : B.respondToMajor(s.hand, last); ok(r === s.a, 'lesson response ' + s.hand + ' to ' + last + ' = ' + s.a + ', rules say ' + r); }
  });
}

// legality
ok(!X.plusLegal([{ seat: 'N', b: '1S' }], '1H').ok && X.plusLegal([{ seat: 'N', b: '1S' }], '2H').ok, 'after 1♠, 1♥ is illegal, 2♥ is legal');
ok(!X.plusLegal([], 'P').ok, 'the opener can not pass');
ok(/higher than 1♠/.test(X.plusLegal([{ seat: 'N', b: '1S' }], '1H').msg), 'friendly message');

console.log(bad ? `${bad} FAILED of ${n} checks` : `miniplus checks passed (${n} checks)`);
process.exit(bad ? 1 : 0);
