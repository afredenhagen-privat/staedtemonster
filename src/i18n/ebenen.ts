import type { Lang } from '../core/types.ts'

/**
 * Die Ebenen der Gliederung, wie sie im Baum ueber einem Namen stehen.
 *
 * "Region" und "Bezirk" sind bewusst allgemein gehalten. Was GeoNames als
 * admin1 fuehrt, ist in Deutschland ein Bundesland, in Frankreich eine Region,
 * in den Vereinigten Staaten ein Bundesstaat und in Japan eine Praefektur —
 * ein Wort, das auf alle vier passt, gibt es nicht. Der Name darunter sagt
 * ohnehin, worum es geht, und der angetippte Gebietstext erklaert den Rest.
 */
const DEUTSCH: Record<string, string> = {
  welt: '',
  kontinent: 'Kontinent',
  grossregion: 'Großregion',
  land: 'Land',
  region: 'Region',
  bezirk: 'Bezirk',
  stadt: '',
}

const ENGLISCH: Record<string, string> = {
  welt: '',
  kontinent: 'Continent',
  grossregion: 'Region',
  land: 'Country',
  region: 'State or province',
  bezirk: 'District',
  stadt: '',
}

export function ebeneName(ebene: string, lang: Lang): string {
  const tabelle = lang === 'de' ? DEUTSCH : ENGLISCH
  return tabelle[ebene] ?? ebene
}
