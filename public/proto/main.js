// Prototype harness: one fake room, several fake phones and a TV, plus a dev toolbar.
// None of this file goes into the real app.

import { html, useState, useEffect, useCallback, createStorage } from '../app/lib.js';
import { PhoneApp, Landing } from '../app/phone.js';
import { ScreenApp } from '../app/screen.js';
import { MockRoom } from './mockRoom.js';
import { BOTS, SAMPLE_ME, seedBots, startBotLoop, answersFor } from './bots.js';
import { TEMPLATE_QUESTIONS } from '../shared/template.js';

const ROOM_KEY = 'settled:proto:room';
const storageFor = (id) => createStorage('settled:dev:' + id + ':');
const proto = storageFor('proto');

let saved = null;
try {
  saved = JSON.parse(localStorage.getItem(ROOM_KEY));
} catch {}
const room = new MockRoom(saved);
let saveTimer;
room.subscribe((s) => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      if (s) localStorage.setItem(ROOM_KEY, JSON.stringify(s));
      else localStorage.removeItem(ROOM_KEY);
    } catch {}
  }, 300);
});
startBotLoop(room);

const PHASE = { intro: 'intro', question: 'fråga', reveal: 'avslöjande', scores: 'ställning', podium: 'prispall', story: 'story' };

function Proto() {
  const [, force] = useState(0);
  useEffect(() => room.subscribe(() => force((x) => x + 1)), []);
  const [devices, setDevices] = useState(() => proto.get('devices') || [{ id: 'me', label: 'Din mobil' }]);
  const [sel, setSel] = useState(() => proto.get('sel') || 'me');
  const [pane, setPane] = useState('phone');
  const [gen, setGen] = useState(0);
  const [fast, setFast] = useState(() => !!proto.get('fast'));
  const [tools, setTools] = useState(() => !room.state);
  useEffect(() => proto.set('devices', devices), [devices]);
  useEffect(() => proto.set('sel', sel), [sel]);
  useEffect(() => proto.set('fast', fast), [fast]);
  const connect = useCallback((o) => room.connect(o), []);

  const s = room.state;
  const live = s && s.meta.state !== 'deleted';
  const hasBots = live && s.players.some((p) => p.device_token?.startsWith('bot-'));
  const phones = [...devices, ...(hasBots ? BOTS.map((b) => ({ id: 'bot-' + b.key, label: b.nickname + ' (bot)' })) : [])];
  const link = live ? 'https://settled.app/e/' + s.meta.id : '';

  const create = (opts) => {
    room.create(opts);
    if (fast) room.dispatch(null, { type: 'dev', settings: { question_ms: 8000 } });
  };
  const quickstart = () => {
    create({ title: new Date().getFullYear() + ' Settled', expected_players: 7, questions: TEMPLATE_QUESTIONS });
    seedBots(room, storageFor);
  };
  const tokenOf = (id) => storageFor(id).get('device_token');
  const fillMine = () => {
    const token = tokenOf(sel);
    if (!token) return;
    if (!s.players.some((p) => p.device_token === token)) {
      const n = s.players.length + 1;
      room.dispatchAs(token, { type: 'join', nickname: sel === 'me' ? 'Jakob' : 'Gäst ' + n });
    }
    room.dispatchAs(token, { type: 'submit', answers: answersFor(SAMPLE_ME, room.state.questions, 3) });
    storageFor(sel).del('draft');
    storageFor(sel).del('step');
    setGen((g) => g + 1);
  };
  const newPhone = () => {
    const id = 'phone-' + Date.now().toString(36);
    setDevices((d) => [...d, { id, label: 'Mobil ' + (d.length + 1) }]);
    setSel(id);
    setPane('phone');
  };
  const toggleFast = () => {
    const f = !fast;
    setFast(f);
    room.dispatch(null, { type: 'dev', settings: { question_ms: f ? 8000 : 20000 } });
  };
  const reset = () => {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('settled:')).forEach((k) => localStorage.removeItem(k));
    } catch {}
    room.reset();
    setDevices([{ id: 'me', label: 'Din mobil' }]);
    setSel('me');
    setGen((g) => g + 1);
  };

  let status = 'Inget event ännu';
  if (s?.meta.state === 'deleted') status = 'Raderat';
  else if (live) {
    status = { open: 'Formuläret öppet', closed: 'Formuläret stängt', live: 'Quiz: ' + (PHASE[s.quiz?.phase] || ''), done: 'Klart, storyn visas' }[s.meta.state];
    status += ` · ${s.players.filter((p) => p.submitted_at).length}/${s.players.length} inskickade`;
  }

  return html`<div className="proto">
    <header className=${'devbar' + (tools ? ' open' : '')}>
      <div className="dv-top">
        <b>Prototyp</b><span className="dv-status">${status}</span>
        <button className="dv-tools" aria-expanded=${tools} onClick=${() => setTools(!tools)}>${tools ? 'Dölj verktyg' : 'Verktyg'}</button>
        <div className="dv-switch" role="tablist">
          <button role="tab" aria-selected=${pane === 'phone'} onClick=${() => setPane('phone')}>Mobil</button>
          <button role="tab" aria-selected=${pane === 'tv'} onClick=${() => setPane('tv')}>Tv</button>
        </div>
      </div>
      <div className="dv-row">
        <label className="dv-sel"><span>Visar</span>
          <select id="device" value=${sel} onChange=${(e) => { setSel(e.target.value); setPane('phone'); }}>
            ${phones.map((p) => html`<option key=${p.id} value=${p.id}>${p.label}</option>`)}
          </select>
        </label>
        <button onClick=${newPhone}>Ny mobil</button>
        ${!live && html`<button className="hot" onClick=${quickstart}>Snabbstart med botar</button>`}
        ${live && !hasBots && s.meta.state === 'open' && html`<button onClick=${() => seedBots(room, storageFor)}>Lägg till botar</button>`}
        ${live && s.meta.state === 'open' && html`<button onClick=${fillMine}>Fyll i åt mig</button>`}
        ${live && s.meta.state === 'live' && html`<button onClick=${() => room.dispatch({ role: 'screen' }, { type: 'screen', action: 'next' })}>Nästa fas</button>`}
        <button onClick=${toggleFast} aria-pressed=${fast}>${fast ? 'Snabba rundor: på' : 'Snabba rundor: av'}</button>
        <button onClick=${reset}>Börja om</button>
      </div>
    </header>
    <main className=${'stage show-' + pane}>
      <section className="pane-phone">
        <div className="frame">
          ${s
            ? html`<${PhoneApp} key=${sel + ':' + gen} connect=${connect} storage=${storageFor(sel)} onGone=${reset} onPresent=${() => setPane('tv')} />`
            : sel === 'me'
              ? html`<${Landing} template=${TEMPLATE_QUESTIONS} onCreate=${create} />`
              : html`<div className="phone center pad"><p className="mute">Ingen länk ännu. Skapa eventet på Din mobil först.</p></div>`}
        </div>
      </section>
      <section className="pane-tv">
        <div className="tv">
          ${live
            ? html`<${ScreenApp} key=${'tv:' + gen} connect=${connect} link=${link} />`
            : html`<div className="scr center"><p className="s-lead">${s ? 'Eventet är raderat' : 'Här visas tv-skärmen när eventet finns.'}</p></div>`}
        </div>
        <p className="dv-note">Tv-skärmen. I den riktiga appen öppnas den på /e/{id}/screen. Länken i QR-koden är ett exempel.</p>
      </section>
    </main>
  </div>`;
}

window.ReactDOM.createRoot(document.getElementById('root')).render(html`<${Proto} />`);
