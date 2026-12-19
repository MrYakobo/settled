// Automatic awards from form metadata and quiz results.
// Rule: only what was submitted, plus join, submit and edit timestamps. No drafts, no keystrokes.

import { DECLINE } from './template.js';
import { totals } from './scoring.js';

const STOP = new Set('och att det som för med inte har jag min mitt mina från till eller utan efter över under alla allt bara blev blir mycket mest även också någon något några varit vara kommer skulle kunde måste andra igen sedan innan detta denna dessa själv hela'.split(' '));
const words = (t) => String(t).toLowerCase().match(/[a-zåäöéü]+/g) || [];
const norm = (t) => words(t).join(' ');

function hourIn(t, tz) {
  const h = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, hour: '2-digit', hour12: false }).format(new Date(t));
  return Number(h) % 24;
}
const clock = (t, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(t));

export function computeAwards(s, tz = 'Europe/Stockholm') {
  const out = [];
  const subs = s.players.filter((p) => p.submitted_at);
  if (subs.length < 2) return out;
  const textQ = new Set(s.questions.filter((q) => q.type === 'text').map((q) => q.id));
  const textAnswers = s.answers.filter((a) => textQ.has(a.question_id) && a.value !== DECLINE && a.value);
  const add = (key, title, desc, ids) => ids.length && out.push({ key, title, desc, player_ids: ids });
  const best = (list, val) => {
    const m = Math.max(...list.map(val));
    return { m, ids: list.filter((x) => val(x) === m).map((x) => x.id) };
  };

  // First in
  const first = subs.reduce((a, b) => (a.submitted_at <= b.submitted_at ? a : b));
  add('first', 'Först i mål', 'Skickade in före alla andra', [first.id]);

  // Procrastinator
  const p = best(subs, (x) => x.submitted_at - x.joined_at);
  if (p.m > 60 * 60 * 1000) {
    const d = Math.floor(p.m / 86400000), h = Math.round(p.m / 3600000);
    const span = d >= 2 ? `${d} dagar` : d === 1 ? 'en dag' : `${h} timmar`;
    add('procrastinator', 'Prokrastinatören', `Väntade ${span} mellan att gå med och skicka in`, p.ids.slice(0, 1));
  }

  // Night owl: submitted between 00 and 05
  const owls = subs.filter((x) => hourIn(x.submitted_at, s.meta.tz || tz) < 5);
  if (owls.length) {
    const o = owls.reduce((a, b) => (hourIn(a.submitted_at, tz) * 60 + new Date(a.submitted_at).getMinutes() >= hourIn(b.submitted_at, tz) * 60 + new Date(b.submitted_at).getMinutes() ? a : b));
    add('owl', 'Nattugglan', `Skickade in kl ${clock(o.submitted_at, tz)}`, [o.id]);
  }

  // Novelist
  const wc = Object.fromEntries(subs.map((x) => [x.id, 0]));
  for (const a of textAnswers) if (a.player_id in wc) wc[a.player_id] += words(a.value).length;
  const n = best(subs, (x) => wc[x.id]);
  if (n.m > 0) add('novelist', 'Romanförfattaren', `${n.m} ord totalt`, n.ids.slice(0, 1));

  // Minimalist
  const shortCount = Object.fromEntries(subs.map((x) => [x.id, 0]));
  for (const a of s.answers) {
    if (!(a.player_id in shortCount)) continue;
    if (a.value === DECLINE || (textQ.has(a.question_id) && words(a.value).length <= 2)) shortCount[a.player_id]++;
  }
  const mi = best(subs, (x) => shortCount[x.id]);
  if (mi.m >= 3) add('minimalist', 'Minimalisten', `${mi.m} svar på två ord eller färre`, mi.ids.slice(0, 1));

  // Second thoughts
  const edits = Object.fromEntries(subs.map((x) => [x.id, 0]));
  for (const a of s.answers) if (a.player_id in edits) edits[a.player_id] += a.edit_count || 0;
  const v = best(subs, (x) => edits[x.id]);
  if (v.m > 0) add('second_thoughts', 'Velpottan', `Ändrade inskickade svar ${v.m === 1 ? 'en gång' : v.m + ' gånger'}`, v.ids.slice(0, 1));

  // Soulmates: same answer to the same question
  const seen = new Map();
  for (const a of textAnswers) {
    const k = a.question_id + '|' + norm(a.value);
    if (norm(a.value).length < 3) continue;
    const prev = seen.get(k);
    if (prev && prev.player_id !== a.player_id) {
      add('soulmates', 'Själsfränderna', `Båda skrev "${String(a.value).slice(0, 60)}"`, [prev.player_id, a.player_id]);
      break;
    }
    seen.set(k, a);
  }

  // The group's word
  const freq = {};
  for (const a of textAnswers) for (const w of new Set(words(a.value))) if (w.length >= 4 && !STOP.has(w)) freq[w] = (freq[w] || 0) + 1;
  const top = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 2) out.push({ key: 'word', title: 'Gängets ord', desc: `"${top[0]}" dök upp ${top[1]} gånger`, player_ids: [] });

  // Quiz results
  if (s.rounds.some((r) => r.result)) {
    const t = totals(s);
    const all = s.players.map((x) => ({ id: x.id }));
    const b = best(all, (x) => t[x.id].fooled);
    if (b.m > 0) add('bluffer', 'Bäst bluffare', `Lurade ${b.m} gissningar`, b.ids.slice(0, 1));
    const k = best(all, (x) => t[x.id].correct);
    if (k.m > 0) add('knows_best', 'Kände gänget bäst', `${k.m} rätt`, k.ids.slice(0, 1));
  }
  return out;
}
