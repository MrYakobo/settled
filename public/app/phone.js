// Everything a participant sees on their phone.

import { html, useState, useEffect, useMemo, useRoom, newToken, pickImage, Avatar, Modal, Icon, useNow, timeLeft, fmtWhen, ACTION_TEXT, KIND, byId, colorFor, inkOn, toneStyle, TONE_CYCLE, Deco, Shape, SHAPE_KEYS, Confetti, useCountUp } from './lib.js';
import { buzz } from './sound.js';
import { DECLINE } from '../shared/template.js';
import { scaleFrom, TIMING, SCORES_EVERY } from '../shared/server.js';
import { Story } from './story.js';

const ordinal = (n) => n + ((n % 10 === 1 || n % 10 === 2) && n % 100 !== 11 && n % 100 !== 12 ? ':a' : ':e');

// ===================================================================== app shell

export function PhoneApp({ connect, storage, onGone, onTone, onPresent }) {
  const [token, setToken] = useState(() => {
    let t = storage.get('device_token');
    if (!t) {
      t = newToken();
      storage.set('device_token', t);
    }
    return t;
  });
  const socket = useMemo(() => connect({ role: 'player', device_token: token }), [token, connect]);
  useEffect(() => () => socket.close(), [socket]);
  const { view, send, error } = useRoom(socket);
  const [mode, setMode] = useState(null); // null | 'form' | 'sent' | 'questions'
  const [menu, setMenu] = useState(null); // null | 'menu' | 'logout' | 'delete'
  const [progress, setProgress] = useState(null); // { pct, label } while filling in the form
  const [introSeen, setIntroSeen] = useState(() => !!storage.get('intro_seen'));

  const logout = () => {
    storage.clear();
    const t = newToken();
    storage.set('device_token', t);
    setToken(t);
    setIntroSeen(false);
    setMenu(null);
    setMode(null);
  };

  if (!view) return html`<div className="phone center"><p className="mute">Ansluter...</p></div>`;
  if (view.deleted) return html`<${Gone} onGone=${onGone} />`;
  if (view.missing) return html`<div className="phone center pad"><h2>Länken fungerar inte</h2><p className="mute">Eventet finns inte, eller så har det raderats.</p></div>`;

  const st = view.meta.state;
  const me = view.me;
  let body;
  let tone = 'coral';
  let seed = 0;
  if (!me) body = html`<${Join} view=${view} send=${send} onPresent=${onPresent} />`;
  else if (mode === 'questions' && st === 'open' && !view.meta.questions_locked) {
    body = html`<${QuestionsPage} view=${view} send=${send} onDone=${() => setMode(null)} />`;
    tone = 'sun';
  } else if (st === 'open' && !me.submitted_at && mode !== 'sent' && !introSeen) {
    body = html`<${Intro} total=${view.questions.length} quizOnly=${view.meta.quiz_only} onDone=${() => { storage.set('intro_seen', true); setIntroSeen(true); }} />`;
    tone = 'blue';
    seed = 5;
  } else if (st === 'open' && (mode === 'form' || (!me.submitted_at && mode !== 'sent'))) {
    body = html`<${Form} view=${view} send=${send} storage=${storage} onProgress=${setProgress} onDone=${() => setMode('sent')} onCancel=${me.submitted_at ? () => setMode(null) : null} />`;
    tone = progress?.tone || 'coral';
    seed = progress?.seed || 0;
  } else if (st === 'open' || st === 'closed') {
    body = html`<${Status} view=${view} send=${send} onPresent=${onPresent} onEdit=${() => setMode('form')} onQuestions=${() => setMode('questions')} />`;
    tone = st === 'open' ? 'lime' : 'sun';
    seed = 3;
  } else if (st === 'live') {
    body = html`<${PlayerQuiz} view=${view} send=${send} />`;
    tone = 'ink';
    seed = (view.quiz?.idx || 0) + 1;
  } else body = html`<${Story} story=${view.story} me=${view.me} />`;

  return html`<div className="phone" style=${toneStyle(tone)}>
    <${ToneReporter} tone=${st === 'done' ? 'ink' : tone} onTone=${onTone} />
    ${st !== 'done' && html`<${Deco} seed=${seed} />`}
    ${st !== 'done' && html`<header className="bar">
      <div className="barrow">
        <b>${view.meta.title}</b>
        ${progress && html`<span className="barcount">${progress.label}</span>`}
        ${me && html`<button className="iconbtn" onClick=${() => setMenu('menu')} aria-label="Meny"><${Avatar} p=${me} size=${34} /></button>`}
      </div>
      ${progress && html`<div className="barprog" role="progressbar" aria-valuenow=${Math.round(progress.pct * 100)} aria-valuemin="0" aria-valuemax="100"><i style=${{ width: progress.pct * 100 + '%' }}></i></div>`}
    </header>`}
    ${body}
    ${error && html`<div className="toast" role="alert">${error}</div>`}
    ${menu === 'menu' && html`<${Modal} title=${me.nickname} onClose=${() => setMenu(null)}>
      <div className="stack">
        <button className="btn ghost" onClick=${() => setMenu('logout')}>Logga ut från den här mobilen</button>
        <button className="btn danger ghost" onClick=${() => setMenu('delete')}>Radera eventet</button>
        <button className="btn" onClick=${() => setMenu(null)}>Stäng</button>
      </div>
    <//>`}
    ${menu === 'logout' && html`<${Modal} title="Logga ut?" onClose=${() => setMenu(null)}>
      <p>Mobilen glömmer ditt smeknamn och din bild. Du kan inte komma tillbaka som ${me.nickname} efteråt, men dina svar finns kvar i eventet.</p>
      <div className="row"><button className="btn ghost" onClick=${() => setMenu(null)}>Avbryt</button><button className="btn" onClick=${logout}>Logga ut</button></div>
    <//>`}
    ${menu === 'delete' && html`<${DeleteDialog} title=${view.meta.title} send=${send} onClose=${() => setMenu(null)} />`}
  </div>`;
}

function ToneReporter({ tone, onTone }) {
  useEffect(() => onTone?.(tone), [tone]);
  return null;
}

function DeleteDialog({ title, send, onClose }) {
  const [t, setT] = useState('');
  return html`<${Modal} title="Radera eventet" onClose=${onClose}>
    <p>Alla svar, bilder och poäng tas bort för alla. Det går inte att ångra.</p>
    <label className="field"><span>Skriv <b>${title}</b> för att bekräfta</span>
      <input id="delete-title" value=${t} onChange=${(e) => setT(e.target.value)} autoComplete="off" />
    </label>
    <div className="row"><button className="btn ghost" onClick=${onClose}>Avbryt</button>
      <button className="btn danger" disabled=${t.trim().toLowerCase() !== title.trim().toLowerCase()} onClick=${() => send({ type: 'control', action: 'delete', confirm_title: t.trim() })}>Radera</button></div>
  <//>`;
}

// ===================================================================== create (landing page "/")

export function Landing({ onCreate, template }) {
  const [step, setStep] = useState('hero');
  const [busy, setBusy] = useState(false);
  if (step === 'hero') {
    return html`<div className="phone" style=${toneStyle('coral')}>
      <${Deco} seed=${1} />
      <div className="hero">
        <p className="hero-kick">${new Date().getFullYear()} Settled</p>
        <h1 className="hero-title"><span className="hw">Ert år.</span><span className="hw">Som ett <em>quiz.</em></span></h1>
        <p className="hero-sub">Alla svarar på frågor om sitt år. På festen blir svaren ett quiz på allas mobiler, och efteråt får ni gängets egen Wrapped.</p>
        <${HeroDemo} />
        <button className="btn primary hero-cta" onClick=${() => setStep('setup')}>Skapa en länk</button>
        <p className="hero-fine">Gratis. Inga konton. Allt raderas efter 30 dagar.</p>
      </div>
      <div className="hero-ticker" aria-hidden="true"><div className="track">${[...HERO_SAMPLES, ...HERO_SAMPLES].map(([q, a], i) => html`<span key=${i}><i>${q}</i>${a}</span>`)}</div></div>
    </div>`;
  }
  return html`<div className="phone" style=${toneStyle('sun')}>
    <${Deco} seed=${4} />
    <div className="pad"><button className="link" onClick=${() => setStep('hero')}>${Icon.back()} Tillbaka</button></div>
    <${QuestionEditor}
      initial=${{ title: new Date().getFullYear() + ' Settled', questions: template }}
      titleLabel="Vad ska det heta?"
      modePicker=${true}
      saveLabel=${busy ? 'Skapar...' : 'Skapa länken'}
      onSave=${async (v) => {
        if (busy) return;
        setBusy(true);
        try {
          await onCreate(v);
        } finally {
          setBusy(false);
        }
      }}
    />
  </div>`;
}

const HERO_SAMPLES = [
  ['Årets sämsta köp', 'En smartklocka som bara visar fel tid'],
  ['Din största red flag', 'Svarar på sms tre dagar senare'],
  ['Ditt år på tre ord', 'Kaos, kaffe, karriär'],
  ['Ge oss en hot take', 'Fredagsmys är överskattat'],
  ['Årets mest pinsamma', 'Vinkade tillbaka till fel person'],
  ['Om ditt år var en film', 'Kärlek på X2000'],
];

const DEMO_STEPS = [['Alla svarar', 'triangle', '#c6f432'], ['Quiz på festen', 'diamond', '#ff9ad5'], ['Gängets Wrapped', 'star', '#ffd23f']];
const DEMO_PEOPLE = [['E', '#ffd23f'], ['S', '#2b4bff'], ['M', '#00c2a8'], ['L', '#ff9ad5']];

/** A tiny looping preview of the three steps, so you know what you are signing up for. */
function HeroDemo() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % 3), 3600);
    return () => clearInterval(t);
  }, []);
  return html`<div className="demo-wrap">
    <ol className="hero-steps">${DEMO_STEPS.map(([t, sh, c], k) => html`<li key=${t} className=${k === i ? 'on' : ''}>
      <button onClick=${() => setI(k)}><span style=${{ background: c }}><${Shape} kind=${sh} size=${18} fill="#14121a" /></span>${t}</button>
    </li>`)}</ol>
    <div className="demo" key=${i} aria-hidden="true">
      ${i === 0 && html`<div className="dm dm-q">
        <small>Fråga 2 av 15</small>
        <b>Årets sämsta köp?</b>
        <div className="dm-input"><span className="typed">En soffa jag inte mätte</span><i className="caret"></i></div>
      </div>`}
      ${i === 1 && html`<div className="dm dm-quiz">
        <small>Vem skrev det här?</small>
        <b>"En soffa jag inte mätte"</b>
        <div className="dm-timer"><i></i></div>
        <div className="dm-tiles">${DEMO_PEOPLE.map(([n, c], k) => html`<span key=${n} className=${k === 1 ? 'pick' : ''} style=${{ background: c, color: c === '#2b4bff' ? '#fff' : '#14121a' }}>${n}</span>`)}</div>
        <span className="dm-points">+100</span>
      </div>`}
      ${i === 2 && html`<div className="dm dm-wrap">
        <small>Gängets Wrapped</small>
        <b>Flest dejter i år</b>
        ${[['S', 92, '#2b4bff'], ['T', 78, '#ff5a3c'], ['L', 55, '#ff9ad5']].map(([n, w, c], k) => html`<div key=${n} className="dm-bar"><span style=${{ background: c, color: c === '#2b4bff' ? '#fff' : '#14121a' }}>${n}</span><i style=${{ '--w': w + '%', animationDelay: 0.2 + k * 0.15 + 's' }}></i></div>`)}
      </div>`}
    </div>
  </div>`;
}

/** Shown when an event is gone. Counts down, then goes back to the start page. */
export function Gone({ onGone, seconds = 8, tv = false }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (!onGone) return;
    const t = setInterval(() => setLeft((x) => x - 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (onGone && left <= 0) onGone();
  }, [left]);
  return html`<div className=${tv ? 'scr center' : 'phone'} style=${tv ? null : toneStyle('ink')}>
    ${!tv && html`<${Deco} seed=${2} />`}
    <div className="center-col gone">
      <h2 className=${tv ? 's-title' : 'big'}>Eventet är raderat</h2>
      <p>All data är borttagen, även bilderna.</p>
      ${onGone && html`
        <div className="gone-bar"><i style=${{ width: (Math.max(0, left) / seconds) * 100 + '%' }}></i></div>
        <p className="small">Tillbaka till start om ${Math.max(0, left)} s</p>
        <button className="btn primary" onClick=${onGone}>Till start nu</button>`}
    </div>
  </div>`;
}

function QuestionsPage({ view, send, onDone }) {
  return html`<div>
    <div className="pad"><button className="link" onClick=${onDone}>${Icon.back()} Tillbaka</button><h2>Redigera frågorna</h2>
    <p className="mute">Går att ändra tills någon skickar in sina svar.</p></div>
    <${QuestionEditor}
      initial=${{ title: view.meta.title, questions: view.questions }}
      saveLabel="Spara frågorna"
      onSave=${(v) => {
        send({ type: 'edit_questions', ...v });
        onDone();
      }}
    />
  </div>`;
}

const TYPE_LABEL = { text: 'Fritext', number: 'Siffra', choice: 'Flerval', image: 'Bild' };
const USAGE_LABEL = { quiz: 'Quiz', story: 'Bara Wrapped' };

function QuestionEditor({ initial, saveLabel, onSave, titleLabel = 'Titel', modePicker = false }) {
  const [title, setTitle] = useState(initial.title || '');
  const [quizOnly, setQuizOnly] = useState(!!initial.quiz_only);
  const [list, setList] = useState(() => initial.questions.map((q, i) => ({ ...q, _k: q.id || 'k' + i })));
  const [open, setOpen] = useState(null);
  const upd = (i, patch) => setList((l) => l.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i, d) => setList((l) => {
    const a = l.slice();
    const j = i + d;
    if (j < 0 || j >= a.length) return a;
    [a[i], a[j]] = [a[j], a[i]];
    return a;
  });
  const save = () => onSave({
    title: title.trim() || 'Settled',
    quiz_only: quizOnly,
    questions: list.filter((q) => q.text.trim()).map(({ _k, ...q }) => (quizOnly && q.usage === 'story' ? { ...q, usage: 'quiz' } : q)),
  });

  return html`<div className="editor">
    <div className="pad stack">
      <label className="field title-field"><span>${titleLabel}</span><input id="ev-title" value=${title} onChange=${(e) => setTitle(e.target.value)} /></label>
      ${modePicker && html`<div className="field"><span>Vad ska ni köra?</span>
        <div className="seg two" role="radiogroup">
          <button type="button" role="radio" aria-checked=${!quizOnly} className=${!quizOnly ? 'on' : ''} onClick=${() => setQuizOnly(false)}><b>Quiz och Wrapped</b><small>Quiz på festen, sedan gängets Wrapped</small></button>
          <button type="button" role="radio" aria-checked=${quizOnly} className=${quizOnly ? 'on' : ''} onClick=${() => setQuizOnly(true)}><b>Enbart quiz</b><small>Prispallen är slutet</small></button>
        </div>
      </div>`}
    </div>
    <div className="pad stack">
      <h3>${list.length} frågor</h3>
      ${quizOnly ? html`<p className="small">Tryck på en fråga för att ändra den. Alla frågor kan bli rundor i quizet.</p>` : html`<p className="small">Tryck på en fråga för att ändra den. Varje fråga är en av två sorter:</p>
      <ul className="legend">
        <li><span className="chip u-quiz">Quiz</span><span>De andra får gissa vem som svarade vad på festen. Efteråt syns svaren i gängets Wrapped.</span></li>
        <li><span className="chip u-story">Bara Wrapped</span><span>Ingen gissar. Svaren visas bara i gängets Wrapped efteråt. Passar för mer personliga frågor.</span></li>
      </ul>`}
    </div>
    <ol className="qlist">
      ${list.map((q, i) => html`<li key=${q._k} className=${open === i ? 'open' : ''}>
        <button className="qhead" onClick=${() => setOpen(open === i ? null : i)} aria-expanded=${open === i}>
          <span className="qn">${i + 1}</span>
          <span className="qt">${q.text || 'Ny fråga'}</span>
          ${!quizOnly && html`<span className=${'chip u-' + q.usage}>${USAGE_LABEL[q.usage] || 'Privat'}</span>`}
        </button>
        ${open === i && html`<div className="qbody">
          <label className="field"><span>Fråga</span><textarea id=${'qt-' + q._k} rows="2" value=${q.text} onChange=${(e) => upd(i, { text: e.target.value })}></textarea></label>
          <div className="row">
            <label className="field"><span>Typ</span><select id=${'qtype-' + q._k} value=${q.type} onChange=${(e) => upd(i, { type: e.target.value })}>
              ${Object.entries(TYPE_LABEL).map(([k, v]) => html`<option key=${k} value=${k}>${v}</option>`)}
            </select></label>
            ${!quizOnly && html`<label className="field"><span>Används i</span><select id=${'qusage-' + q._k} value=${q.usage} onChange=${(e) => upd(i, { usage: e.target.value })}>
              ${Object.entries(USAGE_LABEL).map(([k, v]) => html`<option key=${k} value=${k}>${v}</option>`)}
            </select></label>`}
          </div>
          ${q.type === 'choice' && html`<label className="field"><span>Alternativ, separerade med komma</span><input id=${'qopt-' + q._k} value=${(q.options || []).join(', ')} onChange=${(e) => upd(i, { options: e.target.value.split(',').map((x) => x.trim()) })} /></label>`}
          ${q.type === 'number' && html`
            <div className="row">
              <label className="field"><span>Från</span><input id=${'qmin-' + q._k} type="number" inputMode="numeric" value=${q.min ?? 0} onChange=${(e) => upd(i, { min: e.target.value })} /></label>
              <label className="field"><span>Till</span><input id=${'qmax-' + q._k} type="number" inputMode="numeric" value=${q.max ?? 10} onChange=${(e) => upd(i, { max: e.target.value })} /></label>
            </div>
            <p className="small mute">Knappar: ${scaleFrom(Number(q.min ?? 0), Number(q.max ?? 10)).join(', ')}${q.plus ? '+' : ''}</p>
            <label className="check"><input id=${'qplus-' + q._k} type="checkbox" checked=${!!q.plus} onChange=${(e) => upd(i, { plus: e.target.checked })} /> Sista knappen betyder "eller fler"</label>
            <label className="field"><span>Enhet (valfri)</span><input id=${'qunit-' + q._k} value=${q.unit || ''} onChange=${(e) => upd(i, { unit: e.target.value })} /></label>`}
          <div className="row tools">
            <button className="btn small ghost" onClick=${() => move(i, -1)} aria-label="Flytta upp">${Icon.up()}</button>
            <button className="btn small ghost" onClick=${() => move(i, 1)} aria-label="Flytta ner">${Icon.down()}</button>
            <button className="btn small danger ghost" onClick=${() => { setList((l) => l.filter((_, j) => j !== i)); setOpen(null); }}>Ta bort</button>
          </div>
        </div>`}
      </li>`)}
    </ol>
    <div className="pad stack">
      <button className="btn ghost" onClick=${() => { setList((l) => [...l, { _k: 'n' + Date.now(), section: 'Egna frågor', text: '', type: 'text', usage: 'quiz', options: [] }]); setOpen(list.length); }}>Lägg till fråga</button>
      <button className="btn primary" onClick=${save}>${saveLabel}</button>
    </div>
  </div>`;
}

// ===================================================================== join

function Join({ view, send, onPresent }) {
  const [nick, setNick] = useState('');
  const [avatar, setAvatar] = useState(null);
  const [busy, setBusy] = useState(false);
  const [imgErr, setImgErr] = useState(null);
  const present = onPresent && html`<button className="present-btn" onClick=${onPresent}>${Icon.tv(22)}<span><b>Visa på tv:n i stället</b>Gör den här skärmen till quizets storbild</span></button>`;
  if (view.meta.state !== 'open') {
    return html`<div className="pad center-col"><h2>Formuläret är stängt</h2><p className="mute">Be någon som redan är med att öppna det igen.</p>${present}</div>`;
  }
  const pick = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    e.target.value = '';
    setBusy(true);
    setImgErr(null);
    try {
      setAvatar(await pickImage(f, { max: 256, square: true, kind: 'avatar' }));
    } catch (err) {
      setImgErr(err.message || 'Bilden gick inte att ladda upp.');
    } finally {
      setBusy(false);
    }
  };
  const join = (e) => {
    e.preventDefault();
    if (nick.trim()) send({ type: 'join', nickname: nick.trim(), avatar });
  };
  return html`<form className="pad stack join" onSubmit=${join}>
    <h1 className="big">Välkommen till ${view.meta.title}</h1>
    <p>Svara på frågor om ditt år. På festen blir svaren ett quiz, och ingen ser något innan dess.</p>
    <label className="avpick">
      <input type="file" accept="image/*" onChange=${pick} />
      ${avatar ? html`<img src=${avatar} alt="Din bild" />` : html`<span>${busy ? '...' : Icon.camera(30)}</span>`}
      <small>${avatar ? 'Byt bild' : 'Profilbild (valfri)'}</small>
    </label>
    ${imgErr && html`<p className="img-err" role="alert">${imgErr}</p>`}
    <label className="field"><span>Smeknamn</span><input id="nick" value=${nick} onChange=${(e) => setNick(e.target.value)} maxLength="24" autoComplete="nickname" /></label>
    <button className="btn primary" type="submit" disabled=${!nick.trim() || busy}>Gå med</button>
    ${view.roster.length > 0 && html`<div className="who"><p className="mute small">Redan med</p><div className="avrow">${view.roster.map((p) => html`<${Avatar} key=${p.id} p=${p} size=${32} />`)}</div></div>`}
    ${present}
  </form>`;
}

// ===================================================================== form

// Only shown where a question behaves differently from a normal quiz question.
const USAGE_TAG = {
  story: 'Blir ingen quizfråga. Syns bara i gängets Wrapped.',
  private: 'Bara du ser det här svaret.',
};
const answered = (v) => v != null && v !== '' && v !== DECLINE;

export function Scale({ scale, plus, value, onPick }) {
  return html`<div className=${'scale' + (scale.length > 11 ? ' dense' : '')} role="group">
    ${scale.map((v, i) => html`<button key=${v} className=${value === v ? 'on' : ''} aria-pressed=${value === v} onClick=${() => onPick(v)}>${v}${plus && i === scale.length - 1 ? '+' : ''}</button>`)}
  </div>`;
}

/** One choice for the whole form: is my name shown next to my answers in the group's Wrapped? */
function NamePicker({ value, onPick, me }) {
  return html`<div className="vis">
    <div className="vis-opts two">${[['named', 'Med mitt namn'], ['anon', 'Anonymt']].map(([k, l]) => html`<button key=${k} className=${'vis-opt' + (value === k ? ' on' : '')} aria-pressed=${value === k} onClick=${() => onPick(k)}>
      <span className="mini" aria-hidden="true">
        <i className="ml"></i><i className="ml s"></i>
        <span className="mw">${k === 'named' ? html`<${Avatar} p=${me} size=${14} /><b>${me.nickname}</b>` : html`<span className="mq">?</span><b>Anonym</b>`}</span>
      </span>
      <span className="vis-l">${l}</span>
    </button>`)}</div>
  </div>`;
}

const Eye = ({ open }) => html`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />${!open && html`<path d="M3 3l18 18" />`}
</svg>`;

/** Shown once, right after joining: what happens with the answers. */
function Intro({ onDone, total, quizOnly }) {
  const steps = [
    ['Svara nu', `${total} frågor om ditt år. Ingen ser dina svar förrän på festen.`, 'triangle', '#ff5a3c'],
    ['Quiz på festen', 'Svaren blir frågor. Gissa vem som skrev vad. Snabbast vinner.', 'diamond', '#c6f432'],
    ['Gängets Wrapped', 'Efteråt blir allas svar en Wrapped som ni kan spara. Du väljer om ditt namn syns.', 'star', '#ff9ad5'],
  ].slice(0, quizOnly ? 2 : 3);
  return html`<div className="intro pad stack">
    <h1 className="big">Så funkar det</h1>
    <ol className="isteps">${steps.map(([h, t, sh, c], i) => html`<li key=${h} className="card" style=${{ animationDelay: i * 0.12 + 's' }}>
      <span className="inum" style=${{ background: c }}><${Shape} kind=${sh} size=${26} fill="#14121a" /><b>${i + 1}</b></span>
      <span><b>${h}</b><span>${t}</span></span>
    </li>`)}</ol>
    <button className="btn primary" onClick=${onDone}>Kör!</button>
  </div>`;
}

function Form({ view, send, storage, onDone, onCancel, onProgress }) {
  const qs = view.questions;
  const me = view.me;
  const [draft, setDraft] = useState(() => storage.get('draft') || Object.fromEntries(me.answers.map((a) => [a.question_id, { value: a.value, hide: a.show_in_story === 'no' }])));
  const [nameMode, setNameMode] = useState(() => storage.get('name_mode') || (me.answers.some((a) => a.show_in_story === 'anon') ? 'anon' : 'named'));
  const [step, setStep] = useState(() => Math.min(storage.get('step') || 0, qs.length));
  const [busy, setBusy] = useState(false);
  const [imgErr, setImgErr] = useState(null);
  useEffect(() => setImgErr(null), [step]);
  useEffect(() => storage.set('draft', draft), [draft]);
  useEffect(() => storage.set('step', step), [step]);
  useEffect(() => storage.set('name_mode', nameMode), [nameMode]);

  const review = step >= qs.length;
  const q = qs[step];
  const d = (q && draft[q.id]) || {};
  const set = (patch) => setDraft((x) => ({ ...x, [q.id]: { ...x[q.id], ...patch } }));
  const toggleHide = (id) => setDraft((x) => ({ ...x, [id]: { ...x[id], hide: !x[id]?.hide } }));
  const count = qs.filter((x) => draft[x.id] && answered(draft[x.id].value)).length;
  useEffect(() => {
    onProgress?.({ pct: Math.min(step, qs.length) / qs.length, label: review ? 'Klart' : `${step + 1} / ${qs.length}`, tone: review ? 'sun' : TONE_CYCLE[step % TONE_CYCLE.length], seed: step });
  }, [step, qs.length]);
  useEffect(() => () => onProgress?.(null), []);

  const submit = () => {
    send({ type: 'submit', answers: qs.map((x) => ({ question_id: x.id, value: draft[x.id]?.value ?? null, show_in_story: draft[x.id]?.hide ? 'no' : nameMode })) });
    storage.del('draft');
    storage.del('step');
    onDone();
  };

  if (review) {
    return html`<div className="form">
      <div className="pad">
        <h2 className="big">${me.submitted_at ? 'Spara ändringarna?' : 'Klart!'}</h2>
        <p>${count} av ${qs.length} frågor besvarade.</p>
      </div>
      ${!view.meta.quiz_only && html`<section className="pad stack">
        <h3>Gängets Wrapped</h3>
        <p className="small">Efter quizet blir allas svar en Wrapped. Hur ska dina svar synas där?</p>
        <${NamePicker} me=${me} value=${nameMode} onPick=${setNameMode} />
      </section>`}
      <section className="pad">
        <h3>Dina svar</h3>
        <p className="small">Tryck på ett svar för att ändra det.${view.meta.quiz_only ? '' : ' Ögat döljer svaret i gängets Wrapped. Det kan ändå bli en quizfråga.'}</p>
      </section>
      <ol className="review card">
        ${qs.map((x, i) => {
          const v = draft[x.id]?.value;
          const has = answered(v);
          const hidden = !!draft[x.id]?.hide;
          return html`<li key=${x.id} className=${hidden ? 'hidden' : ''}>
            <button className="rv" onClick=${() => setStep(i)}>
              <span className="mute small">${x.text}</span>
              <span>${v === DECLINE || !has ? html`<i className="mute">Inget svar</i>` : x.type === 'image' ? html`<img className="thumb" src=${v} alt="" />` : String(v)}</span>
            </button>
            ${has && x.usage !== 'private' && !view.meta.quiz_only && html`<button className="eye" aria-pressed=${!hidden} aria-label=${hidden ? 'Visa i gängets Wrapped' : 'Dölj i gängets Wrapped'} onClick=${() => toggleHide(x.id)}><${Eye} open=${!hidden} /></button>`}
          </li>`;
        })}
      </ol>
      <div className="pad">
        <p className="small">Ingen ser dina svar förrän quizet. Du kan ändra dem tills formuläret stängs.</p>
        ${onCancel && html`<button className="link" onClick=${() => { storage.del('draft'); storage.del('step'); onCancel(); }}>Avbryt utan att spara</button>`}
      </div>
      <div className="pad row sticky-foot">
        <button className="btn ghost" onClick=${() => setStep(qs.length - 1)}>Tillbaka</button>
        <button className="btn primary" onClick=${submit}>${me.submitted_at ? 'Spara' : 'Skicka in'}</button>
      </div>
    </div>`;
  }

  const onPickImage = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    e.target.value = '';
    setBusy(true);
    setImgErr(null);
    try {
      set({ value: await pickImage(f, { max: 1000, kind: 'answer' }) });
    } catch (err) {
      setImgErr(err.message || 'Bilden gick inte att ladda upp.');
    } finally {
      setBusy(false);
    }
  };
  const value = d.value === DECLINE ? '' : d.value;

  return html`<div className="form">
    <div className="pad stack qstep" key=${q.id}>
      ${q.section && html`<p className="mute small">${q.section}</p>`}
      <h2 className="qtext">${q.text}</h2>
      ${q.type === 'text' && html`<textarea id=${'ans-' + q.id} rows="3" placeholder="Skriv här" value=${value || ''} onChange=${(e) => set({ value: e.target.value })}></textarea>`}
      ${q.type === 'number' && html`<${Scale} scale=${q.scale || scaleFrom(q.min ?? 0, q.max ?? 10)} plus=${q.plus} value=${value} onPick=${(v) => set({ value: value === v ? '' : v })} />${q.unit && html`<p className="mute small">${q.unit}</p>`}`}
      ${q.type === 'choice' && html`<div className="choices">${q.options.map((o) => html`<button key=${o} className=${'choice' + (value === o ? ' on' : '')} onClick=${() => set({ value: o })}>${o}</button>`)}</div>`}
      ${q.type === 'image' && html`<label className="imgpick">
        <input type="file" accept="image/*" onChange=${onPickImage} />
        ${busy ? html`<span>Laddar upp...</span>` : answered(value) ? html`<img src=${value} alt="Vald bild" />` : html`<span>${Icon.camera(28)}<br />Välj en bild</span>`}
      </label>`}
      ${q.type === 'image' && imgErr && html`<p className="img-err" role="alert">${imgErr}</p>`}
      ${USAGE_TAG[q.usage] && html`<p className=${'note u-' + q.usage}>${USAGE_TAG[q.usage]}</p>`}
    </div>
    <div className="pad row sticky-foot">
      <button className="btn ghost" disabled=${step === 0} onClick=${() => setStep(step - 1)}>Tillbaka</button>
      <button className="btn primary" onClick=${() => setStep(step + 1)}>${answered(value) ? 'Nästa' : 'Hoppa över'}</button>
    </div>
  </div>`;
}

// ===================================================================== status, close, start

const screenUrl = (id) => `${location.origin}/e/${id}/screen`;
function CopyLink({ url }) {
  const [done, setDone] = useState(false);
  return html`<div className="copylink"><code>${url}</code>
    <button className="btn small" onClick=${async () => { try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 1500); } catch {} }}>${done ? 'Kopierad' : 'Kopiera'}</button>
  </div>`;
}

function RenameDialog({ title, onClose, onSave }) {
  const [t, setT] = useState(title);
  const ok = t.trim() && t.trim() !== title;
  return html`<${Modal} title="Byt namn" onClose=${onClose}>
    <form className="stack" onSubmit=${(e) => { e.preventDefault(); if (ok) onSave(t.trim()); }}>
      <label className="field"><span>Vad ska det heta?</span><input autoFocus maxLength="60" value=${t} onChange=${(e) => setT(e.target.value)} /></label>
      <p className="mute small">Alla ser det nya namnet direkt, även på tv:n.</p>
      <div className="row"><button type="button" className="btn ghost" onClick=${onClose}>Avbryt</button><button className="btn primary" disabled=${!ok}>Spara</button></div>
    </form>
  <//>`;
}

function Status({ view, send, onEdit, onQuestions, onPresent }) {
  const [confirm, setConfirm] = useState(null);
  const st = view.meta.state;
  const done = view.roster.filter((p) => p.submitted).length;
  const target = view.roster.length;
  const missing = view.roster.length - done;

  return html`<div className="status">
    <section className=${'statecard card ' + st}>
      <p className="small">${st === 'open' ? 'Formuläret är öppet' : 'Formuläret är stängt'}</p>
      <h2 className="big">${done}</h2>
      <p>har skickat in${missing > 0 ? html` · <b>${missing} svarar fortfarande</b>` : ''}</p>
      <div className="st-people">${view.roster.map((p) => html`<span key=${p.id} className=${'st-p' + (p.submitted ? ' ok' : '')} title=${p.nickname + (p.submitted ? ' har skickat in' : ' svarar fortfarande')}><${Avatar} p=${p} size=${34} />${p.submitted && html`<i>${Icon.check(11)}</i>`}</span>`)}</div>
    </section>

    <div className="pad stack">
      ${st === 'open' && html`
        <button className="btn ghost" onClick=${onEdit}>Ändra mina svar</button>
        ${!view.meta.questions_locked && html`<button className="btn ghost" onClick=${onQuestions}>Redigera frågorna</button>`}
        <button className="btn primary" onClick=${() => setConfirm('close')}>Stäng formuläret</button>`}
      ${st === 'closed' && html`
        <button className="btn primary" onClick=${() => setConfirm('start')}>Starta quizet</button>
        <button className="btn ghost" onClick=${() => send({ type: 'control', action: 'reopen' })}>Öppna formuläret igen</button>`}
      <button className="btn ghost rename-btn" onClick=${() => setConfirm('rename')}>${Icon.pencil()} Byt namn på eventet</button>
    </div>

    ${st === 'closed' && view.preview && html`<section className="pad">
      <h3>${view.preview.length} rundor</h3>
      <p className="mute small">Bara typ och fråga syns, inga svar. Ta bort det som känns fel.</p>
      <ol className="rounds">${view.preview.map((r) => html`<li key=${r.id}>
        <span className="chip">${KIND[r.kind].label}</span><span className="rq">${r.question}</span>
        <button className="iconbtn" onClick=${() => send({ type: 'control', action: 'drop_round', round_id: r.id })} aria-label="Ta bort rundan">${Icon.x()}</button>
      </li>`)}</ol>
    </section>`}

    ${st === 'open' && html`<section className="pad">
      <h3>Bjud in gänget</h3>
      <p className="small">Skicka länken i gruppchatten. Alla med länken kan gå med.</p>
      <${CopyLink} url=${location.origin + '/e/' + view.meta.id} />
    </section>`}

    <section className="pad">
      <h3>Deltagare</h3>
      <ul className="people">${view.roster.map((p) => html`<li key=${p.id}>
        <${Avatar} p=${p} size=${36} /><span>${p.nickname}${p.id === view.me.id ? ' (du)' : ''}</span>
        <span className=${'badge' + (p.submitted ? ' ok' : '')}>${p.submitted ? html`${Icon.check(14)} Inskickat` : 'Inte än'}</span>
      </li>`)}</ul>
    </section>

    <section className="pad tvnote">
      <h3>Tv-skärmen</h3>
      <p className="small">Öppna länken nedan på tv:n eller en dator. Skärmen visar quizet och har knappar för paus och nästa runda.</p>
      <${CopyLink} url=${screenUrl(view.meta.id)} />
      ${onPresent && html`<button className="btn ghost small present-here" onClick=${onPresent}>${Icon.tv(18)} Visa tv-skärmen på den här enheten</button>`}
    </section>

    <section className="pad">
      <h3>Logg</h3>
      <ul className="log">${view.log.slice().reverse().map((l, i) => html`<li key=${i}><time>${fmtWhen(l.at)}</time> ${l.nickname} ${ACTION_TEXT[l.action] || l.action}</li>`)}</ul>
    </section>

    ${confirm === 'close' && html`<${Modal} title="Stäng formuläret?" onClose=${() => setConfirm(null)}>
      <p>${missing > 0 ? `${missing} av ${view.roster.length} har inte skickat in. De kan fortfarande gissa i quizet, men deras svar blir inga frågor.` : 'Alla har skickat in.'} Ingen kan gå med eller ändra efter det. Det går att öppna igen.</p>
      <div className="row"><button className="btn ghost" onClick=${() => setConfirm(null)}>Avbryt</button><button className="btn primary" onClick=${() => { send({ type: 'control', action: 'close' }); setConfirm(null); }}>Stäng</button></div>
    <//>`}
    ${confirm === 'rename' && html`<${RenameDialog} title=${view.meta.title} onClose=${() => setConfirm(null)} onSave=${(t) => { send({ type: 'rename', title: t }); setConfirm(null); }} />`}
    ${confirm === 'start' && html`<${Modal} title="Starta quizet?" onClose=${() => setConfirm(null)}>
      <p>Alla mobiler går in i spelläge, och tv-skärmen visar första rundan.</p>
      <div className="row"><button className="btn ghost" onClick=${() => setConfirm(null)}>Avbryt</button><button className="btn primary" onClick=${() => { send({ type: 'control', action: 'start' }); setConfirm(null); }}>Starta</button></div>
    <//>`}
  </div>`;
}

// ===================================================================== quiz on the phone

/** Shows how long until the screen moves on, so a result screen never just vanishes. */
function NextBar({ q, left, total }) {
  const last = q.idx + 1 >= q.total;
  const label = q.phase === 'scores' ? 'Nästa fråga' : last ? 'Prispallen' : (q.idx + 1) % SCORES_EVERY === 0 ? 'Ställningen' : 'Nästa fråga';
  return html`<div className="v-next">
    <span>${q.paused ? 'Pausat' : `${label} om ${Math.ceil(left / 1000)}`}</span>
    <div className="v-bar"><i style=${{ width: Math.min(100, (left / total) * 100) + '%' }}></i></div>
  </div>`;
}

function ScoreLine({ score, gained }) {
  const v = useCountUp(score, { from: score - (gained || 0), delay: 900 });
  return html`<p className="v-score">Du har <b>${v}</b> poäng</p>`;
}

function Buzz({ pattern, id }) {
  useEffect(() => {
    if (pattern) buzz(pattern);
  }, [id]);
  return null;
}

function Prompt({ r, roster }) {
  const subj = byId(roster, r.subject);
  if (r.kind === 'who_wrote') return html`<div className="prompt"><p className="small">${r.question}</p><blockquote>${r.text}</blockquote></div>`;
  if (r.kind === 'whose_image') return html`<div className="prompt"><p className="small">${r.question}</p><img className="qimg" src=${r.image} alt="" /></div>`;
  if (r.kind === 'closest') return html`<div className="prompt"><p className="small">Gissa siffran</p><h2>${r.question}</h2><p className="who-line"><${Avatar} p=${subj} size=${28} /> Svaret gäller ${subj?.nickname}</p></div>`;
  if (r.kind === 'highest') return html`<div className="prompt"><p className="small">Vem har högst?</p><h2>${r.question}</h2></div>`;
  if (r.kind === 'who_chose') return html`<div className="prompt"><p className="small">${r.question}</p><h2>Vem valde ${r.option}?</h2></div>`;
  return null;
}

function PlayerQuiz({ view, send }) {
  const q = view.quiz;
  const now = useNow(200);
  const me = view.me;
  const left = timeLeft(q, now);
  const roster = view.roster;
  const r = q.round;

  if (q.phase === 'intro') {
    return html`<div className="quiz center-col"><p className="small">Gör dig redo</p><h1 className="huge">${Math.ceil(left / 1000)}</h1><p>${q.total} rundor. Ju snabbare du svarar, desto mer poäng.</p></div>`;
  }

  if (q.phase === 'question' && r) {
    const options = roster.filter((p) => (r.kind === 'highest' ? true : p.id !== me.id));
    const canGuess = q.eligible.includes(me.id);
    return html`<div className="quiz">
      <div className="qtop"><span>Runda ${q.idx + 1} av ${q.total}</span><span>${q.paused ? 'Pausat' : Math.ceil(left / 1000) + ' s'}</span></div>
      <div className="timer"><i style=${{ width: (left / q.question_ms) * 100 + '%' }}></i></div>
      <${Prompt} r=${r} roster=${roster} />
      ${q.is_subject
        ? html`<div className="waitcard"><h2>${r.kind === 'closest' ? 'Det här gäller dig.' : 'Det här är ditt.'}</h2><p>${r.kind === 'closest' ? 'Se hur nära de kommer.' : r.kind === 'who_chose' ? 'Håll pokerfejs.' : 'Håll pokerfejs. Du får poäng för varje person som gissar fel.'}</p></div>`
        : !canGuess
          ? html`<div className="waitcard"><p>Du kan inte gissa på den här.</p></div>`
          : q.my_guess
            ? html`<div className="waitcard"><p className="small">Du gissade</p><h2>${r.kind === 'closest' ? q.my_guess.value + ' ' + r.unit : byId(roster, q.my_guess.value)?.nickname}</h2><p className="mute">Väntar på ${q.eligible.length - q.guessed.length} till</p></div>`
            : r.kind === 'closest'
              ? html`<div className="pad"><${Scale} scale=${r.scale || [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} plus=${r.plus} onPick=${(v) => send({ type: 'guess', round_id: r.id, value: v })} /></div>`
              : html`<div className="pgrid">${options.map((p, i) => {
                  const c = ['#ff5a3c', '#2b4bff', '#c6f432', '#ff9ad5', '#ffd23f', '#00c2a8'][i % 6];
                  return html`<button key=${p.id} className="pbtn" style=${{ background: c, color: inkOn(c) }} onClick=${() => { buzz(15); send({ type: 'guess', round_id: r.id, value: p.id }); }}>
                    <span className="pshape"><${Shape} kind=${SHAPE_KEYS[i % SHAPE_KEYS.length]} size=${22} /></span>
                    <${Avatar} p=${p} size=${48} /><span>${p.nickname}</span></button>`;
                })}</div>`}
    </div>`;
  }

  if (q.phase === 'reveal' && r) {
    const mine = (r.guesses || []).find((g) => g.player_id === me.id);
    const fooled = r.bluff?.[me.id] || 0;
    let verdict, cls;
    if (q.is_subject && (r.kind === 'who_wrote' || r.kind === 'whose_image')) {
      verdict = fooled ? `Lurade ${fooled / 25}! +${fooled}` : 'Genomskådad!';
      cls = fooled ? 'good' : 'meh';
    } else if (q.is_subject) {
      verdict = 'Det var du';
      cls = 'meh';
    } else if (!mine) {
      verdict = 'Ingen gissning';
      cls = 'meh';
    } else if (mine.points > 0) {
      verdict = `Rätt! +${mine.points}`;
      cls = 'good';
    } else {
      verdict = 'Fel';
      cls = 'bad';
    }
    const correct = (r.correct || []).map((id) => byId(roster, id)).filter(Boolean);
    const guessed = mine && r.kind !== 'closest' && !(mine.points > 0) ? byId(roster, mine.value) : null;
    const myScore = q.ranking.find((x) => x.id === me.id)?.score || 0;
    const gained = (mine?.points || 0) + (q.is_subject ? fooled : 0);
    return html`<div className=${'quiz verdict ' + cls} key=${r.id}>
      <div className="v-burst" aria-hidden="true"><${Shape} kind=${SHAPE_KEYS[q.idx % SHAPE_KEYS.length]} size=${520} /></div>
      ${cls === 'good' && html`<${Confetti} n=${36} />`}
      <${Buzz} pattern=${cls === 'good' ? [30, 40, 30] : cls === 'bad' ? [180] : null} id=${r.id} />
      <h1 className="verdict-word">${verdict.split(' +')[0]}</h1>
      ${verdict.includes('+') && html`<span className="points">+${verdict.split('+')[1]}</span>`}
      ${q.is_subject
        ? html`<p className="verdict-ans">${fooled ? 'De trodde inte att det var du.' : 'Alla visste att det var du.'}</p>`
        : r.kind === 'closest'
        ? html`<p className="verdict-ans">Svaret var <b>${r.value} ${r.unit}</b>${mine ? `, du gissade ${mine.value}` : ''}</p>`
        : html`<div className="verdict-who">
            <p>Det var</p>
            <div className="vw-avs">${correct.map((p) => html`<span key=${p.id} className="vw"><${Avatar} p=${p} size=${correct.length > 2 ? 56 : 84} /><b>${p.nickname}</b></span>`)}</div>
            ${guessed && html`<p className="small">Du gissade ${guessed.nickname}</p>`}
          </div>`}
      <${ScoreLine} score=${myScore} gained=${gained} />
      <${NextBar} q=${q} left=${left} total=${TIMING.reveal} />
    </div>`;
  }

  if (q.phase === 'scores' || q.phase === 'podium') {
    const mine = q.ranking.find((x) => x.id === me.id);
    const myAwards = (q.awards || []).filter((a) => a.player_ids.includes(me.id));
    return html`<div className="quiz standings-screen" key=${q.phase}>
      <div className="pad center-col">
        <p className="small">${q.phase === 'podium' ? 'Slutresultat' : 'Ställning'}</p>
        <h1 className="huge slam">${ordinal(mine?.place || 0)}</h1>
        <p>${mine?.score || 0} poäng</p>
      </div>
      ${q.phase === 'podium' && view.meta.quiz_only && html`<p className="pad center small">Tack för i år! Gott nytt år.</p>`}
      ${q.phase === 'scores' && html`<div className="pad"><${NextBar} q=${q} left=${left} total=${TIMING.scores} /></div>`}
      ${myAwards.length > 0 && html`<div className="pad"><h3>Dina utmärkelser</h3>${myAwards.map((a) => html`<div key=${a.key} className="award mine"><b>${a.title}</b><span>${a.desc}</span></div>`)}</div>`}
      <ol className="standings pad">${q.ranking.slice(0, 8).map((x) => {
        const p = byId(roster, x.id);
        return html`<li key=${x.id} className=${x.id === me.id ? 'me' : ''}><span>${x.place}</span><${Avatar} p=${p} size=${28} /><span>${p?.nickname}</span><b>${x.score}</b></li>`;
      })}</ol>
    </div>`;
  }
  return html`<div className="quiz center-col"><p className="mute">Titta på tv:n</p></div>`;
}
