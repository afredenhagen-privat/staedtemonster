/**
 * Datenmodell, das Pipeline und Spiel teilen.
 *
 * Die Dateien werden zur Bauzeit erzeugt und statisch ausgeliefert. Zur Laufzeit
 * fragt das Spiel keine externe Datenquelle an, deshalb funktioniert es offline.
 * Kompaktheit geht hier vor Lesbarkeit: die Dateien landen im Precache des
 * Service Workers und sollen zusammen unter einem Megabyte bleiben.
 */

export type Lang = 'de' | 'en'

/**
 * Ein Baumknoten als Tupel:
 * [ GeoNames-Kennung, Index des Elternknotens (-1 bei der Wurzel), Index im
 *   ebenen-Array, Name in der Landessprache, deutscher Name, englischer Name ]
 *
 * Die beiden letzten Felder sind leer, wenn der Name derselbe ist. Dann zeigt
 * die Oberflaeche den Namen aus der Landessprache — die meisten Orte heissen
 * ueberall gleich, und nur bei Mailand oder Kopenhagen lohnt der zweite Eintrag.
 */
export type NodeTuple = [id: number, parent: number, ebene: number, ort: string, de: string, en: string]

export interface TreeData {
  /** Ebenenbezeichnungen, ueber den Index referenziert ("land", "bezirk", ...). */
  ebenen: string[]
  nodes: NodeTuple[]
}

/**
 * Eine spielbare Stadt als Tupel:
 * [ Index des Blattknotens, Einwohnerzahl, Breitengrad, Laengengrad ].
 *
 * Der Name steht im zugehoerigen Baumknoten und wird hier nicht wiederholt.
 * Die Liste ist nach Einwohnerzahl absteigend sortiert, damit jede waehlbare
 * Mindestgroesse ein Praefix davon ist.
 *
 * Die Koordinaten stehen auf drei Nachkommastellen, das sind rund hundert Meter.
 * Genauer waere zwecklos: Sie tragen nur die Luftlinie zwischen zwei Staedten,
 * und die wird auf ganze Kilometer gerundet angezeigt.
 */
export type StadtTuple = [node: number, einwohner: number, lat: number, lon: number]

export interface StaedteData {
  staedte: StadtTuple[]
  /** Gemeinsamer Anfang aller Bild-Adressen, spart rund 50 Zeichen je Bild. */
  thumbPrefix: string
}

/** Ein Suchbegriff und die Stadt, auf die er zeigt. Normalisiert, also umlautfrei. */
export type SearchEntry = [term: string, stadt: number]

export interface SearchData {
  entries: SearchEntry[]
}

export interface Blurb {
  text: string
  url: string
  /**
   * Gesetzt, wenn der Text aus der anderen Sprache stammt.
   *
   * Zu vielen Bezirken gibt es nur einen englischen Wikipedia-Artikel. Statt das
   * Feld leer zu lassen, springt er ein — und die Oberflaeche schreibt dazu,
   * woher er kommt.
   */
  lang?: Lang
}

/**
 * Steckbriefe und Gebietserklaerungen, nach GeoNames-Kennung.
 *
 * Bewusst nicht nach Index: Diese Dateien liegen im Laufzeit-Cache des Service
 * Workers und ueberleben dort einen Deploy. Indizes verschieben sich beim
 * Neubau der Daten, die GeoNames-Kennung nicht.
 */
export type BlurbData = Record<string, Blurb>

/** Bildnachweis zu einer Stadt. Urheber und Lizenz verlangt fast jede Commons-Lizenz. */
export interface BildInfo {
  /** Adresse des Vorschaubilds, ohne den gemeinsamen Anfang. */
  url: string
  autor: string
  lizenz: string
  lizenzUrl?: string
  /** Beschreibungsseite auf Commons. */
  seite: string
}

export type BildData = Record<string, BildInfo>

export interface MetaData {
  builtAt: string
  counts: { knoten: number; staedte: number; laender: number }
  /** Untergrenzen des Spielpools, damit die Oberflaeche sie nennen kann. */
  grenzen: { dach: number; europa: number; welt: number }
  /**
   * Inhaltsstempel der nachgeladenen Dateien, je Dateiname.
   *
   * meta.json liegt im Precache und ist nach einem Deploy sofort neu, die
   * Textdateien liegen im Laufzeit-Cache und koennen alt sein. Der Stempel haengt
   * an ihrer Adresse und trennt die Staende auseinander.
   */
  textVersion: Record<string, string>
  sources: Record<string, string>
}
