// Sound for the TV. Only the TV plays sound (like Kahoot). Phones stay quiet and vibrate where supported.
// Effects: Kenney "Interface Sounds" (CC0) in audio/sfx. Music: audio/music/*.mp3 if present.
// Anything missing falls back to a small Web Audio synth, so the app always has sound.

let ctx = null;
let master = null;
let enabled = false;
let current = null;
let timer = null;
let noiseBuf = null;
let loading = null;
let musicSrc = null;
let musicGain = null;
const buffers = {};

const SFX = ['tick', 'last-tick', 'join', 'start', 'correct', 'wrong', 'hit', 'scores', 'win'];
const MUSIC_FILES = ['lobby', 'question', 'podium'];

async function load(name, url) {
  try {
    const r = await fetch(url);
    if (!r.ok) return;
    buffers[name] = await ctx.decodeAudioData(await r.arrayBuffer());
  } catch {}
}
function loadAll() {
  loading ??= Promise.all([
    ...SFX.map((n) => load(n, new URL(`../audio/sfx/${n}.mp3`, import.meta.url))),
    ...MUSIC_FILES.map((n) => load('music:' + n, new URL(`../audio/music/${n}.mp3`, import.meta.url))),
  ]);
  return loading;
}
/** Plays a loaded file. Returns false if it isn't there, so the caller can synthesize instead. */
function sample(name, t, vol = 1) {
  const b = buffers[name];
  if (!b) return false;
  const s = ctx.createBufferSource();
  s.buffer = b;
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(g);
  g.connect(master);
  s.start(t);
  return true;
}

function ensure() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

function tone(freq, start, dur, { type = 'square', vol = 0.2, slide = 0, attack = 0.005, dest = master } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(vol, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g);
  g.connect(dest);
  o.start(start);
  o.stop(start + dur + 0.05);
}

function noise(start, dur, vol = 0.2, freq = 1000, kind = 'highpass') {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = kind;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(start);
  s.stop(start + dur + 0.05);
}

const N = (n) => 440 * 2 ** ((n - 69) / 12); // midi note to Hz

const FX = {
  tick: (t) => sample('tick', t, 0.8) || tone(1400, t, 0.05, { vol: 0.07 }),
  lastTick: (t) => sample('last-tick', t) || tone(1800, t, 0.09, { vol: 0.1 }),
  join: (t) => sample('join', t) || (tone(N(76), t, 0.09, { type: 'triangle', vol: 0.18 }), tone(N(83), t + 0.07, 0.14, { type: 'triangle', vol: 0.18 })),
  start: (t) => sample('start', t) || (tone(N(55), t, 0.4, { type: 'sawtooth', vol: 0.09, slide: 4 }), noise(t, 0.35, 0.06, 3000), tone(N(79), t + 0.32, 0.25, { type: 'square', vol: 0.12 })),
  reveal: (t) => {
    // Drum roll is synthesized (no CC0 drum roll in the pack), then the hit.
    for (let i = 0; i < 14; i++) noise(t + i * 0.045, 0.04, 0.05 + i * 0.012, 900, 'bandpass');
    const hit = t + 0.66;
    noise(hit, 0.7, 0.2, 4000);
    tone(N(36), hit, 0.6, { type: 'sine', vol: 0.45, slide: 0.5 });
    if (!sample('hit', hit)) [72, 76, 79].forEach((m) => tone(N(m), hit, 0.8, { type: 'triangle', vol: 0.11 }));
  },
  correct: (t) => sample('correct', t) || (tone(N(76), t, 0.12, { type: 'triangle', vol: 0.22 }), tone(N(83), t + 0.1, 0.3, { type: 'triangle', vol: 0.22 })),
  wrong: (t) => sample('wrong', t) || tone(150, t, 0.4, { type: 'sawtooth', vol: 0.12, slide: 0.7 }),
  scores: (t) => sample('scores', t) || [60, 64, 67, 72].forEach((m, i) => tone(N(m), t + i * 0.08, 0.2, { type: 'square', vol: 0.08 })),
  fanfare: (t) => {
    sample('win', t);
    if (buffers['music:podium']) return;
    [60, 64, 67, 72, 67, 72].forEach((m, i) => tone(N(m), t + i * 0.13, 0.22, { type: 'square', vol: 0.1 }));
    const c = t + 0.85;
    [60, 64, 67, 72, 76].forEach((m) => tone(N(m), c, 1.8, { type: 'triangle', vol: 0.09 }));
    tone(N(36), c, 1.6, { type: 'sine', vol: 0.4 });
    noise(c, 1.2, 0.18, 5000);
  },
};

// ---------- music: tiny step sequencer ----------

const SONGS = {
  // Laid-back lobby groove
  lobby: {
    bpm: 104,
    step(i, t, len) {
      const bar = Math.floor(i / 16) % 4;
      const roots = [57, 53, 48, 55]; // A F C G
      const chord = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]][bar];
      const s = i % 16;
      if (s % 4 === 0) tone(N(roots[bar] - 24), t, len * 3, { type: 'sine', vol: 0.32 });
      if (s % 4 === 2) noise(t, 0.05, 0.05, 7000);
      if ([0, 3, 6, 10, 12].includes(s)) tone(N(chord[s % 3] + 12), t, len * 1.6, { type: 'triangle', vol: 0.07 });
      if (s === 8) noise(t, 0.12, 0.09, 1800, 'bandpass');
    },
  },
  // Driving countdown music while people guess
  question: {
    bpm: 150,
    step(i, t, len) {
      const s = i % 16;
      const bar = Math.floor(i / 16) % 2;
      const bass = bar ? [45, 45, 48, 45] : [45, 45, 43, 45];
      if (s % 2 === 0) tone(N(bass[(s / 2) % 4] - 12), t, len * 1.4, { type: 'square', vol: 0.07 });
      if (s % 4 === 0) tone(N(33), t, 0.12, { type: 'sine', vol: 0.4, slide: 0.5 });
      if (s % 2 === 1) noise(t, 0.03, 0.035, 8000);
      if (s === 4 || s === 12) noise(t, 0.1, 0.08, 1500, 'bandpass');
      if (s % 8 === 6) tone(N(bar ? 81 : 79), t, len * 1.2, { type: 'triangle', vol: 0.05 });
    },
  },
};

function startMusic(kind) {
  const file = buffers['music:' + kind];
  if (file) {
    current = kind;
    musicGain = ctx.createGain();
    musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    musicGain.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.6);
    musicGain.connect(master);
    musicSrc = ctx.createBufferSource();
    musicSrc.buffer = file;
    musicSrc.loop = kind !== 'podium';
    musicSrc.connect(musicGain);
    musicSrc.start();
    return;
  }
  const song = SONGS[kind];
  if (!song) return;
  current = kind;
  const len = 60 / song.bpm / 4;
  let i = 0;
  let next = ctx.currentTime + 0.08;
  timer = setInterval(() => {
    while (next < ctx.currentTime + 0.25) {
      song.step(i, next, len);
      next += len;
      i++;
    }
  }, 60);
}

function stopMusic() {
  clearInterval(timer);
  timer = null;
  current = null;
  if (musicSrc) {
    const src = musicSrc, g = musicGain;
    g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    src.stop(ctx.currentTime + 0.45);
    musicSrc = null;
    musicGain = null;
  }
}

export const sound = {
  get enabled() {
    return enabled;
  },
  /** Must be called from a click (browsers block audio until then). */
  enable() {
    ensure();
    if (!ctx) return;
    ctx.resume();
    enabled = true;
    // When files have loaded, restart whatever is playing so the real track replaces the synth.
    loadAll().then(() => {
      if (current && buffers['music:' + current]) {
        const k = current;
        stopMusic();
        startMusic(k);
      }
    });
  },
  disable() {
    enabled = false;
    stopMusic();
  },
  play(name) {
    if (!enabled || !ctx) return;
    FX[name]?.(ctx.currentTime + 0.01);
  },
  music(kind) {
    if (!enabled || !ctx) return stopMusic();
    if (current === kind) return;
    stopMusic();
    if (kind) startMusic(kind);
  },
};

export const buzz = (pattern) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {}
};
