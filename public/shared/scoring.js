// Scoring rules. Pure: mutates only the objects handed to it (the server passes a fresh clone).

export const POINTS = { correct: 100, speedMax: 50, bluff: 25, closest: [100, 60, 30] };

/** Who may guess in a round. Authors cannot guess on their own answer. */
export function eligibleIds(s, r) {
  const all = s.players.map((p) => p.id);
  switch (r.kind) {
    case 'who_wrote':
    case 'whose_image':
    case 'closest':
      return all.filter((id) => id !== r.subject);
    case 'who_chose':
      return all.filter((id) => !r.payload.choosers.includes(id));
    default:
      return all;
  }
}

export const isEligible = (s, r, id) => eligibleIds(s, r).includes(id);

/** Player ids that count as a correct guess (null for number rounds). */
export function correctIds(r) {
  switch (r.kind) {
    case 'who_wrote':
    case 'whose_image':
      return [r.subject];
    case 'who_chose':
      return r.payload.choosers;
    case 'highest':
      return r.payload.top;
    default:
      return null;
  }
}

export function scoreRound(s, r) {
  const gs = s.guesses.filter((g) => g.round_id === r.id);
  const speed = !!s.quiz?.speed_bonus;
  const qms = s.quiz?.question_ms || 20000;
  const bluff = {};

  if (r.kind === 'closest') {
    const ranked = gs
      .map((g) => ({ g, d: Math.abs(Number(g.value) - Number(r.payload.value)) }))
      .sort((a, b) => a.d - b.d || a.g.answered_ms - b.g.answered_ms);
    let place = 0;
    ranked.forEach((x, i) => {
      if (i > 0 && x.d > ranked[i - 1].d) place = i;
      x.g.points = POINTS.closest[place] || 0;
    });
  } else {
    const ok = correctIds(r);
    for (const g of gs) {
      if (ok.includes(g.value)) {
        g.points = POINTS.correct + (speed ? Math.round(POINTS.speedMax * Math.max(0, 1 - g.answered_ms / qms)) : 0);
      } else {
        g.points = 0;
        if (r.kind === 'who_wrote' || r.kind === 'whose_image') {
          bluff[r.subject] = (bluff[r.subject] || 0) + POINTS.bluff;
        }
      }
    }
  }
  r.result = { bluff };
}

export function totals(s) {
  const t = Object.fromEntries(s.players.map((p) => [p.id, { score: 0, correct: 0, bluff: 0, fooled: 0 }]));
  for (const g of s.guesses) {
    const x = t[g.player_id];
    if (!x) continue;
    x.score += g.points;
    if (g.points > 0) x.correct++;
  }
  for (const r of s.rounds) {
    for (const [pid, b] of Object.entries(r.result?.bluff || {})) {
      if (!t[pid]) continue;
      t[pid].score += b;
      t[pid].bluff += b;
      t[pid].fooled += b / POINTS.bluff;
    }
  }
  return t;
}

export function ranking(s) {
  const t = totals(s);
  const list = s.players.map((p) => ({ id: p.id, ...t[p.id] })).sort((a, b) => b.score - a.score);
  let place = 0;
  list.forEach((x, i) => {
    if (i > 0 && x.score < list[i - 1].score) place = i;
    x.place = place + 1;
  });
  return list;
}
