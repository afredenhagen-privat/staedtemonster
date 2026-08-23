import type { Lang, NodeTuple, TreeData } from './types.ts'

/**
 * Die Weltgliederung als abfragbare Struktur.
 *
 * Das Spiel braucht davon im Kern nur eines: das kleinste Gebiet, das zwei
 * Staedte gemeinsam haben. Bei ein paar tausend Knoten ist das eine Handvoll
 * Array-Zugriffe, dafuer braucht es weder Datenbank noch Server.
 */
export class Tree {
  readonly nodes: readonly NodeTuple[]
  readonly ebenen: readonly string[]
  private readonly depths: Int32Array
  private readonly byId: Map<number, number>

  constructor(data: TreeData) {
    this.nodes = data.nodes
    this.ebenen = data.ebenen
    this.depths = new Int32Array(data.nodes.length)
    this.byId = new Map()

    // Die Knoten stehen in Elternreihenfolge, jeder Elternindex ist also kleiner
    // als der des Kindes. Damit reicht ein Durchlauf fuer alle Tiefen.
    for (let i = 0; i < data.nodes.length; i++) {
      const parent = data.nodes[i][1]
      if (parent >= i && parent !== -1) {
        throw new Error(`Knoten ${i} verweist auf einen spaeteren Elternknoten ${parent}.`)
      }
      this.depths[i] = parent === -1 ? 0 : this.depths[parent] + 1
      this.byId.set(data.nodes[i][0], i)
    }
  }

  get size(): number {
    return this.nodes.length
  }

  indexOfId(id: number): number | undefined {
    return this.byId.get(id)
  }

  /**
   * Die GeoNames-Kennung eines Knotens.
   *
   * Sie ist die einzige Kennung, die einen Neubau der Spieldaten ueberlebt.
   * Knoten- und Stadtindizes verschieben sich, sobald sich der Pool oder die
   * Sortierung aendert, deshalb haengen Steckbriefe, Gebietstexte und
   * Bildnachweise an ihr.
   */
  idOf(i: number): number {
    return this.nodes[i][0]
  }

  parentOf(i: number): number {
    return this.nodes[i][1]
  }

  depthOf(i: number): number {
    return this.depths[i]
  }

  /** Bezeichnung der Verwaltungsebene, etwa "land" oder "bezirk". */
  ebeneOf(i: number): string {
    return this.ebenen[this.nodes[i][2]] ?? ''
  }

  /** Name in der Landessprache. */
  ortsname(i: number): string {
    return this.nodes[i][3]
  }

  /**
   * Name in der gewuenschten Sprache, sonst der aus der Landessprache.
   *
   * Bei Kontinenten und Grossregionen ist es umgekehrt: Dort steht in beiden
   * Sprachfeldern etwas und das Ortsfeld ist leer. Die Reihenfolge deckt beides ab.
   */
  nameOf(i: number, lang: Lang): string {
    const node = this.nodes[i]
    const uebersetzt = lang === 'de' ? node[4] : node[5]
    return uebersetzt || node[3] || node[4] || node[5]
  }

  /**
   * Der Name in der Landessprache, aber nur wenn er etwas Eigenes beitraegt.
   *
   * Zwei Faelle geben nichts her. Die meisten Orte heissen ueberall gleich —
   * ohne diese Pruefung stuende "Dortmund" zweimal untereinander, und nur bei
   * Mailand, Kopenhagen oder Prag waere die zweite Zeile ein Gewinn.
   *
   * Und Kontinente und Grossregionen haben gar keinen Namen in der
   * Landessprache: Es gibt keine Sprache, die in Westeuropa gesprochen wird.
   * Fuer sie ist das Feld leer, und dann bleibt die Zeile weg — sonst stuende
   * in der englischen Fassung unter "Western Europe" das Wort "Westeuropa".
   */
  ortIfDistinct(i: number, lang: Lang): string | null {
    const ort = this.nodes[i][3]
    if (!ort) return null
    return this.nameOf(i, lang) === ort ? null : ort
  }

  /** Pfad von einem Knoten bis zur Wurzel, beginnend beim Knoten selbst. */
  pathToRoot(i: number): number[] {
    const out: number[] = []
    let cur = i
    while (cur !== -1) {
      out.push(cur)
      cur = this.nodes[cur][1]
    }
    return out
  }

  /**
   * Kleinstes gemeinsames Gebiet. Beide Knoten werden auf gleiche Tiefe
   * gebracht und dann parallel nach oben gelaufen.
   */
  lca(a: number, b: number): number {
    let x = a
    let y = b
    while (this.depths[x] > this.depths[y]) x = this.nodes[x][1]
    while (this.depths[y] > this.depths[x]) y = this.nodes[y][1]
    while (x !== y) {
      x = this.nodes[x][1]
      y = this.nodes[y][1]
      if (x === -1 || y === -1) {
        throw new Error('Kein gemeinsames Gebiet. Der Baum ist nicht zusammenhaengend.')
      }
    }
    return x
  }

  /**
   * Wie viele Gebietsebenen liegen zwischen dem gemeinsamen Gebiet und dem Ziel?
   * Null heisst: gefunden. Diese Zahl treibt die Warm-Kalt-Anzeige.
   */
  stepsToTarget(guess: number, target: number): number {
    return this.depths[target] - this.depths[this.lca(guess, target)]
  }

  /** Liegt `node` auf dem Pfad von `leaf` zur Wurzel? */
  isAncestorOf(node: number, leaf: number): boolean {
    let cur = leaf
    while (cur !== -1) {
      if (cur === node) return true
      cur = this.nodes[cur][1]
    }
    return false
  }

  /**
   * Der naechste Knoten auf dem Weg nach oben, der auf einer der genannten
   * Ebenen liegt. Gebraucht fuer die Auswahl: Zu welchem Land und zu welchem
   * Kontinent gehoert diese Stadt?
   */
  vorfahrAufEbene(i: number, ebene: string): number {
    let cur = i
    while (cur !== -1) {
      if (this.ebeneOf(cur) === ebene) return cur
      cur = this.nodes[cur][1]
    }
    return -1
  }
}
