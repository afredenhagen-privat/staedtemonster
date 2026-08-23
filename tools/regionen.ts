/**
 * Die beiden obersten Ebenen des Spielbaums: Kontinente und Grossregionen.
 *
 * GeoNames liefert zu jedem Land einen Kontinent, aber nichts dazwischen. Ohne
 * eine Zwischenebene liegen Lissabon und Nowosibirsk gleich weit auseinander wie
 * Lissabon und Porto es von Madrid tun — beide Male "Europa". Die Grossregionen
 * der UN-Statistikabteilung (M49) schliessen diese Luecke: Sie sind eine
 * anerkannte, vollstaendige Einteilung, und im Spiel sind sie genau die
 * Rueckmeldung, die einen Tipp erst wertvoll macht.
 *
 * Der Kontinent wird hier aus der Grossregion abgeleitet und nicht aus
 * GeoNames uebernommen. Sonst haenge eine Region an zwei Kontinenten, sobald
 * sich beide Quellen uneinig sind, und der Baum waere kein Baum mehr.
 */

export interface Kontinent {
  /** GeoNames-Kennung des Kontinents. Bleibt ueber Neubauten hinweg stabil. */
  id: number
  code: string
  de: string
  en: string
  titelDe: string
  titelEn: string
}

export interface Grossregion {
  /**
   * Eigene Kennung. Die UN-Grossregionen sind kein GeoNames-Objekt, deshalb
   * gibt es fuer sie keine GeoNames-Nummer. Der Block ab 900000 kollidiert
   * nicht mit echten GeoNames-Kennungen.
   */
  id: number
  kontinent: string
  de: string
  en: string
  titelDe: string
  titelEn: string
  /** ISO-3166-1-Alpha-2-Codes der Laender in dieser Grossregion. */
  laender: string[]
}

export const KONTINENTE: readonly Kontinent[] = [
  { id: 6255148, code: 'EU', de: 'Europa', en: 'Europe', titelDe: 'Europa', titelEn: 'Europe' },
  { id: 6255147, code: 'AS', de: 'Asien', en: 'Asia', titelDe: 'Asien', titelEn: 'Asia' },
  { id: 6255146, code: 'AF', de: 'Afrika', en: 'Africa', titelDe: 'Afrika', titelEn: 'Africa' },
  { id: 6255149, code: 'NA', de: 'Nordamerika', en: 'North America', titelDe: 'Nordamerika', titelEn: 'North America' },
  { id: 6255150, code: 'SA', de: 'Südamerika', en: 'South America', titelDe: 'Südamerika', titelEn: 'South America' },
  { id: 6255151, code: 'OC', de: 'Ozeanien', en: 'Oceania', titelDe: 'Ozeanien', titelEn: 'Oceania' },
  { id: 6255152, code: 'AN', de: 'Antarktis', en: 'Antarctica', titelDe: 'Antarktika', titelEn: 'Antarctica' },
]

/**
 * Die Grossregionen nach UN M49, mit drei bewussten Abweichungen:
 *
 * - Zypern steht in M49 unter Westasien. Im Spiel liegt es in Suedeuropa, weil
 *   es dort hingehoert, sobald jemand raet und nicht statistisch auswertet.
 * - Die Tuerkei bleibt in Westasien, obwohl Istanbul zum Teil in Europa liegt.
 *   Ein Land kann nur an einer Stelle haengen, und der weit groessere Teil des
 *   Landes wie der Staedte liegt in Asien.
 * - Russland bleibt in Osteuropa, ebenfalls M49. Die asiatischen Millionenstaedte
 *   haengen damit unter Europa, was falsch aussieht, aber die Alternative waere
 *   ein zweigeteiltes Land.
 */
export const GROSSREGIONEN: readonly Grossregion[] = [
  {
    id: 900001,
    kontinent: 'EU',
    de: 'Westeuropa',
    en: 'Western Europe',
    titelDe: 'Westeuropa',
    titelEn: 'Western Europe',
    laender: ['AT', 'BE', 'CH', 'DE', 'FR', 'LI', 'LU', 'MC', 'NL'],
  },
  {
    id: 900002,
    kontinent: 'EU',
    de: 'Nordeuropa',
    en: 'Northern Europe',
    titelDe: 'Nordeuropa',
    titelEn: 'Northern Europe',
    laender: ['AX', 'DK', 'EE', 'FI', 'FO', 'GB', 'GG', 'IE', 'IM', 'IS', 'JE', 'LT', 'LV', 'NO', 'SE', 'SJ'],
  },
  {
    id: 900003,
    kontinent: 'EU',
    de: 'Südeuropa',
    en: 'Southern Europe',
    titelDe: 'Südeuropa',
    titelEn: 'Southern Europe',
    laender: ['AD', 'AL', 'BA', 'CY', 'ES', 'GI', 'GR', 'HR', 'IT', 'ME', 'MK', 'MT', 'PT', 'RS', 'SI', 'SM', 'VA', 'XK'],
  },
  {
    id: 900004,
    kontinent: 'EU',
    de: 'Osteuropa',
    en: 'Eastern Europe',
    titelDe: 'Osteuropa',
    titelEn: 'Eastern Europe',
    laender: ['BG', 'BY', 'CZ', 'HU', 'MD', 'PL', 'RO', 'RU', 'SK', 'UA'],
  },

  {
    id: 900005,
    kontinent: 'AS',
    de: 'Westasien',
    en: 'Western Asia',
    titelDe: 'Vorderasien',
    titelEn: 'Western Asia',
    laender: ['AE', 'AM', 'AZ', 'BH', 'GE', 'IL', 'IQ', 'JO', 'KW', 'LB', 'OM', 'PS', 'QA', 'SA', 'SY', 'TR', 'YE'],
  },
  {
    id: 900006,
    kontinent: 'AS',
    de: 'Zentralasien',
    en: 'Central Asia',
    titelDe: 'Zentralasien',
    titelEn: 'Central Asia',
    laender: ['KG', 'KZ', 'TJ', 'TM', 'UZ'],
  },
  {
    id: 900007,
    kontinent: 'AS',
    de: 'Südasien',
    en: 'Southern Asia',
    titelDe: 'Südasien',
    titelEn: 'South Asia',
    laender: ['AF', 'BD', 'BT', 'IN', 'IR', 'LK', 'MV', 'NP', 'PK'],
  },
  {
    id: 900008,
    kontinent: 'AS',
    de: 'Südostasien',
    en: 'South-Eastern Asia',
    titelDe: 'Südostasien',
    titelEn: 'Southeast Asia',
    laender: ['BN', 'ID', 'KH', 'LA', 'MM', 'MY', 'PH', 'SG', 'TH', 'TL', 'VN'],
  },
  {
    id: 900009,
    kontinent: 'AS',
    de: 'Ostasien',
    en: 'Eastern Asia',
    titelDe: 'Ostasien',
    titelEn: 'East Asia',
    laender: ['CN', 'HK', 'JP', 'KP', 'KR', 'MN', 'MO', 'TW'],
  },

  {
    id: 900010,
    kontinent: 'AF',
    de: 'Nordafrika',
    en: 'Northern Africa',
    titelDe: 'Nordafrika',
    titelEn: 'North Africa',
    laender: ['DZ', 'EG', 'EH', 'LY', 'MA', 'SD', 'TN'],
  },
  {
    id: 900011,
    kontinent: 'AF',
    de: 'Westafrika',
    en: 'Western Africa',
    titelDe: 'Westafrika',
    titelEn: 'West Africa',
    laender: ['BF', 'BJ', 'CI', 'CV', 'GH', 'GM', 'GN', 'GW', 'LR', 'ML', 'MR', 'NE', 'NG', 'SH', 'SL', 'SN', 'TG'],
  },
  {
    id: 900012,
    kontinent: 'AF',
    de: 'Zentralafrika',
    en: 'Middle Africa',
    titelDe: 'Zentralafrika',
    titelEn: 'Central Africa',
    laender: ['AO', 'CD', 'CF', 'CG', 'CM', 'GA', 'GQ', 'ST', 'TD'],
  },
  {
    id: 900013,
    kontinent: 'AF',
    de: 'Ostafrika',
    en: 'Eastern Africa',
    titelDe: 'Ostafrika',
    titelEn: 'East Africa',
    laender: [
      'BI', 'DJ', 'ER', 'ET', 'KE', 'KM', 'MG', 'MU', 'MW', 'MZ',
      'RE', 'RW', 'SC', 'SO', 'SS', 'TZ', 'UG', 'YT', 'ZM', 'ZW',
    ],
  },
  {
    id: 900014,
    kontinent: 'AF',
    de: 'Südliches Afrika',
    en: 'Southern Africa',
    titelDe: 'Südafrika (Region)',
    titelEn: 'Southern Africa',
    laender: ['BW', 'LS', 'NA', 'SZ', 'ZA'],
  },

  {
    id: 900015,
    kontinent: 'NA',
    de: 'Nordamerika (Norden)',
    en: 'Northern America',
    titelDe: 'Angloamerika',
    titelEn: 'Northern America',
    laender: ['BM', 'CA', 'GL', 'PM', 'US'],
  },
  {
    id: 900016,
    kontinent: 'NA',
    de: 'Mittelamerika',
    en: 'Central America',
    titelDe: 'Mittelamerika',
    titelEn: 'Central America',
    laender: ['BZ', 'CR', 'GT', 'HN', 'MX', 'NI', 'PA', 'SV'],
  },
  {
    id: 900017,
    kontinent: 'NA',
    de: 'Karibik',
    en: 'Caribbean',
    titelDe: 'Karibik',
    titelEn: 'Caribbean',
    laender: [
      'AG', 'AI', 'AW', 'BB', 'BL', 'BQ', 'BS', 'CU', 'CW', 'DM', 'DO', 'GD',
      'GP', 'HT', 'JM', 'KN', 'KY', 'LC', 'MF', 'MQ', 'MS', 'PR', 'SX', 'TC',
      'TT', 'VC', 'VG', 'VI',
    ],
  },
  {
    id: 900018,
    kontinent: 'SA',
    de: 'Südamerika',
    en: 'South America',
    titelDe: 'Südamerika',
    titelEn: 'South America',
    laender: ['AR', 'BO', 'BR', 'CL', 'CO', 'EC', 'FK', 'GF', 'GY', 'PE', 'PY', 'SR', 'UY', 'VE'],
  },

  {
    id: 900019,
    kontinent: 'OC',
    de: 'Australien und Neuseeland',
    en: 'Australia and New Zealand',
    titelDe: 'Australien und Neuseeland',
    titelEn: 'Australasia',
    laender: ['AU', 'CC', 'CX', 'NF', 'NZ'],
  },
  {
    id: 900020,
    kontinent: 'OC',
    de: 'Melanesien',
    en: 'Melanesia',
    titelDe: 'Melanesien',
    titelEn: 'Melanesia',
    laender: ['FJ', 'NC', 'PG', 'SB', 'VU'],
  },
  {
    id: 900021,
    kontinent: 'OC',
    de: 'Mikronesien',
    en: 'Micronesia',
    titelDe: 'Mikronesien',
    titelEn: 'Micronesia (region)',
    laender: ['FM', 'GU', 'KI', 'MH', 'MP', 'NR', 'PW', 'UM'],
  },
  {
    id: 900022,
    kontinent: 'OC',
    de: 'Polynesien',
    en: 'Polynesia',
    titelDe: 'Polynesien',
    titelEn: 'Polynesia',
    laender: ['AS', 'CK', 'NU', 'PF', 'PN', 'TK', 'TO', 'TV', 'WF', 'WS'],
  },
]

/** ISO-Code des Landes auf seine Grossregion. */
export const GROSSREGION_VON_LAND: ReadonlyMap<string, Grossregion> = new Map(
  GROSSREGIONEN.flatMap((r) => r.laender.map((iso) => [iso, r] as const)),
)

export const KONTINENT_VON_CODE: ReadonlyMap<string, Kontinent> = new Map(
  KONTINENTE.map((k) => [k.code, k] as const),
)

/** Kennung der Wurzel. Alles haengt daran, damit je zwei Staedte einen Vorfahren haben. */
export const WELT_ID = 900000
