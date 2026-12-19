// node tests/homescore-check.js  -- checks the home scorer's rules against known bridge scores
const fs = require('fs'), path = require('path');
const h = fs.readFileSync(path.join(__dirname, '..', 'homescore.html'), 'utf8');
const m = h.match(/\/\*LOGIC-START\*\/([\s\S]*?)\/\*LOGIC-END\*\//)[1];
const HS = new Function(m + ';return HS;')();
let bad = 0;
const eq = (a, b, n) => { if (a !== b) { bad++; console.log('FAIL', n, 'got', a, 'want', b); } };
const sc = (level, suit, dbl, vul, result) => { const x = HS.scoreContract({ level, suit, dbl, vul, result }); return { decl: x.trick + x.above, def: x.defAbove }; };
eq(sc(3, 'NT', '', false, 0).decl, 100, '3NT trick score');

eq(sc(4, 'S', '', true, 1).decl, 120 + 30, '4S+1 vul (game bonus added later)');
eq(sc(2, 'H', '', false, 2).decl, 60 + 60, '2H+2');
eq(sc(1, 'C', 'X', false, 0).decl, 40 + 50, '1C X made');
eq(sc(1, 'C', 'XX', true, 1).decl, 80 + 400 + 100, '1C XX vul +1');  // 20*4=80, 400 overtrick, 100 insult
eq(sc(6, 'S', '', false, 0).decl, 180 + 500, '6S nv');
eq(sc(6, 'NT', '', true, 0).decl, 190 + 750, '6NT vul');
eq(sc(7, 'NT', '', true, 0).decl, 220 + 1500, '7NT vul');
eq(sc(7, 'C', '', false, 0).decl, 140 + 1000, '7C nv');
eq(sc(4, 'H', '', false, -1).def, 50, 'down1 nv');
eq(sc(4, 'H', '', true, -3).def, 300, 'down3 vul');
eq(sc(4, 'H', 'X', false, -1).def, 100, 'down1 X nv');
eq(sc(4, 'H', 'X', false, -2).def, 300, 'down2 X nv');
eq(sc(4, 'H', 'X', false, -3).def, 500, 'down3 X nv');
eq(sc(4, 'H', 'X', false, -4).def, 800, 'down4 X nv');
eq(sc(4, 'H', 'X', true, -1).def, 200, 'down1 X vul');
eq(sc(4, 'H', 'X', true, -3).def, 800, 'down3 X vul');
eq(sc(4, 'H', 'XX', true, -2).def, 1000, 'down2 XX vul');
eq(sc(4, 'H', 'XX', false, -3).def, 1000, 'down3 XX nv');
eq(HS.chicagoVul(1, 'N').NS, false, 'chi1');
eq(HS.chicagoVul(2, 'E').EW, true, 'chi2 dealer side'); eq(HS.chicagoVul(2, 'E').NS, false, 'chi2 other');
eq(HS.chicagoVul(4, 'W').NS && HS.chicagoVul(4, 'W').EW, true, 'chi4 all');

const tot = (st) => HS.replay(st);
const D = (declarer, level, suit, result, dbl = '') => ({ kind: 'contract', declarer, level, suit, dbl, result });
// Rubber: NS make 4S (120 below), game; dealer rotates; NS vul next
let r = tot({ mode: 'rubber', firstDealer: 'N', deals: [D('N', 4, 'S', 0)] });
eq(r.total.NS, 120, 'rubber 4S'); eq(r.games.NS, 1, 'rubber game'); eq(r.vul.NS, true, 'NS vul after game'); eq(r.vul.EW, false, 'EW nv'); eq(r.dealer, 'E', 'dealer rotates');
// part-score carries: 2H (60) then 2H(60)=120 -> game
r = tot({ mode: 'rubber', firstDealer: 'N', deals: [D('N', 2, 'H', 0), D('E', 1, 'NT', 0), D('S', 2, 'H', 0)] });
eq(r.games.NS, 1, 'part-scores accumulate'); eq(r.total.NS, 120, 'rubber total NS'); eq(r.total.EW, 40, 'rubber total EW'); eq(r.P.NS, 0, 'reset');
// rubber won 2-0 => +700
r = tot({ mode: 'rubber', firstDealer: 'N', deals: [D('N', 4, 'S', 0), D('N', 4, 'H', 0)] });
eq(r.over, true, 'rubber over'); eq(r.total.NS, 240 + 700, 'rubber 2-0');
// 2-1 => +500
r = tot({ mode: 'rubber', firstDealer: 'N', deals: [D('N', 4, 'S', 0), D('E', 3, 'NT', 0), D('N', 4, 'H', 0)] });
eq(r.total.NS, 240 + 500, 'rubber 2-1'); eq(r.total.EW, 100, 'EW game scores');
// early end: NS one game + EW 60 part
r = tot({ mode: 'rubber', firstDealer: 'N', deals: [D('N', 4, 'S', 0), D('E', 2, 'H', 0), { kind: 'early' }] });
eq(r.total.NS, 120 + 300, 'early NS'); eq(r.total.EW, 60 + 100, 'early EW');
// Chicago
r = tot({ mode: 'chicago', firstDealer: 'N', deals: [D('N', 4, 'S', 0)] });
eq(r.total.NS, 120 + 300, 'chi game nv'); eq(r.dealNo, 2, 'chi deal 2'); eq(r.dealer, 'E', 'chi dealer'); eq(r.vul.EW, true, 'chi deal2 E dealer vul'); eq(r.vul.NS, false, 'chi deal2 NS nv');
r = tot({ mode: 'chicago', firstDealer: 'N', deals: [{ kind: 'pass' }] });
eq(r.dealNo, 1, 'pass keeps deal number'); eq(r.dealer, 'E', 'pass rotates dealer'); eq(r.vul.NS || r.vul.EW, false, 'pass keeps vul');
r = tot({ mode: 'chicago', firstDealer: 'N', deals: [D('N', 1, 'NT', 0), D('E', 1, 'NT', 0), D('S', 1, 'NT', 0), D('W', 2, 'C', 0)] });
eq(r.over, true, 'chi over after 4'); eq(r.total.NS, 80 + 100, 'chi NS part-score 100 bonus'); eq(r.total.EW, 40 + 40 + 100, 'chi EW');
// chicago game vul on 4th deal
r = tot({ mode: 'chicago', firstDealer: 'N', deals: [{ kind: 'pass' }, D('E', 1, 'C', 0), D('S', 1, 'C', 0), D('W', 4, 'H', 0)] });
eq(r.vul.NS && r.vul.EW, true, 'pass then deals: deal 4 both vul'); eq(r.dealNo, 4, 'pass does not use up a deal');
r = tot({ mode: 'chicago', firstDealer: 'N', deals: [D('N', 1, 'C', 0), D('E', 1, 'C', 0), D('S', 1, 'C', 0)] });
eq(r.vul.NS && r.vul.EW, true, 'deal 4 both vul'); eq(r.dealer, 'W', 'deal 4 dealer');
// manual entry triggers game
r = tot({ mode: 'rubber', firstDealer: 'N', deals: [{ kind: 'manual', trick: { NS: 120, EW: 0 }, other: { NS: 30, EW: 0 } }] });
eq(r.games.NS, 1, 'manual game'); eq(r.total.NS, 150, 'manual total');
console.log(bad ? bad + ' FAILED' : 'all homescore checks passed');
process.exit(bad ? 1 : 0);
