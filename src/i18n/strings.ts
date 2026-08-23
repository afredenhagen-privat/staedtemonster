import type { Lang } from '../core/types.ts'

/**
 * Oberflaechentexte. Klein genug, dass sich eine Bibliothek nicht lohnt.
 * Platzhalter werden als {name} geschrieben.
 */
const STRINGS = {
  de: {
    titel: 'Städtemonster',
    untertitel: 'Errate die Stadt an ihrem Platz auf der Landkarte',

    modusTag: 'Tagesrätsel',
    modusEndlos: 'Endlos',
    modusZen: 'Zen',
    modusTagBeschreibung: 'Jeden Tag eine Stadt, für alle dieselbe.',
    modusEndlosBeschreibung: 'So viele Runden, wie du magst.',
    modusZenBeschreibung: 'Ohne Versuchslimit, Karte jederzeit sichtbar.',

    groesse: 'Mindestgröße',
    groesseAlle: 'Alle',
    groesseHinweis: 'Bestimmt nur, wie groß die gesuchte Stadt mindestens ist. Raten darfst du weiter alles.',
    groessePool:
      'Im Spiel sind Städte ab {dach} Einwohnern in Deutschland, Österreich und der Schweiz, ab {europa} im übrigen Europa und ab {welt} in der restlichen Welt.',

    kontinente: 'Kontinente',
    laender: 'Länder',
    filterAlle: 'Alle',
    filterUmkehren: 'Umkehren',
    laenderSuche: 'Land suchen ...',
    laenderMehr: 'Alle {n} Länder zeigen',
    laenderWeniger: 'Liste einklappen',
    filterHinweis: 'Bestimmt, woher die gesuchte Stadt kommt. Raten darfst du weiter alles.',
    filterTag: 'Das Tagesrätsel nimmt immer die ganze Welt, sonst wäre es nicht für alle dasselbe.',

    versucheFeld: 'Versuche',
    ohneLimit: '∞',
    versucheHinweis: 'Eine andere Zahl startet eine neue Runde. ∞ heißt ohne Limit.',

    eingabe: 'Stadt eingeben ...',
    raten: 'Raten',
    versuche: 'Versuch {n} von {max}',
    versucheZen: 'Versuch {n}',
    schonGeraten: 'Das hattest du schon.',
    nichtGefunden: 'Keine Stadt mit diesem Namen im Spiel.',
    staedteIn: '{n} Städte in {gebiet}',

    gemeinsam: 'Gemeinsames Gebiet',
    nochSchritte: 'noch {n} Ebenen',
    nochEinSchritt: 'nur noch eine Ebene',
    gefunden: 'Gefunden',
    innerhalb: 'Dein Tipp liegt innerhalb der Lösung.',
    besterTipp: 'bester Tipp',
    einwohner: '{n} Einwohner',
    luftlinie: 'Luftlinie {km}',

    hinweis: 'Hinweis',
    hinweisNehmen: 'Hinweis nehmen',
    hinweisAufgedeckt: 'Die gesuchte Stadt liegt in {gebiet}.',

    gewonnen: 'Erraten!',
    verloren: 'Aufgebraucht',
    inVersuchen: 'in {n} Versuchen',
    neueRunde: 'Neue Runde',
    teilen: 'Ergebnis teilen',
    kopiert: 'In die Zwischenablage kopiert.',

    vollerPfad: 'Vollständige Lage',
    mehrErfahren: 'Artikel bei Wikipedia',
    bildVon: 'Bild: {autor} ({lizenz})',
    steckbriefQuelle: 'Text aus Wikipedia, CC BY-SA 4.0',
    steckbriefQuelleFremd: 'Text aus der englischen Wikipedia, CC BY-SA 4.0',

    baum: 'Karte',
    baumLeer: 'Rate eine Stadt. Die Karte wächst mit jedem Versuch.',
    zuruecksetzen: 'Ansicht zurücksetzen',
    baumGebiet: 'Bis zum Gebiet',
    baumVoll: 'Vollständig',
    baumModusHilfe:
      'Bis zum Gebiet zeigt nur die gemeinsamen Gebiete. Vollständig zeigt jede Verwaltungsebene.',
    gebiet: 'Gebiet',
    steckbriefLaedt: 'Text wird geladen ...',
    keinSteckbrief: 'Zu diesem Ort liegt kein Text vor.',
    schliessen: 'Schließen',
    gesuchteStadt: 'Hier steckt die Lösung',
    vollbild: 'Vollbild',
    themaHell: 'Hell',
    themaDunkel: 'Dunkel',
    themaSystem: 'System',
    themaWechseln: 'Darstellung wechseln',
    vollbildVerlassen: 'Vollbild verlassen',

    laedt: 'Lade Landkarte ...',
    ladefehler: 'Die Spieldaten ließen sich nicht laden.',
    erneutVersuchen: 'Erneut versuchen',
    offline: 'Offline. Das Spiel läuft weiter, nur Bilder fehlen.',
    schonGespielt: 'Dieses Tagesrätsel hast du schon gespielt.',

    sprache: 'English',
    datenstand: 'Datenstand {datum} · {staedte} Städte in {laender} Ländern',
    quellen: 'Gliederung und Einwohnerzahlen: GeoNames. Namen, Texte und Bilder: Wikidata, Wikipedia und Wikimedia Commons.',
  },

  en: {
    titel: 'Städtemonster',
    untertitel: 'Guess the city from its place on the map',

    modusTag: 'Daily',
    modusEndlos: 'Endless',
    modusZen: 'Zen',
    modusTagBeschreibung: 'One city a day, the same for everyone.',
    modusEndlosBeschreibung: 'As many rounds as you like.',
    modusZenBeschreibung: 'No guess limit, map always visible.',

    groesse: 'Minimum size',
    groesseAlle: 'Any',
    groesseHinweis: 'Only sets how big the mystery city is. You can still guess anything.',
    groessePool:
      'The game holds cities from {dach} inhabitants in Germany, Austria and Switzerland, from {europa} in the rest of Europe and from {welt} worldwide.',

    kontinente: 'Continents',
    laender: 'Countries',
    filterAlle: 'All',
    filterUmkehren: 'Invert',
    laenderSuche: 'Find a country ...',
    laenderMehr: 'Show all {n} countries',
    laenderWeniger: 'Collapse the list',
    filterHinweis: 'Sets where the mystery city comes from. You can still guess anything.',
    filterTag: 'The daily always uses the whole world — otherwise it would not be the same for everyone.',

    versucheFeld: 'Guesses',
    ohneLimit: '∞',
    versucheHinweis: 'Changing the number starts a new round. ∞ means no limit.',

    eingabe: 'Enter a city ...',
    raten: 'Guess',
    versuche: 'Guess {n} of {max}',
    versucheZen: 'Guess {n}',
    schonGeraten: 'You already tried that one.',
    nichtGefunden: 'No city by that name in the game.',
    staedteIn: '{n} cities in {gebiet}',

    gemeinsam: 'Shared area',
    nochSchritte: '{n} levels to go',
    nochEinSchritt: 'one level to go',
    gefunden: 'Found it',
    innerhalb: 'Your guess lies inside the answer.',
    besterTipp: 'best guess',
    einwohner: '{n} inhabitants',
    luftlinie: '{km} away',

    hinweis: 'Hint',
    hinweisNehmen: 'Take a hint',
    hinweisAufgedeckt: 'The mystery city lies in {gebiet}.',

    gewonnen: 'Solved!',
    verloren: 'Out of guesses',
    inVersuchen: 'in {n} guesses',
    neueRunde: 'New round',
    teilen: 'Share result',
    kopiert: 'Copied to clipboard.',

    vollerPfad: 'Full location',
    mehrErfahren: 'Read on Wikipedia',
    bildVon: 'Image: {autor} ({lizenz})',
    steckbriefQuelle: 'Text from Wikipedia, CC BY-SA 4.0',
    steckbriefQuelleFremd: 'Text from the German Wikipedia, CC BY-SA 4.0',

    baum: 'Map',
    baumLeer: 'Make a guess. The map grows with every try.',
    zuruecksetzen: 'Reset view',
    baumGebiet: 'To the area',
    baumVoll: 'Every level',
    baumModusHilfe: 'To the area shows only the shared areas. Every level shows the full chain.',
    gebiet: 'Area',
    steckbriefLaedt: 'Loading text ...',
    keinSteckbrief: 'No text available for this place.',
    schliessen: 'Close',
    gesuchteStadt: 'The answer is in here',
    vollbild: 'Full screen',
    themaHell: 'Light',
    themaDunkel: 'Dark',
    themaSystem: 'System',
    themaWechseln: 'Switch appearance',
    vollbildVerlassen: 'Leave full screen',

    laedt: 'Loading the map ...',
    ladefehler: 'Could not load the game data.',
    erneutVersuchen: 'Try again',
    offline: 'Offline. The game keeps working, only images are missing.',
    schonGespielt: 'You already played today’s puzzle.',

    sprache: 'Deutsch',
    datenstand: 'Data from {datum} · {staedte} cities in {laender} countries',
    quellen: 'Areas and population: GeoNames. Names, texts and images: Wikidata, Wikipedia and Wikimedia Commons.',
  },
} as const

export type StringKey = keyof (typeof STRINGS)['de']

export function t(lang: Lang, key: StringKey, params?: Record<string, string | number>): string {
  let text: string = STRINGS[lang][key]
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll('{' + k + '}', String(v))
    }
  }
  return text
}

/** Einwohnerzahlen mit Tausendertrennung in der jeweiligen Sprache. */
export function zahl(n: number, lang: Lang): string {
  return n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB')
}
