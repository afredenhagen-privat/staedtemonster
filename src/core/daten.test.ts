import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { Tree } from './tree.ts'
import { SearchIndex } from './search.ts'
import { entfernungKm } from './geo.ts'
import { indexVariants } from './search.ts'
import type { BildData, BlurbData, MetaData, NodeTuple, StadtTuple } from './types.ts'

/**
 * Prueft die erzeugten Spieldaten, nicht den Code.
 *
 * Diese Datei ist der Grund, warum der Deploy-Workflow die Tests vor dem Bauen
 * laufen laesst: Ein Datenstand, in dem Koeln und Duesseldorf sich nicht mehr in
 * derselben Region treffen, kommt gar nicht erst online. Die Pipeline selbst
 * prueft schon beim Schreiben, aber sie laeuft nur, wenn jemand sie startet —
 * diese Tests laufen bei jedem Push.
 */

const DATEN = path.resolve(__dirname, '../../public/data')

function lies<T>(datei: string): T {
  return JSON.parse(fs.readFileSync(path.join(DATEN, datei), 'utf8')) as T
}

const baum = lies<{
  ebenen: string[]
  nodes: NodeTuple[]
  hidden: Record<string, string[]>
  laenderIso: Record<string, string>
}>('baum.json')
const staedteRoh = lies<{ staedte: StadtTuple[]; thumbPrefix: string }>('staedte.json')
const sucheRoh = lies<{ entries: [string, number][] }>('suche.json')
const meta = lies<MetaData>('meta.json')

const tree = new Tree({ ebenen: baum.ebenen, nodes: baum.nodes })
const staedte = staedteRoh.staedte

const stadtKnoten = new Set(staedte.map(([n]) => n))

/**
 * Sucht den Baumknoten einer Stadt ueber ihren angezeigten deutschen Namen.
 *
 * Ausdruecklich nur unter den Staedten: "Berlin" und "Hamburg" heissen auch
 * Bundeslaender, und die stehen im Baum weiter oben. Ohne diese Einschraenkung
 * pruefte der Test die Lage des Landes statt die der Stadt.
 */
function knotenNamens(name: string): number {
  const i = baum.nodes.findIndex(
    (_, index) => stadtKnoten.has(index) && tree.nameOf(index, 'de') === name,
  )
  expect(i, 'Keine Stadt namens ' + name).toBeGreaterThanOrEqual(0)
  return i
}

/** Dieselbe Stadt, aber als Index in der Staedteliste. */
function stadtNamens(name: string): number {
  const node = knotenNamens(name)
  const i = staedte.findIndex(([n]) => n === node)
  expect(i, name + ' ist keine spielbare Stadt').toBeGreaterThanOrEqual(0)
  return i
}

describe('Baum', () => {
  it('hat genau eine Wurzel, und die steht vorn', () => {
    expect(baum.nodes[0][1]).toBe(-1)
    expect(baum.nodes.filter((n) => n[1] === -1)).toHaveLength(1)
  })

  it('nennt jeden Elternknoten vor seinem Kind', () => {
    baum.nodes.forEach((n, i) => {
      if (i === 0) return
      expect(n[1], 'Knoten ' + i + ' (' + n[3] + ')').toBeGreaterThanOrEqual(0)
      expect(n[1]).toBeLessThan(i)
    })
  })

  it('gibt jedem Knoten mindestens einen Namen', () => {
    // Kontinente und Grossregionen fuehren keinen ortsueblichen Namen, dafuer
    // beide Sprachfelder. Staedte und Laender fuehren umgekehrt immer einen.
    for (const n of baum.nodes) expect((n[3] || n[4] || n[5]).length).toBeGreaterThan(0)
  })

  it('laesst Kontinent und Grossregion ohne ortsueblichen Namen', () => {
    baum.nodes.forEach((n, i) => {
      const ebene = tree.ebeneOf(i)
      if (ebene !== 'kontinent' && ebene !== 'grossregion' && ebene !== 'welt') return
      expect(n[3], tree.nameOf(i, 'de')).toBe('')
      expect(tree.ortIfDistinct(i, 'de')).toBeNull()
      expect(tree.ortIfDistinct(i, 'en')).toBeNull()
      expect(tree.nameOf(i, 'de').length).toBeGreaterThan(0)
      expect(tree.nameOf(i, 'en').length).toBeGreaterThan(0)
    })
  })

  it('vergibt jede GeoNames-Kennung nur einmal', () => {
    const ids = new Set(baum.nodes.map((n) => n[0]))
    expect(ids.size).toBe(baum.nodes.length)
  })

  it('kennt die sieben Ebenen', () => {
    for (const ebene of ['welt', 'kontinent', 'grossregion', 'land', 'region', 'bezirk', 'stadt']) {
      expect(baum.ebenen, ebene + ' fehlt').toContain(ebene)
    }
  })

  it('bleibt flach genug, dass eine Runde spielbar ist', () => {
    const tiefen = staedte.map(([node]) => tree.depthOf(node))
    expect(Math.max(...tiefen)).toBeLessThanOrEqual(7)
    expect(Math.min(...tiefen)).toBeGreaterThanOrEqual(2)
  })
})

describe('Staedte', () => {
  it('sind nach Einwohnerzahl absteigend sortiert', () => {
    for (let i = 1; i < staedte.length; i++) {
      expect(staedte[i][1]).toBeLessThanOrEqual(staedte[i - 1][1])
    }
  })

  it('zeigen jede auf einen eigenen Blattknoten', () => {
    const knoten = new Set(staedte.map(([n]) => n))
    expect(knoten.size).toBe(staedte.length)
  })

  it('haengen alle unter einem Land und einem Kontinent', () => {
    for (const [node] of staedte) {
      expect(tree.vorfahrAufEbene(node, 'land'), tree.nameOf(node, 'de')).toBeGreaterThanOrEqual(0)
      expect(tree.vorfahrAufEbene(node, 'kontinent'), tree.nameOf(node, 'de')).toBeGreaterThanOrEqual(0)
    }
  })

  it('haben alle eine Einwohnerzahl oberhalb der kleinsten Untergrenze', () => {
    for (const [, einwohner] of staedte) expect(einwohner).toBeGreaterThanOrEqual(meta.grenzen.dach)
  })

  it('tragen alle eine brauchbare Koordinate', () => {
    for (const [node, , lat, lon] of staedte) {
      const name = tree.nameOf(node, 'de')
      expect(Number.isFinite(lat), name).toBe(true)
      expect(Number.isFinite(lon), name).toBe(true)
      expect(Math.abs(lat), name).toBeLessThanOrEqual(90)
      expect(Math.abs(lon), name).toBeLessThanOrEqual(180)
      // Der Nullpunkt im Golf von Guinea ist der uebliche Platzhalter fuer
      // "keine Koordinate". Dort liegt keine Stadt.
      expect(lat === 0 && lon === 0, name).toBe(false)
    }
  })

  it('liegen dort, wo die Luftlinie es erwarten laesst', () => {
    const ort = (name: string): [number, number] => {
      const node = knotenNamens(name)
      const eintrag = staedte.find(([n]) => n === node)!
      return [eintrag[2], eintrag[3]]
    }
    const km = (a: string, b: string): number => {
      const [aLat, aLon] = ort(a)
      const [bLat, bLon] = ort(b)
      return entfernungKm(aLat, aLon, bLat, bLon)
    }

    // Koeln nach Duesseldorf rund 34 km, nach Berlin rund 477, nach Tokio 9.100.
    expect(km('Köln', 'Düsseldorf')).toBeLessThan(45)
    expect(km('Köln', 'Berlin')).toBeGreaterThan(440)
    expect(km('Köln', 'Berlin')).toBeLessThan(520)
    expect(km('Köln', 'Tokio')).toBeGreaterThan(8800)
    expect(km('Köln', 'Tokio')).toBeLessThan(9500)
  })

  it('lassen bei jeder waehlbaren Mindestgroesse genug uebrig', () => {
    for (const grenze of [0, 150_000, 500_000, 1_000_000, 5_000_000]) {
      const uebrig = staedte.filter(([, e]) => e >= grenze).length
      expect(uebrig, 'Mindestgroesse ' + grenze).toBeGreaterThan(20)
    }
  })
})

describe('Geografische Stichproben', () => {
  it('legt Koeln und Duesseldorf in dieselbe Region', () => {
    const gemeinsam = tree.lca(knotenNamens('Köln'), knotenNamens('Düsseldorf'))
    expect(['region', 'bezirk']).toContain(tree.ebeneOf(gemeinsam))
  })

  it('legt Koeln und Muenchen in dasselbe Land, aber nicht in dieselbe Region', () => {
    const koeln = knotenNamens('Köln')
    const gemeinsam = tree.lca(koeln, knotenNamens('München'))
    expect(tree.ebeneOf(gemeinsam)).toBe('land')
    expect(tree.nameOf(gemeinsam, 'de')).toBe('Deutschland')
  })

  it('bringt Koeln naeher an Duesseldorf als an Muenchen', () => {
    const koeln = knotenNamens('Köln')
    const nah = tree.stepsToTarget(knotenNamens('Düsseldorf'), koeln)
    const fern = tree.stepsToTarget(knotenNamens('München'), koeln)
    expect(nah).toBeLessThan(fern)
  })

  it('trifft Paris und Berlin in Westeuropa, nicht erst in Europa', () => {
    const gemeinsam = tree.lca(knotenNamens('Paris'), knotenNamens('Berlin'))
    expect(tree.ebeneOf(gemeinsam)).toBe('grossregion')
    expect(tree.nameOf(gemeinsam, 'de')).toBe('Westeuropa')
  })

  it('trifft Berlin und Tokio erst auf der Welt', () => {
    const gemeinsam = tree.lca(knotenNamens('Berlin'), knotenNamens('Tokio'))
    expect(tree.ebeneOf(gemeinsam)).toBe('welt')
  })

  it('haelt Wien und Zuerich naeher beieinander als Wien und Lissabon', () => {
    const wien = knotenNamens('Wien')
    expect(tree.stepsToTarget(knotenNamens('Zürich'), wien)).toBeLessThanOrEqual(
      tree.stepsToTarget(knotenNamens('Lissabon'), wien),
    )
  })

  it('uebersetzt die grossen Ausnahmen ins Deutsche', () => {
    for (const name of ['Mailand', 'Kopenhagen', 'Prag', 'Warschau', 'Moskau', 'Rom']) {
      expect(() => stadtNamens(name)).not.toThrow()
    }
  })
})

describe('Suchindex', () => {
  const suche = new SearchIndex({ entries: sucheRoh.entries })

  it('kennt jede Stadt unter mindestens einem Begriff', () => {
    const bekannt = new Set(sucheRoh.entries.map(([, stadt]) => stadt))
    expect(bekannt.size).toBe(staedte.length)
  })

  it('verweist nur auf vorhandene Staedte', () => {
    for (const [, stadt] of sucheRoh.entries) {
      expect(stadt).toBeGreaterThanOrEqual(0)
      expect(stadt).toBeLessThan(staedte.length)
    }
  })

  it('enthaelt zu jedem angezeigten Namen auch die passende Variante', () => {
    for (const name of ['München', 'Köln', 'Zürich', 'Malmö']) {
      const stadt = stadtNamens(name)
      for (const variante of indexVariants(name)) {
        expect(sucheRoh.entries, name + ' fehlt als ' + variante).toContainEqual([variante, stadt])
      }
    }
  })

  it('findet Staedte ueber ihren fremdsprachigen Namen', () => {
    expect(suche.search('Milano')).toContain(stadtNamens('Mailand'))
    expect(suche.search('muenchen')).toContain(stadtNamens('München'))
  })
})

describe('Nachgeladene Dateien', () => {
  const ids = new Set(baum.nodes.map((n) => String(n[0])))

  it('nennt zu jedem Bild Urheber und Lizenz', () => {
    const bilder = lies<BildData>('bilder.json')
    expect(Object.keys(bilder).length).toBeGreaterThan(staedte.length * 0.5)
    for (const [id, b] of Object.entries(bilder)) {
      expect(ids, 'Bild zu unbekannter Kennung ' + id).toContain(id)
      expect(b.autor.length, id).toBeGreaterThan(0)
      expect(b.lizenz.length, id).toBeGreaterThan(0)
      expect(b.url.length, id).toBeGreaterThan(0)
    }
  })

  it('haengt Steckbriefe und Gebietstexte an bekannte Kennungen', () => {
    for (const datei of ['steckbriefe.de.json', 'gebiete.de.json']) {
      const texte = lies<BlurbData>(datei)
      expect(Object.keys(texte).length, datei).toBeGreaterThan(100)
      for (const [id, b] of Object.entries(texte)) {
        expect(ids, datei + ': unbekannte Kennung ' + id).toContain(id)
        expect(b.text.length, datei + ' ' + id).toBeGreaterThan(0)
        expect(b.url.startsWith('https://'), datei + ' ' + id).toBe(true)
      }
    }
  })

  it('traegt zu jeder nachladbaren Datei einen Inhaltsstempel', () => {
    for (const datei of [
      'steckbriefe.de.json',
      'steckbriefe.en.json',
      'gebiete.de.json',
      'gebiete.en.json',
      'bilder.json',
    ]) {
      expect(meta.textVersion[datei], datei).toMatch(/^[0-9a-f]{8}$/)
    }
  })

  it('beschreibt sich in meta.json richtig', () => {
    expect(meta.counts.knoten).toBe(baum.nodes.length)
    expect(meta.counts.staedte).toBe(staedte.length)
    expect(meta.counts.laender).toBe(baum.nodes.filter((_, i) => tree.ebeneOf(i) === 'land').length)
    expect(meta.builtAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('Weltkarte', () => {
  const karte = lies<{
    type: string
    features: Array<{
      id: string
      properties: { name: string }
      geometry: { type: string; coordinates: unknown }
    }>
  }>('weltkarte.json')

  it('ist eine Sammlung von Laenderumrissen', () => {
    expect(karte.type).toBe('FeatureCollection')
    expect(karte.features.length).toBeGreaterThan(150)
    for (const f of karte.features) {
      expect(['Polygon', 'MultiPolygon'], f.properties.name).toContain(f.geometry.type)
      /*
       * Die Kennung ist entweder eine ISO-Nummer oder eine Ersatzkennung mit
       * "x-" davor. Nordzypern und Somaliland fuehrt Natural Earth ohne Nummer,
       * weil ihre Staatlichkeit umstritten ist.
       */
      expect(f.id, f.properties.name).toMatch(/^(\d{3}|x-[a-z0-9-]+)$/)
    }
  })

  it('vergibt jede Kennung nur einmal', () => {
    const ids = new Set(karte.features.map((f) => f.id))
    expect(ids.size).toBe(karte.features.length)
  })

  it('findet zu fast jedem bespielten Land einen Umriss', () => {
    const aufDerKarte = new Set(karte.features.map((f) => String(f.id)))
    const laender = Object.entries(baum.laenderIso)
    expect(laender.length).toBeGreaterThan(150)

    const ohneUmriss = laender.filter(([, iso]) => !aufDerKarte.has(iso))
    /*
     * Ein paar Kleinstaaten fehlen und muessen fehlen duerfen: In der
     * Aufloesung 1:110 Millionen sind Hongkong, Macau und Singapur Teil ihres
     * Nachbarn, und dem Kosovo hat GeoNames gar keine ISO-Nummer gegeben. Ihre
     * Staedte erscheinen trotzdem als Punkt, nur ihr Land leuchtet nicht mit.
     */
    expect(ohneUmriss.length, ohneUmriss.map(([i]) => tree.nameOf(Number(i), 'de')).join(', ')).toBeLessThan(12)
  })

  it('verweist nur auf vorhandene Landknoten', () => {
    for (const index of Object.keys(baum.laenderIso)) {
      const i = Number(index)
      expect(i).toBeGreaterThanOrEqual(0)
      expect(i).toBeLessThan(baum.nodes.length)
      expect(tree.ebeneOf(i), 'Knoten ' + i).toBe('land')
    }
  })

  it('liefert eine feinere Fassung zum Hineinzoomen', () => {
    const fein = lies<{ features: Array<{ id: string; geometry: { coordinates: unknown } }> }>(
      'weltkarte-detail.json',
    )
    // Mehr Umrisse und deutlich mehr Stuetzpunkte als die grobe Fassung.
    expect(fein.features.length).toBeGreaterThanOrEqual(karte.features.length)

    const punkte = (f: { geometry: { coordinates: unknown } }): number =>
      JSON.stringify(f.geometry.coordinates).split('[').length
    const grob = karte.features.reduce((a, f) => a + punkte(f), 0)
    const genau = fein.features.reduce((a, f) => a + punkte(f), 0)
    expect(genau).toBeGreaterThan(grob * 3)
  })

  it('vergibt auch in der feinen Fassung jede Kennung nur einmal', () => {
    const fein = lies<{ features: Array<{ id: string }> }>('weltkarte-detail.json')
    const ids = new Set(fein.features.map((f) => f.id))
    expect(ids.size).toBe(fein.features.length)
  })

  it('kennt die Umrisse der grossen bespielten Laender', () => {
    const aufDerKarte = new Set(karte.features.map((f) => String(f.id)))
    for (const name of ['Deutschland', 'Frankreich', 'Brasilien', 'Japan', 'Australien']) {
      const node = baum.nodes.findIndex((_, i) => tree.ebeneOf(i) === 'land' && tree.nameOf(i, 'de') === name)
      expect(node, name).toBeGreaterThanOrEqual(0)
      expect(aufDerKarte, name).toContain(baum.laenderIso[String(node)])
    }
  })
})

describe('Weggefaltete Ebenen', () => {
  it('verweisen nur auf vorhandene Knoten', () => {
    for (const key of Object.keys(baum.hidden)) {
      const i = Number(key)
      expect(i).toBeGreaterThanOrEqual(0)
      expect(i).toBeLessThan(baum.nodes.length)
      expect(baum.hidden[key].length).toBeGreaterThan(0)
    }
  })

  it('lassen Kontinent und Land stehen', () => {
    // Beide Ebenen tragen die Auswahl im Spiel und duerfen nie wegfallen.
    expect(baum.nodes.filter((_, i) => tree.ebeneOf(i) === 'kontinent').length).toBeGreaterThan(3)
    expect(baum.nodes.filter((_, i) => tree.ebeneOf(i) === 'land').length).toBeGreaterThan(100)
  })
})
