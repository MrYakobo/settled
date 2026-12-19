// Production entry. Routes:
//   /               create an event
//   /e/{id}         a participant's phone
//   /e/{id}/screen  the TV
// The prototype (prototyp.html) uses proto/main.js instead, with a mock room and bots.

import { html, createStorage, setImageStore } from './lib.js';
import { PhoneApp, Landing } from './phone.js';
import { ScreenApp } from './screen.js';
import { RoomSocket } from './socket.js';
import { TEMPLATE_QUESTIONS } from '../shared/template.js';

const [, kind, id, sub] = location.pathname.split('/');
const wsBase = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;

const connect = ({ role, device_token }) =>
  new RoomSocket(`${wsBase}/ws/${id}?role=${role}` + (device_token ? `&device_token=${encodeURIComponent(device_token)}` : ''));

// Images are resized in the browser (which strips EXIF), then uploaded to R2 through the Worker.
setImageStore(async (dataUrl) => {
  const blob = await (await fetch(dataUrl)).blob();
  const r = await fetch(`/api/events/${id}/images`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
  if (!r.ok) throw new Error('Kunde inte ladda upp bilden');
  return (await r.json()).url;
});

async function create(opts) {
  const r = await fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(opts) });
  if (!r.ok) throw new Error('Kunde inte skapa eventet');
  const { id: newId } = await r.json();
  location.href = `/e/${newId}`;
}

function App() {
  if (kind === 'e' && id && sub === 'screen') {
    return html`<div className="tvpage"><div className="tv full"><${ScreenApp} connect=${connect} link=${location.origin + '/e/' + id} /></div></div>`;
  }
  if (kind === 'e' && id) {
    return html`<div className="phonepage"><${PhoneApp} connect=${connect} storage=${storage} /></div>`;
  }
  return html`<div className="phonepage"><${Landing} template=${TEMPLATE_QUESTIONS} onCreate=${create} /></div>`;
}

const storage = createStorage('settled:' + (id || 'home') + ':');
document.title = kind === 'e' && sub === 'screen' ? 'Settled, tv' : 'Settled';
const root = window.ReactDOM.createRoot(document.getElementById('root'));

if (kind === 'e' && id) {
  fetch(`/api/events/${id}`)
    .then((r) => r.json())
    .then((s) => root.render(s.exists ? html`<${App} />` : html`<div className="phonepage"><div className="phone"><div className="center-col"><h2 className="big">Länken fungerar inte</h2><p>Eventet finns inte, eller så har det raderats.</p><a className="btn primary linkbtn" href="/">Skapa ett nytt</a></div></div></div>`))
    .catch(() => root.render(html`<${App} />`));
} else root.render(html`<${App} />`);
