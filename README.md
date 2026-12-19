# Settled

Gängets år som ett quiz. Alla svarar på frågor i förväg, på festen blir svaren ett quiz på allas mobiler med prispall, och efteråt får gänget en egen Wrapped.

## Köra lokalt

```bash
npm install
npm run dev          # http://localhost:8787
```

- `/` skapa ett event
- `/e/{id}` mobilen
- `/e/{id}/screen` tv:n
- `/prototyp.html` prototypen med botar och testverktyg (ingen server behövs)

Tester:

```bash
npm test                     # spellogiken utan server
node test/e2e.mjs            # hela kvällen mot en körande `npm run dev`
```

## Driftsätta på Cloudflare

1. Logga in: `npx wrangler login`
2. Skapa bucketen för bilder: `npx wrangler r2 bucket create settled-images`
3. Sätt en livscykelregel som extra säkerhet (raderar bilder äldre än 35 dagar):
   `npx wrangler r2 bucket lifecycle add settled-images radera-gamla --expire-days 35`
4. Driftsätt: `npm run deploy`
5. Valfritt: koppla en egen domän under Workers → settled → Settings → Domains.

Allt ryms i gratisplanen: Durable Objects med SQLite, R2 och statiska filer.

## Hur det hänger ihop

| Var | Vad |
|---|---|
| `public/shared/` | All spellogik som rena funktioner: `handle(state, msg, ctx)`, quizgeneratorn, poäng, utmärkelser, `buildView()` som filtrerar vad varje anslutning får se. Körs både i webbläsaren (prototypen) och i Durable Object. |
| `src/room.js` | Ett Durable Object per event. Laddar state, anropar `handle()`, sparar, skickar varje anslutning sin egen vy och sätter ett alarm för rundornas timer och raderingen efter 30 dagar. |
| `src/worker.js` | Routning: skapa event, ladda upp bilder till R2, WebSocket till rätt rum, servera bilder. Allt annat är statiska filer. |
| `public/app/` | React-komponenterna (htm i stället för JSX, inget byggsteg). `main.js` är den riktiga ingången, `socket.js` en WebSocket som återansluter av sig själv. |
| `public/proto/` | Prototypens låtsasserver, botar och testverktyg. |
| `public/audio/` | Ljudeffekter från Kenney (CC0). Lägg musik i `audio/music/` (lobby.mp3, question.mp3, podium.mp3), annars används syntmusik. Se `audio/LICENSE.md`. |

Protokoll: klienten skickar `join`, `submit`, `edit_questions`, `control`, `screen` och `guess`. Servern skickar bara `{type:'state', view}` och `{type:'error', message}`.

## Integritet

- Ingen ser andras svar före avslöjandet. `buildView()` filtrerar per anslutning.
- Enhets-id sparas bara som hash.
- Bilder skalas ner och kodas om i webbläsaren, vilket tar bort EXIF.
- Data ligger i EU (Durable Objects med jurisdiktion `eu`).
- Allt raderas 30 dagar efter att eventet skapats, eller direkt om någon raderar det.

## Kvar att göra

- Riktig musik i `public/audio/music/`.
- Testa på riktiga mobiler, särskilt Safari på iPhone.
- Gränser för hur ofta en anslutning får skicka meddelanden.
- Konvertera till JSX och ett byggsteg om projektet lever vidare.
