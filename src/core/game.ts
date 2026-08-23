import type { Tree } from './tree.ts'

/**
 * Spiellogik. Kennt nur Baumindizes und Zahlen, kein DOM und keine Daten-URLs,
 * damit sie sich vollstaendig testen laesst.
 */

export const MAX_GUESSES = 20

/**
 * Waehlbare Versuchszahlen, Infinity heisst ohne Limit.
 *
 * Zehnerschritte reichen als Raster; feiner einzustellen bringt niemandem etwas.
 */
export const GUESS_OPTIONS = [10, 20, 30, 40, 50, Infinity] as const

/**
 * Nach wie vielen Fehlversuchen ein Hinweis faellig wird, als Anteil am
 * Versuchsvorrat.
 *
 * Als Anteil statt als feste Zahl, damit die Schwellen mitwandern: Bei zehn
 * Versuchen waere ein zweiter Hinweis nach vierzehn Fehlversuchen unerreichbar.
 * Zwanzig Versuche ergeben weiterhin genau 8 und 14.
 */
const HINT_ANTEILE = [0.4, 0.7] as const

/** Nach so vielen Fehlversuchen darf ein Hinweis abgerufen werden. */
export const HINT_AFTER = [8, 14] as const

/** Die Schwellen fuer einen konkreten Vorrat. Ohne Limit bleibt es bei 8 und 14. */
export function hintThresholds(maxGuesses: number): number[] {
  if (!Number.isFinite(maxGuesses)) return [...HINT_AFTER]
  return HINT_ANTEILE.map((anteil) => Math.max(1, Math.round(maxGuesses * anteil)))
}

export type GameStatus = 'laeuft' | 'gewonnen' | 'verloren'

export interface GuessResult {
  /** Index der geratenen Stadt in der Staedteliste. */
  stadt: number
  /** Blattknoten der geratenen Stadt im Baum. */
  node: number
  /** Kleinstes Gebiet, das Tipp und Ziel gemeinsam haben. */
  lca: number
  /** Verbleibende Gebietsebenen vom gemeinsamen Gebiet bis zum Ziel. */
  steps: number
  /**
   * Luftlinie zur gesuchten Stadt in Kilometern.
   *
   * Die zweite, unabhaengige Auskunft neben der Gebietsebene — und oft die
   * ehrlichere. Aachen und Goerlitz teilen sich Deutschland und liegen
   * siebenhundert Kilometer auseinander, Aachen und Maastricht treffen sich
   * erst in Westeuropa und sind dreissig Kilometer voneinander entfernt.
   */
  km: number
  correct: boolean
  /**
   * Der Tipp liegt im Baum unterhalb der Loesung.
   *
   * Bei Staedten kommt das nicht vor, denn Staedte sind immer Blaetter. Das Feld
   * bleibt trotzdem, weil die Auswertung sonst bei einem kuenftigen Datenstand
   * mit Stadtteilen stillschweigend "noch 0 Ebenen" meldete, was niemand versteht.
   */
  insideTarget: boolean
  /** War dieser Tipp der beste bis hierher? */
  isBest: boolean
}

export interface GameState {
  /** Index der Zielstadt in der Staedteliste. */
  target: number
  targetNode: number
  guesses: GuessResult[]
  /** Knoten, die durch Hinweise aufgedeckt wurden. */
  hints: number[]
  maxGuesses: number
  status: GameStatus
  /** Kein Versuchslimit, Baum frei einsehbar. */
  zen: boolean
}

export interface GameOptions {
  maxGuesses?: number
  zen?: boolean
}

export function createGame(target: number, targetNode: number, options: GameOptions = {}): GameState {
  return {
    target,
    targetNode,
    guesses: [],
    hints: [],
    maxGuesses: options.zen ? Infinity : (options.maxGuesses ?? MAX_GUESSES),
    status: 'laeuft',
    zen: options.zen ?? false,
  }
}

export function alreadyGuessed(state: GameState, stadt: number): boolean {
  return state.guesses.some((g) => g.stadt === stadt)
}

/**
 * Wertet einen Tipp aus. Gibt einen neuen Zustand zurueck, der alte bleibt
 * unveraendert, damit React den Wechsel sauber mitbekommt.
 *
 * Die Luftlinie kommt fertig herein, statt hier gerechnet zu werden. Die
 * Spiellogik kennt nur Baumindizes und Zahlen; Koordinaten wuerden ihr eine
 * zweite Datenquelle aufdraengen, nur damit sie eine Zahl weiterreicht.
 */
export function applyGuess(
  state: GameState,
  tree: Tree,
  stadt: number,
  node: number,
  km: number,
): GameState {
  if (state.status !== 'laeuft') return state
  if (alreadyGuessed(state, stadt)) return state

  const lca = tree.lca(node, state.targetNode)
  const steps = tree.depthOf(state.targetNode) - tree.depthOf(lca)
  const correct = node === state.targetNode
  const bestSoFar = bestSteps(state)

  const result: GuessResult = {
    stadt,
    node,
    lca,
    steps,
    km,
    correct,
    insideTarget: !correct && lca === state.targetNode,
    isBest: steps < bestSoFar,
  }

  const guesses = [...state.guesses, result]
  const status: GameStatus = correct
    ? 'gewonnen'
    : guesses.length >= state.maxGuesses
      ? 'verloren'
      : 'laeuft'

  return { ...state, guesses, status }
}

/** Wenigste verbleibende Schritte ueber alle bisherigen Tipps. */
export function bestSteps(state: GameState): number {
  let best = Infinity
  for (const g of state.guesses) if (g.steps < best) best = g.steps
  return best
}

/**
 * Das Gebiet, das der Spieler bereits sicher kennt: das kleinste bisher
 * aufgedeckte gemeinsame Gebiet, aus Tipps und Hinweisen zusammen.
 * Ohne jeden Tipp ist das die Welt.
 */
export function knownNode(state: GameState, tree: Tree): number {
  let best = -1
  let bestDepth = -1
  const kandidaten = [...state.guesses.map((g) => g.lca), ...state.hints]
  for (const node of kandidaten) {
    const d = tree.depthOf(node)
    if (d > bestDepth) {
      bestDepth = d
      best = node
    }
  }
  if (best === -1) {
    // Noch nichts bekannt: die Wurzel ist der Ausgangspunkt.
    const pfad = tree.pathToRoot(state.targetNode)
    return pfad[pfad.length - 1]
  }
  return best
}

/** Wie viele Hinweise stehen nach der bisherigen Zahl an Fehlversuchen zu? */
export function hintsEarned(state: GameState): number {
  if (state.zen) return Infinity
  const falsch = state.guesses.filter((g) => !g.correct).length
  return hintThresholds(state.maxGuesses).filter((n) => falsch >= n).length
}

export function canTakeHint(state: GameState, tree: Tree): boolean {
  if (state.status !== 'laeuft') return false
  if (state.hints.length >= hintsEarned(state)) return false
  return nextHintNode(state, tree) !== null
}

/**
 * Der naechste Hinweis ist genau eine Ebene tiefer als das, was der Spieler
 * schon weiss. Damit bringt jeder Hinweis einen echten Schritt und deckt nicht
 * gleich die halbe Loesung auf.
 */
export function nextHintNode(state: GameState, tree: Tree): number | null {
  const bekannt = knownNode(state, tree)
  const pfad = tree.pathToRoot(state.targetNode)
  const idx = pfad.indexOf(bekannt)
  if (idx <= 0) return null
  const naechster = pfad[idx - 1]
  // Die Zielstadt selbst waere die Loesung, das ist kein Hinweis.
  return naechster === state.targetNode ? null : naechster
}

export function takeHint(state: GameState, tree: Tree): GameState {
  if (!canTakeHint(state, tree)) return state
  const node = nextHintNode(state, tree)
  if (node === null) return state
  return { ...state, hints: [...state.hints, node] }
}

/**
 * Die Staedte, die innerhalb des bereits bekannten Gebiets liegen.
 *
 * Bei einem Pool von mehreren tausend Staedten reicht es nicht, das Gebiet zu
 * kennen: Wer nicht auf den Namen kommt, kann ihn auch nicht eintippen. Ist das
 * Gebiet klein genug, wird es deshalb zur Auswahl angeboten. Das verraet nichts,
 * was der Spieler nicht ohnehin schon weiss, erspart ihm aber das Erraten der
 * Schreibweise.
 *
 * Gibt null zurueck, wenn das Gebiet mehr als `limit` Staedte hat. Die Zaehlung
 * bricht dann vorzeitig ab, statt tausende Pfade zu Ende zu laufen.
 */
export function staedteImGebiet(
  tree: Tree,
  stadtKnoten: readonly number[],
  gebiet: number,
  limit = 30,
): number[] | null {
  const treffer: number[] = []
  for (let stadt = 0; stadt < stadtKnoten.length; stadt++) {
    if (!tree.isAncestorOf(gebiet, stadtKnoten[stadt])) continue
    treffer.push(stadt)
    if (treffer.length > limit) return null
  }
  return treffer
}

/**
 * Wie viel von der Gliederung gezeigt wird.
 *
 * `gebiet` zeigt nur, was tatsaechlich erspielt wurde: die gemeinsamen Gebiete
 * der Tipps, die aufgedeckten Hinweise und die geratenen Staedte. Alle
 * Zwischenebenen faellt die Darstellung zusammen. Damit liest der Baum die
 * Geschichte der Eingrenzung, statt die vollstaendige Verwaltungsgliederung zu
 * buchstabieren.
 *
 * `voll` zeigt jede Ebene ueber jedem Tipp. Mehr Landkarte zum Nachlesen, aber
 * auch deutlich mehr Rauschen.
 */
export type BaumModus = 'gebiet' | 'voll'

/**
 * Alle Knoten, die im Baum sichtbar sein duerfen. Im Zen-Modus und nach
 * Spielende ist zusaetzlich der Zielpfad dabei.
 */
export function revealedNodes(state: GameState, tree: Tree, modus: BaumModus = 'gebiet'): Set<number> {
  const out = new Set<number>()

  // Die Wurzel ist immer da, damit der Baum einen Ansatzpunkt hat.
  const wurzel = tree.pathToRoot(state.targetNode).at(-1)
  if (wurzel !== undefined) out.add(wurzel)

  for (const g of state.guesses) {
    if (modus === 'voll') {
      for (const n of tree.pathToRoot(g.node)) out.add(n)
    } else {
      out.add(g.lca)
      out.add(g.node)
    }
  }

  for (const h of state.hints) {
    if (modus === 'voll') for (const n of tree.pathToRoot(h)) out.add(n)
    else out.add(h)
  }

  if (state.status !== 'laeuft' || state.zen) {
    for (const n of tree.pathToRoot(state.targetNode)) out.add(n)
  }

  /*
   * Im Gebietsmodus zusaetzlich die gemeinsamen Gebiete der Tipps untereinander.
   *
   * Ohne sie haengen alle Staedte mit derselben Distanz zur Loesung nebeneinander
   * an einem Knoten, und man sieht nicht, dass Lyon und Marseille naeher
   * beieinanderliegen als jedes von beiden bei Warschau. Das verraet nichts ueber
   * die Loesung: Es ist Wissen ueber die eigenen Tipps, das sich ohnehin
   * nachschlagen liesse.
   */
  if (modus === 'gebiet' && state.guesses.length > 1) {
    const blaetter = state.guesses.map((g) => g.node)
    for (let i = 0; i < blaetter.length; i++) {
      for (let j = i + 1; j < blaetter.length; j++) {
        out.add(tree.lca(blaetter[i], blaetter[j]))
      }
    }
  }

  return out
}
