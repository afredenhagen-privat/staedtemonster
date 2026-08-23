import { MAX_GUESSES } from '../core/game.ts'
import type { Lang } from '../core/types.ts'

/**
 * Was im grossen Feld rechts steht.
 *
 * 'karte' ist die Weltkarte, die beiden anderen sind der Gebietsbaum in seinen
 * zwei Tiefen. Sie stehen zusammen in einer Einstellung, weil sie zusammen eine
 * Frage beantworten: Wie will ich das Erspielte sehen?
 */
export type Ansicht = 'karte' | 'gebiet' | 'voll'

/**
 * Ablage im Browser. Alles bleibt auf dem Geraet, es geht nichts an einen Server.
 *
 * Es sind ein paar Kilobyte, deshalb reicht localStorage. Eine IndexedDB waere
 * hier mehr Maschinerie als Nutzen.
 */

const PREFIX = 'staedtemonster:'

/** 'system' folgt der Einstellung des Geraets, alles andere uebersteuert sie. */
export type Thema = 'system' | 'hell' | 'dunkel'

export interface Einstellungen {
  lang: Lang
  /** Mindesteinwohnerzahl der gesuchten Stadt. Null heisst: der ganze Pool. */
  mindestgroesse: number
  /** Weltkarte oder Gebietsbaum, und wie tief. */
  ansicht: Ansicht
  thema: Thema
  /** Versuche je Runde. Infinity heisst ohne Limit. */
  maxGuesses: number
  /**
   * Kontinente und Laender, aus denen die gesuchte Stadt kommen darf.
   *
   * Gespeichert werden GeoNames-Kennungen, nicht Knotenindizes: Die Indizes
   * verschieben sich bei jedem Neubau der Spieldaten, und dann waere nach einem
   * Deploy plotzlich Peru ausgewaehlt, wo vorher Portugal stand.
   *
   * Eine leere Liste heisst "alle" — sonst haette ein Zustand ohne jedes Land
   * gar keine Stadt uebrig, und die Ablage koennte das Spiel unspielbar machen.
   */
  kontinente: number[]
  laender: number[]
}

/**
 * JSON kennt kein Infinity — JSON.stringify macht daraus null, und beim Lesen
 * faellt der Wert stillschweigend auf den Standard zurueck. Deshalb steht "ohne
 * Limit" in der Ablage als 0.
 */
const OHNE_LIMIT = 0

export interface TagesErgebnis {
  tag: string
  mindestgroesse: number
  gewonnen: boolean
  versuche: number
  /** Verbleibende Gebietsebenen je Tipp, fuer den Teilen-Block. */
  verlauf: number[]
}

export interface Statistik {
  gespielt: number
  gewonnen: number
  serie: number
  besteSerie: number
  /** Wie oft wurde in n Versuchen gewonnen? */
  verteilung: Record<string, number>
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Privater Modus oder voller Speicher: das Spiel laeuft auch ohne Ablage.
  }
}

function zahlenliste(wert: unknown): number[] {
  return Array.isArray(wert) ? wert.filter((n): n is number => typeof n === 'number') : []
}

export function ladeEinstellungen(): Einstellungen {
  const gespeichert = read<Partial<Einstellungen>>('settings', {})
  const browserSprache = typeof navigator !== 'undefined' && navigator.language?.startsWith('en') ? 'en' : 'de'
  return {
    lang: gespeichert.lang ?? browserSprache,
    mindestgroesse: gespeichert.mindestgroesse ?? 150_000,
    ansicht: gespeichert.ansicht ?? 'karte',
    thema: gespeichert.thema ?? 'system',
    maxGuesses:
      gespeichert.maxGuesses === OHNE_LIMIT ? Infinity : (gespeichert.maxGuesses ?? MAX_GUESSES),
    kontinente: zahlenliste(gespeichert.kontinente),
    laender: zahlenliste(gespeichert.laender),
  }
}

export function speichereEinstellungen(e: Einstellungen): void {
  write('settings', {
    ...e,
    maxGuesses: Number.isFinite(e.maxGuesses) ? e.maxGuesses : OHNE_LIMIT,
  })
}

export function ladeTagesErgebnis(tag: string, mindestgroesse: number): TagesErgebnis | null {
  const alle = read<Record<string, TagesErgebnis>>('daily', {})
  return alle[tag + ':' + mindestgroesse] ?? null
}

export function speichereTagesErgebnis(e: TagesErgebnis): void {
  const alle = read<Record<string, TagesErgebnis>>('daily', {})
  alle[e.tag + ':' + e.mindestgroesse] = e
  // Nur das letzte Jahr behalten, damit die Ablage nicht endlos waechst.
  const schluessel = Object.keys(alle).sort()
  for (const k of schluessel.slice(0, Math.max(0, schluessel.length - 400))) delete alle[k]
  write('daily', alle)
}

export function ladeStatistik(): Statistik {
  return read<Statistik>('stats', { gespielt: 0, gewonnen: 0, serie: 0, besteSerie: 0, verteilung: {} })
}

export function buchePartie(gewonnen: boolean, versuche: number): Statistik {
  const s = ladeStatistik()
  s.gespielt++
  if (gewonnen) {
    s.gewonnen++
    s.serie++
    s.besteSerie = Math.max(s.besteSerie, s.serie)
    s.verteilung[String(versuche)] = (s.verteilung[String(versuche)] ?? 0) + 1
  } else {
    s.serie = 0
  }
  write('stats', s)
  return s
}
