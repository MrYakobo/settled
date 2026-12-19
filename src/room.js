// One Durable Object per event. A thin shell around the pure game logic in public/shared:
// load state, call handle(), save, send each connection its own filtered view, set an alarm.

import { DurableObject } from 'cloudflare:workers';
import { handle, createEvent } from '../public/shared/server.js';
import { buildView } from '../public/shared/view.js';
import { TEMPLATE_QUESTIONS } from '../public/shared/template.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class EventRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.state = undefined; // loaded lazily; the object may wake from hibernation at any time
  }

  async load() {
    if (this.state === undefined) this.state = (await this.ctx.storage.get('state')) ?? null;
    return this.state;
  }

  async save(next) {
    this.state = next;
    await this.ctx.storage.put('state', next);
  }

  // ---------- HTTP from the Worker ----------

  async fetch(request) {
    const url = new URL(request.url);
    const s = await this.load();

    if (url.pathname === '/create' && request.method === 'POST') {
      if (s) return json({ error: 'exists' }, 409);
      const body = await request.json().catch(() => ({}));
      const questions = Array.isArray(body.questions) && body.questions.length ? body.questions.slice(0, 60) : TEMPLATE_QUESTIONS;
      const next = createEvent({
        id: body.id,
        title: body.title,
        expected_players: body.expected_players,
        quiz_only: body.quiz_only,
        questions,
        now: Date.now(),
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
        rnd: Math.random,
      });
      await this.save(next);
      await this.schedule();
      return json({ id: next.meta.id });
    }

    if (url.pathname === '/status') {
      return json({ exists: !!s && s.meta.state !== 'deleted', open: s?.meta.state === 'open' });
    }

    if (request.headers.get('Upgrade') === 'websocket') {
      if (!s || s.meta.state === 'deleted') return new Response('Not found', { status: 404 });
      const role = url.searchParams.get('role') === 'screen' ? 'screen' : 'player';
      const raw = (url.searchParams.get('device_token') || '').slice(0, 100);
      // Tokens are stored hashed, so a leaked state dump can't be used to impersonate anyone.
      const device_token = role === 'player' && raw ? await sha256(raw) : null;
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ role, device_token });
      server.send(JSON.stringify({ type: 'state', view: buildView(s, { role, device_token }) }));
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  // ---------- WebSocket (hibernation API) ----------

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > 20_000) return;
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string' || msg.type === 'dev' || msg.type === 'tick') return;
    const conn = ws.deserializeAttachment() || {};
    await this.apply(msg, conn, ws);
  }

  async webSocketClose(ws, code) {
    try {
      ws.close(code, 'bye');
    } catch {}
  }

  async apply(msg, conn, ws) {
    const s = await this.load();
    if (!s) return;
    const res = handle(s, msg, { now: Date.now(), role: conn.role || 'system', device_token: conn.device_token || null, rnd: Math.random, dev: false });
    if (res.error) {
      ws?.send(JSON.stringify({ type: 'error', message: res.error }));
      return;
    }
    if (res.state === s) return;
    if (res.deleted) {
      await this.destroy();
      this.broadcast({ deleted: true });
      return;
    }
    await this.save(res.state);
    this.broadcast();
    await this.schedule();
  }

  broadcast(fixed) {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        const conn = ws.deserializeAttachment() || {};
        ws.send(JSON.stringify({ type: 'state', view: fixed || buildView(this.state, conn) }));
      } catch {}
    }
  }

  // ---------- timers and deletion ----------

  async schedule() {
    const s = this.state;
    if (!s || s.meta.state === 'deleted') return this.ctx.storage.deleteAlarm();
    const times = [s.meta.delete_at];
    if (s.quiz && !s.quiz.paused && s.quiz.ends_at) times.push(s.quiz.ends_at);
    await this.ctx.storage.setAlarm(Math.min(...times));
  }

  async alarm() {
    const s = await this.load();
    if (!s || s.meta.state === 'deleted') return;
    if (Date.now() >= s.meta.delete_at) {
      await this.destroy();
      this.broadcast({ deleted: true });
      return;
    }
    await this.apply({ type: 'tick' }, { role: 'system' });
    await this.schedule();
  }

  /** Removes everything: state, alarms and every image in R2 for this event. */
  async destroy() {
    const id = this.state?.meta?.id;
    if (id) {
      let cursor;
      do {
        const list = await this.env.IMAGES.list({ prefix: `events/${id}/`, cursor });
        if (list.objects.length) await this.env.IMAGES.delete(list.objects.map((o) => o.key));
        cursor = list.truncated ? list.cursor : undefined;
      } while (cursor);
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.state = { meta: { id, state: 'deleted' }, questions: [], players: [], answers: [], rounds: [], guesses: [], log: [], quiz: null };
    await this.ctx.storage.put('state', this.state);
  }
}
