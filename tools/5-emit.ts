/**
 * Schritt 5: Spieldateien schreiben.
 *
 * Baut aus pool.json und tree.json die Dateien, die ausgeliefert werden, und
 * prueft sie. Schlaegt eine Zusicherung fehl, bricht der Lauf ab, statt kaputte
 * Daten ins Repo zu schreiben.
 *
 * Ergebnis: public/data/
 */
import path from 'node:path'
import zlib from 'node:zlib'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { CONFIG } from './config.ts'
import { PATHS, ensureDirs, readJson, writeJson } from './paths.ts'
import { THUMB_PREFIX } from './commons.ts'
import { indexVariants } from '../src/core/search.ts'
import type { NodeTuple, StadtTuple } from '../src/core/types.ts'
import type { PoolStadt } from './3-enrich.ts'
import type { BuiltTree } from './4-build-tree.ts'

function gzipSize(data: unknown): number {
  return zlib.gzipSync(Buffer.from(JSON.stringify(data), 'utf8')).length
}

/** Kurzer Inhaltsstempel einer fertigen Datei. Nur zur Unterscheidung, nicht kryptografisch. */
function stempel(datei: string): string {
  return crypto.createHash('sha1').update(fs.readFileSync(datei)).digest('hex').slice(0, 8)
}

/** Dateien, die nachgeladen werden und deshalb einen Inhaltsstempel brauchen. */
const NACHLADBAR = [
  'steckbriefe.de.json',
  'steckbriefe.en.json',
  'gebiete.de.json',
  'gebiete.en.json',
  'bilder.json',
] as const

type Text = { text: string; url: string; lang?: 'de' | 'en' }

/**
 * Fehlt der Text in der gespielten Sprache, springt die andere ein.
 *
 * Das betrifft vor allem die Bezirke: Zu einem japanischen Landkreis gibt es
 * einen englischen Artikel und keinen deutschen. Lieber ein englischer Absatz
 * mit ehrlicher Herkunftsangabe als gar keine Erklaerung; die Oberflaeche
 * schreibt dazu, aus welcher Wikipedia er stammt.
 */
function mitRueckfall(
  primaer: Record<string, Text>,
  ersatz: Record<string, Text>,
  ersatzLang: 'de' | 'en',
): Record<string, Text> {
  const out: Record<string, Text> = { ...primaer }
  for (const [k, v] of Object.entries(ersatz)) {
    if (!out[k]) out[k] = { ...v, lang: ersatzLang }
  }
  return out
}

function mb(bytes: number): string {
  return bytes >= 1e6 ? (bytes / 1e6).toFixed(2) + ' MB' : Math.round(bytes / 1024) + ' KB'
}

function main(): void {
  ensureDirs()
  console.log('Schritt 5: Spieldateien schreiben')

  const pool = readJson<PoolStadt[]>(path.join(PATHS.work, 'pool.json'))
  const built = readJson<BuiltTree>(path.join(PATHS.work, 'tree.json'))

  // --- baum.json -----------------------------------------------------------
  const ebenen: string[] = []
  const ebeneIndex = new Map<string, number>()
  const ebeneId = (e: string): number => {
    let i = ebeneIndex.get(e)
    if (i === undefined) {
      i = ebenen.length
      ebenen.push(e)
      ebeneIndex.set(e, i)
    }
    return i
  }

  const nodes: NodeTuple[] = built.nodes.map((n) => [n.id, n.parent, ebeneId(n.ebene), n.ort, n.de, n.en])
  const hidden: Record<string, string[]> = {}
  built.nodes.forEach((n, i) => {
    if (n.collapsed.length > 0) hidden[String(i)] = n.collapsed
  })
  /*
   * Die ISO-Nummer je Landknoten, fuer die Weltkarte.
   *
   * Sie steht hier nach Knotenindex und nicht nach GeoNames-Kennung: baum.json
   * ist die Datei, die diese Indizes ueberhaupt erst festlegt, und sie liegt mit
   * ihnen zusammen im Precache. Ein Auseinanderlaufen ist damit ausgeschlossen.
   */
  const laenderIso: Record<string, string> = {}
  built.nodes.forEach((n, i) => {
    if (n.ebene === 'land' && n.isoNum) laenderIso[String(i)] = n.isoNum
  })
  const baumData = { ebenen, nodes, hidden, laenderIso }

  // --- staedte.json --------------------------------------------------------
  /*
   * Nach Einwohnerzahl absteigend. Damit ist jede waehlbare Mindestgroesse ein
   * Praefix dieser Liste, und das Spiel braucht zum Filtern keinen Durchlauf,
   * sondern nur eine Grenze.
   */
  const sortiert = [...pool].sort((a, b) => b.einwohner - a.einwohner || a.ort.localeCompare(b.ort))
  /*
   * Drei Nachkommastellen bei den Koordinaten, also rund hundert Meter.
   * Die volle Genauigkeit von GeoNames waere hier nur Ballast: Die Zahlen
   * tragen die Luftlinie zwischen zwei Staedten, und die steht auf ganze
   * Kilometer gerundet in der Anzeige.
   */
  const rund = (n: number): number => Math.round(n * 1000) / 1000
  const staedte: StadtTuple[] = sortiert.map((p) => {
    const node = built.leafIndex[String(p.id)]
    if (node === undefined) throw new Error('Kein Baumknoten fuer ' + p.ort + ' (' + p.id + ')')
    return [node, p.einwohner, rund(p.lat), rund(p.lon)]
  })
  const staedteData = { staedte, thumbPrefix: THUMB_PREFIX }

  // --- suche.json ----------------------------------------------------------
  const entries: Array<[string, number]> = []
  const gesehen = new Set<string>()
  sortiert.forEach((p, i) => {
    for (const name of [p.ort, p.de, p.en, ...p.alt]) {
      if (!name) continue
      for (const variante of indexVariants(name)) {
        const schluessel = variante + '#' + i
        if (gesehen.has(schluessel)) continue
        gesehen.add(schluessel)
        entries.push([variante, i])
      }
    }
  })
  const sucheData = { entries }

  // --- bilder.json ---------------------------------------------------------
  /*
   * Bildnachweise stehen in einer eigenen, nachgeladenen Datei.
   *
   * Urheber und Lizenz sind zusammen laenger als der ganze uebrige Eintrag
   * einer Stadt. Im Precache waeren sie fuer jede Runde bezahlt, gebraucht
   * werden sie erst am Ende einer einzigen. Schluessel ist die GeoNames-Kennung,
   * weil die einen Neubau der Daten ueberlebt und Knotenindizes nicht.
   */
  const bilder: Record<string, { url: string; autor: string; lizenz: string; lizenzUrl?: string; seite: string }> = {}
  for (const p of sortiert) {
    if (!p.bild) continue
    bilder[String(p.id)] = {
      url: p.bild.thumb,
      autor: p.bild.author,
      lizenz: p.bild.license,
      lizenzUrl: p.bild.licenseUrl,
      seite: p.bild.descriptionUrl,
    }
  }

  // --- Texte ---------------------------------------------------------------
  const gebieteNurDe: Record<string, Text> = {}
  const gebieteNurEn: Record<string, Text> = {}
  built.nodes.forEach((n) => {
    if (n.blurbDe) gebieteNurDe[String(n.id)] = n.blurbDe
    if (n.blurbEn) gebieteNurEn[String(n.id)] = n.blurbEn
  })
  const gebieteDe = mitRueckfall(gebieteNurDe, gebieteNurEn, 'en')
  const gebieteEn = mitRueckfall(gebieteNurEn, gebieteNurDe, 'de')

  const steckNurDe: Record<string, Text> = {}
  const steckNurEn: Record<string, Text> = {}
  for (const p of sortiert) {
    if (p.blurbDe) steckNurDe[String(p.id)] = p.blurbDe
    if (p.blurbEn) steckNurEn[String(p.id)] = p.blurbEn
  }
  const steckbriefeDe = mitRueckfall(steckNurDe, steckNurEn, 'en')
  const steckbriefeEn = mitRueckfall(steckNurEn, steckNurDe, 'de')

  // --- Zusicherungen -------------------------------------------------------
  const fehler: string[] = []

  built.nodes.forEach((n, i) => {
    if (i === 0 && n.parent !== -1) fehler.push('Der Wurzelknoten hat einen Elternknoten.')
    if (i > 0 && (n.parent < 0 || n.parent >= i)) {
      fehler.push('Knoten ' + i + ' (' + n.ort + ') hat einen ungueltigen Elternindex ' + n.parent + '.')
    }
    // Kontinente und Grossregionen fuehren keinen Namen in der Landessprache,
    // dafuer beide Sprachfelder. Einer von dreien muss stehen.
    if (!n.ort && !n.de && !n.en) fehler.push('Knoten ' + i + ' hat keinen Namen.')
  })

  const blattKnoten = new Set(staedte.map(([node]) => node))
  if (blattKnoten.size !== staedte.length) fehler.push('Zwei Staedte zeigen auf denselben Baumknoten.')

  for (const p of sortiert) {
    if (!p.ort) fehler.push('Eine Stadt ohne Namen (' + p.id + ').')
    if (p.einwohner <= 0) fehler.push(p.ort + ' hat keine Einwohnerzahl.')
    // Ohne Koordinate laesst sich keine Luftlinie rechnen. Der Nullpunkt im
    // Golf von Guinea ist dabei genauso verdaechtig wie ein fehlender Wert.
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon) || (p.lat === 0 && p.lon === 0)) {
      fehler.push(p.ort + ' hat keine brauchbare Koordinate.')
    }
    if (Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) {
      fehler.push(p.ort + ' liegt ausserhalb des Gradnetzes.')
    }
  }
  for (const [id, b] of Object.entries(bilder)) {
    if (!b.autor || !b.lizenz) fehler.push('Bild zu ' + id + ' ohne Urheber- oder Lizenzangabe.')
  }

  // Jede waehlbare Mindestgroesse muss noch Staedte uebrig lassen.
  for (const grenze of CONFIG.MINDESTGROESSEN) {
    const uebrig = staedte.filter(([, e]) => e >= grenze).length
    if (uebrig < 20) {
      fehler.push('Mindestgroesse ' + grenze + ' laesst nur ' + uebrig + ' Staedte uebrig.')
    }
  }

  if (fehler.length > 0) {
    console.error('\n  Die Daten haben ' + fehler.length + ' Probleme:')
    for (const f of fehler.slice(0, 25)) console.error('    ' + f)
    if (fehler.length > 25) console.error('    ... und ' + (fehler.length - 25) + ' weitere')
    throw new Error('Zusicherungen verletzt, es wird nichts geschrieben.')
  }

  // --- meta.json -----------------------------------------------------------
  const meta: {
    builtAt: string
    counts: { knoten: number; staedte: number; laender: number }
    grenzen: { dach: number; europa: number; welt: number }
    textVersion: Record<string, string>
    sources: Record<string, string>
  } = {
    builtAt: new Date().toISOString().slice(0, 10),
    counts: {
      knoten: nodes.length,
      staedte: staedte.length,
      laender: built.nodes.filter((n) => n.ebene === 'land').length,
    },
    grenzen: {
      dach: CONFIG.POOL.dach.min,
      europa: CONFIG.POOL.europa.min,
      welt: CONFIG.POOL.welt.min,
    },
    textVersion: {},
    sources: {
      geonames: 'GeoNames, CC BY 4.0',
      wikidata: 'Wikidata, CC0',
      wikipedia: 'Wikipedia, CC BY-SA 4.0',
      commons: 'Wikimedia Commons, Lizenz je Bild einzeln angegeben',
    },
  }

  // --- schreiben -----------------------------------------------------------
  // meta.json steht am Ende, weil es die Stempel der anderen Dateien traegt.
  const dateien: Array<[string, unknown]> = [
    ['baum.json', baumData],
    ['staedte.json', staedteData],
    ['suche.json', sucheData],
    ['steckbriefe.de.json', steckbriefeDe],
    ['steckbriefe.en.json', steckbriefeEn],
    ['gebiete.de.json', gebieteDe],
    ['gebiete.en.json', gebieteEn],
    ['bilder.json', bilder],
    ['meta.json', meta],
  ]

  let gesamtGz = 0
  console.log('')
  console.log('  Datei                  roh        gepackt')
  for (const [name, data] of dateien) {
    const file = path.join(PATHS.out, name)
    if (name === 'meta.json') {
      for (const n of NACHLADBAR) meta.textVersion[n] = stempel(path.join(PATHS.out, n))
    }
    writeJson(file, data)
    const roh = fs.statSync(file).size
    const gz = gzipSize(data)
    gesamtGz += gz
    console.log('  ' + name.padEnd(21) + mb(roh).padStart(8) + mb(gz).padStart(12))
  }
  console.log('  ' + 'Summe'.padEnd(21) + ''.padStart(8) + mb(gesamtGz).padStart(12))

  const precacheGz = dateien
    .filter(([n]) => ['baum.json', 'staedte.json', 'suche.json', 'meta.json'].includes(n))
    .reduce((sum, [, d]) => sum + gzipSize(d), 0)
  console.log('  davon fest im Precache des Service Workers: ' + mb(precacheGz))

  console.log('')
  console.log('  Baumknoten: ' + nodes.length + ', Staedte: ' + staedte.length)
  console.log('  Suchbegriffe: ' + entries.length)
  console.log('  Bilder: ' + Object.keys(bilder).length)
  console.log('  Staedte je Mindestgroesse:')
  for (const grenze of CONFIG.MINDESTGROESSEN) {
    const uebrig = staedte.filter(([, e]) => e >= grenze).length
    console.log('    ab ' + String(grenze).padStart(9) + ': ' + String(uebrig).padStart(6))
  }
  const ausgewichen = (x: Record<string, Text>): number => Object.values(x).filter((v) => v.lang).length
  console.log(
    '  Steckbriefe deutsch: ' +
      Object.keys(steckbriefeDe).length +
      ' (' +
      ausgewichen(steckbriefeDe) +
      ' aus dem Englischen)',
  )
  console.log(
    '  Gebietstexte deutsch: ' +
      Object.keys(gebieteDe).length +
      ' (' +
      ausgewichen(gebieteDe) +
      ' aus dem Englischen), von ' +
      built.nodes.filter((n) => n.ebene !== 'stadt').length +
      ' Gebieten',
  )
  console.log('Schritt 5 fertig.')
}

try {
  main()
} catch (err) {
  console.error('\nSchritt 5 fehlgeschlagen:', err)
  process.exit(1)
}
