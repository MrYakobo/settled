// The group's Wrapped afterwards. Same component on phones and on the TV.
// Every slide has its own format, slides advance by themselves, hold to pause, tap left or right to skip.
// Sizes are in em, so the TV only changes the base font size.

import { html, useState, useEffect, useMemo, useRef, Avatar, byId, fmtDate, Deco, Shape, SHAPE_KEYS, Confetti, useCountUp } from './lib.js';

const BG = [
  ['#ff5a3c', '#14121a'], ['#2b4bff', '#ffffff'], ['#c6f432', '#14121a'], ['#14121a', '#ffffff'],
  ['#ff9ad5', '#14121a'], ['#ffd23f', '#14121a'], ['#00c2a8', '#14121a'],
];
const TEXT_FORMATS = ['stickers', 'hero', 'bubbles', 'marquee'];
const CARD_COLORS = ['#c6f432', '#ff9ad5', '#ffd23f', '#00c2a8', '#ff5a3c', '#2b4bff'];

function buildSlides(story, me) {
  const out = [{ kind: 'intro', dur: 6500 }];
  let t = 0;
  story.sections.forEach((sec, i) => {
    if (sec.type === 'number') out.push({ kind: 'bars', sec, dur: 8000 });
    else if (sec.type === 'choice') out.push({ kind: 'poll', sec, dur: 7500 });
    else if (sec.type === 'image') out.push({ kind: 'polaroids', sec, dur: 8500 });
    else if (i === 0) out.push({ kind: 'cloud', sec, dur: 7000 });
    else out.push({ kind: TEXT_FORMATS[t++ % TEXT_FORMATS.length], sec, dur: 5500 + Math.min(sec.items.length, 8) * 600 });
  });
  if (story.rounds) out.push({ kind: 'receipt', dur: 8500 });
  if (story.awards.length) out.push({ kind: 'cards', dur: 6000 + story.awards.length * 700 });
  if (story.ranking.length) out.push({ kind: 'podium', dur: 8000 });
  if (me) out.push({ kind: 'you', dur: 0 });
  else out.push({ kind: 'end', dur: 0 });
  return out;
}

export function Story({ story, tv = false, me = null }) {
  const slides = useMemo(() => buildSlides(story, me), [story, me?.id]);
  const [i, setI] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [held, setHeld] = useState(false);
  const down = useRef(null);
  const s = slides[i];
  const go = (d) => {
    setI((x) => Math.max(0, Math.min(slides.length - 1, x + d)));
    setElapsed(0);
  };

  useEffect(() => {
    if (held || !s.dur) return;
    const t = setInterval(() => setElapsed((e) => e + 100), 100);
    return () => clearInterval(t);
  }, [held, i, s.dur]);
  useEffect(() => {
    if (s.dur && elapsed >= s.dur) go(1);
  }, [elapsed]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'ArrowRight' || e.key === ' ') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [slides.length]);

  // Short tap = skip, long press = pause (like stories).
  const onDown = (e) => {
    if (e.target.closest('button')) return;
    down.current = { t: Date.now(), x: e.clientX, w: e.currentTarget.getBoundingClientRect() };
    setHeld(true);
  };
  const onUp = () => {
    setHeld(false);
    const d = down.current;
    down.current = null;
    if (!d || Date.now() - d.t > 280) return;
    go(d.x - d.w.left < d.w.width * 0.3 ? -1 : 1);
  };

  const [bg, ink] = BG[i % BG.length];
  return html`<div className=${'story' + (tv ? ' tv-story' : '')} style=${{ background: bg, color: ink, '--bg': bg, '--ink': ink }}
      onPointerDown=${onDown} onPointerUp=${onUp} onPointerLeave=${() => held && setHeld(false)}>
    <${Deco} seed=${i} />
    <div className="sbars">${slides.map((x, k) => html`<i key=${k}><b style=${{ width: (k < i ? 100 : k > i ? 0 : x.dur ? Math.min(100, (elapsed / x.dur) * 100) : 100) + '%' }}></b></i>`)}</div>
    <div className=${'sbody k-' + s.kind} key=${i}>${render(s, story, me)}</div>
    ${held && html`<div className="spaused">Pausad</div>`}
    <div className="snav"><button onClick=${() => go(-1)} aria-label="Föregående">‹</button><button onClick=${() => go(1)} aria-label="Nästa">›</button></div>
  </div>`;
}

function Count({ to, delay = 300, dur = 1200 }) {
  return useCountUp(to, { delay, dur });
}

const Who = ({ who }) => html`<span className="who">${who ? html`<${Avatar} p=${who} size=${22} /> ${who.nickname}` : 'Anonym'}</span>`;

function render(s, story, me) {
  const sec = s.sec;
  const head = sec && html`<p className="kick">${sec.section}</p><h2 className="mid">${sec.question}</h2>`;

  switch (s.kind) {
    case 'intro':
      return html`<div className="sl center">
        <p className="kick">Det här var</p>
        <h1 className="mega">${story.title}</h1>
        <div className="stack-avs">${story.players.map((p, k) => html`<span key=${p.id} style=${{ animationDelay: 0.4 + k * 0.08 + 's' }}><${Avatar} p=${p} size=${54} /></span>`)}</div>
        <div className="statrow">
          <span><b><${Count} to=${story.submitted} /></b>personer</span>
          <span><b><${Count} to=${story.words} /></b>ord</span>
          ${story.guesses > 0 && html`<span><b><${Count} to=${story.guesses} /></b>gissningar</span>`}
        </div>
      </div>`;

    case 'cloud': {
      const words = sec.items.flatMap((it) => String(it.value).split(/[,.]+|\soch\s/).map((w) => w.trim()).filter(Boolean)).slice(0, 24);
      return html`<div className="sl">
        ${head}
        <div className="cloud">${words.map((w, k) => html`<span key=${k} style=${{ fontSize: 1 + ((k * 7) % 5) * 0.28 + 'em', transform: `rotate(${((k * 37) % 13) - 6}deg)`, animationDelay: 0.3 + k * 0.07 + 's' }}>${w}</span>`)}</div>
      </div>`;
    }

    case 'stickers':
      return html`<div className="sl">
        ${head}
        <ul className="stickers">${sec.items.slice(0, 8).map((it, k) => html`<li key=${k} style=${{ '--r': ((k * 29) % 9) - 4 + 'deg', animationDelay: 0.35 + k * 0.12 + 's' }}>
          <span className="sv">${it.value}</span><${Who} who=${it.who} />
        </li>`)}</ul>
      </div>`;

    case 'hero': {
      const items = sec.items;
      const hero = items.reduce((a, b) => (String(b.value).length > String(a.value).length ? b : a), items[0]);
      const rest = items.filter((x) => x !== hero);
      return html`<div className="sl">
        <p className="kick">${sec.question}</p>
        <blockquote className="heroq">${hero.value}</blockquote>
        <${Who} who=${hero.who} />
        ${rest.length > 0 && html`<div className="band"><div className="track">${[...rest, ...rest].map((it, k) => html`<span key=${k}>${it.value}<i>${it.who ? it.who.nickname : 'Anonym'}</i></span>`)}</div></div>`}
      </div>`;
    }

    case 'bubbles':
      return html`<div className="sl">
        ${head}
        <ul className="bubbles">${sec.items.slice(0, 7).map((it, k) => html`<li key=${k} className=${k % 2 ? 'r' : ''} style=${{ animationDelay: 0.4 + k * 0.45 + 's' }}>
          ${it.who ? html`<${Avatar} p=${it.who} size=${30} />` : html`<span className="anon">?</span>`}
          <span className="bb">${it.value}</span>
        </li>`)}</ul>
      </div>`;

    case 'marquee':
      return html`<div className="sl wide">
        <div className="mq-head">${head}</div>
        <div className="mqs">${sec.items.slice(0, 4).map((it, k) => html`<div key=${k} className=${'band big' + (k % 2 ? ' rev' : '')} style=${{ '--d': 40 + (k % 3) * 8 + 's' }}>
          <div className="track">${[0, 1, 2, 3].map((n) => html`<span key=${n}>${it.value}<i>${it.who ? it.who.nickname : 'Anonym'}</i></span>`)}</div>
        </div>`)}</div>
      </div>`;

    case 'bars': {
      const rows = sec.items.slice().sort((a, b) => b.value - a.value);
      const max = Math.max(1, ...rows.map((r) => r.value));
      return html`<div className="sl">
        ${head}
        <ol className="race">${rows.map((it, k) => html`<li key=${k} className=${k === 0 ? 'top' : ''} style=${{ animationDelay: 0.3 + k * 0.1 + 's' }}>
          <span className="rw">${it.who ? html`<${Avatar} p=${it.who} size=${30} />` : html`<span className="anon">?</span>`}</span>
          <span className="rbar"><i style=${{ width: (it.value / max) * 100 + '%', animationDelay: 0.6 + k * 0.1 + 's' }}></i></span>
          <b><${Count} to=${it.value} delay=${600 + k * 100} /></b>
        </li>`)}</ol>
        ${rows[0]?.who && html`<p className="sub">${rows[0].who.nickname} toppar med ${rows[0].value} ${sec.unit || ''}</p>`}
      </div>`;
    }

    case 'poll': {
      const by = {};
      for (const it of sec.items) (by[it.value] ??= []).push(it.who);
      const opts = Object.entries(by).sort((a, b) => b[1].length - a[1].length);
      return html`<div className="sl">
        ${head}
        <ul className="poll">${opts.map(([o, whos], k) => html`<li key=${o} className=${k === 0 ? 'top' : ''} style=${{ animationDelay: 0.3 + k * 0.15 + 's' }}>
          <span className="po">${o}</span>
          <span className="pavs">${whos.map((w, n) => (w ? html`<${Avatar} key=${n} p=${w} size=${28} />` : html`<span key=${n} className="anon">?</span>`))}</span>
        </li>`)}</ul>
      </div>`;
    }

    case 'polaroids':
      return html`<div className="sl">
        <p className="kick">${sec.question}</p>
        <div className="pile">${sec.items.slice(0, 6).map((it, k) => html`<figure key=${k} style=${{ '--r': ((k * 47) % 22) - 11 + 'deg', '--x': ((k * 31) % 50) - 25 + '%', '--y': ((k * 17) % 30) - 15 + '%', animationDelay: 0.3 + k * 0.35 + 's' }}>
          <img src=${it.value} alt="" /><figcaption>${it.who ? it.who.nickname : 'Anonym'}</figcaption>
        </figure>`)}</div>
      </div>`;

    case 'receipt': {
      const r = story.ranking;
      const correct = r.reduce((a, x) => a + x.correct, 0);
      const fooled = r.reduce((a, x) => a + x.fooled, 0);
      const name = (id) => byId(story.players, id)?.nickname || '';
      const bluffer = r.slice().sort((a, b) => b.fooled - a.fooled)[0];
      const lines = [
        ['Rundor', story.rounds], ['Gissningar', story.guesses], ['Rätta gissningar', correct], ['Lurade gissningar', fooled],
        ['Träffsäkerhet', story.guesses ? Math.round((correct / story.guesses) * 100) + ' %' : '-'],
        ['Ord i formuläret', story.words], ['Bäst bluffare', bluffer?.fooled ? name(bluffer.id) : '-'], ['Vinnare', name(r[0]?.id)],
      ];
      return html`<div className="sl center">
        <p className="kick">Kvittot på kvällen</p>
        <div className="receipt"><h3>${story.title.toUpperCase()}</h3><p className="rc-sub">Quiz, ${story.players.length} spelare</p><hr />
          ${lines.map(([a, b], k) => html`<div key=${a} className="rl" style=${{ animationDelay: 0.4 + k * 0.18 + 's' }}><span>${a}</span><span>${b}</span></div>`)}
          <hr /><div className="rl tot"><span>TACK FÖR I ÅR</span><span>${story.ranking[0]?.score || 0} p</span></div>
        </div>
      </div>`;
    }

    case 'cards':
      return html`<div className="sl">
        <p className="kick">Utmärkelser</p>
        <h2 className="mid">Årets priser</h2>
        <div className="tcards">${story.awards.map((a, k) => {
          const p = a.player_ids.map((id) => byId(story.players, id)).filter(Boolean);
          const c = CARD_COLORS[k % CARD_COLORS.length];
          return html`<div key=${a.key} className="tcard" style=${{ background: c, color: c === '#2b4bff' ? '#fff' : '#14121a', animationDelay: 0.3 + k * 0.2 + 's' }}>
            <span className="tsh"><${Shape} kind=${SHAPE_KEYS[k % SHAPE_KEYS.length]} size=${16} /></span>
            <b>${a.title}</b>
            <span className="tline">${p.map((x) => html`<${Avatar} key=${x.id} p=${x} size=${26} />`)}<small>${p.map((x) => x.nickname).join(' och ')}</small></span>
            <em>${a.desc}</em>
          </div>`;
        })}</div>
      </div>`;

    case 'podium': {
      const top = story.ranking.slice(0, 3);
      return html`<div className="sl center">
        <${Confetti} n=${40} />
        <p className="kick">Quizet</p><h2 className="mid">Prispallen</h2>
        <div className="spod">${[top[1], top[0], top[2]].filter(Boolean).map((x) => {
          const p = byId(story.players, x.id);
          return html`<div key=${x.id} className=${'sp p' + x.place}><${Avatar} p=${p} size=${x.place === 1 ? 70 : 54} /><span>${p?.nickname}</span><div><b>${x.place}</b><small>${x.score} p</small></div></div>`;
        })}</div>
      </div>`;
    }

    case 'you': {
      const mine = story.ranking.find((x) => x.id === me.id);
      const awards = story.awards.filter((a) => a.player_ids.includes(me.id));
      const first = story.sections[0];
      const three = me.answers?.find((a) => a.question_id === first?.qid)?.value;
      return html`<div className="sl center">
        <p className="kick">Ditt år, enligt gänget</p>
        <div className="youcard">
          <${Avatar} p=${me} size=${96} />
          <h2 className="mid">${me.nickname}</h2>
          ${three && html`<p className="three">${three}</p>`}
          <div className="ystats">
            ${mine && html`<span><b>${mine.place}:a</b>plats</span><span><b>${mine.score}</b>poäng</span><span><b>${mine.fooled}</b>lurade</span>`}
          </div>
          ${awards.map((a) => html`<p key=${a.key} className="yaward">${a.title}</p>`)}
          <p className="ybrand">${story.title}</p>
        </div>
        <p className="sub">Ta en skärmdump och skicka i gruppen. Allt raderas ${fmtDate(story.delete_at)}.</p>
      </div>`;
    }

    default:
      return html`<div className="sl center">
        <h1 className="mega">Vi ses nästa år.</h1>
        <p className="sub">Allt raderas ${fmtDate(story.delete_at)}.</p>
      </div>`;
  }
}
