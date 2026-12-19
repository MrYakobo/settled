// Runs a whole event through the pure server, without UI. node test/simulate.mjs
import { handle, createEvent, TIMING } from '../public/shared/server.js';
import { buildView } from '../public/shared/view.js';
import { TEMPLATE_QUESTIONS } from '../public/shared/template.js';
import { BOTS, SAMPLE_ME, answersFor } from '../public/proto/bots.js';
import assert from 'node:assert/strict';

let now = Date.UTC(2026, 11, 20, 12);
let s = createEvent({ id: 'evt', title: '2026 Settled', expected_players: 7, questions: TEMPLATE_QUESTIONS, now, seed: 42, rnd: Math.random });
const send = (token, msg, role = 'player') => {
  const r = handle(s, msg, { now, role, device_token: token, rnd: Math.random, dev: true });
  if (r.error) return r.error;
  s = r.state;
  return null;
};

// Join
for (const b of BOTS) assert.equal(send('bot-' + b.key, { type: 'join', nickname: b.nickname, avatar: b.avatar }), null);
assert.equal(send('me', { type: 'join', nickname: 'erik' }), 'Smeknamnet är upptaget.');
assert.equal(send('me', { type: 'join', nickname: 'Jakob' }), null);

// Questions editable until first submit
assert.equal(send('me', { type: 'edit_questions', title: '2026 Settled' }), null);
BOTS.forEach((b, k) => { now += 3600e3; assert.equal(send('bot-' + b.key, { type: 'submit', answers: answersFor(b.answers, s.questions, k) }), null); });
assert.ok(s.meta.questions_locked);
assert.match(send('me', { type: 'edit_questions', title: 'x' }), /låsta/);

// Edit after submit counts
send('bot-sara', { type: 'submit', answers: [{ question_id: s.questions[2].id, value: 'Ny plot twist', show_in_story: 'anon' }] });
assert.equal(s.answers.find((a) => a.question_id === s.questions[2].id && a.player_id === s.players[1].id).edit_count, 1);

// Views never leak others' answers
const v0 = buildView(s, { role: 'player', device_token: 'me' });
assert.equal(JSON.stringify(v0).includes('Kaos, kaffe'), false, 'no leak before story');
assert.equal(JSON.stringify(v0).includes('bot-erik'), false, 'no device tokens');

send('me', { type: 'submit', answers: answersFor(SAMPLE_ME, s.questions, 9) });

// Close builds rounds
assert.equal(send('me', { type: 'control', action: 'close' }), null);
console.log('rounds:', s.rounds.length, s.rounds.map((r) => r.kind).join(','));
assert.ok(s.rounds.length >= 10);
for (let i = 1; i < s.rounds.length; i++) assert.notEqual(s.rounds[i].question_id + s.rounds[i].kind, s.rounds[i - 1].question_id + s.rounds[i - 1].kind);
const preview = buildView(s, { role: 'player', device_token: 'me' }).preview;
assert.equal(JSON.stringify(preview).includes('Kaos, kaffe'), false, 'preview has no answers');
send('me', { type: 'control', action: 'drop_round', round_id: s.rounds[0].id });

// Start
assert.equal(send('me', { type: 'control', action: 'start' }), null);
assert.equal(s.quiz.phase, 'intro');
assert.match(send('me', { type: 'screen', action: 'next' }), /skärmen/);

// Play through
const tick = (ms) => { now += ms; send(null, { type: 'tick' }, 'system'); };
tick(TIMING.intro);
let rounds = 0;
let leakChecked = false;
while (s.quiz.phase !== 'podium') {
  if (s.quiz.phase === 'question') {
    rounds++;
    const r = s.rounds[s.quiz.idx];
    if (!leakChecked && r.kind === 'who_wrote') {
      const sv = buildView(s, { role: 'screen' });
      assert.equal(sv.quiz.round.subject, undefined, 'subject hidden during question');
      leakChecked = true;
    }
    for (const p of s.players) {
      const token = p.device_token;
      const right = r.kind === 'who_chose' ? r.payload.choosers[0] : r.kind === 'highest' ? r.payload.top[0] : r.subject;
      const value = r.kind === 'closest' ? r.payload.value + 1 : Math.random() < 0.5 ? right : s.players.find((x) => x.id !== p.id).id;
      now += 500;
      send(token, { type: 'guess', round_id: r.id, value });
    }
    if (s.quiz.phase === 'question') tick(TIMING.question);
  } else if (s.quiz.phase === 'reveal') tick(TIMING.reveal);
  else if (s.quiz.phase === 'scores') tick(TIMING.scores);
}
console.log('played rounds:', rounds);
assert.equal(rounds, s.rounds.length);

const pv = buildView(s, { role: 'screen' });
console.log('podium:', pv.quiz.ranking.slice(0, 3).map((x) => s.players.find((p) => p.id === x.id).nickname + ' ' + x.score).join(', '));
console.log('awards:', pv.quiz.awards.map((a) => a.title + ' (' + a.desc + ')').join(' | '));

send(null, { type: 'screen', action: 'next' }, 'screen');
assert.equal(s.meta.state, 'done');
const story = buildView(s, { role: 'player', device_token: 'me' }).story;
console.log('story sections:', story.sections.length, 'words:', story.words);
assert.equal(JSON.stringify(story).includes('Att svara på jobbmejl i sängen'), false, 'private answers stay private');

// Delete
assert.match(send('me', { type: 'control', action: 'delete', confirm_title: 'fel' }), /stämmer inte/);
assert.equal(send('me', { type: 'control', action: 'delete', confirm_title: '2026 Settled' }), null);
assert.equal(buildView(s, { role: 'player' }).deleted, true);
console.log('all good');
