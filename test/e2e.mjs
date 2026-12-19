// End-to-end against a running `wrangler dev`: node test/e2e.mjs [http://127.0.0.1:8787]
import assert from 'node:assert/strict';
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const WS = BASE.replace(/^http/, 'ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(id, role, token) {
    this.view = null; this.errors = [];
    this.ws = new WebSocket(`${WS}/ws/${id}?role=${role}${token ? '&device_token=' + token : ''}`);
    this.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'state') this.view = m.view; else this.errors.push(m.message); };
    this.ready = new Promise((r) => (this.ws.onopen = r));
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  async until(fn, ms = 8000) { const t = Date.now(); while (!(this.view && fn(this.view))) { if (Date.now() - t > ms) throw new Error('timeout ' + fn); await sleep(50); } return this.view; }
}

const res = await fetch(BASE + '/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'E2E', expected_players: 4 }) });
const { id } = await res.json();
console.log('event', id);
assert.equal((await (await fetch(`${BASE}/api/events/${id}`)).json()).exists, true);
assert.equal((await (await fetch(`${BASE}/api/events/nope-nope-nope-nope`)).json()).exists, false);

// Image upload (a tiny valid JPEG header is enough for R2)
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const up = await (await fetch(`${BASE}/api/events/${id}/images`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: jpg })).json();
assert.match(up.url, /^\/img\//);
const img = await fetch(BASE + up.url);
assert.equal(img.status, 200);
console.log('image ok', up.url);

const names = ['Ada', 'Bo', 'Cy', 'Di'];
const players = names.map((n, i) => new Client(id, 'player', 'tok-' + i + '-' + Math.random().toString(36).slice(2)));
const screen = new Client(id, 'screen');
await Promise.all([...players, screen].map((c) => c.ready));
players.forEach((p, i) => p.send({ type: 'join', nickname: names[i], avatar: i === 0 ? up.url : null }));
await screen.until((v) => v.roster.length === 4);
assert.ok(!JSON.stringify(screen.view).includes('tok-'), 'no raw tokens in views');
console.log('joined, avatar:', screen.view.roster[0].avatar);

const qs = players[0].view.questions;
const answer = (i) => qs.map((q, k) => ({
  question_id: q.id,
  value: q.type === 'number' ? (i * 3 + k) % 10 : q.type === 'choice' ? q.options[(i + k) % q.options.length] : q.type === 'image' ? (i === 0 ? up.url : 'data:image/png;base64,AAAA') : `${names[i]} svar ${k}`,
  show_in_story: 'named',
}));
players.forEach((p, i) => p.send({ type: 'submit', answers: answer(i) }));
await screen.until((v) => v.roster.every((p) => p.submitted));
// data URLs are refused in production
const mine = players[1].view.me.answers.find((a) => qs.find((q) => q.id === a.question_id).type === 'image');
assert.equal(mine, undefined, 'data URL image dropped');
console.log('all submitted');

screen.send({ type: 'control', action: 'close' });
await sleep(200);
assert.ok(screen.errors.length, 'screen cannot control');
players[2].send({ type: 'control', action: 'close' });
await players[0].until((v) => v.meta.state === 'closed' && v.preview?.length > 0);
console.log('closed, rounds', players[0].view.preview.length);

players[3].send({ type: 'control', action: 'start' });
await screen.until((v) => v.quiz?.phase === 'question', 10000);
console.log('quiz started');

// Everyone guesses each round; the server advances when all have guessed, and reveal/scores advance by alarm.
let rounds = 0;
for (;;) {
  const v = await screen.until((v) => ['question', 'podium'].includes(v.quiz.phase), 20000);
  if (v.quiz.phase === 'podium') break;
  const r = v.quiz.round;
  rounds++;
  for (const p of players) {
    const me = p.view.me.id;
    if (!v.quiz.eligible.includes(me)) continue;
    const value = r.kind === 'closest' ? (r.scale ? r.scale[2] : 3) : v.roster.find((x) => x.id !== me).id;
    p.send({ type: 'guess', round_id: r.id, value });
  }
  await screen.until((x) => x.quiz.idx !== v.quiz.idx || x.quiz.phase !== 'question', 20000);
  if (rounds === 1) {
    const rv = await screen.until((x) => x.quiz.phase === 'reveal');
    assert.ok(rv.quiz.round.correct, 'reveal has answer');
    screen.send({ type: 'screen', action: 'next' }); // skip the reveal wait once
  }
}
console.log('played', rounds, 'rounds; podium:', screen.view.quiz.ranking.slice(0, 3).map((x) => x.score).join(','));
assert.ok(screen.view.quiz.awards.length > 0);

screen.send({ type: 'screen', action: 'next' });
const done = await players[0].until((v) => v.meta.state === 'done' && v.story);
console.log('story sections', done.story.sections.length);

players[1].send({ type: 'control', action: 'delete', confirm_title: 'E2E' });
await players[0].until((v) => v.deleted === true);
assert.equal((await fetch(BASE + up.url)).status, 404, 'image gone');
assert.equal((await (await fetch(`${BASE}/api/events/${id}`)).json()).exists, false);
console.log('deleted, images gone');
[...players, screen].forEach((c) => c.ws.close());
console.log('E2E OK');
process.exit(0);
