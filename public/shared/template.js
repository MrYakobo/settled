// The "Wrapped" template: the group's own 30 questions plus two optional image questions.
// type: text | number | choice | image
// number questions are answered on a row of buttons from min to max. plus: the last value means "or more".
// usage: quiz (can become a round, can also show in the story) | story (story only) | private (only the author sees it)

export const DECLINE = '__decline__';

export const TEMPLATE_QUESTIONS = [
  { section: 'Uppvärmning', text: 'Ditt år på tre ord', type: 'text', usage: 'quiz' },
  { section: 'Uppvärmning', text: 'Årets sämsta köp?', type: 'text', usage: 'quiz' },
  { section: 'Uppvärmning', text: 'Årets mest pinsamma ögonblick?', type: 'text', usage: 'quiz' },
  { section: 'Ärligt talat', text: 'Något du googlat i år som du helst inte förklarar?', type: 'text', usage: 'quiz' },
  { section: 'Ärligt talat', text: 'Din mest spelade låt i år. Ärligt.', type: 'text', usage: 'quiz' },
  { section: 'Ärligt talat', text: 'Årets bästa citat (något någon faktiskt sa)', type: 'text', usage: 'quiz' },
  { section: 'Ärligt talat', text: 'Din största red flag?', type: 'text', usage: 'quiz' },
  { section: 'Ärligt talat', text: 'Ge oss en hot take', type: 'text', usage: 'quiz' },
  { section: 'Ärligt talat', text: 'Om ditt år var en film, vad skulle den heta?', type: 'text', usage: 'quiz' },
  { section: 'Siffror', text: 'Hur många dejter har du varit på i år?', type: 'number', usage: 'quiz', unit: 'dejter', min: 0, max: 10, plus: true },
  { section: 'Siffror', text: 'Hur många timmar skärmtid har du per dag? Ärligt.', type: 'number', usage: 'quiz', unit: 'timmar', min: 0, max: 12, plus: true },
  { section: 'Siffror', text: 'Ge ditt år ett betyg', type: 'number', usage: 'quiz', unit: 'av 10', min: 1, max: 10 },
  { section: 'Bonus', text: 'Vem är du på en fest?', type: 'choice', usage: 'quiz', options: ['Den som dansar på bordet', 'Den som hänger i köket', 'Den som går hem först', 'Den som somnar i soffan', 'DJ:n som ingen bad om'] },
  { section: 'Bonus', text: 'Årets bästa bild från kamerarullen', type: 'image', usage: 'quiz' },
  { section: 'Till sist', text: 'Något du vill säga till gänget inför nästa år?', type: 'text', usage: 'story' },
];
