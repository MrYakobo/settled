// Production entry. Routes:
//   /               create an event
//   /e/{id}         a participant's phone
//   /e/{id}/screen  the TV
// The prototype (prototyp.html) uses proto/main.js instead, with a mock room and bots.

import { html, useState, createStorage, setImageStore, TONES, Shape } from './lib.js';
import { PhoneApp, Landing, Gone } from './phone.js';
import { ScreenApp, QR } from './screen.js';
import { RoomSocket } from './socket.js';
import { TEMPLATE_QUESTIONS } from '../shared/template.js';

const [, kind, id, sub] = location.pathname.split('/');
const wsBase = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;

const connect = ({ role, device_token }) =>
  new RoomSocket(`${wsBase}/ws/${id}?role=${role}` + (device_token ? `&device_token=${encodeURIComponent(device_token)}` : ''));

// Images are resized in the browser (which strips EXIF), then uploaded to R2 through the Worker.
setImageStore(async (blob) => {
  let r;
  try {
    r = await fetch(`/api/events/${id}/images`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
  } catch {
    throw new Error('Ingen kontakt med servern. Kolla nätet och prova igen.');
  }
  if (r.status === 413) throw new Error('Bilden är för stor.');
  if (r.status === 403) throw new Error('Formuläret är stängt, så det går inte att ladda upp bilder.');
  if (!r.ok) throw new Error(`Kunde inte ladda upp bilden (fel ${r.status}).`);
  return (await r.json()).url;
});

async function create(opts) {
  const r = await fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(opts) });
  if (!r.ok) throw new Error('Kunde inte skapa eventet');
  const { id: newId } = await r.json();
  location.href = `/e/${newId}`;
}

const toStart = () => (location.href = '/');

/**
 * On a phone this is just the app. On a computer the app sits in the middle like a phone,
 * the page takes the color of the current screen, and the sides get a poster and a QR code
 * to continue on the phone.
 */
function Page({ tone, children }) {
  const [bg, fg] = TONES[tone] || TONES.coral;
  const words = ['Svara.', 'Gissa.', 'Minns.'];
  return html`<div className="phonepage" style=${{ '--page-bg': bg, '--page-fg': fg }}>
    <aside className="pp-side pp-left" aria-hidden="true">
      <div className="pp-shapes">${['triangle', 'circle', 'star', 'diamond'].map((k, i) => html`<span key=${k} className=${'pps s' + i}><${Shape} kind=${k} size=${160} /></span>`)}</div>
      <p className="pp-brand">${new Date().getFullYear()} Settled</p>
      <h1 className="pp-poster">${words.map((w, i) => html`<span key=${i} style=${{ animationDelay: i * 0.08 + 's' }}>${w}</span>`)}</h1>
    </aside>
    ${children}
    <aside className="pp-side pp-right">
      <div className="pp-qr">
        <${QR} text=${location.href} />
        <p><b>Bättre på mobilen</b>Skanna för att fortsätta där.</p>
      </div>
    </aside>
  </div>`;
}

function App() {
  const [tone, setTone] = useState('coral');
  if (kind === 'e' && id && sub === 'screen') {
    return html`<div className="tvpage"><div className="tv full"><${ScreenApp} connect=${connect} link=${location.origin + '/e/' + id} onGone=${toStart} /></div></div>`;
  }
  if (kind === 'e' && id) {
    return html`<${Page} tone=${tone}><${PhoneApp} connect=${connect} storage=${storage} onGone=${toStart} onTone=${setTone} onPresent=${() => (location.href = `/e/${id}/screen`)} /><//>`;
  }
  return html`<${Page} tone="coral"><${Landing} template=${TEMPLATE_QUESTIONS} onCreate=${create} /><//>`;
}

const storage = createStorage('settled:' + (id || 'home') + ':');
document.title = kind === 'e' && sub === 'screen' ? 'Settled, tv' : 'Settled';
const root = window.ReactDOM.createRoot(document.getElementById('root'));

if (kind === 'e' && id) {
  fetch(`/api/events/${id}`)
    .then((r) => r.json())
    .then((s) => root.render(s.exists ? html`<${App} />` : html`<${Page} tone="ink"><${Gone} onGone=${toStart} /><//>`))
    .catch(() => root.render(html`<${App} />`));
} else root.render(html`<${App} />`);
