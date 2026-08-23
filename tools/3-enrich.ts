/**
 * Schritt 3: Staedte anreichern.
 *
 * Zu jeder Stadt im Pool kommen Steckbrief und Foto dazu. Die Artikeltitel und
 * der Bilddateiname stehen schon aus Schritt 2 fest, hier wird nur noch geholt:
 * die Einleitungsabsaetze bei Wikipedia, die Bildnachweise bei Commons.
 *
 * Die Bildnachweise sind der Punkt mit dem echten Kleingedruckten. Fast jede
 * Commons-Lizenz verlangt die Nennung von Urheber und Lizenz. Beides wird hier
 * eingesammelt und mitgespeichert; nachtraeglich waere das fuer ein paar tausend
 * Bilder kaum noch aufzuholen.
 *
 * Ergebnis: data/work/pool.json
 */
import path from 'node:path'
import { PATHS, ensureDirs, readJson, writeJson } from './paths.ts'
import { fetchImageInfo, type CommonsInfo } from './commons.ts'
import { fetchExtracts, type Summary } from './wikipedia.ts'
import { progress } from './http.ts'
import type { GeoDaten } from './1-fetch-geonames.ts'
import type { WikidataDaten } from './2-fetch-wikidata.ts'

export interface PoolStadt {
  id: number
  /** Amtlicher Name aus GeoNames. Steht im Spiel als Nebenname unter der Anzeige. */
  ort: string
  /** Deutscher Name, leer wenn er dem amtlichen entspricht. */
  de: string
  /** Englischer Name, leer wenn er dem amtlichen entspricht. */
  en: string
  /** Nebenschreibweisen, nur fuer die Suche. Werden nie angezeigt. */
  alt: string[]
  iso: string
  region: string
  bezirk: string
  einwohner: number
  /** Fuer die Luftlinie zwischen zwei Staedten. */
  lat: number
  lon: number
  /** Zahl der Wikipedia-Sprachversionen, als Mass fuer Bekanntheit. */
  sitelinks: number
  titelDe?: string
  titelEn?: string
  bild?: CommonsInfo
  blurbDe?: Summary
  blurbEn?: Summary
}

/**
 * Ein Name taugt nur als eigener Eintrag, wenn er sich vom amtlichen
 * unterscheidet. Wikidata setzt als deutsches Label meist einfach den
 * Ortsnamen ein, und dann stuende im Spiel zweimal dasselbe untereinander.
 */
function abweichenderName(name: string | undefined, ort: string): string {
  if (!name) return ''
  const n = name.trim()
  if (!n || n === ort) return ''
  if (n.toLowerCase() === ort.toLowerCase()) return ''
  return n
}

async function main(): Promise<void> {
  ensureDirs()
  console.log('Schritt 3: Staedte anreichern')

  const geo = readJson<GeoDaten>(path.join(PATHS.work, 'geo.json'))
  const wd = readJson<WikidataDaten>(path.join(PATHS.work, 'wikidata.json'))

  const pool: PoolStadt[] = geo.staedte.map((s) => {
    const w = wd[String(s.id)] ?? {}
    return {
      id: s.id,
      ort: s.name,
      de: abweichenderName(w.de, s.name),
      en: abweichenderName(w.en, s.name),
      // Was schon als deutscher oder englischer Name im Index steht, muss nicht
      // ein zweites Mal als Nebenschreibweise hinein.
      alt: s.alt.filter((n) => n !== w.de && n !== w.en),
      iso: s.iso,
      region: s.region,
      bezirk: s.bezirk,
      einwohner: s.einwohner,
      lat: s.lat,
      lon: s.lon,
      sitelinks: w.sitelinks ?? 0,
      titelDe: w.titelDe,
      titelEn: w.titelEn,
    }
  })
  console.log('  ' + pool.length + ' Staedte im Pool')

  // --- Steckbriefe ---------------------------------------------------------
  console.log('  Einleitungsabsaetze bei Wikipedia holen')
  const [de, en] = await Promise.all([
    fetchExtracts('de', pool.map((p) => p.titelDe ?? ''), progress('  Steckbriefe de')),
    fetchExtracts('en', pool.map((p) => p.titelEn ?? ''), progress('  Steckbriefe en')),
  ])
  for (const p of pool) {
    if (p.titelDe) p.blurbDe = de.get(p.titelDe)
    if (p.titelEn) p.blurbEn = en.get(p.titelEn)
  }

  // --- Bildnachweise -------------------------------------------------------
  const dateien = geo.staedte
    .map((s) => wd[String(s.id)]?.bild)
    .filter((f): f is string => Boolean(f))
  console.log('  Bildnachweise bei Commons holen: ' + new Set(dateien).size + ' Dateien')
  const bilder = await fetchImageInfo(dateien, progress('  Bilder'))

  for (const p of pool) {
    const datei = wd[String(p.id)]?.bild
    if (!datei) continue
    const info = bilder.get(datei)
    // Ohne Urheber oder Lizenz wird das Bild nicht benutzt. Lieber keins als
    // eines, das die Lizenz verletzt.
    if (info && info.author && info.license) p.bild = info
  }

  // --- Kurzbericht ---------------------------------------------------------
  const zaehle = (f: (p: PoolStadt) => unknown): number => pool.filter((p) => f(p)).length
  console.log('')
  console.log('  mit Foto:              ' + zaehle((p) => p.bild) + ' von ' + pool.length)
  console.log('  mit deutschem Steckbrief: ' + zaehle((p) => p.blurbDe))
  console.log('  mit englischem Steckbrief: ' + zaehle((p) => p.blurbEn))
  console.log('  mit abweichendem deutschen Namen: ' + zaehle((p) => p.de))

  const ohneAlles = pool.filter((p) => !p.blurbDe && !p.blurbEn)
  if (ohneAlles.length > 0) {
    console.log(
      '  ganz ohne Text: ' +
        ohneAlles.length +
        ', Beispiele: ' +
        ohneAlles.slice(0, 8).map((p) => p.ort + ' (' + p.iso + ')').join(', '),
    )
  }

  writeJson(path.join(PATHS.work, 'pool.json'), pool)
  console.log('Schritt 3 fertig.')
}

main().catch((err) => {
  console.error('\nSchritt 3 fehlgeschlagen:', err)
  process.exit(1)
})
