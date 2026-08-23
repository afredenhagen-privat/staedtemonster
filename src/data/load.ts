import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import { Tree } from '../core/tree.ts'
import { SearchIndex } from '../core/search.ts'
import type { BildData, BlurbData, Lang, MetaData, StadtTuple } from '../core/types.ts'

/**
 * Laedt die generierten Spieldaten.
 *
 * Alle Dateien liegen statisch neben der App. Der Service Worker haelt Baum,
 * Staedteliste und Suchindex fest im Precache, deshalb funktioniert das auch ohne
 * Netz. Steckbriefe, Gebietstexte und Bildnachweise werden nachgeladen, weil sie
 * erst nach geloestem Raetsel gebraucht werden.
 */

export interface StadtEintrag {
  /** Index des Blattknotens im Baum. */
  node: number
  einwohner: number
  /** Fuer die Luftlinie zur gesuchten Stadt. */
  lat: number
  lon: number
}

/**
 * Ein Laenderumriss aus Natural Earth, wie Schritt 6 ihn schreibt.
 *
 * Bewusst die Standardtypen aus geojson und keine eigenen: d3-geo nimmt genau
 * diese entgegen, und eine selbstgebaute Entsprechung waere zwar gleich
 * aufgebaut, aber nicht zuweisbar.
 *
 * Das Feld `id` traegt den numerischen ISO-3166-Code, denselben Schluessel wie
 * GameData.laenderIso.
 */
export type WeltkarteFeature = Feature<Polygon | MultiPolygon, { name: string }>

export type Weltkarte = FeatureCollection<Polygon | MultiPolygon, { name: string }>

export interface GameData {
  tree: Tree
  /** Weggefaltete Zwischenebenen je Knotenindex, fuer den Ergebnisschirm. */
  hidden: Record<string, string[]>
  /** Nach Einwohnerzahl absteigend. Jede Mindestgroesse ist damit ein Praefix. */
  staedte: StadtEintrag[]
  /** Nur die Knotenindizes, fuer Durchlaeufe ohne Umweg ueber die Objekte. */
  stadtKnoten: number[]
  /**
   * Knotenindex des Landes beziehungsweise des Kontinents je Stadt.
   *
   * Einmal beim Laden hochgelaufen statt bei jedem Filterwechsel. Der Baum ist
   * hoechstens sieben Ebenen tief, das sind ein paar zehntausend Schritte.
   */
  landVonStadt: Int32Array
  kontinentVonStadt: Int32Array
  /** Alle bespielten Laender und Kontinente als Knotenindizes. */
  laender: number[]
  kontinente: number[]
  /** Knotenindex eines Landes auf seine ISO-Nummer, fuer den Umriss auf der Karte. */
  laenderIso: Record<string, string>
  thumbPrefix: string
  search: SearchIndex
  /** Baumknoten zurueck auf den Stadtindex. */
  stadtVonKnoten: Map<number, number>
  meta: MetaData
}

function dataUrl(file: string): string {
  return import.meta.env.BASE_URL + 'data/' + file
}

async function getJson<T>(file: string): Promise<T> {
  const res = await fetch(dataUrl(file))
  if (!res.ok) throw new Error('Konnte ' + file + ' nicht laden (HTTP ' + res.status + ')')
  return (await res.json()) as T
}

let cached: Promise<GameData> | null = null

export function loadGameData(): Promise<GameData> {
  cached ??= (async () => {
    const [baumRaw, staedteRaw, sucheRaw, meta] = await Promise.all([
      getJson<{
        ebenen: string[]
        nodes: never[]
        hidden: Record<string, string[]>
        laenderIso: Record<string, string>
      }>('baum.json'),
      getJson<{ staedte: StadtTuple[]; thumbPrefix: string }>('staedte.json'),
      getJson<{ entries: [string, number][] }>('suche.json'),
      getJson<MetaData>('meta.json'),
    ])

    const tree = new Tree({ ebenen: baumRaw.ebenen, nodes: baumRaw.nodes })

    const staedte: StadtEintrag[] = staedteRaw.staedte.map(([node, einwohner, lat, lon]) => ({
      node,
      einwohner,
      lat,
      lon,
    }))
    const stadtKnoten = staedte.map((s) => s.node)

    const stadtVonKnoten = new Map<number, number>()
    staedte.forEach((s, i) => stadtVonKnoten.set(s.node, i))

    const landVonStadt = new Int32Array(staedte.length)
    const kontinentVonStadt = new Int32Array(staedte.length)
    const laender = new Set<number>()
    const kontinente = new Set<number>()

    staedte.forEach((s, i) => {
      const land = tree.vorfahrAufEbene(s.node, 'land')
      const kontinent = tree.vorfahrAufEbene(s.node, 'kontinent')
      landVonStadt[i] = land
      kontinentVonStadt[i] = kontinent
      if (land >= 0) laender.add(land)
      if (kontinent >= 0) kontinente.add(kontinent)
    })

    return {
      tree,
      hidden: baumRaw.hidden ?? {},
      staedte,
      stadtKnoten,
      landVonStadt,
      kontinentVonStadt,
      laender: [...laender],
      kontinente: [...kontinente],
      laenderIso: baumRaw.laenderIso ?? {},
      thumbPrefix: staedteRaw.thumbPrefix,
      search: new SearchIndex({ entries: sucheRaw.entries }),
      stadtVonKnoten,
      meta,
    }
  })()
  return cached
}

const textCache = new Map<string, Promise<unknown>>()

/**
 * Laedt eine der nachladbaren Dateien, mit ihrem Inhaltsstempel in der Adresse.
 *
 * Der Stempel steht in meta.json und liegt damit im Precache: Er ist nach einem
 * Deploy sofort neu, waehrend die Datei selbst im Laufzeit-Cache des Service
 * Workers noch alt sein kann. Neue Daten heissen so eine neue Adresse, und die
 * kann der Cache nicht mit einem alten Stand beantworten. Ohne den Stempel bliebe
 * nach jedem Neubau der Daten fuer eine Sitzung der alte Stand stehen.
 */
function ladeNach<T>(datei: string, version: string | undefined, leer: T): Promise<T> {
  const schluessel = datei + '?' + (version ?? '')
  let p = textCache.get(schluessel) as Promise<T> | undefined
  if (!p) {
    p = getJson<T>(version ? datei + '?v=' + version : datei).catch(() => leer)
    textCache.set(schluessel, p)
  }
  return p
}

/** Steckbriefe der Staedte. Werden erst geholt, wenn jemand eine antippt oder loest. */
export function loadSteckbriefe(lang: Lang, version?: string): Promise<BlurbData> {
  return ladeNach<BlurbData>('steckbriefe.' + lang + '.json', version, {})
}

/**
 * Erklaerungen zu den Gebieten im Baum. Wie die Steckbriefe erst bei Bedarf, sie
 * gehoeren nicht zu dem, was das Spiel zum Laufen braucht.
 */
export function loadGebiete(lang: Lang, version?: string): Promise<BlurbData> {
  return ladeNach<BlurbData>('gebiete.' + lang + '.json', version, {})
}

/**
 * Bildnachweise. Urheber und Lizenz sind zusammen laenger als der uebrige
 * Eintrag einer Stadt und werden erst am Ende einer Runde gebraucht.
 */
export function loadBilder(version?: string): Promise<BildData> {
  return ladeNach<BildData>('bilder.json', version, {})
}

/**
 * Die Laenderumrisse fuer die Kartenansicht.
 *
 * Erst bei Bedarf, aber fest im Precache: Wer nie auf die Karte schaltet, laedt
 * die fuenfzig Kilobyte nie: wer es tut, hat sie danach auch ohne Netz.
 */
export function loadWeltkarte(): Promise<Weltkarte> {
  return ladeNach<Weltkarte>('weltkarte.json', undefined, LEERE_KARTE)
}

/**
 * Die feinen Umrisse, fuer den Fall dass jemand hineinzoomt.
 *
 * Vierhundert Kilobyte, also achtmal die grobe Karte. Sie liegen bewusst nicht
 * im Precache: In der Weltansicht waere kein einziger Meter davon zu sehen. Wer
 * hineinzoomt, holt sie einmal und hat sie danach im Laufzeit-Cache — dann auch
 * ohne Netz.
 *
 * Schlaegt der Abruf fehl, kommt eine leere Sammlung zurueck und die Karte
 * bleibt bei der groben Fassung. Das ist der richtige Ausgang: lieber eckige
 * Kuesten als gar keine Karte.
 */
export function loadWeltkarteDetail(): Promise<Weltkarte> {
  return ladeNach<Weltkarte>('weltkarte-detail.json', undefined, LEERE_KARTE)
}

const LEERE_KARTE: Weltkarte = { type: 'FeatureCollection', features: [] }

/** Der Inhaltsstempel einer nachladbaren Datei, falls die Daten ihn kennen. */
export function textVersion(data: GameData, datei: string): string | undefined {
  return data.meta.textVersion?.[datei]
}

export function bildUrl(data: GameData, url: string): string {
  return url.startsWith('http') ? url : data.thumbPrefix + url
}
