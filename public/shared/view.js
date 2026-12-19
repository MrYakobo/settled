// What each connection is allowed to see. The server broadcasts buildView(state, conn) after every change.
// Rule: nobody gets anyone else's answers before the reveal, and device tokens never leave the server.

import { DECLINE } from './template.js';
import { eligibleIds, correctIds, ranking } from './scoring.js';
import { computeAwards } from './awards.js';

const pub = (p) => (p ? { id: p.id, nickname: p.nickname, avatar: p.avatar } : null);
const answered = (v) => v != null && v !== DECLINE && v !== '';

export function buildView(s, conn) {
  if (!s) return { missing: true };
  if (s.meta.state === 'deleted') return { deleted: true };
  const me = conn.role === 'player' && conn.device_token ? s.players.find((p) => p.device_token === conn.device_token) : null;
  const { seed, ...meta } = s.meta;

  const v = {
    meta,
    questions: s.questions,
    roster: s.players.map((p) => ({ ...pub(p), joined_at: p.joined_at, submitted: !!p.submitted_at })),
    log: s.log.slice(-40).map((l) => ({ ...l, nickname: s.players.find((p) => p.id === l.player_id)?.nickname || 'Någon' })),
    me: null,
    preview: null,
    quiz: null,
    story: null,
    settings: s.quiz_settings || {},
  };
  if (me) v.me = { ...pub(me), submitted_at: me.submitted_at, answers: s.answers.filter((a) => a.player_id === me.id) };
  if (s.meta.state === 'closed') {
    v.preview = s.rounds.map((r) => ({ id: r.id, ord: r.ord, kind: r.kind, question: s.questions.find((q) => q.id === r.question_id)?.text || '' }));
  }
  if (s.quiz) v.quiz = quizView(s, me);
  if (s.meta.state === 'done') v.story = storyView(s);
  return v;
}

function quizView(s, me) {
  const q = s.quiz;
  const r = s.rounds[q.idx] || null;
  const out = {
    phase: q.phase, idx: q.idx, total: s.rounds.length,
    ends_at: q.ends_at, paused: q.paused, remaining: q.remaining, question_ms: q.question_ms,
    round: null, my_guess: null, is_subject: false, guessed: [], eligible: [], ranking: null, awards: null,
  };
  if (r && (q.phase === 'question' || q.phase === 'reveal')) {
    const revealed = q.phase === 'reveal';
    const question = s.questions.find((x) => x.id === r.question_id);
    const round = { id: r.id, kind: r.kind, question: question?.text || '', unit: r.payload.unit || question?.unit || '', scale: question?.scale, plus: question?.plus };
    if (r.kind === 'who_wrote') round.text = r.payload.text;
    if (r.kind === 'whose_image') round.image = r.payload.image;
    if (r.kind === 'closest') round.subject = r.subject;
    if (r.kind === 'who_chose') round.option = r.payload.option;
    const gs = s.guesses.filter((g) => g.round_id === r.id);
    out.eligible = eligibleIds(s, r);
    out.guessed = gs.map((g) => g.player_id);
    if (me) {
      const g = gs.find((x) => x.player_id === me.id);
      out.my_guess = g ? { value: g.value, points: revealed ? g.points : null } : null;
      out.is_subject = r.subject === me.id || (r.kind === 'who_chose' && r.payload.choosers.includes(me.id));
    }
    if (revealed) {
      round.subject = r.subject;
      round.correct = correctIds(r);
      round.value = r.payload.value;
      round.values = r.payload.values;
      round.guesses = gs.map((g) => ({ player_id: g.player_id, value: g.value, points: g.points }));
      round.bluff = r.result?.bluff || {};
    }
    out.round = round;
  }
  if (['reveal', 'scores', 'podium', 'story'].includes(q.phase)) out.ranking = ranking(s);
  if (q.phase === 'podium' || q.phase === 'story') out.awards = computeAwards(s);
  return out;
}

function storyView(s) {
  const sections = [];
  let words = 0;
  for (const q of s.questions) {
    if (q.usage === 'private') continue;
    const items = s.answers
      .filter((a) => a.question_id === q.id && answered(a.value) && a.show_in_story !== 'no')
      .map((a) => {
        if (q.type === 'text') words += String(a.value).split(/\s+/).filter(Boolean).length;
        return { value: a.value, who: a.show_in_story === 'named' ? pub(s.players.find((p) => p.id === a.player_id)) : null };
      });
    if (items.length) sections.push({ qid: q.id, question: q.text, section: q.section, type: q.type, unit: q.unit, items });
  }
  return {
    title: s.meta.title,
    delete_at: s.meta.delete_at,
    players: s.players.map(pub),
    submitted: s.players.filter((p) => p.submitted_at).length,
    words,
    sections,
    ranking: s.quiz ? ranking(s) : [],
    awards: computeAwards(s),
    rounds: s.rounds.length,
    guesses: s.guesses.length,
  };
}
