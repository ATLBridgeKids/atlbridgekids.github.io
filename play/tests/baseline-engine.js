// SNAPSHOT of the card-play engine as shipped on 2026-12-19 (before the smarter-defense work). Used only as the "old defenders" in tests/botab.js.

/* Bridge Quest - card play engine + computer player ("bot") for MiniBridge and play lessons.
   Cards are 'SA', 'HT', 'D2' ...  Seats N E S W.  Works in the browser and in node (for testing).
   The bot only uses what a real player could see: its own hand, dummy (after the lead), and played cards. */
(function (root) {
  const RANKS = 'AKQJT98765432', SUITS = ['S', 'H', 'D', 'C'], SEATS = ['N', 'E', 'S', 'W'];
  const rv = (r) => 14 - RANKS.indexOf(r);          // A=14 ... 2=2
  const cv = (c) => rv(c[1]);
  const nextSeat = (s, k = 1) => SEATS[(SEATS.indexOf(s) + k) % 4];
  const partnerOf = (s) => nextSeat(s, 2);
  const sideOf = (s) => (s === 'N' || s === 'S' ? 'NS' : 'EW');
  const HCPV = { A: 4, K: 3, Q: 2, J: 1 };
  const hcpOf = (cards) => cards.reduce((n, c) => n + (HCPV[c[1]] || 0), 0);
  const inSuit = (cards, s) => cards.filter((c) => c[0] === s);
  const byHigh = (a, b) => cv(b) - cv(a);
  const sortHand = (cards) => cards.slice().sort((a, b) => SUITS.indexOf(a[0]) - SUITS.indexOf(b[0]) || cv(b) - cv(a));

  function rng(seed) {                               // small seeded random (mulberry32) for repeatable tests
    let t = seed >>> 0;
    return () => { t += 0x6D2B79F5; let x = Math.imul(t ^ (t >>> 15), 1 | t); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  }
  function dealHands(rnd = Math.random) {
    const d = [];
    SUITS.forEach((s) => RANKS.split('').forEach((r) => d.push(s + r)));
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    const h = {};
    SEATS.forEach((s, i) => (h[s] = sortHand(d.slice(i * 13, i * 13 + 13))));
    return h;
  }
  const handString = (cards) => SUITS.map((s) => inSuit(cards, s).map((c) => c[1]).join('') || '-').join('.');

  /* ---------------- MiniBridge setup ---------------- */
  // Who declares?  Side with more HCP; on that side the player with more HCP (tie: first to announce from dealer).
  function miniSetup(hands, dealer) {
    const hcp = {}; SEATS.forEach((s) => (hcp[s] = hcpOf(hands[s])));
    const ns = hcp.N + hcp.S, ew = hcp.E + hcp.W;
    if (ns === ew) return { hcp, redeal: true };
    const pair = ns > ew ? ['N', 'S'] : ['E', 'W'];
    let declarer;
    if (hcp[pair[0]] !== hcp[pair[1]]) declarer = hcp[pair[0]] > hcp[pair[1]] ? pair[0] : pair[1];
    else { let s = dealer; while (!pair.includes(s)) s = nextSeat(s); declarer = s; }
    return { hcp, declarer, dummy: partnerOf(declarer), side: sideOf(declarer), combined: Math.max(ns, ew) };
  }
  const isNTish = (cards) => SUITS.every((s) => inSuit(cards, s).length >= 2);
  // Declarer picks the contract after seeing dummy (MiniBridge).  Same logic is used for the Owl's advice.
  function suggestContract(h1, h2) {
    const L = {}; SUITS.forEach((s) => (L[s] = inSuit(h1, s).length + inSuit(h2, s).length));
    const p = hcpOf(h1) + hcpOf(h2);
    const major = ['S', 'H'].filter((s) => L[s] >= 8).sort((a, b) => L[b] - L[a])[0];
    const minor = ['D', 'C'].filter((s) => L[s] >= 8).sort((a, b) => L[b] - L[a])[0];
    const nt = isNTish(h1) && isNTish(h2);
    let strain, level, why;
    if (major) {
      strain = major; level = p >= 33 ? 6 : p >= 25 ? 4 : p >= 23 ? 3 : 2;
      why = `You have ${L[major]} ${major === 'S' ? 'spades' : 'hearts'} together — a major fit! Majors come first.`;
    } else if (minor && (!nt || p < 25) && !(p >= 25 && p < 28)) {
      strain = minor; level = p >= 33 ? 6 : p >= 28 ? 5 : p >= 23 ? 3 : 2;
      why = `No major fit, but ${L[minor]} ${minor === 'D' ? 'diamonds' : 'clubs'} together.`;
    } else {
      strain = 'N'; level = p >= 33 ? 6 : p >= 25 ? 3 : p >= 23 ? 2 : 1;
      why = 'No major fit, so notrump.';
    }
    const game = (strain === 'N' && level >= 3) || ('SH'.includes(strain) && level >= 4) || ('DC'.includes(strain) && level >= 5);
    why += ` ${p} HCP together → ${game ? 'enough for game' : 'a part-score'}.`;
    return { level, strain, why, hcp: p, lengths: L };
  }
  // MiniBridge scoring (camp workbook): trick points + 50 part-score or +300 game; 50 a trick when set.
  function miniScore(contract, tricks) {
    const need = contract.level + 6;
    if (tricks < need) return { made: false, down: need - tricks, defenders: 50 * (need - tricks), declarer: 0 };
    const per = 'SH'.includes(contract.strain) ? 30 : 'DC'.includes(contract.strain) ? 20 : 30;
    const bid = contract.strain === 'N' ? 40 + 30 * (contract.level - 1) : per * contract.level;
    const over = (tricks - need) * per;
    const game = bid >= 100;
    const bonus = game ? 300 : 50;
    return { made: true, over: tricks - need, trickPoints: bid + over, bonus, game, declarer: bid + over + bonus, defenders: 0 };
  }

  /* ---------------- play state ---------------- */
  function newPlay(hands, contract, declarer) {
    const h = {}; SEATS.forEach((s) => (h[s] = hands[s].slice()));
    return {
      hands: h, start: JSON.parse(JSON.stringify(hands)), contract, trump: contract.strain === 'N' ? null : contract.strain,
      declarer, dummy: partnerOf(declarer), leader: nextSeat(declarer), trick: [], played: [], history: [],
      tricks: { NS: 0, EW: 0 }, dummyVisible: false, firstLed: { N: null, E: null, S: null, W: null },
    };
  }
  const turnOf = (st) => (st.trick.length ? nextSeat(st.trick[0].seat, st.trick.length) : st.leader);
  function legalCards(st, seat) {
    const h = st.hands[seat];
    if (!st.trick.length) return h.slice();
    const f = inSuit(h, st.trick[0].card[0]);
    return f.length ? f : h.slice();
  }
  function beats(a, b, trump) {                       // does card a beat card b (b is currently winning)?
    if (a[0] === b[0]) return cv(a) > cv(b);
    return !!trump && a[0] === trump;
  }
  function currentWinner(trick, trump) {
    let w = trick[0];
    for (const t of trick.slice(1)) if (beats(t.card, w.card, trump)) w = t;
    return w;
  }
  function playCard(st, seat, card) {
    if (turnOf(st) !== seat) throw new Error(`not ${seat}'s turn`);
    if (!legalCards(st, seat).includes(card)) throw new Error(`illegal ${card} by ${seat}`);
    st.hands[seat].splice(st.hands[seat].indexOf(card), 1);
    if (!st.trick.length && !st.firstLed[seat]) st.firstLed[seat] = card[0];
    st.trick.push({ seat, card });
    st.played.push(card);
    st.dummyVisible = true;                           // dummy goes down right after the opening lead
    if (st.trick.length < 4) return null;
    const w = currentWinner(st.trick, st.trump).seat;
    st.tricks[sideOf(w)]++;
    st.history.push({ cards: st.trick, winner: w });
    st.leader = w;
    st.trick = [];
    return w;
  }

  /* ---------------- what a player can see ---------------- */
  function knowledge(st, seat) {
    const decl = seat === st.declarer || seat === st.dummy;
    const ours = decl ? [...st.hands[st.declarer], ...st.hands[st.dummy]] : st.hands[seat].slice();
    const known = new Set([...st.played, ...ours]);
    if (st.dummyVisible) st.hands[st.dummy].forEach((c) => known.add(c));
    return { decl, ours: new Set(ours), known };
  }
  // cards in suit s that this player cannot see (they are held by the hidden players)
  function unseen(K, s) {
    return RANKS.split('').map((r) => s + r).filter((c) => !K.known.has(c));
  }
  // a card is a "master" if every higher card in its suit is already played or held by our side
  function isMaster(st, K, card) {
    const s = card[0];
    for (const r of RANKS) {
      if (rv(r) <= cv(card)) break;
      const c = s + r;
      if (!st.played.includes(c) && !K.ours.has(c)) return false;
    }
    return true;
  }
  // highest card that `seat` might hold in suit s (exact if we can see that hand)
  function threat(st, K, viewer, seat, s) {
    const visible = (K.decl && (seat === st.declarer || seat === st.dummy)) || seat === viewer || (st.dummyVisible && seat === st.dummy);
    const cards = visible ? inSuit(st.hands[seat], s) : unseen(K, s);
    return cards.sort(byHigh)[0] || null;
  }

  /* ---------------- the bot ---------------- */
  const need = (st) => st.contract.level + 6 - st.tricks[sideOf(st.declarer)];
  function botPlay(st, seat) {
    const L = legalCards(st, seat);
    if (L.length === 1) return L[0];
    const K = knowledge(st, seat);
    if (!st.trick.length) return st.history.length === 0 ? openingLead(st, seat) : chooseLead(st, seat, K);
    return chooseFollow(st, seat, L, K);
  }

  // lowest card of the touching group that `card` belongs to (treating played cards as gaps filled)
  function lowestEquivalent(st, cards, card) {
    const s = card[0], mine = new Set(cards);
    let best = card;
    for (let r = cv(card) - 1; r >= 2; r--) {
      const c = s + RANKS[14 - r];
      if (mine.has(c)) best = c;
      else if (!st.played.includes(c)) break;
    }
    return best;
  }

  function chooseFollow(st, seat, L, K) {
    const led = st.trick[0].card[0], pos = st.trick.length;     // pos 1 = second hand, 2 = third, 3 = fourth
    const cur = currentWinner(st.trick, st.trump);
    const pWin = sideOf(cur.seat) === sideOf(seat);
    const following = L[0][0] === led;
    const sorted = L.slice().sort(byHigh);
    const lowest = sorted[sorted.length - 1];
    const fourth = nextSeat(seat);
    // is partner's winning card safe from the player(s) still to play?
    const partnerSafe = () => {
      if (!pWin) return false;
      if (pos === 3) return true;
      if (cur.card[0] !== led) {                         // partner ruffed
        const t = threat(st, K, seat, fourth, st.trump);
        const fourthVoid = !threat(st, K, seat, fourth, led) && (K.decl || fourth === st.dummy);
        return !fourthVoid || !t || cv(t) < cv(cur.card);
      }
      const t = threat(st, K, seat, fourth, led);
      return !t || cv(t) < cv(cur.card) || isMaster(st, K, cur.card);
    };
    if (following) {
      const winners = sorted.filter((c) => beats(c, cur.card, st.trump));
      if (pos === 3) return pWin || !winners.length ? lowest : winners[winners.length - 1];
      if (pos === 2) {                                   // THIRD HAND HIGH (but only as high as needed)
        if (partnerSafe()) return lowest;
        if (!winners.length) return lowest;
        const t = cur.card[0] === led ? threat(st, K, seat, fourth, led) : null;
        const enough = winners.filter((c) => !t || cv(c) > cv(t));
        // declarer: finesse — partner led low toward our A-Q; play the Q if only the K is missing above it
        if (K.decl && pWin === false && sideOf(st.trick[0].seat) === sideOf(seat) && enough.some((c) => isMaster(st, K, c))) {
          const unseenHigh = (c) => unseen(K, led).filter((u) => cv(u) > cv(c)).length;
          const fin = winners.slice().reverse().find((c) => unseenHigh(c) === 1 && !isMaster(st, K, c));
          if (fin && need(st) > 0) return fin;
        }
        if (enough.length) return lowestEquivalent(st, L, enough[enough.length - 1]);
        // can't beat everything: play high anyway (cheapest of our top touching cards) to force out their high card
        return lowestEquivalent(st, L, winners[0]);
      }
      // SECOND HAND LOW … with sensible exceptions
      const ledCard = st.trick[0].card;
      const partnerHand = (K.decl) ? inSuit(st.hands[partnerOf(seat)], led) : null;
      if (K.decl) {
        // declarer side: win now if we hold a master and partner (last to play) can't do it cheaper
        const masters = winners.filter((c) => isMaster(st, K, c));
        const pMaster = partnerHand.some((c) => isMaster(st, K, c) && cv(c) > cv(ledCard));
        if (masters.length && !pMaster && (st.trump || st.history.length > 0)) return masters[masters.length - 1];
        return lowest;
      }
      // defender: cover an honor with an honor
      if (cv(ledCard) >= 11 && winners.length) {
        const cover = winners[winners.length - 1];
        if (cv(cover) >= 12) return cover;
      }
      // grab a setting trick with a master on the last round of a suit
      if (winners.some((c) => isMaster(st, K, c)) && unseen(K, led).length === 0) return winners.filter((c) => isMaster(st, K, c)).pop();
      return lowest;
    }
    // can't follow suit
    if (st.trump && !partnerSafe()) {
      const trumps = sorted.filter((c) => c[0] === st.trump);
      const curTrump = cur.card[0] === st.trump;
      const ok = trumps.filter((c) => !curTrump || cv(c) > cv(cur.card));
      if (ok.length) {
        // ruff high enough that the last player can't overruff (when we can tell)
        if (pos < 3) {
          const t = threat(st, K, seat, fourth, st.trump);
          const fourthCanFollow = threat(st, K, seat, fourth, led);
          if (!fourthCanFollow && t) { const safe = ok.filter((c) => cv(c) > cv(t)); if (safe.length) return safe[safe.length - 1]; }
        }
        return ok[ok.length - 1];
      }
    }
    return discard(st, seat, L, K);
  }

  function discard(st, seat, L, K) {
    let best = null, bestScore = Infinity;
    for (const s of SUITS) {
      const cs = inSuit(L, s).sort(byHigh);
      if (!cs.length) continue;
      let score = 0;
      if (s === st.trump) score += 50;
      score += cs.filter((c) => isMaster(st, K, c)).length * 8;            // keep winners
      if (!K.decl && st.firstLed[seat] === s && !st.trump) score += 6;   // defender keeps own long suit in NT
      if (!K.decl && st.firstLed[partnerOf(seat)] === s) score += 4;      // and partner's suit
      if (cs.length === 2 && cv(cs[0]) >= 12) score += 5;                // don't bare a K or Q
      if (cs.length === 1 && cv(cs[0]) >= 11) score += 5;
      score -= cs.length * 0.5;
      if (score < bestScore) { bestScore = score; best = cs[cs.length - 1]; }
    }
    return best;
  }

  /* ---- opening lead (Defense 1 rules) ---- */
  function seqTop(cs) {                                // cs sorted high->low: is there a lead-worthy sequence?
    if (cs.length < 2) return false;
    const a = cv(cs[0]), b = cv(cs[1]), c = cs[2] ? cv(cs[2]) : 0;
    if (a < 11) return a === 10 && b === 9 && c === 8;  // 10-9-8
    if (a === 14 && b === 13) return true;              // A-K
    return b === a - 1 && (c === a - 2 || c === a - 3); // K-Q-J, K-Q-10, Q-J-10, Q-J-9, J-10-9 …
  }
  function leadCardFrom(cs, trump) {
    if (cs.length === 1) return cs[0];
    if (seqTop(cs)) return cs[0];
    if (!!trump && cv(cs[0]) === 14) return cs[0];     // never underlead an ace against a suit contract
    if (cs.length === 2) return cs[0];
    if (cs.length === 3) return cv(cs[0]) >= 11 ? cs[2] : cs[0];
    return cs[3];                                       // 4th from the top
  }
  function openingLead(st, seat) {
    const h = st.hands[seat], trump = st.trump;
    const nTr = trump ? inSuit(h, trump).length : 0;
    let best = null, bestScore = -Infinity;
    for (const s of SUITS) {
      const cs = inSuit(h, s).sort(byHigh);
      if (!cs.length) continue;
      const has = (r) => cs.some((c) => c[1] === r);
      let score;
      if (!trump) {
        score = cs.length * 2 + (seqTop(cs) ? 4 : 0) + (cs.length >= 5 ? 2 : 0) - (cs.length <= 2 ? 3 : 0);
      } else {
        score = (has('A') && has('K') ? 6 : 0) + (seqTop(cs) ? 5 : 0);
        if (cs.length === 1 && s !== trump && nTr >= 1 && nTr <= 3) score += 4;
        if (cs.length === 2 && cv(cs[0]) < 11) score += 1;
        if (has('A') && !has('K')) score -= 5;
        if (has('K') && !has('A') && !has('Q')) score -= 2;
        if (has('Q') && !has('K') && !has('J')) score -= 1;
        if (s === trump) score -= 4;
      }
      if (score > bestScore) { bestScore = score; best = cs; }
    }
    return leadCardFrom(best, trump);
  }

  /* ---- leading later in the hand ---- */
  function chooseLead(st, seat, K) {
    return K.decl ? declarerLead(st, seat, K) : defenderLead(st, seat, K);
  }
  function topTricksIn(st, K, s) {                    // sure tricks our side can cash in suit s (declarer view)
    const mine = inSuit(st.hands[st.declarer], s).length, dum = inSuit(st.hands[st.dummy], s).length;
    const ours = [...inSuit(st.hands[st.declarer], s), ...inSuit(st.hands[st.dummy], s)].sort(byHigh);
    const top = unseen(K, s).sort(byHigh)[0];
    const n = ours.filter((c) => !top || cv(c) > cv(top)).length;
    return Math.min(n, Math.max(mine, dum));
  }
  function declarerLead(st, seat, K) {
    const me = st.hands[seat], pd = st.hands[partnerOf(seat)], T = st.trump;
    const len = (h, s) => inSuit(h, s).length;
    const lowestIn = (h, s) => inSuit(h, s).sort(byHigh).pop();
    const masterIn = (h, s) => inSuit(h, s).filter((c) => isMaster(st, K, c)).sort(byHigh)[0];
    const need = st.contract.level + 6 - st.tricks[sideOf(st.declarer)];
    // cash a master, high card from the short side first
    function cashLead() {
      let pick = null, pickScore = -Infinity;
      for (const s of SUITS) {
        if (s === T) continue;
        const m = masterIn(me, s);
        if (m) {
          const pdMasters = inSuit(pd, s).filter((c) => isMaster(st, K, c)).length;
          const score = (len(me, s) <= len(pd, s) || !pdMasters ? 10 : 2) + topTricksIn(st, K, s);
          if (score > pickScore) { pickScore = score; pick = m; }
        } else if (masterIn(pd, s) && len(me, s)) {
          const score = 5 + topTricksIn(st, K, s);
          if (score > pickScore) { pickScore = score; pick = lowestIn(me, s); }
        }
      }
      return pick;
    }
    function establishLead() {
      let pick = null, pickScore = -Infinity;
      for (const s of SUITS) {
        if (s === T || !len(me, s)) continue;
        const cs = inSuit(me, s).sort(byHigh);
        const away = cv(cs[0]) >= 11 && !seqTop(cs) && !isMaster(st, K, cs[0]) && !inSuit(pd, s).some((c) => cv(c) >= 11);
        const score = len(me, s) + len(pd, s) + (unseen(K, s).length ? 0 : -20) - (away ? 4 : 0);
        if (score <= pickScore) continue;
        pickScore = score;
        if (seqTop(cs) && cv(cs[0]) >= 11) pick = cs[0];                     // knock out their high card
        else {
          // lead toward an honor in partner's hand, or a low card
          pick = cs[cs.length - 1];
        }
      }
      return pick;
    }
    if (T) {
      const oppTrumps = unseen(K, T).length;
      const myT = len(me, T), pdT = len(pd, T);
      // 1. trump losers in the hand with fewer trumps
      if (pdT > 0 && pdT <= myT) {
        for (const s of SUITS) {
          if (s === T || len(pd, s) || !len(me, s)) continue;
          const losers = inSuit(me, s).filter((c) => !isMaster(st, K, c));
          if (losers.length && (oppTrumps === 0 || pdT > 0)) return losers.sort(byHigh).pop();
        }
      }
      // 2. pull trumps
      if (oppTrumps > 0 && myT + pdT > oppTrumps) {
        const m = masterIn(me, T);
        if (m) return m;
        if (myT && masterIn(pd, T)) return lowestIn(me, T);
        if (myT) { const cs = inSuit(me, T).sort(byHigh); return seqTop(cs) ? cs[0] : cs[cs.length - 1]; }
      }
      const c = cashLead();
      if (c) return c;
      const e = establishLead();
      if (e) return e;
      return me.slice().sort(byHigh).pop();
    }
    // notrump: cash if enough tricks, otherwise set up the longest suit first
    const sure = SUITS.reduce((n, s) => n + topTricksIn(st, K, s), 0);
    if (sure >= need) { const c = cashLead(); if (c) return c; }
    // set up a suit where we lack top tricks but have length
    let pick = null, pickScore = -Infinity;
    for (const s of SUITS) {
      if (!len(me, s)) continue;
      const total = len(me, s) + len(pd, s);
      const left = unseen(K, s).length;
      if (!left) continue;
      const topNow = topTricksIn(st, K, s);
      const cs = inSuit(me, s).sort(byHigh);
      const m = masterIn(me, s);
      const seq = seqTop(cs) && cv(cs[0]) >= 10;
      // leading low AWAY from our own honors gives them a cheap trick — lead toward honors instead
      const awayFromHonor = !m && !seq && cv(cs[0]) >= 11 && !inSuit(pd, s).some((c) => cv(c) >= 11);
      const score = total * 2 - topNow - (awayFromHonor ? 6 : 0) + (seq ? 2 : 0);
      if (score > pickScore) {
        pickScore = score;
        if (m && len(me, s) <= len(pd, s)) pick = m;                         // high from short side
        else if (seq) pick = cs[0];
        else pick = cs[cs.length - 1];
      }
    }
    if (pick) return pick;
    const c = cashLead();
    return c || me.slice().sort(byHigh).pop();
  }
  function defenderLead(st, seat, K) {
    const me = st.hands[seat], T = st.trump, dummy = st.dummy;
    const dummyLeft = nextSeat(seat) === dummy;        // dummy plays right after us
    const dHand = st.hands[dummy];
    // 1. return partner's suit
    const ps = st.firstLed[partnerOf(seat)];
    if (ps && ps !== T && inSuit(me, ps).length) {
      const cs = inSuit(me, ps).sort(byHigh);
      const m = cs.find((c) => isMaster(st, K, c));
      return m || (cs.length === 2 ? cs[0] : cs[cs.length - 1]);
    }
    // 2. cash masters (always in a trump contract; in NT only in our own suit or when it's the last of the suit)
    for (const s of SUITS) {
      if (s === T) continue;
      const m = inSuit(me, s).sort(byHigh).find((c) => isMaster(st, K, c));
      if (m && (T || st.firstLed[seat] === s || inSuit(dHand, s).length === 0)) {
        if (T && !inSuit(dHand, s).length && inSuit(dHand, T).length) continue;   // dummy would ruff
        return m;
      }
    }
    // 3. NT: keep going with our own suit
    const own = st.firstLed[seat];
    if (!T && own && inSuit(me, own).length) {
      const cs = inSuit(me, own).sort(byHigh);
      return isMaster(st, K, cs[0]) ? cs[0] : cs[cs.length - 1];
    }
    // 4. otherwise: through dummy's strength or up to its weakness
    let pick = null, pickScore = -Infinity;
    for (const s of SUITS) {
      const cs = inSuit(me, s).sort(byHigh);
      if (!cs.length) continue;
      const dStr = hcpOf(inSuit(dHand, s));
      let score = dummyLeft ? dStr : -dStr;
      if (s === T) score -= 6;
      if (T && !inSuit(dHand, s).length && inSuit(dHand, T).length) score -= 8;   // ruff and sluff
      if (seqTop(cs)) score += 3;
      if (T && cs.some((c) => c[1] === 'A') && !cs.some((c) => c[1] === 'K')) score -= 2;
      score += cs.length * 0.3;
      if (score > pickScore) { pickScore = score; pick = seqTop(cs) ? cs[0] : cs.length === 2 ? cs[0] : cs[cs.length - 1]; }
    }
    return pick;
  }

  const api = { RANKS, SUITS, SEATS, rv, cv, nextSeat, partnerOf, sideOf, hcpOf, inSuit, sortHand, handString, rng, dealHands,
    miniSetup, suggestContract, miniScore, newPlay, turnOf, legalCards, currentWinner, playCard, botPlay, openingLead, isMaster, knowledge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Play = api;
})(this);

