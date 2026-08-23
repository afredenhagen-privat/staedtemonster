/**
 * Entfernungen auf der Erdkugel.
 *
 * Der Baum sagt, in welchem Gebiet zwei Staedte sich treffen — das ist eine
 * Verwaltungsauskunft und keine geografische. Aachen und Goerlitz liegen beide
 * in Deutschland und sind siebenhundert Kilometer auseinander; Aachen und
 * Maastricht liegen in verschiedenen Laendern und sind dreissig. Die Luftlinie
 * sagt das, was die Gebietsebene verschweigt.
 */

/** Mittlerer Erdradius in Kilometern. */
const ERDRADIUS_KM = 6371

const bogenmass = (grad: number): number => (grad * Math.PI) / 180

/**
 * Grosskreisentfernung zwischen zwei Punkten, in Kilometern.
 *
 * Haversine, nicht Vincenty: Die Erde ist hier eine Kugel und kein Ellipsoid.
 * Der Fehler liegt bei einem halben Prozent, und in einer Anzeige wie
 * "512 km" ist das nicht zu sehen.
 */
export function entfernungKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = bogenmass(bLat - aLat)
  const dLon = bogenmass(bLon - aLon)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(bogenmass(aLat)) * Math.cos(bogenmass(bLat)) * Math.sin(dLon / 2) ** 2
  // Das Minimum faengt Rundungsfehler ab, die Math.sqrt knapp ueber eins treiben.
  return 2 * ERDRADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Die Entfernung als Text.
 *
 * Unter zehn Kilometern mit einer Nachkommastelle: Dort ist der Unterschied
 * zwischen 4 und 5 Kilometern spuerbar, bei 512 gegenueber 513 nicht mehr.
 */
export function kmText(km: number, lang: 'de' | 'en'): string {
  const ort = lang === 'de' ? 'de-DE' : 'en-GB'
  if (km < 10) return km.toLocaleString(ort, { maximumFractionDigits: 1 }) + ' km'
  return Math.round(km).toLocaleString(ort) + ' km'
}
