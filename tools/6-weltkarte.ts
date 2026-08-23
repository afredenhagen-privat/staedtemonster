/**
 * Schritt 6: Weltkarte erzeugen.
 *
 * Die Kartenansicht braucht Umrisse. Sie kommen aus Natural Earth in der
 * Aufloesung 1:110 Millionen — gemeinfrei, und die grobste der drei Stufen ist
 * hier genau die richtige: Auf einem Bildschirm, der die ganze Welt zeigt, ist
 * jede feinere Kuestenlinie unsichtbar und kostet nur Bytes.
 *
 * Ausgeliefert wird GeoJSON und nicht das TopoJSON des Pakets. TopoJSON ist
 * kompakter, muesste dafuer aber im Browser wieder aufgefaltet werden — das
 * waere eine weitere Bibliothek im Bundle, um eine Datei kleiner zu machen, die
 * gepackt ohnehin nur ein paar Dutzend Kilobyte wiegt.
 *
 * Ergebnis: public/data/weltkarte.json
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { feature } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import { PATHS, ensureDirs, writeJson } from './paths.ts'

/**
 * Nachkommastellen der Koordinaten.
 *
 * Zwei Stellen sind rund einen Kilometer. Die Stuetzpunkte dieser Aufloesung
 * liegen Dutzende Kilometer auseinander, es geht also nichts verloren — die
 * volle Genauigkeit der Quelle waere nur laengerer Text.
 */
const STELLEN = 2

/**
 * Die Antarktis bleibt draussen.
 *
 * Dort liegt keine spielbare Stadt, sie wird nie hervorgehoben, und in jeder
 * Projektion frisst sie den unteren Rand der Karte. Ohne sie rueckt der Teil
 * der Welt, um den es geht, naeher zusammen.
 */
const OHNE = new Set(['010'])

/**
 * Umrisse ohne ISO-Nummer.
 *
 * Natural Earth zeichnet auch Gebiete, deren Staatlichkeit umstritten ist, und
 * laesst ihre Kennung dann leer. Ohne eigene Kennung hiessen sie alle drei
 * "undefined" — als Schluessel in der Zeichnung waere das ein Zusammenstoss.
 *
 * Der Kosovo bekommt die "000", denn genau die vergibt GeoNames fuer ihn. Damit
 * leuchtet er auf der Karte mit, sobald er im Spiel eingegrenzt ist. Fuer
 * Nordzypern und Somaliland gibt es im Spielbaum ohnehin kein Gegenstueck; sie
 * bekommen eine Kennung, die mit keiner ISO-Nummer verwechselt werden kann.
 */
const ERSATZ_ID: Record<string, string> = {
  Kosovo: '000',
  'N. Cyprus': 'x-nordzypern',
  Somaliland: 'x-somaliland',
}

type Ring = number[][]

function rundeRing(ring: Ring): Ring {
  const faktor = 10 ** STELLEN
  const out: Ring = []
  for (const [lon, lat] of ring) {
    const p = [Math.round(lon * faktor) / faktor, Math.round(lat * faktor) / faktor]
    // Nach dem Runden fallen benachbarte Stuetzpunkte gelegentlich zusammen.
    const letzter = out[out.length - 1]
    if (letzter && letzter[0] === p[0] && letzter[1] === p[1]) continue
    out.push(p)
  }
  // Ein Ring muss geschlossen bleiben, sonst zeichnet ihn niemand als Flaeche.
  const erster = out[0]
  const letzter = out[out.length - 1]
  if (erster && letzter && (erster[0] !== letzter[0] || erster[1] !== letzter[1])) out.push([...erster])
  return out.length >= 4 ? out : ring
}

function rundeGeometrie(geo: { type: string; coordinates: unknown }): { type: string; coordinates: unknown } {
  if (geo.type === 'Polygon') {
    return { type: geo.type, coordinates: (geo.coordinates as Ring[]).map(rundeRing) }
  }
  if (geo.type === 'MultiPolygon') {
    return {
      type: geo.type,
      coordinates: (geo.coordinates as Ring[][]).map((polygon) => polygon.map(rundeRing)),
    }
  }
  return geo
}

function main(): void {
  ensureDirs()
  console.log('Schritt 6: Weltkarte erzeugen')

  // Die Daten liegen im Paket world-atlas, das nur zur Bauzeit gebraucht wird.
  const quelle = path.join(PATHS.root, 'node_modules', 'world-atlas', 'countries-110m.json')
  if (!fs.existsSync(quelle)) {
    throw new Error('world-atlas fehlt. npm install nachholen.')
  }

  const topo = JSON.parse(fs.readFileSync(quelle, 'utf8')) as Topology
  const sammlung = feature(topo, topo.objects.countries as GeometryCollection) as unknown as {
    type: 'FeatureCollection'
    features: Array<{
      type: 'Feature'
      id?: string | number
      properties: { name?: string }
      geometry: { type: string; coordinates: unknown }
    }>
  }

  const ohneKennung: string[] = []
  const features = sammlung.features
    .filter((f) => f.geometry && !OHNE.has(String(f.id)))
    .map((f) => {
      const name = f.properties?.name ?? ''
      let id = f.id === undefined || f.id === null ? '' : String(f.id)
      if (!id || id === 'undefined' || id === '-99') {
        id = ERSATZ_ID[name] ?? 'x-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
        ohneKennung.push(name + ' -> ' + id)
      }
      return {
        type: 'Feature' as const,
        // Die ISO-Nummer verbindet das Polygon mit dem Land im Spielbaum.
        id,
        properties: { name },
        geometry: rundeGeometrie(f.geometry),
      }
    })

  const doppelt = features.map((f) => f.id).filter((id, i, alle) => alle.indexOf(id) !== i)
  if (doppelt.length > 0) throw new Error('Doppelte Kennung auf der Karte: ' + doppelt.join(', '))

  const karte = { type: 'FeatureCollection' as const, features }

  const datei = path.join(PATHS.out, 'weltkarte.json')
  writeJson(datei, karte)

  const roh = fs.statSync(datei).size
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(karte), 'utf8')).length
  console.log('  ' + features.length + ' Laenderumrisse')
  if (ohneKennung.length > 0) {
    console.log('  ohne ISO-Nummer, mit Ersatzkennung: ' + ohneKennung.join(', '))
  }
  console.log(
    '  weltkarte.json: ' + Math.round(roh / 1024) + ' KB roh, ' + Math.round(gz / 1024) + ' KB gepackt',
  )
  console.log('Schritt 6 fertig.')
}

try {
  main()
} catch (err) {
  console.error('\nSchritt 6 fehlgeschlagen:', err)
  process.exit(1)
}
