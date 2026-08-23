import { describe, expect, it } from 'vitest'
import { SearchIndex, expandUmlauts, indexVariants, matchRang, normalize } from './search.ts'
import type { SearchEntry } from './types.ts'

describe('normalize', () => {
  it('macht klein und wirft Diakritika weg', () => {
    expect(normalize('München')).toBe('munchen')
    expect(normalize('Malmö')).toBe('malmo')
    expect(normalize('Zürich')).toBe('zurich')
    expect(normalize('Genève')).toBe('geneve')
  })

  it('ersetzt Satzzeichen durch Leerraum und raeumt auf', () => {
    expect(normalize("Val-d'Or")).toBe('val d or')
    expect(normalize('  Sankt   Gallen ')).toBe('sankt gallen')
    expect(normalize('Frankfurt (Oder)')).toBe('frankfurt oder')
  })
})

describe('expandUmlauts', () => {
  it('schreibt Umlaute aus', () => {
    expect(expandUmlauts('München')).toBe('muenchen')
    expect(expandUmlauts('Düsseldorf')).toBe('duesseldorf')
  })

  it('gibt null zurueck, wenn nichts auszuschreiben ist', () => {
    expect(expandUmlauts('Berlin')).toBeNull()
  })
})

describe('indexVariants', () => {
  it('legt bei Umlauten beide Schreibweisen ab', () => {
    expect(indexVariants('München')).toEqual(['munchen', 'muenchen'])
  })

  it('legt sonst nur eine ab', () => {
    expect(indexVariants('Berlin')).toEqual(['berlin'])
  })
})

describe('matchRang', () => {
  it('bewertet den ganzen Namen am besten', () => {
    expect(matchRang('berlin', 'berlin')).toBe(0)
  })

  it('stellt Anfang und Ende gleich', () => {
    expect(matchRang('frankfurt am main', 'frank')).toBe(1)
    expect(matchRang('erfurt', 'furt')).toBe(1)
  })

  it('zaehlt ein Wortende erst ab drei Zeichen', () => {
    expect(matchRang('rom', 'om')).toBe(3)
  })

  it('gibt null, wenn nichts passt', () => {
    expect(matchRang('berlin', 'tokio')).toBeNull()
  })
})

describe('SearchIndex', () => {
  /*
   * Vier Staedte. Muenchen steht zweimal drin, einmal umlautfrei und einmal
   * ausgeschrieben, so wie die Pipeline es ablegt.
   */
  const entries: SearchEntry[] = [
    ['berlin', 0],
    ['munchen', 1],
    ['muenchen', 1],
    ['munich', 1],
    ['mailand', 2],
    ['milano', 2],
    ['milan', 2],
    ['frankfurt am main', 3],
  ]
  const index = new SearchIndex({ entries })

  it('findet ueber die umlautfreie und die ausgeschriebene Schreibweise', () => {
    expect(index.search('München')).toContain(1)
    expect(index.search('muenchen')).toContain(1)
    expect(index.search('munchen')).toContain(1)
  })

  it('findet ueber den fremdsprachigen Namen', () => {
    expect(index.search('Milano')).toContain(2)
    expect(index.search('Milan')).toContain(2)
    expect(index.search('Mailand')).toContain(2)
  })

  it('haelt die Grenze der Trefferzahl ein', () => {
    expect(index.search('m', 2)).toHaveLength(2)
  })

  it('gibt bei leerer Eingabe nichts zurueck', () => {
    expect(index.search('   ')).toEqual([])
  })

  it('bevorzugt einen Treffer im angezeigten Namen', () => {
    const anzeige = (stadt: number) => ['Berlin', 'München', 'Mailand', 'Frankfurt am Main'][stadt]
    // "Milan" trifft nur den Nebennamen von Mailand. Es bleibt der einzige
    // Treffer, aber die Bewertung darf ihn nicht ueber einen Namenstreffer heben.
    expect(index.search('Mailand', 12, anzeige)[0]).toBe(2)
  })

  it('findet den exakten Treffer fuer die Eingabetaste', () => {
    expect(index.exact('Berlin')).toBe(0)
    expect(index.exact('Bern')).toBeNull()
  })
})
