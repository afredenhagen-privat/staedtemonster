/**
 * Schritt 4: Spielbaum bauen.
 *
 * Aus Laendern, Regionen, Bezirken und Staedten wird der Baum, gegen den das
 * Spiel rechnet: Welt, Kontinent, Grossregion, Land, Region, Bezirk, Stadt.
 *
 * Zum Zusammenfalten: Eine Ebene mit nur einem Kind kann nie der tiefste
 * gemeinsame Vorfahre zweier verschiedener Staedte sein, denn dafuer braeuchte
 * sie zwei Aeste. Ihr Wegfall aendert also keine einzige Spielantwort, macht die
 * Schrittzahlen aber vergleichbar: Jeder Schritt ist dann eine echte Verzweigung
 * und nicht die Frage, ob ein Land zufaellig Regierungsbezirke fuehrt. Die
 * weggefalteten Namen bleiben als Zusatzinfo erhalten, damit der Ergebnisschirm
 * den vollstaendigen Verwaltungsweg zeigen kann.
 *
 * Ergebnis: data/work/tree.json
 */
import path from 'node:path'
import { CONFIG } from './config.ts'
import { PATHS, ensureDirs, readJson, writeJson } from './paths.ts'
import { GROSSREGIONEN, GROSSREGION_VON_LAND, KONTINENTE, WELT_ID } from './regionen.ts'
import { fetchExtracts, type Summary } from './wikipedia.ts'
import { progress } from './http.ts'
import type { GeoDaten } from './1-fetch-geonames.ts'
import type { WikidataDaten } from './2-fetch-wikidata.ts'
import type { PoolStadt } from './3-enrich.ts'

export type Ebene = 'welt' | 'kontinent' | 'grossregion' | 'land' | 'region' | 'bezirk' | 'stadt'

export interface BuiltNode {
  /** GeoNames-Kennung, bei Welt und Grossregion eine eigene aus regionen.ts. */
  id: number
  parent: number
  ebene: Ebene
  /** Name in der Landessprache. Steht im Spiel als Nebenname unter der Anzeige. */
  ort: string
  de: string
  en: string
  /** Namen der weggefalteten Zwischenebenen ueber diesem Knoten, von nah nach fern. */
  collapsed: string[]
  /** Nur bei Laendern: der numerische ISO-Code, fuer den Umriss auf der Karte. */
  isoNum?: string
  /** Einleitungsabsatz, damit man im Baum nachlesen kann, was ein Gebiet ist. */
  blurbDe?: Summary
  blurbEn?: Summary
}

export interface BuiltTree {
  nodes: BuiltNode[]
  /** GeoNames-Kennung einer Stadt auf ihren Knotenindex. */
  leafIndex: Record<string, number>
}

interface Roh {
  schluessel: string
  id: number
  ebene: Ebene
  ort: string
  de: string
  en: string
  eltern: string | null
  titelDe?: string
  titelEn?: string
  isoNum?: string
}

/** Reihenfolge der Ebenen, nur fuer den Bericht am Ende. */
const EBENEN: Ebene[] = ['welt', 'kontinent', 'grossregion', 'land', 'region', 'bezirk', 'stadt']

/**
 * Ebenen, die auch mit nur einem Kind stehen bleiben.
 *
 * Kontinent und Land sind nicht nur Aeste im Baum, an ihnen haengt die Auswahl
 * im Spiel. Faellt Monaco weg, weil dort nur eine Stadt liegt, dann fehlt es
 * auch in der Laenderliste — und wer es ausdruecklich anwaehlt, bekaeme eine
 * Runde ohne Ziel. Ein einzelner ueberfluessiger Ast ist der kleinere Preis.
 */
const NICHT_FALTEN = new Set<Ebene>(['welt', 'kontinent', 'land'])

function abweichend(name: string | undefined, ort: string): string {
  if (!name) return ''
  const n = name.trim()
  if (!n || n.toLowerCase() === ort.toLowerCase()) return ''
  return n
}

async function main(): Promise<void> {
  ensureDirs()
  console.log('Schritt 4: Spielbaum bauen')

  const geo = readJson<GeoDaten>(path.join(PATHS.work, 'geo.json'))
  const wd = readJson<WikidataDaten>(path.join(PATHS.work, 'wikidata.json'))
  const pool = readJson<PoolStadt[]>(path.join(PATHS.work, 'pool.json'))
  console.log('  ' + pool.length + ' Staedte')

  /*
   * GeoNames vergibt gelegentlich dieselbe Kennung an eine Verwaltungseinheit
   * und an die gleichnamige Stadt — bei Stadtstaaten und kreisfreien Staedten
   * ist beides dasselbe Objekt. Solche Ebenen fliegen raus, sonst haenge eine
   * Stadt unter sich selbst.
   */
  const stadtIds = new Set(pool.map((p) => p.id))

  const roh = new Map<string, Roh>()
  const setze = (r: Roh): void => {
    roh.set(r.schluessel, r)
  }

  // --- Welt ----------------------------------------------------------------
  /*
   * Welt, Kontinente und Grossregionen tragen beide Sprachfelder und kein
   * Ortsfeld. Sie haben keinen Namen in der Landessprache — es gibt keine
   * Sprache, die in Westeuropa gesprochen wird. Stuende der deutsche Name dort,
   * schriebe die englische Fassung "Western Europe" und darunter "Westeuropa".
   */
  setze({
    schluessel: 'welt',
    id: WELT_ID,
    ebene: 'welt',
    ort: '',
    de: 'Welt',
    en: 'World',
    eltern: null,
  })

  // --- Kontinente und Grossregionen ---------------------------------------
  for (const k of KONTINENTE) {
    setze({
      schluessel: 'k:' + k.code,
      id: k.id,
      ebene: 'kontinent',
      ort: '',
      de: k.de,
      en: k.en,
      eltern: 'welt',
      titelDe: k.titelDe,
      titelEn: k.titelEn,
    })
  }

  for (const g of GROSSREGIONEN) {
    setze({
      schluessel: 'g:' + g.id,
      id: g.id,
      ebene: 'grossregion',
      ort: '',
      de: g.de,
      en: g.en,
      eltern: 'k:' + g.kontinent,
      titelDe: g.titelDe,
      titelEn: g.titelEn,
    })
  }

  // --- Laender -------------------------------------------------------------
  for (const l of geo.laender) {
    const gross = GROSSREGION_VON_LAND.get(l.iso)
    if (!gross) continue
    const w = wd[String(l.geonameid)] ?? {}
    setze({
      schluessel: 'l:' + l.iso,
      id: l.geonameid,
      ebene: 'land',
      ort: l.name,
      de: abweichend(w.de, l.name),
      en: abweichend(w.en, l.name),
      eltern: 'g:' + gross.id,
      titelDe: w.titelDe,
      titelEn: w.titelEn,
      isoNum: l.isoNum,
    })
  }

  // --- Regionen und Bezirke ------------------------------------------------
  let uebersprungen = 0
  const gebiet = (
    code: string,
    name: string,
    geonameid: number,
    ebene: 'region' | 'bezirk',
    eltern: string,
  ): void => {
    if (stadtIds.has(geonameid)) {
      uebersprungen++
      return
    }
    const w = wd[String(geonameid)] ?? {}
    setze({
      schluessel: ebene[0] + ':' + code,
      id: geonameid,
      ebene,
      ort: name,
      de: abweichend(w.de, name),
      en: abweichend(w.en, name),
      eltern,
      titelDe: w.titelDe,
      titelEn: w.titelEn,
    })
  }

  for (const r of geo.regionen) {
    // "DE.05" gehoert zu "DE".
    gebiet(r.code, r.name, r.geonameid, 'region', 'l:' + r.code.split('.')[0])
  }
  for (const b of geo.bezirke) {
    // "DE.05.053" gehoert zu "DE.05" — es sei denn, die Region fehlt.
    const regionCode = b.code.split('.').slice(0, 2).join('.')
    const eltern = roh.has('r:' + regionCode) ? 'r:' + regionCode : 'l:' + b.code.split('.')[0]
    gebiet(b.code, b.name, b.geonameid, 'bezirk', eltern)
  }
  if (uebersprungen > 0) {
    console.log('  ' + uebersprungen + ' Verwaltungsebenen sind mit ihrer Stadt identisch und fallen weg')
  }

  // --- Staedte -------------------------------------------------------------
  for (const p of pool) {
    /*
     * Die Stadt haengt so tief, wie es geht: am Bezirk, sonst an der Region,
     * sonst am Land. Ein Bezirkscode ohne passenden Eintrag in admin2Codes.txt
     * kommt vor und darf die Stadt nicht mitreissen.
     */
    const eltern =
      (p.bezirk && roh.has('b:' + p.bezirk) ? 'b:' + p.bezirk : null) ??
      (p.region && roh.has('r:' + p.region) ? 'r:' + p.region : null) ??
      'l:' + p.iso

    if (!roh.has(eltern)) throw new Error('Kein Elterngebiet fuer ' + p.ort + ' (' + p.iso + ')')

    setze({
      schluessel: 's:' + p.id,
      id: p.id,
      ebene: 'stadt',
      ort: p.ort,
      de: p.de,
      en: p.en,
      eltern,
    })
  }

  // --- Kinder zaehlen ------------------------------------------------------
  const kinder = new Map<string, string[]>()
  for (const r of roh.values()) {
    if (!r.eltern) continue
    const liste = kinder.get(r.eltern)
    if (liste) liste.push(r.schluessel)
    else kinder.set(r.eltern, [r.schluessel])
  }

  /*
   * Leere Aeste wegschneiden: Ein Kontinent ohne Land und eine Region ohne
   * Stadt sind nur Beiwerk. Von unten nach oben, damit auch eine Grossregion
   * faellt, deren einziges Land gerade weggefallen ist.
   */
  const hatStadt = new Map<string, boolean>()
  const traegtStadt = (schluessel: string): boolean => {
    const bekannt = hatStadt.get(schluessel)
    if (bekannt !== undefined) return bekannt
    const r = roh.get(schluessel)!
    const wert =
      r.ebene === 'stadt' || (kinder.get(schluessel) ?? []).some((k) => traegtStadt(k))
    hatStadt.set(schluessel, wert)
    return wert
  }
  for (const schluessel of [...roh.keys()]) {
    if (!traegtStadt(schluessel)) {
      roh.delete(schluessel)
      kinder.delete(schluessel)
    }
  }
  for (const [eltern, liste] of kinder) {
    kinder.set(eltern, liste.filter((k) => roh.has(k)))
  }

  // --- Zusammenfalten und in Elternreihenfolge ausgeben --------------------
  const nodes: BuiltNode[] = []
  const leafIndex: Record<string, number> = {}
  const indexVon = new Map<string, number>()
  let gefaltet = 0

  /**
   * Laeuft den Baum von oben nach unten ab und schreibt jeden Knoten, der
   * bleibt. `weggefallen` sammelt die Namen der Ebenen, die auf dem Weg hierher
   * uebersprungen wurden — von nah nach fern, weil der Ergebnisschirm sie
   * umgekehrt wieder auffaedelt.
   */
  const gehe = (schluessel: string, elternIndex: number, weggefallen: string[]): void => {
    const r = roh.get(schluessel)!
    // Alphabetisch, damit der Baum sich lesen laesst wie ein Register.
    const anzeige = (k: string): string => {
      const n = roh.get(k)!
      return n.ort || n.de || n.en
    }
    const eigene = (kinder.get(schluessel) ?? []).sort((a, b) =>
      anzeige(a).localeCompare(anzeige(b), 'de'),
    )
    const istBlatt = r.ebene === 'stadt'

    // Eine Zwischenebene mit nur einem Kind beantwortet keine Frage im Spiel.
    if (!istBlatt && !NICHT_FALTEN.has(r.ebene) && eigene.length < CONFIG.MIN_KINDER) {
      gefaltet++
      const weiter = [r.ort || r.de || r.en, ...weggefallen]
      for (const k of eigene) gehe(k, elternIndex, weiter)
      return
    }

    const index = nodes.length
    nodes.push({
      id: r.id,
      parent: elternIndex,
      ebene: r.ebene,
      ort: r.ort,
      de: r.de,
      en: r.en,
      collapsed: weggefallen,
      isoNum: r.isoNum,
    })
    indexVon.set(schluessel, index)
    if (istBlatt) leafIndex[String(r.id)] = index

    for (const k of eigene) gehe(k, index, [])
  }

  gehe('welt', -1, [])
  console.log('  ' + nodes.length + ' Knoten, ' + gefaltet + ' Ebenen weggefaltet')

  // --- Gebietstexte --------------------------------------------------------
  /*
   * Erklaerungen zu den Gebieten, damit sich im Baum nachlesen laesst, was
   * "Regierungsbezirk Arnsberg" oder "Kanto" eigentlich ist. Staedte bekommen
   * ihren Steckbrief schon in Schritt 3, hier geht es nur um die Aeste.
   */
  const gebiete = [...roh.entries()].filter(
    ([schluessel, r]) => r.ebene !== 'stadt' && indexVon.has(schluessel),
  )
  console.log('  Erklaerungen fuer ' + gebiete.length + ' Gebiete holen')

  const [textDe, textEn] = await Promise.all([
    fetchExtracts('de', gebiete.map(([, r]) => r.titelDe ?? ''), progress('  Gebiete de')),
    fetchExtracts('en', gebiete.map(([, r]) => r.titelEn ?? ''), progress('  Gebiete en')),
  ])

  for (const [schluessel, r] of gebiete) {
    const node = nodes[indexVon.get(schluessel)!]
    if (r.titelDe) node.blurbDe = textDe.get(r.titelDe)
    if (r.titelEn) node.blurbEn = textEn.get(r.titelEn)
  }

  // --- Kurzbericht ---------------------------------------------------------
  console.log('')
  for (const e of EBENEN) {
    const n = nodes.filter((k) => k.ebene === e).length
    if (n > 0) console.log('    ' + e.padEnd(13) + String(n).padStart(6))
  }
  const mitText = nodes.filter((k) => k.blurbDe || k.blurbEn).length
  console.log('  Gebiete mit Erklaerung: ' + mitText)

  const tiefe = new Int32Array(nodes.length)
  nodes.forEach((k, i) => {
    tiefe[i] = k.parent === -1 ? 0 : tiefe[k.parent] + 1
  })
  const stadtTiefen = nodes.map((k, i) => (k.ebene === 'stadt' ? tiefe[i] : 0)).filter(Boolean)
  console.log(
    '  Tiefe der Staedte: ' +
      Math.min(...stadtTiefen) +
      ' bis ' +
      Math.max(...stadtTiefen) +
      ', im Mittel ' +
      (stadtTiefen.reduce((a, b) => a + b, 0) / stadtTiefen.length).toFixed(1),
  )

  writeJson(path.join(PATHS.work, 'tree.json'), { nodes, leafIndex } satisfies BuiltTree)
  console.log('Schritt 4 fertig.')
}

main().catch((err) => {
  console.error('\nSchritt 4 fehlgeschlagen:', err)
  process.exit(1)
})
