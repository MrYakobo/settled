// Turns submitted answers into quiz rounds. Pure and deterministic from meta.seed.
//
// Round kinds:
//   who_wrote    text answer shown anonymously, guess the author
//   whose_image  image answer, guess the author
//   closest      "how many X did <subject> have?", closest number wins
//   highest      "who has the most X?", guess the person
//   who_chose    choice question: "who picked <option>?"

import { DECLINE } from './template.js';
import { seeded, shuffle } from './ids.js';

const answered = (v) => v != null && v !== DECLINE && v !== '';
export const MAX_ROUNDS = 18;
const MAX_FINALE = 4;
const MAX_PER_QUESTION = 2;

export function buildRounds(s, max = MAX_ROUNDS) {
  const rnd = seeded(s.meta.seed || 1);
  const subs = s.players.filter((p) => p.submitted_at).map((p) => p.id);
  if (subs.length < 3) return [];

  const answersFor = (q) =>
    s.answers.filter((a) => a.question_id === q.id && subs.includes(a.player_id) && answered(a.value));

  const personal = [];
  const finale = [];
  let numberIndex = 0;

  for (const q of s.questions.filter((q) => q.usage === 'quiz')) {
    const as = answersFor(q);
    if (q.type === 'text') {
      for (const a of as) {
        if (String(a.value).trim().length >= 3) {
          personal.push({ kind: 'who_wrote', question_id: q.id, subject: a.player_id, payload: { text: String(a.value) } });
        }
      }
    } else if (q.type === 'image') {
      for (const a of as) personal.push({ kind: 'whose_image', question_id: q.id, subject: a.player_id, payload: { image: a.value } });
    } else if (q.type === 'number' && as.length >= 2) {
      if (numberIndex++ % 2 === 0) {
        const top = Math.max(...as.map((a) => Number(a.value)));
        finale.push({
          kind: 'highest', question_id: q.id, subject: null,
          payload: {
            values: Object.fromEntries(as.map((a) => [a.player_id, Number(a.value)])),
            top: as.filter((a) => Number(a.value) === top).map((a) => a.player_id),
            unit: q.unit || '',
          },
        });
      } else {
        const a = as[Math.floor(rnd() * as.length)];
        finale.push({ kind: 'closest', question_id: q.id, subject: a.player_id, payload: { value: Number(a.value), unit: q.unit || '' } });
      }
    } else if (q.type === 'choice') {
      const by = {};
      for (const a of as) (by[a.value] ??= []).push(a.player_id);
      for (const [option, choosers] of Object.entries(by)) {
        if (choosers.length < subs.length) personal.push({ kind: 'who_chose', question_id: q.id, subject: null, payload: { option, choosers } });
      }
    }
  }

  const finaleCount = Math.min(finale.length, MAX_FINALE);
  const room = Math.max(0, max - finaleCount);

  // Round-robin over subjects so everyone is "the answer" about equally often.
  const bySubject = new Map();
  for (const c of shuffle(personal, rnd)) {
    const k = c.subject || '_group';
    if (!bySubject.has(k)) bySubject.set(k, []);
    bySubject.get(k).push(c);
  }
  const usedQ = {};
  const picked = [];
  const keys = shuffle([...bySubject.keys()], rnd);
  let progress = true;
  while (picked.length < room && progress) {
    progress = false;
    for (const k of keys) {
      if (picked.length >= room) break;
      const list = bySubject.get(k);
      list.sort((a, b) => (usedQ[a.question_id] || 0) - (usedQ[b.question_id] || 0));
      const i = list.findIndex((c) => (usedQ[c.question_id] || 0) < MAX_PER_QUESTION);
      if (i < 0) continue;
      const c = list.splice(i, 1)[0];
      usedQ[c.question_id] = (usedQ[c.question_id] || 0) + 1;
      picked.push(c);
      progress = true;
    }
  }

  // Never the same question twice in a row.
  const ordered = [];
  const pool = shuffle(picked, rnd);
  while (pool.length) {
    const last = ordered[ordered.length - 1];
    let i = pool.findIndex((c) => !last || c.question_id !== last.question_id);
    if (i < 0) i = 0;
    ordered.push(pool.splice(i, 1)[0]);
  }

  // Number rounds go last, as the finale.
  const all = [...ordered, ...shuffle(finale, rnd).slice(0, finaleCount)];
  return all.map((c, i) => ({ id: 'r' + (i + 1), ord: i, state: 'pending', result: null, ...c }));
}
