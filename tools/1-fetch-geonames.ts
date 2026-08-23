/**
 * Schritt 1: Geografie von GeoNames holen.
 *
 * GeoNames liefert die vollstaendige Verwaltungsgliederung der Welt als
 * Textdateien mit Tabulatoren, gemeinfrei nutzbar unter CC BY 4.0. Vier Dateien
 * reichen: die Staedte selbst, die Laender, die Regionen (admin1) und die
 * Bezirke (admin2).
 *
 * Hier wird nur geladen, geparst und auf den Spielpool geschnitten. Namen in
 * deutscher Sprache, Bilder und Texte kommen in den naechsten Schritten dazu.
 *
 * Ergebnis: data/work/geo.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { unzipSync } from 'fflate'
import { CONFIG, poolGrenze } from './config.ts'
import { PATHS, ensureDirs, writeJson } from './paths.ts'
import { GROSSREGION_VON_LAND } from './regionen.ts'

export interface GeoLand {
  iso: string
  /**
   * Numerischer ISO-3166-Code, dreistellig mit fuehrenden Nullen.
   *
   * Er verbindet das Land mit seinem Umriss auf der Weltkarte: Natural Earth
   * kennt weder GeoNames-Kennungen noch Laendernamen als verlaesslichen
   * Schluessel, wohl aber diese Nummer.
   */
  isoNum: string
  /** Englischer Name aus GeoNames. Der deutsche kommt aus Wikidata. */
  name: string
  /** Kontinentcode aus der Grossregion, nicht aus GeoNames. Siehe regionen.ts. */
  kontinent: string
  geonameid: number
  einwohner: number
}

export interface GeoGebiet {
  /** "DE.05" fuer eine Region, "DE.05.053" fuer einen Bezirk. */
  code: string
  name: string
  geonameid: number
}

export interface GeoStadt {
  id: number
  name: string
  /** Weitere Schreibweisen fuer die Suche, siehe alternativNamen(). */
  alt: string[]
  iso: string
  /** Vollstaendiger admin1-Schluessel, also "DE.05". Leer, wenn unbekannt. */
  region: string
  /** Vollstaendiger admin2-Schluessel, also "DE.05.053". Leer, wenn unbekannt. */
  bezirk: string
  einwohner: number
  lat: number
  lon: number
}

export interface GeoDaten {
  laender: GeoLand[]
  regionen: GeoGebiet[]
  bezirke: GeoGebiet[]
  staedte: GeoStadt[]
}

/**
 * Ortstypen, die nicht als eigene Stadt zaehlen.
 *
 * PPLX ist ein Stadtteil. Ohne diese Sperre stuenden Neukoelln, Shinjuku und
 * Brooklyn als eigene Staedte neben Berlin, Tokio und New York — und ein Tipp
 * auf Brooklyn haette New York als Nachbarn statt als Ort. Die uebrigen drei
 * sind aufgegebene, zerstoerte oder historische Orte.
 */
const KEINE_STADT = new Set(['PPLX', 'PPLQ', 'PPLW', 'PPLH'])

/**
 * Hoechstens so viele Nebenschreibweisen je Stadt kommen in den Suchindex.
 *
 * Grosszuegig, weil GeoNames alphabetisch sortiert: Bei vier Eintraegen bekaeme
 * Mailand "Mila, Milaan, Milana, Milanu" und ausgerechnet Milano nicht mehr.
 * Zusaetzliche Schreibweisen derselben Stadt kosten fast nichts — sie erzeugen
 * keinen zusaetzlichen Vorschlag, sondern nur einen weiteren Weg zum selben.
 */
const MAX_ALT = 25

/** Wie viele Anfangszeichen eine Nebenschreibweise mit dem Hauptnamen teilen muss. */
const ALT_PRAEFIX = 3

/** "Mailand" wird zu "mailand", "Køge" zu "koge". Nur fuer den Vergleich hier. */
function schlicht(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

/**
 * Brauchbare Nebenschreibweisen aus der alternatenames-Spalte.
 *
 * GeoNames fuehrt seinen Hauptnamen meist in der international ueblichen Form:
 * Milan, Rome, Prague. Wikidata steuert Mailand, Rom und Prag bei — der
 * einheimische Name Milano, Roma, Praha steht damit nirgends, und wer ihn
 * eintippt, findet nichts. Dafuer ist diese Spalte da.
 *
 * Sie ist allerdings ein Sammelbecken. Alphabetisch sortiert stehen bei Warschau
 * ganz vorn "Barsobia" und "Paris of the North", bei Rom "An Róimh" und bei
 * Muenchen das Flughafenkuerzel MUC. Wer davon die ersten paar nimmt, macht die
 * Suche schlechter statt besser: Ein Tipp auf "Paris" fuehrte dann nach Warschau.
 *
 * Deshalb kommt nur durch, was mit dem Hauptnamen die ersten Zeichen teilt.
 * Genau so verhalten sich Endonyme zu ihren Exonymen — Milano zu Milan, Roma zu
 * Rome, Praha zu Prague, Warszawa zu Warsaw. Was voellig anders anfaengt, ist
 * entweder Rauschen oder ein Name, den Wikidata ohnehin schon liefert.
 */
function alternativNamen(spalte: string | undefined, hauptname: string): string[] {
  if (!spalte) return []
  const haupt = schlicht(hauptname)
  if (haupt.length < ALT_PRAEFIX) return []
  const anfang = haupt.slice(0, ALT_PRAEFIX)

  const bekannt = new Set([haupt])
  const out: string[] = []

  for (const roh of spalte.split(',')) {
    const name = roh.trim()
    if (name.length < 3 || name.length > 40) continue
    if (!/^[\p{Script=Latin}\p{M} .'’-]+$/u.test(name)) continue
    // MIL, ROM, VIE: Flughafenkuerzel. Sie stehen mit in der Spalte und sind
    // als Ortsname nichts wert.
    if (/^[A-Z]{3}$/.test(name)) continue

    const schluessel = schlicht(name)
    if (schluessel.length < 3 || bekannt.has(schluessel)) continue
    if (!schluessel.startsWith(anfang)) continue

    bekannt.add(schluessel)
    out.push(name)
    if (out.length >= MAX_ALT) break
  }
  return out
}

async function lade(datei: string): Promise<Buffer> {
  const ziel = path.join(PATHS.raw, datei)
  if (fs.existsSync(ziel)) {
    console.log('  ' + datei + ' liegt schon vor')
    return fs.readFileSync(ziel)
  }

  const url = CONFIG.GEONAMES.basis + datei
  console.log('  lade ' + url)
  const res = await fetch(url, { headers: { 'User-Agent': CONFIG.HTTP.userAgent } })
  if (!res.ok) throw new Error('HTTP ' + res.status + ' bei ' + url)
  const buf = Buffer.from(await res.arrayBuffer())
  fs.mkdirSync(path.dirname(ziel), { recursive: true })
  fs.writeFileSync(ziel, buf)
  console.log('  ' + datei + ': ' + Math.round(buf.length / 1024) + ' KB')
  return buf
}

/** Zeilen einer GeoNames-Datei, ohne Kommentare und Leerzeilen. */
function zeilen(text: string): string[][] {
  return text
    .split('\n')
    .filter((z) => z.length > 0 && !z.startsWith('#'))
    .map((z) => z.replace(/\r$/, '').split('\t'))
}

async function main(): Promise<void> {
  ensureDirs()
  console.log('Schritt 1: Geografie von GeoNames holen')

  const [staedteZip, laenderTxt, regionenTxt, bezirkeTxt] = await Promise.all([
    lade(CONFIG.GEONAMES.staedte),
    lade(CONFIG.GEONAMES.laender),
    lade(CONFIG.GEONAMES.regionen),
    lade(CONFIG.GEONAMES.kreise),
  ])

  // --- Laender -------------------------------------------------------------
  const laender: GeoLand[] = []
  const ohneGrossregion: string[] = []

  for (const f of zeilen(laenderTxt.toString('utf8'))) {
    const iso = f[0]
    const geonameid = Number(f[16])
    if (!iso || !Number.isFinite(geonameid)) continue

    /*
     * Der Kontinent kommt aus der Grossregion. GeoNames und die UN sind sich
     * bei Zypern, Russland und der Tuerkei uneinig; wuerde beides gemischt,
     * haenge eine Region an zwei Kontinenten.
     */
    const gross = GROSSREGION_VON_LAND.get(iso)
    if (!gross) {
      ohneGrossregion.push(iso + ' ' + f[4])
      continue
    }

    laender.push({
      iso,
      // GeoNames schreibt die Nummer ohne fuehrende Nullen, Natural Earth mit.
      isoNum: (f[2] ?? '').padStart(3, '0'),
      name: f[4],
      kontinent: gross.kontinent,
      geonameid,
      einwohner: Number(f[7]) || 0,
    })
  }
  console.log('  Laender: ' + laender.length)
  if (ohneGrossregion.length > 0) {
    console.log('  ohne Grossregion und deshalb draussen: ' + ohneGrossregion.join(', '))
  }

  const landVonIso = new Map(laender.map((l) => [l.iso, l] as const))

  // --- Regionen und Bezirke ------------------------------------------------
  const gebiete = (text: string): GeoGebiet[] =>
    zeilen(text)
      .filter((f) => f.length >= 4 && Number.isFinite(Number(f[3])))
      .map((f) => ({ code: f[0], name: f[1], geonameid: Number(f[3]) }))

  const regionen = gebiete(regionenTxt.toString('utf8'))
  const bezirke = gebiete(bezirkeTxt.toString('utf8'))
  console.log('  Regionen (admin1): ' + regionen.length + ', Bezirke (admin2): ' + bezirke.length)

  // --- Staedte -------------------------------------------------------------
  const entpackt = unzipSync(new Uint8Array(staedteZip))
  const staedteDatei = Object.keys(entpackt).find((n) => n.endsWith('.txt'))
  if (!staedteDatei) throw new Error('Im Archiv steckt keine .txt-Datei.')
  const rohStaedte = zeilen(Buffer.from(entpackt[staedteDatei]).toString('utf8'))
  console.log('  Staedte im Archiv: ' + rohStaedte.length)

  const staedte: GeoStadt[] = []
  let verworfenTyp = 0
  let verworfenLand = 0
  let verworfenGroesse = 0

  for (const f of rohStaedte) {
    const featureCode = f[7]
    if (KEINE_STADT.has(featureCode)) {
      verworfenTyp++
      continue
    }

    const iso = f[8]
    const land = landVonIso.get(iso)
    if (!land) {
      verworfenLand++
      continue
    }

    const einwohner = Number(f[14]) || 0
    if (einwohner < poolGrenze(iso, land.kontinent)) {
      verworfenGroesse++
      continue
    }

    const admin1 = f[10] && f[10] !== '00' ? iso + '.' + f[10] : ''
    const admin2 = admin1 && f[11] && f[11] !== '00' ? admin1 + '.' + f[11] : ''

    staedte.push({
      id: Number(f[0]),
      name: f[1],
      alt: alternativNamen(f[3], f[1]),
      iso,
      region: admin1,
      bezirk: admin2,
      einwohner,
      lat: Number(f[4]),
      lon: Number(f[5]),
    })
  }

  staedte.sort((a, b) => b.einwohner - a.einwohner)

  console.log(
    '  verworfen: ' +
      verworfenTyp +
      ' als Stadtteil oder Wuestung, ' +
      verworfenLand +
      ' ohne Land, ' +
      verworfenGroesse +
      ' unter der Untergrenze',
  )
  console.log('  Spielpool: ' + staedte.length + ' Staedte')

  // Nur die tatsaechlich gebrauchten Gebiete behalten, der Rest waeren Karteileichen.
  const gebrauchteRegionen = new Set(staedte.map((s) => s.region).filter(Boolean))
  const gebrauchteBezirke = new Set(staedte.map((s) => s.bezirk).filter(Boolean))

  const daten: GeoDaten = {
    laender: laender.filter((l) => staedte.some((s) => s.iso === l.iso)),
    regionen: regionen.filter((r) => gebrauchteRegionen.has(r.code)),
    bezirke: bezirke.filter((b) => gebrauchteBezirke.has(b.code)),
    staedte,
  }

  // --- Kurzbericht ---------------------------------------------------------
  const jeLand = new Map<string, number>()
  for (const s of staedte) jeLand.set(s.iso, (jeLand.get(s.iso) ?? 0) + 1)
  const oben = [...jeLand.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
  console.log('  groesste Anteile: ' + oben.map(([iso, n]) => iso + ' ' + n).join(', '))
  console.log('  bespielte Laender: ' + daten.laender.length)
  console.log(
    '  Ebenen im Einsatz: ' +
      daten.regionen.length +
      ' Regionen, ' +
      daten.bezirke.length +
      ' Bezirke',
  )
  console.log(
    '  Staedte ohne Region: ' +
      staedte.filter((s) => !s.region).length +
      ', ohne Bezirk: ' +
      staedte.filter((s) => !s.bezirk).length,
  )

  writeJson(path.join(PATHS.work, 'geo.json'), daten)
  console.log('Schritt 1 fertig.')
}

main().catch((err) => {
  console.error('\nSchritt 1 fehlgeschlagen:', err)
  process.exit(1)
})
