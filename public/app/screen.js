// The TV screen: lobby, rounds, reveals, standings, podium and the story. Read-only apart from pause and next.

import { html, useState, useEffect, useMemo, useRef, useRoom, Avatar, Icon, useNow, timeLeft, KIND, byId, Deco, Confetti, Shape, SHAPE_KEYS } from './lib.js';
import { sound } from './sound.js';
import { TIMING } from '../shared/server.js';
import { Story } from './story.js';
import { Gone } from './phone.js';

export function QR({ text }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!window.qrcode || !ref.current) return;
    const q = window.qrcode(0, 'M');
    q.addData(text);
    q.make();
    ref.current.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [text]);
  return html`<div className="qr" ref=${ref} aria-label="QR-kod till eventet"></div>`;
}

function SoundDirector({ view, on }) {
  const st = view.meta.state;
  const q = view.quiz;
  const key = st + '|' + (q?.phase || '') + '|' + (q?.idx ?? '');
  useEffect(() => {
    if (!on) return sound.music(null);
    if (st === 'open' || st === 'closed' || st === 'done') return sound.music('lobby');
    if (!q) return;
    const cue = { intro: [null, 'start'], question: ['question', 'start'], reveal: [null, 'reveal'], scores: ['lobby', 'scores'], podium: ['podium', 'fanfare'] }[q.phase];
    if (!cue) return;
    sound.music(cue[0]);
    sound.play(cue[1]);
  }, [key, on]);
  useEffect(() => {
    if (!on || !q) return;
    if (q.paused) sound.music(null);
    else if (q.phase === 'question') sound.music('question');
  }, [q?.paused]);
  const n = view.roster.length;
  const prev = useRef(n);
  useEffect(() => {
    if (on && n > prev.current) sound.play('join');
    prev.current = n;
  }, [n]);
  const now = useNow(200);
  const sec = q && q.phase === 'question' && !q.paused ? Math.ceil(timeLeft(q, now) / 1000) : null;
  useEffect(() => {
    if (on && sec != null && sec <= 5 && sec > 0) sound.play(sec === 1 ? 'lastTick' : 'tick');
  }, [sec]);
  useEffect(() => () => sound.music(null), []);
  return null;
}

export function ScreenApp({ connect, link, onGone }) {
  const socket = useMemo(() => connect({ role: 'screen' }), [connect]);
  useEffect(() => () => socket.close(), [socket]);
  const { view, send, error } = useRoom(socket);
  const [on, setOn] = useState(sound.enabled);
  const toggle = () => {
    if (on) sound.disable();
    else sound.enable();
    setOn(!on);
  };
  const soundBtn = html`<button className=${'s-sound' + (on ? '' : ' off')} onClick=${toggle} aria-pressed=${on}>${on ? Icon.soundOn() : Icon.soundOff()}<span>${on ? 'Ljud på' : 'Slå på ljud'}</span></button>`;
  if (!view) return html`<div className="scr center"><p>Ansluter...</p></div>`;
  if (view.deleted || view.missing) return html`<${Gone} tv=${true} onGone=${onGone} />`;

  const st = view.meta.state;
  let body;
  if (st === 'open' || st === 'closed') body = html`<${Lobby} view=${view} link=${link} />`;
  else if (st === 'done') return html`<div className="scr"><${SoundDirector} view=${view} on=${on} /><${Story} story=${view.story} tv=${true} />${soundBtn}</div>`;
  else body = html`<${Live} view=${view} />`;

  return html`<div className="scr">
    <${SoundDirector} view=${view} on=${on} />
    ${body}
    ${soundBtn}
    ${st === 'live' && html`<div className="s-controls">
      ${view.quiz.paused
        ? html`<button onClick=${() => send({ type: 'screen', action: 'resume' })} aria-label="Fortsätt">${Icon.play()}</button>`
        : html`<button onClick=${() => send({ type: 'screen', action: 'pause' })} aria-label="Pausa">${Icon.pause()}</button>`}
      <button onClick=${() => send({ type: 'screen', action: 'next' })} aria-label="Nästa">${Icon.next()}</button>
    </div>`}
    ${error && html`<div className="s-toast">${error}</div>`}
  </div>`;
}

function Lobby({ view, link }) {
  const done = view.roster.filter((p) => p.submitted).length;
  const target = view.roster.length;
  return html`<div className="lobby">
    <div className="l-left">
      <${Deco} seed=${2} />
      <p className="s-kick">${view.meta.state === 'open' ? 'Gå med på mobilen' : 'Formuläret är stängt'}</p>
      <h1 className="s-title">${view.meta.title}</h1>
      ${view.meta.state === 'open'
        ? html`<div className="l-join"><${QR} text=${link} /><p className="s-small">${link.replace('https://', '')}</p></div>`
        : html`<p className="s-lead">Någon startar quizet från sin mobil.</p>`}
    </div>
    <div className="l-right">
      <p className="s-big">${done}</p>
      <p className="s-small">har skickat in${target - done > 0 ? ` · ${target - done} svarar fortfarande` : ''}</p>
      <div className="l-people">${view.roster.map((p) => html`<div key=${p.id} className=${'l-p' + (p.submitted ? ' ok' : '')}>
        <${Avatar} p=${p} size=${56} />${p.submitted && html`<span className="l-tick">${Icon.check(14)}</span>`}<span>${p.nickname}</span>
      </div>`)}</div>
    </div>
  </div>`;
}

function Live({ view }) {
  const q = view.quiz;
  const now = useNow(200);
  const left = timeLeft(q, now);
  const roster = view.roster;
  const r = q.round;

  if (q.phase === 'intro') {
    return html`<div className="s-center s-intro">
      <div className="spin">${SHAPE_KEYS.map((k, i) => html`<span key=${k} style=${{ '--i': i }}><${Shape} kind=${k} size=${60} /></span>`)}</div>
      <p className="s-kick">${view.meta.title}</p><h1 className="s-mega">Quizet börjar</h1><p className="s-count">${Math.ceil(left / 1000)}</p><p className="s-lead">Snabba svar ger mer poäng</p>
    </div>`;
  }

  if ((q.phase === 'question' || q.phase === 'reveal') && r) {
    const rev = q.phase === 'reveal';
    const subj = byId(roster, r.subject);
    return html`<div className=${'s-round ' + q.phase}>
      <${Deco} seed=${q.idx} />
      ${rev && (r.guesses || []).some((g) => g.points > 0) && html`<${Confetti} n=${30} />`}
      <div className="s-top"><span>Runda ${q.idx + 1} av ${q.total}</span><span className="s-chip">${KIND[r.kind].label}</span><span>${rev ? '' : q.paused ? 'Pausat' : Math.ceil(left / 1000)}</span></div>
      ${!rev && html`<div className="s-timer"><i style=${{ width: (left / q.question_ms) * 100 + '%' }}></i></div>`}
      <div className="s-main">
        <div className="s-q">
          <p className="s-kick">${r.kind === 'closest' || r.kind === 'highest' ? KIND[r.kind].label : r.question}</p>
          ${r.kind === 'who_wrote' && html`<blockquote className="s-quote">${r.text}</blockquote>`}
          ${r.kind === 'whose_image' && html`<img className="s-img" src=${r.image} alt="" />`}
          ${r.kind === 'closest' && html`<h1 className="s-title">${r.question}</h1><p className="s-lead s-who"><${Avatar} p=${subj} size=${48} /> Gäller ${subj?.nickname}</p>`}
          ${r.kind === 'highest' && html`<h1 className="s-title">${r.question}</h1>`}
          ${r.kind === 'who_chose' && html`<h1 className="s-title">Vem valde ${r.option}?</h1>`}
        </div>
        ${rev && html`<${Reveal} r=${r} roster=${roster} />`}
      </div>
      ${!rev && html`<div className="s-guessers">${q.eligible.map((id) => {
        const p = byId(roster, id);
        const g = q.guessed.includes(id);
        return html`<div key=${id} className=${'s-g' + (g ? ' in' : '')}><${Avatar} p=${p} size=${44} />${g && html`<span className="l-tick">${Icon.check(12)}</span>`}</div>`;
      })}<span className="s-small">${q.guessed.length} av ${q.eligible.length} har gissat</span></div>`}
      ${rev && html`<div className="s-nextbar"><i style=${{ width: Math.min(100, (left / TIMING.reveal) * 100) + '%' }}></i></div>`}
      ${q.paused && html`<div className="s-paused">Pausat</div>`}
    </div>`;
  }

  if (q.phase === 'scores') {
    const top = q.ranking.slice(0, 8);
    const max = Math.max(1, ...top.map((x) => x.score));
    return html`<div className="s-scores">
      <${Deco} seed=${4} />
      <div className="s-nextbar"><i style=${{ width: Math.min(100, (left / TIMING.scores) * 100) + '%' }}></i></div>
      <h1 className="s-title">Ställning efter ${q.idx + 1} rundor</h1>
      <ol>${top.map((x) => {
        const p = byId(roster, x.id);
        return html`<li key=${x.id}><span className="s-pl">${x.place}</span><${Avatar} p=${p} size=${40} /><span className="s-nm">${p?.nickname}</span>
          <span className="s-bar"><i style=${{ width: (x.score / max) * 100 + '%' }}></i></span><b>${x.score}</b></li>`;
      })}</ol>
    </div>`;
  }

  if (q.phase === 'podium') return html`<${Podium} q=${q} roster=${roster} last=${view.meta.quiz_only} />`;
  return null;
}

function Reveal({ r, roster }) {
  const gs = r.guesses || [];
  if (r.kind === 'closest') {
    const ranked = gs.slice().sort((a, b) => Math.abs(a.value - r.value) - Math.abs(b.value - r.value)).slice(0, 3);
    return html`<div className="s-rev">
      <p className="s-kick">Svaret</p>
      <p className="s-mega">${r.value}<span className="s-unit"> ${r.unit}</span></p>
      <ol className="s-close">${ranked.map((g) => {
        const p = byId(roster, g.player_id);
        return html`<li key=${g.player_id}><${Avatar} p=${p} size=${36} /> ${p?.nickname} gissade ${g.value} <b>+${g.points}</b></li>`;
      })}</ol>
    </div>`;
  }
  if (r.kind === 'highest') {
    const rows = Object.entries(r.values).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...rows.map((x) => x[1]));
    const right = gs.filter((g) => g.points > 0).length;
    return html`<div className="s-rev">
      <ol className="s-high">${rows.map(([id, v]) => {
        const p = byId(roster, id);
        return html`<li key=${id} className=${r.correct.includes(id) ? 'top' : ''}><${Avatar} p=${p} size=${36} /><span className="s-nm">${p?.nickname}</span><span className="s-bar"><i style=${{ width: (v / max) * 100 + '%' }}></i></span><b>${v}</b></li>`;
      })}</ol>
      <p className="s-small">${right} av ${gs.length} gissade rätt</p>
    </div>`;
  }
  const correct = (r.correct || []).map((id) => byId(roster, id));
  const right = gs.filter((g) => g.points > 0);
  const fooled = Object.values(r.bluff || {}).reduce((a, b) => a + b, 0) / 25;
  return html`<div className="s-rev">
    <div className="s-who-big">${correct.map((p) => html`<${Avatar} key=${p?.id} p=${p} size=${120} />`)}</div>
    <h1 className="s-title">Det var ${correct.map((p) => p?.nickname).join(' och ')}!</h1>
    <p className="s-lead">${right.length} av ${gs.length} gissade rätt${fooled ? `, ${fooled} blev lurade` : ''}</p>
    <div className="s-avrow">${right.map((g) => html`<${Avatar} key=${g.player_id} p=${byId(roster, g.player_id)} size=${36} />`)}</div>
  </div>`;
}

function Podium({ q, roster, last }) {
  const top = q.ranking.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return html`<div className="s-podium">
    <${Confetti} n=${70} />
    <div className="p-left">
      <h1 className="s-title">Prispallen</h1>
      <div className="p-stands">${order.map((x) => {
        const p = byId(roster, x.id);
        return html`<div key=${x.id} className=${'p-st p' + x.place}><${Avatar} p=${p} size=${72} /><span className="p-nm">${p?.nickname}</span><div className="p-block"><b>${x.place}</b><span>${x.score}</span></div></div>`;
      })}</div>
    </div>
    <div className="p-right">
      <p className="s-kick">Utmärkelser</p>
      <ul className="p-awards">${(q.awards || []).map((a) => html`<li key=${a.key}>
        <span className="p-avs">${a.player_ids.map((id) => html`<${Avatar} key=${id} p=${byId(roster, id)} size=${34} />`)}</span>
        <span><b>${a.title}</b><small>${a.player_ids.map((id) => byId(roster, id)?.nickname).join(' och ')}${a.player_ids.length ? '. ' : ''}${a.desc}</small></span>
      </li>`)}</ul>
      <p className="s-small">${last ? 'Tack för i år! Gott nytt år.' : 'Tryck på nästa för att visa storyn.'}</p>
    </div>
  </div>`;
}
