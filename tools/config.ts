/**
 * Zentrale Stellschrauben der Datenpipeline.
 * Poolgrenzen und Schwellen sind hier Zahlen, keine Codeaenderung.
 */
export const CONFIG = {
  /**
   * Wer kommt ueberhaupt ins Spiel — gestaffelt nach Naehe zum Spieler.
   *
   * Eine einzige weltweite Untergrenze funktioniert nicht: Bei 150.000 faellt
   * Konstanz heraus, bei 30.000 kommen zwanzigtausend indonesische Kleinstaedte
   * herein, die niemand erraten kann. Die Staffelung loest beides. Sie ist
   * ausdruecklich parteiisch — das Spiel wird von hier aus gespielt.
   *
   * Gemessen wird an der Einwohnerzahl aus GeoNames.
   */
  POOL: {
    /** Deutschland, Oesterreich, Schweiz. */
    dach: { laender: ['DE', 'AT', 'CH'], min: 30_000 },
    /** Uebriges Europa. */
    europa: { min: 80_000 },
    /** Alles andere. */
    welt: { min: 150_000 },
  },

  /**
   * Waehlbare Mindestgroessen im Spiel. Null heisst: der ganze Pool.
   *
   * Sie schraenken nur ein, welche Stadt gesucht wird. Geraten werden darf
   * immer der ganze Pool, sonst faellt genau die Taktik weg, eine Gegend mit
   * einer kleinen Stadt abzutasten.
   */
  MINDESTGROESSEN: [0, 150_000, 500_000, 1_000_000, 5_000_000],

  /** Quelldateien bei GeoNames. */
  GEONAMES: {
    basis: 'https://download.geonames.org/export/dump/',
    /*
     * cities15000 statt cities5000: Die Staffelung oben schneidet ohnehin bei
     * 30.000 ab, alles darunter waere geladen und sofort wieder verworfen.
     */
    staedte: 'cities15000.zip',
    laender: 'countryInfo.txt',
    regionen: 'admin1CodesASCII.txt',
    kreise: 'admin2Codes.txt',
  },

  /**
   * Ab wie vielen Staedten eine Zwischenebene stehen bleibt.
   *
   * Eine Ebene mit nur einer Stadt darunter kann nie der tiefste gemeinsame
   * Vorfahre zweier verschiedener Staedte sein — sie beantwortet also keine
   * einzige Frage im Spiel, macht den Baum aber tiefer und die Schrittzahlen
   * unvergleichbar. Solche Ebenen werden weggefaltet, ihr Name bleibt fuer den
   * Ergebnisschirm erhalten.
   */
  MIN_KINDER: 2,

  /** Maximale Laenge eines Steckbriefs in Zeichen. */
  BLURB_MAX_CHARS: 340,

  /** Breite der Bild-Thumbnails von Wikimedia Commons. */
  IMAGE_WIDTH: 400,

  /*
   * Hoeflichkeit gegenueber den Wikimedia-Servern.
   *
   * Der User-Agent muss eine erreichbare Adresse nennen, das verlangen die
   * Wikimedia-Richtlinien ausdruecklich.
   */
  HTTP: {
    userAgent: 'staedtemonster/0.1 (https://github.com/afredenhagen-privat/staedtemonster)',
    concurrency: 6,
    retries: 6,
  },
} as const

/** Die Untergrenze, ab der eine Stadt dieses Landes ueberhaupt ins Spiel kommt. */
export function poolGrenze(iso: string, kontinentCode: string): number {
  if ((CONFIG.POOL.dach.laender as readonly string[]).includes(iso)) return CONFIG.POOL.dach.min
  if (kontinentCode === 'EU') return CONFIG.POOL.europa.min
  return CONFIG.POOL.welt.min
}
