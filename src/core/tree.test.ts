import { describe, expect, it } from 'vitest'
import { Tree } from './tree.ts'
import type { NodeTuple, TreeData } from './types.ts'

/**
 * Ein kleiner Baum von Hand, gerade gross genug fuer alle Faelle:
 * zwei Kontinente, in einem davon zwei Laender, in einem davon zwei Regionen.
 */
const EBENEN = ['welt', 'kontinent', 'land', 'region', 'stadt']

const NODES: NodeTuple[] = [
  /* 0 */ [1, -1, 0, '', 'Welt', 'World'],
  /* 1 */ [2, 0, 1, '', 'Europa', 'Europe'],
  /* 2 */ [3, 1, 2, 'Deutschland', '', 'Germany'],
  /* 3 */ [4, 2, 3, 'Nordrhein-Westfalen', '', ''],
  /* 4 */ [5, 3, 4, 'Köln', '', 'Cologne'],
  /* 5 */ [6, 3, 4, 'Düsseldorf', '', ''],
  /* 6 */ [7, 2, 3, 'Bayern', '', 'Bavaria'],
  /* 7 */ [8, 6, 4, 'München', '', 'Munich'],
  /* 8 */ [9, 1, 2, 'Italia', 'Italien', 'Italy'],
  /* 9 */ [10, 8, 4, 'Milano', 'Mailand', 'Milan'],
  /* 10 */ [11, 0, 1, '', 'Asien', 'Asia'],
  /* 11 */ [12, 10, 2, '日本', 'Japan', 'Japan'],
  /* 12 */ [13, 11, 4, '東京', 'Tokio', 'Tokyo'],
]

const daten: TreeData = { ebenen: EBENEN, nodes: NODES }

describe('Tree', () => {
  const tree = new Tree(daten)

  it('rechnet die Tiefe in einem Durchlauf aus', () => {
    expect(tree.depthOf(0)).toBe(0)
    expect(tree.depthOf(2)).toBe(2)
    expect(tree.depthOf(4)).toBe(4)
  })

  it('lehnt einen Baum ab, dessen Elternknoten spaeter steht', () => {
    const kaputt: TreeData = {
      ebenen: EBENEN,
      nodes: [
        [1, 1, 0, 'Welt', '', ''],
        [2, -1, 1, 'Europa', '', ''],
      ],
    }
    expect(() => new Tree(kaputt)).toThrow()
  })

  describe('lca', () => {
    it('findet die Region zweier Staedte darin', () => {
      expect(tree.lca(4, 5)).toBe(3)
    })

    it('findet das Land ueber zwei Regionen hinweg', () => {
      expect(tree.lca(4, 7)).toBe(2)
    })

    it('findet den Kontinent ueber zwei Laender hinweg', () => {
      expect(tree.lca(4, 9)).toBe(1)
    })

    it('faellt bei zwei Kontinenten auf die Welt zurueck', () => {
      expect(tree.lca(4, 12)).toBe(0)
    })

    it('ist mit sich selbst der Knoten selbst', () => {
      expect(tree.lca(4, 4)).toBe(4)
    })

    it('ist unabhaengig von der Reihenfolge', () => {
      expect(tree.lca(9, 4)).toBe(tree.lca(4, 9))
    })
  })

  describe('stepsToTarget', () => {
    it('ist null, wenn der Tipp die Loesung ist', () => {
      expect(tree.stepsToTarget(4, 4)).toBe(0)
    })

    it('zaehlt die Ebenen vom gemeinsamen Gebiet bis zum Ziel', () => {
      // Duesseldorf auf Koeln: gemeinsam ist NRW, von dort ist es ein Schritt.
      expect(tree.stepsToTarget(5, 4)).toBe(1)
      // Muenchen auf Koeln: gemeinsam ist Deutschland, von dort zwei Schritte.
      expect(tree.stepsToTarget(7, 4)).toBe(2)
      // Tokio auf Koeln: gemeinsam ist die Welt, von dort vier Schritte.
      expect(tree.stepsToTarget(12, 4)).toBe(4)
    })
  })

  describe('Namen', () => {
    it('nimmt den ortsueblichen Namen, wenn es keinen uebersetzten gibt', () => {
      expect(tree.nameOf(4, 'de')).toBe('Köln')
      expect(tree.nameOf(5, 'en')).toBe('Düsseldorf')
    })

    it('nimmt den uebersetzten Namen, wenn es einen gibt', () => {
      expect(tree.nameOf(9, 'de')).toBe('Mailand')
      expect(tree.nameOf(9, 'en')).toBe('Milan')
    })

    it('zeigt den ortsueblichen Namen nur, wenn er ein anderer ist', () => {
      expect(tree.ortIfDistinct(9, 'de')).toBe('Milano')
      expect(tree.ortIfDistinct(5, 'de')).toBeNull()
    })

    it('haelt Kontinente ohne ortsueblichen Namen aus, in beiden Sprachen', () => {
      // Es gibt keine Sprache, die in Europa gesprochen wird. Ohne diesen Fall
      // stuende in der englischen Fassung unter "Europe" das Wort "Europa".
      expect(tree.nameOf(1, 'de')).toBe('Europa')
      expect(tree.nameOf(1, 'en')).toBe('Europe')
      expect(tree.ortIfDistinct(1, 'de')).toBeNull()
      expect(tree.ortIfDistinct(1, 'en')).toBeNull()
    })
  })

  describe('vorfahrAufEbene', () => {
    it('findet das Land einer Stadt', () => {
      expect(tree.vorfahrAufEbene(4, 'land')).toBe(2)
      expect(tree.vorfahrAufEbene(12, 'land')).toBe(11)
    })

    it('findet den Kontinent auch ueber mehrere Ebenen', () => {
      expect(tree.vorfahrAufEbene(4, 'kontinent')).toBe(1)
    })

    it('gibt minus eins, wenn es die Ebene ueber dem Knoten nicht gibt', () => {
      expect(tree.vorfahrAufEbene(1, 'land')).toBe(-1)
    })
  })

  it('findet einen Knoten ueber seine GeoNames-Kennung', () => {
    expect(tree.indexOfId(5)).toBe(4)
    expect(tree.indexOfId(9999)).toBeUndefined()
  })

  it('erkennt Vorfahren', () => {
    expect(tree.isAncestorOf(2, 4)).toBe(true)
    expect(tree.isAncestorOf(6, 4)).toBe(false)
    expect(tree.isAncestorOf(4, 4)).toBe(true)
  })
})

export { NODES, EBENEN, daten as TESTBAUM }
