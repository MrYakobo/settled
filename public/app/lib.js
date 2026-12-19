// Shared UI helpers. React comes from the page as a global; htm stands in for JSX so this runs without a build.
// Real app: `import React from 'react'` and convert html`` templates to JSX. Logic stays the same.

const React = window.React;
export const html = window.htm.bind(React.createElement);
export const { useState, useEffect, useRef, useMemo, useCallback } = React;

// ---------- connection ----------

/** Subscribes to a PartySocket-like socket. The server only ever sends {type:'state'} and {type:'error'}. */
export function useRoom(socket) {
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let t;
    const on = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'state') setView(m.view);
      if (m.type === 'error') {
        setError(m.message);
        clearTimeout(t);
        t = setTimeout(() => setError(null), 3500);
      }
    };
    socket.addEventListener('message', on);
    return () => {
      socket.removeEventListener('message', on);
      clearTimeout(t);
    };
  }, [socket]);
  const send = useCallback((m) => socket.send(JSON.stringify(m)), [socket]);
  return { view, send, error };
}

// ---------- device storage ----------

/** localStorage with a prefix, so each simulated phone in the prototype has its own. Real app: prefix 'settled:'. */
export function createStorage(prefix) {
  const k = (x) => prefix + x;
  return {
    get(x) {
      try {
        const v = localStorage.getItem(k(x));
        return v ? JSON.parse(v) : null;
      } catch {
        return null;
      }
    },
    set(x, v) {
      try {
        localStorage.setItem(k(x), JSON.stringify(v));
      } catch {}
    },
    del(x) {
      try {
        localStorage.removeItem(k(x));
      } catch {}
    },
    clear() {
      try {
        Object.keys(localStorage).filter((key) => key.startsWith(prefix)).forEach((key) => localStorage.removeItem(key));
      } catch {}
    },
  };
}

export function newToken() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return 'd-' + [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- images ----------

/**
 * Resizes and re-encodes to JPEG in the browser, which also strips EXIF and turns
 * iPhone HEIC photos into plain JPEG. Returns a Blob.
 */
async function decode(file) {
  // createImageBitmap applies EXIF rotation and decodes HEIC in Safari. Fall back to <img>.
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {}
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await (img.decode ? img.decode() : new Promise((res, rej) => { img.onload = res; img.onerror = rej; }));
    return img;
  } catch {
    throw new Error('Bilden gick inte att öppna. Prova en annan bild eller ta en skärmdump av den.');
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function fileToImage(file, { max = 1000, square = false, quality = 0.82 } = {}) {
  const img = await decode(file);
  let sw = img.width || img.naturalWidth, sh = img.height || img.naturalHeight, sx = 0, sy = 0;
  if (!sw || !sh) throw new Error('Bilden gick inte att öppna. Prova en annan bild.');
  if (square) {
    const m = Math.min(sw, sh);
    sx = (sw - m) / 2;
    sy = (sh - m) / 2;
    sw = sh = m;
  }
  const scale = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; // transparent PNGs get a white background instead of black
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  img.close?.();
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
  if (!blob) throw new Error('Bilden gick inte att göra om. Prova en annan bild.');
  return blob;
}

const toDataUrl = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = rej;
  r.readAsDataURL(blob);
});

// Where images end up. Prototype: keep a data URL. Production: main.js swaps in an upload to R2.
let imageStore = (blob) => toDataUrl(blob);
export const setImageStore = (fn) => {
  imageStore = fn;
};
/** Resize, then store. Returns the value to send to the server (a data URL or an /img/ path). */
export async function pickImage(file, opts) {
  return imageStore(await fileToImage(file, opts), opts);
}

// ---------- small components ----------

const COLORS = ['#ff5a3c', '#2b4bff', '#c6f432', '#ff9ad5', '#ffd23f', '#00c2a8'];
export const colorFor = (s) => {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
};
export const inkOn = (c) => (c === '#2b4bff' ? '#fff' : '#14121a');
export const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export function Avatar({ p, size = 40 }) {
  if (!p) return null;
  const st = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  if (p.avatar) return html`<img className="av" src=${p.avatar} alt="" style=${st} />`;
  const c = colorFor(p.nickname);
  return html`<span className="av" style=${{ ...st, background: c, color: inkOn(c) }}>${initials(p.nickname)}</span>`;
}

export function Modal({ title, children, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return html`<div className="modal" onClick=${(e) => e.target === e.currentTarget && onClose()}>
    <div className="sheet" role="dialog" aria-modal="true" aria-label=${title}>
      <h3>${title}</h3>
      ${children}
    </div>
  </div>`;
}

export const Icon = {
  check: (s = 16) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>`,
  back: (s = 20) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>`,
  menu: (s = 20) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>`,
  up: (s = 16) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>`,
  down: (s = 16) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>`,
  x: (s = 16) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>`,
  pause: (s = 20) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>`,
  play: (s = 20) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>`,
  next: (s = 20) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="currentColor" aria-hidden="true"><path d="M6 5v14l9-7zM16 5h2v14h-2z" /></svg>`,
  camera: (s = 22) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>`,
};

// ---------- time and text ----------

export function useNow(ms = 250) {
  const [n, setN] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setN(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return n;
}

export const timeLeft = (q, now) => (q.paused ? q.remaining || 0 : Math.max(0, (q.ends_at || now) - now));
export const fmtWhen = (t) => new Date(t).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const fmtDate = (t) => new Date(t).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long' });

export const ACTION_TEXT = {
  rename: 'bytte namn på eventet',
  join: 'gick med', submit: 'skickade in', edit_answers: 'ändrade sina svar', edit_questions: 'ändrade frågorna',
  close: 'stängde formuläret', reopen: 'öppnade formuläret igen', drop_round: 'tog bort en runda', start: 'startade quizet',
};

export const KIND = {
  who_wrote: { label: 'Vem skrev det?', prompt: 'Vem skrev det här?' },
  whose_image: { label: 'Vems bild?', prompt: 'Vems bild är det här?' },
  closest: { label: 'Gissa siffran', prompt: 'Gissa siffran' },
  highest: { label: 'Vem har högst?', prompt: 'Vem har högst?' },
  who_chose: { label: 'Vem valde det?', prompt: 'Vem valde det här?' },
};

export const byId = (list, id) => list.find((x) => x.id === id);

// ---------- look and feel ----------

// [background, text, primary button background, primary button text]
export const TONES = {
  coral: ['#ff5a3c', '#14121a', '#14121a', '#ffffff'],
  blue: ['#2b4bff', '#ffffff', '#c6f432', '#14121a'],
  lime: ['#c6f432', '#14121a', '#14121a', '#ffffff'],
  pink: ['#ff9ad5', '#14121a', '#14121a', '#ffffff'],
  sun: ['#ffd23f', '#14121a', '#14121a', '#ffffff'],
  teal: ['#00c2a8', '#14121a', '#14121a', '#ffffff'],
  ink: ['#14121a', '#ffffff', '#c6f432', '#14121a'],
};
export const TONE_CYCLE = ['coral', 'blue', 'lime', 'pink', 'sun', 'teal'];
export const toneStyle = (k) => {
  const [bg, fg, pb, pf] = TONES[k] || TONES.coral;
  return { '--bg': bg, '--fg': fg, '--pb': pb, '--pf': pf };
};

const SHAPES = {
  triangle: 'M12 2.5 22.5 20.5h-21z',
  diamond: 'M12 1.5 22.5 12 12 22.5 1.5 12z',
  circle: null,
  square: 'M3.5 3.5h17v17h-17z',
  star: 'M12 1.8l3 6.4 7 .8-5.2 4.8 1.4 6.9L12 17.3l-6.2 3.4 1.4-6.9L2 9l7-.8z',
  hex: 'M7 2.5h10l5.5 9.5-5.5 9.5H7L1.5 12z',
};
export const SHAPE_KEYS = Object.keys(SHAPES);

export function Shape({ kind, size = 22, fill = 'currentColor' }) {
  return html`<svg viewBox="0 0 24 24" width=${size} height=${size} aria-hidden="true">
    ${kind === 'circle' ? html`<circle cx="12" cy="12" r="10.5" fill=${fill} />` : html`<path d=${SHAPES[kind] || SHAPES.square} fill=${fill} />`}
  </svg>`;
}

/** Big drifting shapes behind a screen, Wrapped style. */
export function Deco({ seed = 0 }) {
  const k = [0, 2, 4].map((o) => SHAPE_KEYS[(seed + o) % SHAPE_KEYS.length]);
  return html`<div className="deco" aria-hidden="true">
    <span className="d1"><${Shape} kind=${k[0]} size=${220} /></span>
    <span className="d2"><${Shape} kind=${k[1]} size=${110} /></span>
    <span className="d3"><${Shape} kind=${k[2]} size=${64} /></span>
  </div>`;
}

const CONFETTI_COLORS = ['#ff5a3c', '#2b4bff', '#c6f432', '#ff9ad5', '#ffd23f', '#00c2a8', '#ffffff'];
export function Confetti({ n = 40 }) {
  const pieces = useMemo(() => Array.from({ length: n }, (_, i) => ({
    l: Math.random() * 100, d: Math.random() * 0.7, r: Math.random() * 360,
    c: CONFETTI_COLORS[i % CONFETTI_COLORS.length], s: 7 + Math.random() * 8, t: 1.8 + Math.random() * 1.4,
  })), [n]);
  return html`<div className="confetti" aria-hidden="true">${pieces.map((p, i) => html`<i key=${i} style=${{ left: p.l + '%', background: p.c, width: p.s + 'px', height: p.s * 1.5 + 'px', animationDelay: p.d + 's', animationDuration: p.t + 's', '--r': p.r + 'deg' }}></i>`)}</div>`;
}

Icon.pencil = (s = 18) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" /></svg>`;
Icon.tv = (s = 20) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M12 17v4" /></svg>`;
Icon.soundOn = (s = 20) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11" /></svg>`;
Icon.soundOff = (s = 20) => html`<svg viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d="M17 9l5 6M22 9l-5 6" /></svg>`;

/** Counts a number up with an ease-out, Wrapped style. */
export function useCountUp(to, { from = 0, delay = 0, dur = 900 } = {}) {
  const [v, setV] = useState(from);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setV(to);
    let raf;
    const t0 = performance.now() + delay;
    const f = (t) => {
      const p = Math.max(0, Math.min(1, (t - t0) / dur));
      setV(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [to, from]);
  return v;
}
