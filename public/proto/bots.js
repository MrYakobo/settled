// Prototype only: fake players with believable answers, so the whole evening can be tested alone.
// Answers follow TEMPLATE_QUESTIONS order.

import { DECLINE } from '../shared/template.js';

const svg = (s) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);

function photo(label, a, b, c) {
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="300" cy="80" r="38" fill="#fff6c9" opacity=".9"/><path d="M0 230 Q90 150 170 210 T400 190 V300 H0Z" fill="${c}"/><path d="M0 260 Q120 220 230 255 T400 245 V300 H0Z" fill="#14121a" opacity=".35"/><text x="20" y="40" font-family="Arial" font-weight="700" font-size="22" fill="#fff">${label}</text></svg>`);
}
function musicCard(artist, song, bg) {
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="${bg}"/><text x="24" y="60" font-family="Arial" font-size="18" fill="#14121a">Min toppartist</text><text x="24" y="110" font-family="Arial Black,Arial" font-weight="900" font-size="34" fill="#14121a">${artist}</text><rect x="24" y="150" width="252" height="140" rx="12" fill="#14121a" opacity=".12"/><text x="24" y="330" font-family="Arial" font-size="16" fill="#14121a">Mest spelad</text><text x="24" y="360" font-family="Arial" font-weight="700" font-size="20" fill="#14121a">${song}</text></svg>`);
}
function face(bg, skin, hair) {
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/><circle cx="50" cy="58" r="26" fill="${skin}"/><path d="M24 52 Q26 24 50 24 Q76 24 76 52 Q66 36 50 38 Q34 36 24 52Z" fill="${hair}"/><circle cx="41" cy="58" r="3" fill="#14121a"/><circle cx="59" cy="58" r="3" fill="#14121a"/><path d="M42 69 Q50 75 58 69" stroke="#14121a" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="20" y="86" width="60" height="20" rx="10" fill="#14121a" opacity=".2"/></svg>`);
}

const H = 3600000, D = 24 * H;

// joinedAgo / submittedAgo in ms before "now"; edits = how many answers get changed after submit
export const BOTS = [
  {
    key: 'erik', nickname: 'Erik', avatar: face('#ffd23f', '#f1c7a5', '#4a2f1e'), joinedAgo: 12 * D, submittedAgo: 11 * D, edits: 0,
    answers: ['Kaos, kaffe, karriär', 'En smartklocka som bara visar fel tid', 'Vinkade tillbaka till någon som vinkade till personen bakom mig', '"Kan man frysa gräddfil"', 'Espresso Macchiato', '"Det är inte en fas, det är en livsstil"', 'Svarar på sms tre dagar senare', 'Pizza med ananas är fint', 'Fast and Fika', 3, 5, 8, 'Den som hänger i köket',
      photo('Lofoten', '#7fb7ff', '#d8ecff', '#2e5d4b'), 'Ni är bäst, men sluta skicka röstmeddelanden'],
  },
  {
    key: 'sara', nickname: 'Sara', avatar: null, joinedAgo: 9 * D, submittedAgo: 6 * D, edits: 2,
    answers: ['Flytt, flört, frihet', 'Ett klätterkort jag använde två gånger', 'Ramlade på tåget, rakt in i personen jag sen dejtade', '"Hur länge syns en lugg man klippt själv"', 'Pink Pony Club', '"Vi tar det på måndag"', 'Bokar tre saker samma kväll', 'Fredagsmys är överskattat', 'Kärlek på X2000', 10, 6, 9, 'Den som dansar på bordet',
      photo('Rom', '#ffb46b', '#ffe3c2', '#b0563b'), 'Följ med och klättra nån gång!'],
  },
  {
    key: 'mo', nickname: 'Mo', avatar: face('#00c2a8', '#a8724f', '#1b1b1b'), joinedAgo: 8 * D, submittedAgo: 8 * D - 4 * 60000, edits: 0,
    answers: ['Lugnt, varmt, oväntat', 'En hund. Okej, årets bästa köp också', 'Somnade under talet på brorsans bröllop', '"Varför äter hundar skor"', 'Tití Me Preguntó', '"Bror, lita på processen"', 'Kommer alltid tjugo minuter sent', 'Padel är bättre än tennis', 'Processen', 0, 4, 7, 'Den som somnar i soffan',
      photo('Istanbul', '#ff7a59', '#ffd0a8', '#7b3b2a'), 'Padel på tisdagar, inga ursäkter'],
  },
  {
    key: 'linnea', nickname: 'Linnea', avatar: null, joinedAgo: 7 * D, submitAt: [5, 1, 47], edits: 1,
    answers: ['Intensivt, lärorikt, sjukt', 'Salsaskor för 2000 kronor', 'Dansade på ett Teams-möte med kameran på', '"Kan man disputera i salsaklänning"', 'Dancing Queen', '"Är det ens en fredag om man inte dansar?"', 'Perfektionist, även på karaoke', 'ABBA är det bästa Sverige gjort', 'Doktor Salsa', 6, 3, 8, 'DJ:n som ingen bad om',
      photo('Havanna', '#2b4bff', '#9fb2ff', '#00c2a8'), 'Kom på salsa, jag lovar att det är kul'],
  },
  {
    key: 'oskar', nickname: 'Oskar', avatar: face('#2b4bff', '#f3d2b8', '#c99a5b'), joinedAgo: 20 * D, submittedAgo: 2 * H, edits: 0,
    answers: ['Jobb, jobb, semester', 'En golfbag som står i förrådet', 'Delade skärmen på ett möte med min Spotify-kö öppen', '"Hur gör man en pivottabell snabbt"', 'Mr. Brightside', '"Vi tar det offline"', 'Har en pivottabell för allt', 'Möten borde vara max 15 minuter', 'Mötet som kunde varit ett mejl', DECLINE, 9, 7, 'Den som går hem först',
      DECLINE, 'Tack för att ni står ut med mina Excel-skämt'],
  },
  {
    key: 'tove', nickname: 'Tove', avatar: face('#ff5a3c', '#e8b48f', '#e0703a'), joinedAgo: 10 * D, submittedAgo: 9 * D, edits: 0,
    answers: ['Spontant, högljutt, fint', 'En flygbiljett jag glömde använda', 'Tatuerade en citron. Den ser ut som en potatis', '"Får man bo i ett festivaltält"', 'Espresso Macchiato', '"Livet är för kort för tråkiga strumpor"', 'Bokar resor en lördagsmorgon', 'Roskilde slår allt', 'Citronen', 9, 7, 9, 'Den som dansar på bordet',
      photo('Roskilde', '#ff9ad5', '#ffd6ec', '#7a3fa0'), 'Malmö är inte så långt bort, kom och hälsa på'],
  },
];

// Answers the dev toolbar can fill in for "you", so you don't have to type everything each time.
export const SAMPLE_ME = ['Nytt, rörigt, bra', 'En soffa jag inte mätte', 'Sa "detsamma" när servitören sa smaklig måltid', '"Hur gör man en Kahoot"', 'Sverige', '"Det där tar vi i en spec"', 'Startar nya sidoprojekt innan de gamla är klara', 'Möten utan agenda borde vara olagliga', 'Specen som blev en app', 2, 6, 8, 'Den som hänger i köket',
  photo('Köpenhamn', '#ffd23f', '#fff1b8', '#ff5a3c'), 'Nästa år ses vi oftare'];

const STORY_CHOICES = ['named', 'named', 'named', 'anon'];

export function answersFor(list, questions, seed = 0) {
  return questions.map((q, i) => ({
    question_id: q.id,
    value: q.type === 'choice' && !q.options.includes(list[i]) ? q.options[(i + seed) % Math.max(1, q.options.length)] : list[i],
    show_in_story: STORY_CHOICES[(i + seed) % STORY_CHOICES.length],
  })).filter((a) => a.value !== undefined);
}

/** Joins and submits every bot through the normal message path, with back-dated timestamps. */
export function seedBots(room, storageFor) {
  const now = Date.now();
  BOTS.forEach((b, k) => {
    const token = 'bot-' + b.key;
    storageFor(token).set('device_token', token);
    room.dispatchAs(token, { type: 'join', nickname: b.nickname, avatar: b.avatar }, now - b.joinedAgo);
  });
  BOTS.forEach((b, k) => {
    const token = 'bot-' + b.key;
    const qs = room.state.questions;
    let at = now - (b.submittedAgo || 0);
    if (b.submitAt) {
      const d = new Date(now - b.submitAt[0] * D);
      d.setHours(b.submitAt[1], b.submitAt[2], 0, 0);
      at = d.getTime();
    }
    room.dispatchAs(token, { type: 'submit', answers: answersFor(b.answers, qs, k) }, at);
    for (let e = 0; e < b.edits; e++) {
      const i = (e * 7 + 2) % qs.length;
      if (qs[i].type !== 'text') continue;
      room.dispatchAs(token, { type: 'submit', answers: [{ question_id: qs[i].id, value: b.answers[i] + (e % 2 ? '' : '!'), show_in_story: 'named' }] }, at + (e + 1) * H);
    }
  });
}

/** Bots guess on their own during the quiz. About 55 % right, at random speed. */
export function startBotLoop(room) {
  const plan = new Map();
  return setInterval(() => {
    const s = room.state;
    const q = s?.quiz;
    if (!q || q.phase !== 'question' || q.paused) return;
    const r = s.rounds[q.idx];
    for (const b of BOTS) {
      const token = 'bot-' + b.key;
      const p = s.players.find((x) => x.device_token === token);
      if (!p) continue;
      const key = r.id + token;
      if (!plan.has(key)) plan.set(key, q.phase_started_at + 1500 + Math.random() * Math.min(q.question_ms - 2500, 11000));
      if (Date.now() < plan.get(key)) continue;
      if (s.guesses.some((g) => g.round_id === r.id && g.player_id === p.id)) continue;
      let value;
      if (r.kind === 'closest') {
        const sc = s.questions.find((x) => x.id === r.question_id)?.scale || [r.payload.value];
        value = sc[Math.max(0, Math.min(sc.length - 1, sc.indexOf(r.payload.value) + Math.round((Math.random() - 0.5) * 4)))];
      }
      else {
        const right = r.kind === 'who_chose' ? r.payload.choosers : r.kind === 'highest' ? r.payload.top : [r.subject];
        const others = s.players.map((x) => x.id).filter((id) => id !== p.id);
        value = Math.random() < 0.55 ? right[Math.floor(Math.random() * right.length)] : others[Math.floor(Math.random() * others.length)];
        if (value === p.id) value = others[0];
      }
      room.dispatchAs(token, { type: 'guess', round_id: r.id, value });
    }
  }, 300);
}
