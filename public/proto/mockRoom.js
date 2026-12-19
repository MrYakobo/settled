// Prototype only: stands in for the Durable Object and PartySocket.
//
// connect() returns an object with the same surface the app uses from PartySocket:
//   send(string), addEventListener('message', fn), removeEventListener, close()
// Real app: replace connect() with
//   new PartySocket({ host, party: 'event', room: eventId, query: { role, device_token } })
// and the Durable Object does what dispatch() does here.

import { handle, createEvent } from '../shared/server.js';
import { buildView } from '../shared/view.js';
import { randomId } from '../shared/ids.js';

export class MockRoom {
  constructor(saved) {
    this.state = saved || null;
    this.conns = new Set();
    this.subs = new Set();
    this.timer = setInterval(() => this.dispatch(null, { type: 'tick' }), 250);
  }

  /** Like PartySocket. */
  connect({ role, device_token }) {
    const listeners = new Set();
    const conn = {
      role,
      device_token: device_token || null,
      deliver: (m) => {
        const e = { data: JSON.stringify(m) };
        listeners.forEach((f) => f(e));
      },
    };
    this.conns.add(conn);
    setTimeout(() => conn.deliver({ type: 'state', view: buildView(this.state, conn) }), 0);
    return {
      send: (str) => setTimeout(() => this.dispatch(conn, JSON.parse(str)), 30 + Math.random() * 60),
      addEventListener: (t, f) => t === 'message' && listeners.add(f),
      removeEventListener: (t, f) => listeners.delete(f),
      close: () => this.conns.delete(conn),
    };
  }

  /** Like the "create event" endpoint in the Worker. */
  create({ title, expected_players, questions, quiz_only }) {
    this.state = createEvent({ id: randomId(), title, expected_players, questions, quiz_only, now: Date.now(), seed: Math.floor(Math.random() * 2 ** 31), rnd: Math.random });
    this.changed();
    return this.state.meta.id;
  }

  /** What the Durable Object's onMessage / alarm does. */
  dispatch(conn, msg, nowOverride) {
    if (!this.state) return;
    const ctx = { now: nowOverride ?? Date.now(), role: conn?.role || 'system', device_token: conn?.device_token || null, rnd: Math.random, dev: true };
    const res = handle(this.state, msg, ctx);
    if (res.error) {
      conn?.deliver?.({ type: 'error', message: res.error });
      return;
    }
    if (res.state === this.state) return; // nothing changed (e.g. a tick before time is up)
    this.state = res.state;
    this.changed();
  }

  /** Prototype helper for bots and the dev toolbar. */
  dispatchAs(device_token, msg, now) {
    this.dispatch({ role: 'player', device_token }, msg, now);
  }

  changed() {
    for (const c of this.conns) c.deliver({ type: 'state', view: buildView(this.state, c) });
    this.subs.forEach((f) => f(this.state));
  }

  subscribe(f) {
    this.subs.add(f);
    return () => this.subs.delete(f);
  }

  reset() {
    this.state = null;
    this.changed();
  }
}
