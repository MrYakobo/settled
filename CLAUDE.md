# Settled

Gängets år som ett quiz. Svenska i allt användaren ser.

## Regler

- All spellogik ligger i `public/shared/` som rena funktioner. Ändra regler där, aldrig i `src/room.js` eller i komponenterna.
- `buildView()` bestämmer vad varje anslutning får se. Ingen får andras svar före avslöjandet, och enhets-id lämnar aldrig servern.
- Inget byggsteg: React från CDN och htm i stället för JSX. Lägg inte till en bundler utan att fråga.
- Prototypen (`public/prototyp.html`) ska fortsätta fungera. Den använder samma komponenter och samma logik som den riktiga appen.
- Kör `npm test` efter ändringar i `public/shared/`, och `node test/e2e.mjs` mot `npm run dev` efter ändringar i `src/`.
- Inga emojis i gränssnittet.

## Specen

Produktspecen finns som en sida i Claude. Principer i korthet: ingen övervakning innan man skickar in, människor skriver och appen avslöjar, ärliga frågor blir aldrig poängjakt, inga konton, en hemlig länk där alla har samma rättigheter, allt raderas efter 30 dagar.
