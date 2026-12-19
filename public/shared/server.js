// The whole server as one pure function: handle(state, message, ctx) -> { state, alarm } | { state, error }.
//
// Prototype: runs in the browser inside MockRoom.
// Real app: the event's Durable Object loads state from SQLite, calls handle(), saves the result,
// broadcasts buildView() to each connection and sets an alarm at `alarm`. Nothing in here changes.
//
// ctx = { now, role: 'player' | 'screen' | 'system', device_token, rnd, dev }

import { DECLINE } from './template.js';
import { buildRounds } from './generator.js';
import { scoreRound, isEligible, eligibleIds } from './scoring.js';
import { shortId } from './ids.js';

export const TIMING = { intro: 4000, question: 15000, reveal: 7000, scores: 6000 };
export const SCORES_EVERY = 5;
export const MIN_PLAYERS = 3;
const DAY = 86400000;

const TYPES = ['text', 'number', 'choice', 'image'];
const USAGES = ['quiz', 'story', 'private'];

export function normalizeQuestion(q, i, rnd) {
  return {
    id: q.id || shortId('q', rnd),
    ord: i,
    section: String(q.section || '').slice(0, 60),
    text: String(q.text || '').slice(0, 200),
    type: TYPES.includes(q.type) ? q.type : 'text',
    usage: USAGES.includes(q.usage) ? q.usage : 'quiz',
    options: Array.isArray(q.options) ? q.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 8) : [],
    unit: String(q.unit || '').slice(0, 20),
    ...numberRange(q),
    plus: !!q.plus,
  };
}

/** Buttons from min to max. Wide ranges get round steps so there are never more than about 12 buttons. */
export function scaleFrom(min, max) {
  if (!(max > min)) max = min + 10;
  const range = max - min;
  const step = range <= 15 ? 1 : [2, 5, 10, 20, 25, 50, 100, 250, 500, 1000, 5000].find((x) => range / x <= 12) || Math.ceil(range / 12);
  const out = [];
  for (let v = min; v < max; v += step) out.push(v);
  out.push(max);
  return out;
}
function numberRange(q) {
  if (Number.isFinite(Number(q.min)) && Number.isFinite(Number(q.max)) && q.min !== '' && q.max !== '') {
    const min = Math.round(Number(q.min)), max = Math.round(Number(q.max));
    return { min, max, scale: scaleFrom(min, max) };
  }
  const scale = normalizeScale(q.scale);
  return { min: scale[0], max: scale[scale.length - 1], scale };
}

export const DEFAULT_SCALE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
function normalizeScale(scale) {
  const a = [...new Set((Array.isArray(scale) ? scale : []).map(Number).filter(Number.isFinite))].sort((x, y) => x - y).slice(0, 31);
  return a.length >= 2 ? a : DEFAULT_SCALE;
}
const snap = (scale, n) => scale.reduce((best, v) => (Math.abs(v - n) < Math.abs(best - n) ? v : best), scale[0]);

const quizOnly = (q, on) => (on && q.usage === 'story' ? { ...q, usage: 'quiz' } : q);

/** Called by the "create event" endpoint. */
export function createEvent({ id, title, expected_players, questions, quiz_only, now, seed, rnd }) {
  const qo = !!quiz_only;
  return {
    meta: {
      id,
      title: String(title || 'Settled').slice(0, 60),
      state: 'open', // open | closed | live | done | deleted
      expected_players: Number(expected_players) || null,
      questions_locked: false,
      quiz_only: qo, // no group Wrapped afterwards: every question is a quiz question and the podium is the end
      created_at: now,
      delete_at: now + 30 * DAY,
      seed,
    },
    questions: questions.map((q, i) => quizOnly(normalizeQuestion(q, i, rnd), qo)),
    players: [],
    answers: [],
    rounds: [],
    guesses: [],
    log: [],
    quiz: null,
  };
}

/** Images are R2 paths ("/img/<event>/<file>") in production. The prototype may also send data URLs. */
export function cleanImage(v, dev) {
  if (typeof v !== 'string') return null;
  if (/^\/img\/[\w-]+\/[\w.-]+$/.test(v) && v.length < 200) return v;
  if (dev && v.startsWith('data:image/') && v.length < 4_000_000) return v;
  return null;
}

function cleanValue(q, v, dev) {
  if (v === DECLINE) return DECLINE;
  if (v == null) return null;
  switch (q.type) {
    case 'text': {
      const t = String(v).trim().slice(0, 500);
      return t || null;
    }
    case 'number': {
      if (v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? snap(q.scale || DEFAULT_SCALE, n) : null;
    }
    case 'choice':
      return q.options.includes(v) ? v : null;
    case 'image':
      return cleanImage(v, dev);
  }
  return null;
}

function advance(s, now) {
  const q = s.quiz;
  const n = s.rounds.length;
  const go = (phase, dur) => {
    q.phase = phase;
    q.phase_started_at = now;
    q.ends_at = dur ? now + dur : null;
    q.paused = false;
    q.remaining = null;
    q.paused_at = null;
  };
  switch (q.phase) {
    case 'intro':
      q.idx = 0;
      go('question', q.question_ms);
      break;
    case 'question':
      scoreRound(s, s.rounds[q.idx]);
      s.rounds[q.idx].state = 'revealed';
      go('reveal', TIMING.reveal);
      break;
    case 'reveal':
      if (q.idx + 1 >= n) go('podium', null);
      else if ((q.idx + 1) % SCORES_EVERY === 0) go('scores', TIMING.scores);
      else {
        q.idx++;
        go('question', q.question_ms);
      }
      break;
    case 'scores':
      q.idx++;
      go('question', q.question_ms);
      break;
    case 'podium':
      if (s.meta.quiz_only) return; // the podium is the last screen
      s.meta.state = 'done';
      go('story', null);
      break;
  }
  if (q.phase === 'question') s.rounds[q.idx].state = 'open';
}

function wipe(s) {
  return { meta: { id: s.meta.id, state: 'deleted' }, questions: [], players: [], answers: [], rounds: [], guesses: [], log: [], quiz: null };
}

export function handle(state, msg, ctx) {
  const fail = (error) => ({ state, error });
  if (!state || state.meta.state === 'deleted') return fail('Eventet är raderat.');

  const s = structuredClone(state);
  const now = ctx.now;
  const me = ctx.device_token ? s.players.find((p) => p.device_token === ctx.device_token) : null;
  const log = (action) => s.log.push({ at: now, player_id: me?.id || null, action });
  const done = () => ({ state: s, alarm: s.quiz && !s.quiz.paused ? s.quiz.ends_at : null });

  switch (msg.type) {
    case 'tick': {
      const q = s.quiz;
      if (!q || q.paused || !q.ends_at || now < q.ends_at) return { state, alarm: q && !q.paused ? q.ends_at : null };
      advance(s, now);
      return done();
    }

    case 'edit_questions': {
      if (!me) return fail('Gå med först.');
      if (s.meta.state !== 'open') return fail('Formuläret är stängt.');
      if (s.meta.questions_locked) return fail('Frågorna är låsta eftersom någon redan har skickat in.');
      if (msg.title != null) s.meta.title = String(msg.title).slice(0, 60) || s.meta.title;
      if (msg.expected_players !== undefined) s.meta.expected_players = Number(msg.expected_players) || null;
      if (Array.isArray(msg.questions)) s.questions = msg.questions.map((q, i) => quizOnly(normalizeQuestion(q, i, ctx.rnd), s.meta.quiz_only));
      log('edit_questions');
      return done();
    }

    case 'rename': {
      if (!me) return fail('Gå med först.');
      if (s.meta.state !== 'open' && s.meta.state !== 'closed') return fail('Quizet har redan börjat.');
      const title = String(msg.title || '').trim().slice(0, 60);
      if (!title) return fail('Namnet kan inte vara tomt.');
      s.meta.title = title;
      log('rename');
      return done();
    }

    case 'join': {
      const nick = String(msg.nickname || '').trim().slice(0, 24);
      if (!nick) return fail('Skriv ett smeknamn.');
      if (!ctx.device_token) return fail('Saknar enhets-id.');
      if (s.players.some((p) => p !== me && p.nickname.toLowerCase() === nick.toLowerCase())) return fail('Smeknamnet är upptaget.');
      if (me) {
        me.nickname = nick;
        if ('avatar' in msg) me.avatar = cleanImage(msg.avatar, ctx.dev);
        return done();
      }
      if (s.meta.state !== 'open') return fail('Formuläret är stängt. Be någon som redan är med att öppna det igen.');
      s.players.push({ id: shortId('p', ctx.rnd), nickname: nick, avatar: cleanImage(msg.avatar, ctx.dev), device_token: ctx.device_token, joined_at: now, submitted_at: null });
      s.log.push({ at: now, player_id: s.players[s.players.length - 1].id, action: 'join' });
      return done();
    }

    case 'submit': {
      if (!me) return fail('Gå med först.');
      if (s.meta.state !== 'open') return fail('Formuläret är stängt.');
      for (const a of msg.answers || []) {
        const q = s.questions.find((x) => x.id === a.question_id);
        if (!q) continue;
        const value = cleanValue(q, a.value, ctx.dev);
        const i = s.answers.findIndex((x) => x.player_id === me.id && x.question_id === q.id);
        if (value == null) {
          if (i >= 0) s.answers.splice(i, 1);
          continue;
        }
        const show = ['named', 'anon', 'no'].includes(a.show_in_story) ? a.show_in_story : 'named';
        if (i >= 0) {
          const ex = s.answers[i];
          if (me.submitted_at && JSON.stringify(ex.value) !== JSON.stringify(value)) {
            ex.edit_count++;
            ex.edited_at = now;
          }
          ex.value = value;
          ex.show_in_story = show;
        } else {
          s.answers.push({ player_id: me.id, question_id: q.id, value, show_in_story: show, edit_count: me.submitted_at ? 1 : 0, edited_at: me.submitted_at ? now : null });
        }
      }
      if (!me.submitted_at) {
        me.submitted_at = now;
        log('submit');
      } else log('edit_answers');
      s.meta.questions_locked = true;
      return done();
    }

    case 'control': {
      if (!me) return fail('Gå med först.');
      switch (msg.action) {
        case 'close':
          if (s.meta.state !== 'open') return fail('Formuläret är redan stängt.');
          s.meta.state = 'closed';
          s.rounds = buildRounds(s);
          log('close');
          return done();
        case 'reopen':
          if (s.meta.state !== 'closed') return fail('Det går bara att öppna ett stängt formulär.');
          s.meta.state = 'open';
          s.rounds = [];
          log('reopen');
          return done();
        case 'drop_round':
          if (s.meta.state !== 'closed') return fail('Rundor kan bara tas bort innan quizet startar.');
          s.rounds = s.rounds.filter((r) => r.id !== msg.round_id).map((r, i) => ({ ...r, ord: i }));
          log('drop_round');
          return done();
        case 'start': {
          if (s.meta.state !== 'closed') return fail('Stäng formuläret först.');
          if (s.players.filter((p) => p.submitted_at).length < MIN_PLAYERS) return fail(`Det behövs minst ${MIN_PLAYERS} som har skickat in.`);
          if (!s.rounds.length) return fail('Det finns inga rundor att spela.');
          s.meta.state = 'live';
          s.quiz = { phase: 'intro', idx: -1, phase_started_at: now, ends_at: now + TIMING.intro, paused: false, remaining: null, paused_at: null, question_ms: s.quiz_settings?.question_ms || TIMING.question, speed_bonus: s.quiz_settings?.speed_bonus ?? true };
          log('start');
          return done();
        }
        case 'delete':
          if (String(msg.confirm_title || '').trim().toLowerCase() !== s.meta.title.trim().toLowerCase()) return fail('Titeln stämmer inte.');
          return { state: wipe(s), alarm: null, deleted: true };
        default:
          return fail('Okänt kommando.');
      }
    }

    case 'screen': {
      if (ctx.role !== 'screen') return fail('Bara skärmen kan styra quizet.');
      const q = s.quiz;
      if (!q) return fail('Quizet har inte börjat.');
      if (msg.action === 'pause' && !q.paused && q.ends_at) {
        q.paused = true;
        q.remaining = Math.max(0, q.ends_at - now);
        q.paused_at = now;
      } else if (msg.action === 'resume' && q.paused) {
        q.paused = false;
        q.ends_at = now + (q.remaining || 0);
        q.phase_started_at += now - (q.paused_at || now);
        q.remaining = null;
        q.paused_at = null;
      } else if (msg.action === 'next') {
        if (q.phase === 'story') return fail('Quizet är slut.');
        advance(s, now);
      }
      return done();
    }

    case 'guess': {
      if (!me) return fail('Gå med först.');
      const q = s.quiz;
      if (!q || q.phase !== 'question' || q.paused) return fail('Ingen fråga är öppen just nu.');
      const r = s.rounds[q.idx];
      if (r.id !== msg.round_id) return fail('Frågan har redan gått vidare.');
      if (!isEligible(s, r, me.id)) return fail('Du kan inte gissa på den här.');
      if (s.guesses.some((g) => g.round_id === r.id && g.player_id === me.id)) return fail('Du har redan gissat.');
      let value = msg.value;
      if (r.kind === 'closest') {
        value = Number(value);
        if (!Number.isFinite(value)) return fail('Skriv en siffra.');
      } else if (!s.players.some((p) => p.id === value)) return fail('Välj en person.');
      s.guesses.push({ round_id: r.id, player_id: me.id, value, answered_ms: now - q.phase_started_at, points: 0 });
      const left = eligibleIds(s, r).filter((id) => !s.guesses.some((g) => g.round_id === r.id && g.player_id === id));
      if (!left.length) advance(s, now);
      return done();
    }

    case 'dev': {
      // Prototype only: lets the dev toolbar change quiz speed.
      if (!ctx.dev) return fail('Inte tillåtet.');
      s.quiz_settings = { ...(s.quiz_settings || {}), ...msg.settings };
      if (s.quiz && msg.settings.question_ms) s.quiz.question_ms = msg.settings.question_ms;
      return done();
    }
  }
  return fail('Okänt meddelande.');
}
