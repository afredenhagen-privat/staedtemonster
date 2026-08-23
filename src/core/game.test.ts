import { describe, expect, it } from 'vitest'
import { Tree } from './tree.ts'
import {
  applyGuess,
  bestSteps,
  canTakeHint,
  createGame,
  hintThresholds,
  knownNode,
  nextHintNode,
  revealedNodes,
  staedteImGebiet,
  takeHint,
} from './game.ts'
import { entfernungKm } from './geo.ts'
import { TESTBAUM } from './tree.test.ts'

/*
 * Gespielt wird auf dem kleinen Baum aus tree.test.ts:
 *   0 Welt
 *     1 Europa
 *       2 Deutschland
 *         3 Nordrhein-Westfalen -> 4 Köln, 5 Düsseldorf
 *         6 Bayern             -> 7 München
 *       8 Italien              -> 9 Mailand
 *     10 Asien
 *       11 Japan               -> 12 Tokio
 */
const tree = new Tree(TESTBAUM)

/** Blattknoten der spielbaren Staedte, in der Reihenfolge der Staedteliste. */
const STADT_KNOTEN = [4, 5, 7, 9, 12]

/** Koordinaten derselben Staedte, fuer die Luftlinie. */
const STADT_ORT: Array<[lat: number, lon: number]> = [
  [50.933, 6.95], // Köln
  [51.222, 6.776], // Düsseldorf
  [48.137, 11.575], // München
  [45.464, 9.19], // Mailand
  [35.69, 139.692], // Tokio
]
const KOELN = 0
const DUESSELDORF = 1
const MUENCHEN = 2
const MAILAND = 3
const TOKIO = 4

/** Eine Runde, in der Koeln gesucht wird. */
function rundeAufKoeln(maxGuesses = 20) {
  return createGame(KOELN, STADT_KNOTEN[KOELN], { maxGuesses })
}

function rate(state: ReturnType<typeof rundeAufKoeln>, stadt: number) {
  const ziel = STADT_ORT[state.target]
  const getippt = STADT_ORT[stadt]
  const km = entfernungKm(getippt[0], getippt[1], ziel[0], ziel[1])
  return applyGuess(state, tree, stadt, STADT_KNOTEN[stadt], km)
}

describe('applyGuess', () => {
  it('meldet einen Treffer und beendet die Runde', () => {
    const nach = rate(rundeAufKoeln(), KOELN)
    expect(nach.status).toBe('gewonnen')
    expect(nach.guesses[0].correct).toBe(true)
    expect(nach.guesses[0].steps).toBe(0)
  })

  it('gibt das gemeinsame Gebiet und die Zahl der Ebenen zurueck', () => {
    const nach = rate(rundeAufKoeln(), MUENCHEN)
    expect(nach.guesses[0].lca).toBe(2) // Deutschland
    expect(nach.guesses[0].steps).toBe(2)
    expect(nach.status).toBe('laeuft')
  })

  it('laesst den alten Zustand unangetastet', () => {
    const vorher = rundeAufKoeln()
    rate(vorher, MUENCHEN)
    expect(vorher.guesses).toHaveLength(0)
  })

  it('nimmt denselben Tipp kein zweites Mal an', () => {
    const einmal = rate(rundeAufKoeln(), MUENCHEN)
    const zweimal = rate(einmal, MUENCHEN)
    expect(zweimal.guesses).toHaveLength(1)
  })

  it('haelt die Luftlinie zur gesuchten Stadt fest', () => {
    const nach = rate(rundeAufKoeln(), DUESSELDORF)
    // Koeln nach Duesseldorf sind rund 34 Kilometer.
    expect(nach.guesses[0].km).toBeGreaterThan(30)
    expect(nach.guesses[0].km).toBeLessThan(38)
  })

  it('meldet beim Treffer eine Luftlinie von null', () => {
    const nach = rate(rundeAufKoeln(), KOELN)
    expect(nach.guesses[0].km).toBe(0)
  })

  it('haelt Luftlinie und Gebietsebene auseinander', () => {
    /*
     * Die beiden Masse sind unabhaengig voneinander und muessen beide stimmen.
     * Muenchen teilt sich mit Koeln Deutschland und ist zwei Ebenen entfernt,
     * Mailand erst Europa und drei. In Kilometern gilt dieselbe Reihenfolge —
     * hier decken sich beide, und das ist der Normalfall.
     */
    let s = rate(rundeAufKoeln(), MUENCHEN)
    s = rate(s, MAILAND)
    const [muenchen, mailand] = s.guesses
    expect(muenchen.steps).toBeLessThan(mailand.steps)
    expect(muenchen.km).toBeLessThan(mailand.km)
  })

  it('markiert den bis dahin besten Tipp', () => {
    let s = rate(rundeAufKoeln(), TOKIO)
    expect(s.guesses[0].isBest).toBe(true)
    s = rate(s, MUENCHEN)
    expect(s.guesses[1].isBest).toBe(true)
    s = rate(s, MAILAND)
    // Mailand ist weiter weg als Muenchen, also kein neuer Bestwert.
    expect(s.guesses[2].isBest).toBe(false)
  })

  it('verliert, wenn der Vorrat aufgebraucht ist', () => {
    let s = rundeAufKoeln(2)
    s = rate(s, TOKIO)
    expect(s.status).toBe('laeuft')
    s = rate(s, MAILAND)
    expect(s.status).toBe('verloren')
  })

  it('nimmt nach dem Ende keinen Tipp mehr an', () => {
    const beendet = rate(rundeAufKoeln(1), TOKIO)
    expect(beendet.status).toBe('verloren')
    expect(rate(beendet, KOELN).guesses).toHaveLength(1)
  })
})

describe('bestSteps und knownNode', () => {
  it('faellt ohne Tipp auf die Wurzel zurueck', () => {
    expect(knownNode(rundeAufKoeln(), tree)).toBe(0)
    expect(bestSteps(rundeAufKoeln())).toBe(Infinity)
  })

  it('nimmt das tiefste bisher aufgedeckte Gebiet', () => {
    let s = rate(rundeAufKoeln(), TOKIO)
    expect(knownNode(s, tree)).toBe(0) // Welt
    s = rate(s, MAILAND)
    expect(knownNode(s, tree)).toBe(1) // Europa
    s = rate(s, DUESSELDORF)
    expect(knownNode(s, tree)).toBe(3) // Nordrhein-Westfalen
    expect(bestSteps(s)).toBe(1)
  })

  it('verschlechtert sich nicht durch einen schlechteren Tipp danach', () => {
    let s = rate(rundeAufKoeln(), DUESSELDORF)
    s = rate(s, TOKIO)
    expect(knownNode(s, tree)).toBe(3)
  })
})

describe('Hinweise', () => {
  it('rechnet die Schwellen als Anteil am Vorrat', () => {
    expect(hintThresholds(20)).toEqual([8, 14])
    expect(hintThresholds(10)).toEqual([4, 7])
    expect(hintThresholds(Infinity)).toEqual([8, 14])
  })

  it('gibt vor der ersten Schwelle keinen Hinweis', () => {
    const s = rate(rundeAufKoeln(), TOKIO)
    expect(canTakeHint(s, tree)).toBe(false)
  })

  it('deckt genau eine Ebene unterhalb des Bekannten auf', () => {
    // Bei acht Versuchen liegt die erste Schwelle bei drei Fehlversuchen.
    let s = rundeAufKoeln(8)
    for (const stadt of [TOKIO, MAILAND, MUENCHEN]) s = rate(s, stadt)
    expect(canTakeHint(s, tree)).toBe(true)

    // Bekannt ist Deutschland (2), der Hinweis nennt Nordrhein-Westfalen (3) —
    // nicht mehr, obwohl der Weg zur Loesung noch weiter nach unten fuehrt.
    expect(nextHintNode(s, tree)).toBe(3)
    const mitHinweis = takeHint(s, tree)
    expect(mitHinweis.hints).toEqual([3])
    expect(knownNode(mitHinweis, tree)).toBe(3)
  })

  it('gibt keinen Hinweis, wenn darunter nur noch die Loesung steht', () => {
    let s = rundeAufKoeln(8)
    for (const stadt of [TOKIO, MAILAND, MUENCHEN, DUESSELDORF]) s = rate(s, stadt)
    // Bekannt ist jetzt Nordrhein-Westfalen. Eine Ebene tiefer waere Koeln
    // selbst — das ist die Loesung und damit kein Hinweis, sondern Aufgeben.
    expect(nextHintNode(s, tree)).toBeNull()
    expect(canTakeHint(s, tree)).toBe(false)
  })
})

describe('staedteImGebiet', () => {
  it('findet alle Staedte unterhalb eines Gebiets', () => {
    expect(staedteImGebiet(tree, STADT_KNOTEN, 3)).toEqual([KOELN, DUESSELDORF])
    expect(staedteImGebiet(tree, STADT_KNOTEN, 2)).toEqual([KOELN, DUESSELDORF, MUENCHEN])
  })

  it('gibt null zurueck, wenn das Gebiet zu gross ist', () => {
    expect(staedteImGebiet(tree, STADT_KNOTEN, 0, 2)).toBeNull()
  })
})

describe('revealedNodes', () => {
  it('zeigt vor dem ersten Tipp nur die Wurzel', () => {
    expect([...revealedNodes(rundeAufKoeln(), tree)]).toEqual([0])
  })

  it('zeigt im Gebietsmodus Tipp und gemeinsames Gebiet, aber nicht dazwischen', () => {
    const s = rate(rundeAufKoeln(), MUENCHEN)
    const sichtbar = revealedNodes(s, tree, 'gebiet')
    expect(sichtbar.has(7)).toBe(true) // München
    expect(sichtbar.has(2)).toBe(true) // Deutschland
    expect(sichtbar.has(6)).toBe(false) // Bayern liegt dazwischen
  })

  it('zeigt im vollen Modus jede Ebene ueber dem Tipp', () => {
    const s = rate(rundeAufKoeln(), MUENCHEN)
    const sichtbar = revealedNodes(s, tree, 'voll')
    expect(sichtbar.has(6)).toBe(true) // Bayern
    expect(sichtbar.has(1)).toBe(true) // Europa
  })

  it('deckt nach dem Ende den Weg zur Loesung auf', () => {
    const s = rate(rundeAufKoeln(1), TOKIO)
    const sichtbar = revealedNodes(s, tree, 'gebiet')
    expect(sichtbar.has(4)).toBe(true) // Köln
    expect(sichtbar.has(3)).toBe(true) // Nordrhein-Westfalen
  })

  it('zeigt die gemeinsamen Gebiete der Tipps untereinander', () => {
    let s = rate(rundeAufKoeln(), MUENCHEN)
    s = rate(s, MAILAND)
    const sichtbar = revealedNodes(s, tree, 'gebiet')
    // Muenchen und Mailand treffen sich in Europa, obwohl beide Tipps
    // gegenueber Koeln nur bis Deutschland beziehungsweise Europa reichen.
    expect(sichtbar.has(1)).toBe(true)
  })
})

describe('Zen-Modus', () => {
  it('hat kein Limit und zeigt den Zielpfad von Anfang an', () => {
    const s = createGame(KOELN, STADT_KNOTEN[KOELN], { zen: true })
    expect(s.maxGuesses).toBe(Infinity)
    expect(revealedNodes(s, tree, 'gebiet').has(4)).toBe(true)
  })
})
