// Routes:
//   POST /api/events                 create an event, returns { id }
//   GET  /api/events/:id             { exists, open }
//   POST /api/events/:id/images      upload a JPEG (profile picture or image answer), returns { url }
//   GET  /ws/:id?role=&device_token= WebSocket to the event's Durable Object
//   GET  /img/:id/:file              an image from R2 (only for events that still exist)
//   everything else                  static files in public/ (index.html for unknown paths)

import { randomId } from '../public/shared/ids.js';
export { EventRoom } from './room.js';

const MAX_IMAGE = 1_500_000;
const ID = /^[\w-]{16,40}$/;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

// Data stays in the EU. (Local wrangler dev has no jurisdictions, so it falls back there.)
function room(env, id) {
  let ns = env.EVENTS;
  try {
    ns = env.EVENTS.jurisdiction('eu');
  } catch {}
  return ns.get(ns.idFromName(id));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);

    if (parts[0] === 'api' && parts[1] === 'events') {
      // Create
      if (parts.length === 2 && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: 'bad json' }, 400);
        const id = randomId();
        const res = await room(env, id).fetch('https://room/create', { method: 'POST', body: JSON.stringify({ ...body, id }) });
        return new Response(res.body, res);
      }
      // Does it exist? (so a dead link can say so instead of trying to connect forever)
      if (parts.length === 3 && request.method === 'GET') {
        if (!ID.test(parts[2])) return json({ exists: false });
        const res = await room(env, parts[2]).fetch('https://room/status');
        return new Response(res.body, res);
      }
      // Upload image
      if (parts.length === 4 && parts[3] === 'images' && request.method === 'POST') {
        const id = parts[2];
        if (!ID.test(id)) return json({ error: 'not found' }, 404);
        if (request.headers.get('content-type') !== 'image/jpeg') return json({ error: 'jpeg only' }, 415);
        const len = Number(request.headers.get('content-length') || 0);
        if (len > MAX_IMAGE) return json({ error: 'too large' }, 413);
        const status = await (await room(env, id).fetch('https://room/status')).json();
        if (!status.open) return json({ error: 'closed' }, 403);
        const buf = await request.arrayBuffer();
        if (buf.byteLength > MAX_IMAGE) return json({ error: 'too large' }, 413);
        const file = randomId(12) + '.jpg';
        await env.IMAGES.put(`events/${id}/${file}`, buf, { httpMetadata: { contentType: 'image/jpeg' } });
        return json({ url: `/img/${id}/${file}` });
      }
      return json({ error: 'not found' }, 404);
    }

    if (parts[0] === 'ws' && parts.length === 2) {
      if (!ID.test(parts[1])) return new Response('Not found', { status: 404 });
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
      return room(env, parts[1]).fetch(request);
    }

    if (parts[0] === 'img' && parts.length === 3) {
      const [, id, file] = parts;
      if (!ID.test(id) || !/^[\w-]+\.jpg$/.test(file)) return new Response('Not found', { status: 404 });
      const status = await (await room(env, id).fetch('https://room/status')).json();
      if (!status.exists) return new Response('Not found', { status: 404 });
      const obj = await env.IMAGES.get(`events/${id}/${file}`);
      if (!obj) return new Response('Not found', { status: 404 });
      return new Response(obj.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
    }

    return env.ASSETS.fetch(request);
  },
};
