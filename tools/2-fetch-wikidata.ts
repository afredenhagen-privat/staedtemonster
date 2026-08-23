/**
 * Schritt 2: Namen, Artikel und Bilder bei Wikidata anreichern.
 *
 * GeoNames kennt Orte nur unter ihrem amtlichen Namen. Fuer ein deutsches Spiel
 * ist das zu wenig: Gesucht wird Mailand, nicht Milano, und Kopenhagen, nicht
 * Koebenhavn. Wikidata haelt zu vielen Orten die Kennung aus GeoNames (P1566)
 * und darueber deutschen und englischen Namen, die Wikipedia-Artikel beider
 * Sprachen und ein Bild.
 *
 * Der Weg dorthin geht ueber zwei Zugaenge, weil einer nicht reicht:
 *
 * 1. Ueber P1566. Abgefragt wird gezielt mit VALUES statt mit einem Vollscan —
 *    alle Objekte mit GeoNames-Kennung sind mehrere Millionen Zeilen und laufen
 *    zuverlaessig in den Sechzig-Sekunden-Abbruch des Query Service.
 * 2. Ueber die Koordinaten. Zu jeder achten Stadt fehlt die Kennung in Wikidata,
 *    darunter Koeln, Hannover und Sao Paulo. Die Wikipedia-Umkreissuche findet
 *    den Artikel trotzdem, und ueber den Artikel wieder das Wikidata-Objekt.
 *
 * Ergebnis: data/work/wikidata.json
 */
import path from 'node:path'
import { PATHS, ensureDirs, readJson, writeJson } from './paths.ts'
import { sparql, val } from './sparql.ts'
import { fetchCached, isCached, mapLimit, progress, sleep } from './http.ts'
import { normalize } from '../src/core/search.ts'
import type { GeoDaten, GeoStadt } from './1-fetch-geonames.ts'

export interface WikidataEintrag {
  de?: string
  en?: string
  /** Titel des deutschen Wikipedia-Artikels, fuer Steckbrief und Verweis. */
  titelDe?: string
  titelEn?: string
  /** Dateiname auf Wikimedia Commons, ohne Praefix. */
  bild?: string
  /** Zahl der Wikipedia-Sprachversionen. Steht hier fuer Bekanntheit. */
  sitelinks?: number
}

export type WikidataDaten = Record<string, WikidataEintrag>

/**
 * Hundert Kennungen je Abfrage.
 *
 * Groessere Buendel waeren weniger Abfragen, aber die beiden Sitelink-Bloecke
 * sind der teuerste Teil: Sie suchen in der Tabelle aller Wikipedia-Artikel
 * aller Sprachen. Bei zweihundert Kennungen lief die Abfrage reproduzierbar in
 * den Abbruch des Query Service, bei hundert nicht mehr.
 */
const BATCH = 100

/** Umkreis der Wikipedia-Suche in Metern. Zehn Kilometer sind das erlaubte Maximum. */
const UMKREIS = 10_000

/** Aus "http://commons.wikimedia.org/wiki/Special:FilePath/Berlin.jpg" wird "Berlin.jpg". */
function dateiname(url: string | undefined): string | undefined {
  if (!url) return undefined
  const m = /Special:FilePath\/(.+)$/.exec(url)
  if (!m) return undefined
  try {
    return decodeURIComponent(m[1]).replace(/_/g, ' ')
  } catch {
    return m[1].replace(/_/g, ' ')
  }
}

const RUMPF = [
  '  OPTIONAL { ?item rdfs:label ?labelDe . FILTER(LANG(?labelDe) = "de") }',
  '  OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = "en") }',
  '  OPTIONAL { ?item wdt:P18 ?image }',
  '  OPTIONAL { ?item wikibase:sitelinks ?sitelinks }',
  '  OPTIONAL { ?a schema:about ?item ; schema:isPartOf <https://de.wikipedia.org/> ; schema:name ?deTitle }',
  '  OPTIONAL { ?b schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle }',
].join('\n')

const KOPF = 'SELECT ?schluessel ?item ?labelDe ?labelEn ?deTitle ?enTitle ?image ?sitelinks WHERE {'

/**
 * Alle Angaben zu einem Wikidata-Objekt, eingesammelt aus mehreren Zeilen.
 *
 * Die sechs OPTIONAL-Bloecke multiplizieren sich: Ein Ort mit zwei Bildern und
 * zwei Labels kommt als vier Zeilen zurueck. Sie gehoeren wieder zusammengelegt.
 */
interface Objekt {
  de?: string
  en?: string
  titelDe?: string
  titelEn?: string
  bild?: string
  sitelinks: number
}

/**
 * Zeilen einsammeln, getrennt nach Schluessel und Wikidata-Objekt.
 *
 * Die Trennung nach Objekt ist der Punkt: Eine GeoNames-Kennung haengt oft an
 * mehreren Wikidata-Objekten, und dann steht neben Muenchen (Q1726) auch die
 * "Kreisfreie Stadt Muenchen" (Q32664319). Welches gemeint ist, entscheidet
 * spaeter die Zahl der Sprachversionen — ohne die Trennung waere der Name vom
 * einen und das Bild vom anderen genommen worden.
 */
type Sammlung = Map<string, Map<string, Objekt>>

function sammle(ziel: Sammlung, rows: Awaited<ReturnType<typeof sparql>>): void {
  for (const row of rows) {
    const schluessel = val(row, 'schluessel')
    const item = val(row, 'item')
    if (!schluessel || !item) continue

    let jeObjekt = ziel.get(schluessel)
    if (!jeObjekt) {
      jeObjekt = new Map()
      ziel.set(schluessel, jeObjekt)
    }
    let o = jeObjekt.get(item)
    if (!o) {
      o = { sitelinks: 0 }
      jeObjekt.set(item, o)
    }

    o.de ??= val(row, 'labelDe')
    o.en ??= val(row, 'labelEn')
    o.titelDe ??= val(row, 'deTitle')
    o.titelEn ??= val(row, 'enTitle')
    o.bild ??= dateiname(val(row, 'image'))
    const sl = Number(val(row, 'sitelinks'))
    if (Number.isFinite(sl) && sl > o.sitelinks) o.sitelinks = sl
  }
}

/** Das Objekt mit den meisten Sprachversionen. Das ist der Ort und nicht seine Verwaltungshuelle. */
function bestes(jeObjekt: Map<string, Objekt>): Objekt | undefined {
  let best: Objekt | undefined
  for (const o of jeObjekt.values()) {
    if (!best || o.sitelinks > best.sitelinks) best = o
  }
  return best
}

// --- Zugang 1: ueber die GeoNames-Kennung -----------------------------------

async function ueberKennung(ids: readonly number[]): Promise<Sammlung> {
  const out: Sammlung = new Map()

  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH)
    const query = [
      KOPF,
      '  VALUES ?schluessel { ' + batch.map((n) => '"' + n + '"').join(' ') + ' }',
      '  ?item wdt:P1566 ?schluessel .',
      RUMPF,
      '}',
    ].join('\n')

    sammle(out, await sparql(query))
    process.stderr.write('\r  ueber die Kennung: ' + Math.min(i + BATCH, ids.length) + '/' + ids.length + '   ')
  }
  process.stderr.write('\n')
  return out
}

// --- Zugang 2: ueber den Artikeltitel ---------------------------------------

interface Seite {
  title: string
  missing?: boolean
  pageprops?: { wikibase_item?: string }
  coordinates?: Array<{ lat: number; lon: number }>
}

/**
 * Fehlermeldungen der MediaWiki-API, gesammelt statt verschluckt.
 *
 * Die API antwortet auf einen falschen Parameter mit HTTP 200 und einem
 * Fehlerobjekt im Rumpf. Ohne diese Sammlung sah ein Lauf mit ausnahmslos
 * falschen Anfragen genauso aus wie einer, bei dem es zu keiner Stadt einen
 * Artikel gab: 1510 Anfragen, kein Treffer, keine Meldung.
 */
const apiFehler = new Map<string, number>()

/**
 * Wie weit darf der Artikel vom Ort entfernt liegen?
 *
 * Die Koordinate ist der Beweis, dass der gefundene Artikel wirklich diese
 * Stadt meint. Ohne sie landet man beim Namensvetter: "Bar" ist eine Stadt in
 * Montenegro und eine Begriffsklaerung, "Springfield" gibt es zwoelfmal.
 * Dreissig Kilometer sind grosszuegig genug fuer eine Millionenstadt, deren
 * Mittelpunkt beide Quellen verschieden ansetzen, und eng genug, um die
 * Nachbarstadt auszuschliessen.
 */
const MAX_ENTFERNUNG_KM = 30

function entfernungKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371
  const rad = (g: number) => (g * Math.PI) / 180
  const dLat = rad(bLat - aLat)
  const dLon = rad(bLon - aLon)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Meint dieser Artikeltitel diesen Ort?
 *
 * Drei Faelle zaehlen als Treffer, und keiner davon ist die blosse Naehe:
 *
 * - "Köln" zu Köln: derselbe Name.
 * - "Hongkong" zu "Hong Kong": derselbe Name, anders getrennt. Deshalb einmal
 *   ohne Leerraum verglichen.
 * - "Salvador (Bahia)" zu Salvador: der Ortsname, gefolgt von einem Zusatz.
 *   Genau so heissen die Artikel zu Staedten, deren Name mehrfach vergeben ist,
 *   und ohne diesen Fall fehlten Salvador, Kawasaki und Suzhou.
 *
 * Was mit dem Ortsnamen nur anfaengt, ohne dass danach ein Wort beginnt, zaehlt
 * nicht: Die Salvadorstrasse liegt auch in Salvador.
 */
function meintDenOrt(titel: string, ortsname: string): boolean {
  const t = normalize(titel)
  const o = normalize(ortsname)
  if (!t || !o) return false
  if (t === o) return true
  if (t.startsWith(o + ' ')) return true
  return t.replace(/ /g, '') === o.replace(/ /g, '')
}

/**
 * Ruft eine MediaWiki-Abfrage ab und wertet Fehlerobjekte aus.
 *
 * Ein HTTP 200 heisst bei dieser API nicht, dass die Anfrage angekommen ist.
 */
async function mediawiki(url: string): Promise<{ query?: { pages?: Seite[]; normalized?: Array<{ from: string; to: string }>; redirects?: Array<{ from: string; to: string }> } } | null> {
  if (!isCached(url)) await sleep(120)
  try {
    const body = await fetchCached(url)
    if (!body) return null
    const json = JSON.parse(body) as {
      query?: { pages?: Seite[]; normalized?: Array<{ from: string; to: string }>; redirects?: Array<{ from: string; to: string }> }
      error?: { code?: string; info?: string }
    }
    if (json.error) {
      const schluessel = (json.error.code ?? 'unbekannt') + ': ' + (json.error.info ?? '')
      apiFehler.set(schluessel, (apiFehler.get(schluessel) ?? 0) + 1)
      return null
    }
    return json
  } catch {
    return null
  }
}

/** Fuenfzig Titel je Abfrage, mehr laesst die API anonym nicht zu. */
const TITEL_BATCH = 50

/**
 * Der Wikipedia-Artikel, der genau so heisst wie der Ort.
 *
 * Der naheliegende Weg waere die Umkreissuche ueber die Koordinaten, und er war
 * es auch — bis sich zeigte, was sie zurueckgibt: Zu Koeln den Regierungsbezirk,
 * zu Hannover das Leineschloss, zu Zuerich die Neue Zuercher Zeitung. Rund um
 * eine Stadt liegen hunderte Bauwerke mit Artikel, und der naechstgelegene ist
 * fast nie die Stadt selbst.
 *
 * Der Titel ist der bessere Schluessel: Der Artikel ueber Koeln heisst "Köln".
 * Weiterleitungen faengt die API selbst ab, sodass auch "Hong Kong" auf
 * "Hongkong" fuehrt. Die Koordinate wird trotzdem geprueft — sonst landete
 * "Bar" (Montenegro) auf der Begriffsklaerung und jedes Springfield beim
 * falschen.
 */
async function ueberTitel(
  lang: 'de' | 'en',
  staedte: readonly GeoStadt[],
): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  // Ein senkrechter Strich trennt die Titel in der Abfrage und darf nicht im Namen stehen.
  const brauchbar = staedte.filter((s) => s.name && !s.name.includes('|'))

  for (let i = 0; i < brauchbar.length; i += TITEL_BATCH) {
    const batch = brauchbar.slice(i, i + TITEL_BATCH)
    const params = new URLSearchParams({
      action: 'query',
      titles: [...new Set(batch.map((s) => s.name))].join('|'),
      redirects: '1',
      prop: 'pageprops|coordinates',
      ppprop: 'wikibase_item',
      colimit: 'max',
      format: 'json',
      formatversion: '2',
    })

    const json = await mediawiki('https://' + lang + '.wikipedia.org/w/api.php?' + params.toString())
    process.stderr.write(
      '\r  Titelsuche ' + lang + ': ' + Math.min(i + TITEL_BATCH, brauchbar.length) + '/' + brauchbar.length + '   ',
    )
    if (!json?.query?.pages) continue

    /*
     * Die API normalisiert Titel und folgt Weiterleitungen. Damit ein Ergebnis
     * wieder beim urspruenglich angefragten Titel landet, wird diese Kette
     * rueckwaerts aufgeloest.
     */
    const zurueck = new Map<string, string>()
    for (const schritt of [...(json.query.normalized ?? []), ...(json.query.redirects ?? [])]) {
      zurueck.set(schritt.to, zurueck.get(schritt.from) ?? schritt.from)
    }

    const seiteZuName = new Map<string, Seite>()
    for (const seite of json.query.pages) {
      if (seite.missing) continue
      seiteZuName.set(zurueck.get(seite.title) ?? seite.title, seite)
    }

    for (const stadt of batch) {
      const seite = seiteZuName.get(stadt.name)
      const qid = seite?.pageprops?.wikibase_item
      const koordinate = seite?.coordinates?.[0]
      if (!qid || !koordinate) continue
      if (entfernungKm(stadt.lat, stadt.lon, koordinate.lat, koordinate.lon) > MAX_ENTFERNUNG_KM) continue
      out.set(stadt.id, qid)
    }
  }
  process.stderr.write('\n')
  return out
}

/**
 * Letzter Versuch: die Umkreissuche, aber nur mit passendem Titel.
 *
 * Sie hilft dort, wo der Artikel anders heisst als der Ort bei GeoNames — etwa
 * wenn eine Umschrift abweicht. Ein Treffer ohne Namensbezug wird ausdruecklich
 * verworfen; genau der hatte vorher das Leineschloss zu Hannover gemacht.
 */
async function ueberKoordinaten(
  lang: 'de' | 'en',
  staedte: readonly GeoStadt[],
): Promise<Map<number, string>> {
  const out = new Map<number, string>()

  /*
   * Weniger gleichzeitige Anfragen als sonst. Die Umkreissuche ist fuer
   * Wikipedia teuer, und bei sechs Straengen antwortet sie regelmaessig mit
   * einer Drosselung samt Zwangspause von einer halben Minute.
   */
  const treffer = await mapLimit(
    staedte,
    3,
    async (stadt) => {
      const params = new URLSearchParams({
        action: 'query',
        generator: 'geosearch',
        ggscoord: stadt.lat + '|' + stadt.lon,
        ggsradius: String(UMKREIS),
        ggslimit: '20',
        prop: 'pageprops|coordinates',
        ppprop: 'wikibase_item',
        colimit: 'max',
        format: 'json',
        formatversion: '2',
      })
      const json = await mediawiki('https://' + lang + '.wikipedia.org/w/api.php?' + params.toString())
      const passend = json?.query?.pages?.find((s) => meintDenOrt(s.title, stadt.name))
      return passend?.pageprops?.wikibase_item
    },
    progress('  Umkreissuche ' + lang),
  )

  staedte.forEach((s, i) => {
    const q = treffer[i]
    if (q) out.set(s.id, q)
  })
  return out
}

/** Angaben zu Wikidata-Objekten, die ueber ihre Q-Nummer bekannt sind. */
async function ueberQid(qids: readonly string[]): Promise<Sammlung> {
  const out: Sammlung = new Map()

  for (let i = 0; i < qids.length; i += BATCH) {
    const batch = qids.slice(i, i + BATCH)
    const query = [
      KOPF,
      '  VALUES ?item { ' + batch.map((q) => 'wd:' + q).join(' ') + ' }',
      '  BIND(STRAFTER(STR(?item), "entity/") AS ?schluessel)',
      RUMPF,
      '}',
    ].join('\n')

    sammle(out, await sparql(query))
    process.stderr.write('\r  ueber die Q-Nummer: ' + Math.min(i + BATCH, qids.length) + '/' + qids.length + '   ')
  }
  process.stderr.write('\n')
  return out
}

// --- Ablauf -----------------------------------------------------------------

async function main(): Promise<void> {
  ensureDirs()
  console.log('Schritt 2: Namen, Artikel und Bilder bei Wikidata anreichern')

  const geo = readJson<GeoDaten>(path.join(PATHS.work, 'geo.json'))

  /*
   * Alle Ebenen in einem Rutsch. Die Bezirke sind dabei, obwohl ihr deutscher
   * Name selten ein anderer ist: Gebraucht wird vor allem der Artikeltitel,
   * damit sich im Baum nachlesen laesst, was ein Bezirk ueberhaupt ist.
   */
  const ids = [
    ...geo.laender.map((l) => l.geonameid),
    ...geo.regionen.map((r) => r.geonameid),
    ...geo.bezirke.map((b) => b.geonameid),
    ...geo.staedte.map((s) => s.id),
  ]
  const eindeutig = [...new Set(ids)]
  console.log('  ' + eindeutig.length + ' Kennungen in ' + Math.ceil(eindeutig.length / BATCH) + ' Abfragen')

  const perKennung = await ueberKennung(eindeutig)

  const out: WikidataDaten = {}
  const uebernimm = (schluessel: string, o: Objekt | undefined): void => {
    if (!o) return
    out[schluessel] = {
      de: o.de,
      en: o.en,
      titelDe: o.titelDe,
      titelEn: o.titelEn,
      bild: o.bild,
      sitelinks: o.sitelinks,
    }
  }
  for (const [schluessel, jeObjekt] of perKennung) uebernimm(schluessel, bestes(jeObjekt))

  // --- Nachschlag fuer Staedte ohne Artikel --------------------------------
  /*
   * Nur fuer Staedte. Zu einem Landkreis ohne GeoNames-Kennung in Wikidata
   * fuehrt weder Titel noch Koordinate zuverlaessig zum richtigen Artikel; dort
   * bleibt das Feld lieber leer als falsch gefuellt.
   *
   * Drei Zugaenge nacheinander, vom genauesten zum grobsten. Jeder bekommt nur
   * noch das, was der vorige nicht loesen konnte.
   */
  const ohneArtikelJetzt = (): GeoStadt[] =>
    geo.staedte.filter((s) => !out[String(s.id)]?.titelDe && !out[String(s.id)]?.titelEn)

  const uebernimmQids = async (qids: Map<number, string>): Promise<void> => {
    if (qids.size === 0) return
    const perQid = await ueberQid([...new Set(qids.values())])
    for (const [id, q] of qids) {
      const o = bestes(perQid.get(q) ?? new Map())
      if (!o) continue
      // Was schon da war, bleibt: die frueheren Zugaenge sind die genaueren.
      const vorhanden = out[String(id)]
      if (vorhanden?.titelDe || vorhanden?.titelEn) continue
      uebernimm(String(id), o)
    }
  }

  const zugaenge: Array<[string, (s: GeoStadt[]) => Promise<Map<number, string>>]> = [
    ['Titelsuche in der deutschen Wikipedia', (s) => ueberTitel('de', s)],
    ['Titelsuche in der englischen Wikipedia', (s) => ueberTitel('en', s)],
    ['Umkreissuche mit Namensabgleich (deutsch)', (s) => ueberKoordinaten('de', s)],
    ['Umkreissuche mit Namensabgleich (englisch)', (s) => ueberKoordinaten('en', s)],
  ]

  for (const [name, suchen] of zugaenge) {
    const fehlend = ohneArtikelJetzt()
    if (fehlend.length === 0) break
    console.log('  ' + fehlend.length + ' Staedte ohne Artikel, jetzt ' + name)
    const qids = await suchen(fehlend)
    await uebernimmQids(qids)
    console.log('    ' + qids.size + ' zugeordnet')
  }

  if (apiFehler.size > 0) {
    console.log('  Die Wikipedia-API hat Anfragen abgelehnt:')
    for (const [meldung, anzahl] of apiFehler) console.log('    ' + anzahl + 'x ' + meldung)
  }

  // --- Kurzbericht ---------------------------------------------------------
  const zaehle = (f: (e: WikidataEintrag) => unknown): number =>
    Object.values(out).filter((e) => f(e)).length

  console.log('')
  console.log('  gefunden: ' + Object.keys(out).length + ' von ' + eindeutig.length)
  console.log('    mit deutschem Namen:    ' + zaehle((e) => e.de))
  console.log('    mit deutschem Artikel:  ' + zaehle((e) => e.titelDe))
  console.log('    mit englischem Artikel: ' + zaehle((e) => e.titelEn))
  console.log('    mit Bild:               ' + zaehle((e) => e.bild))

  const ohneArtikel = geo.staedte.filter((s) => !out[String(s.id)]?.titelDe && !out[String(s.id)]?.titelEn)
  console.log('  Staedte ohne jeden Artikel: ' + ohneArtikel.length + ' von ' + geo.staedte.length)
  if (ohneArtikel.length > 0) {
    console.log('    Beispiele: ' + ohneArtikel.slice(0, 10).map((s) => s.name + ' (' + s.iso + ')').join(', '))
  }

  writeJson(path.join(PATHS.work, 'wikidata.json'), out)
  console.log('Schritt 2 fertig.')
}

main().catch((err) => {
  console.error('\nSchritt 2 fehlgeschlagen:', err)
  process.exit(1)
})
