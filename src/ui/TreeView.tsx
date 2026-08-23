import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { hierarchy, tree as d3tree, type HierarchyPointNode } from 'd3-hierarchy'
import { TransformWrapper, TransformComponent, type ReactZoomPanPinchRef } from 'react-zoom-pan-pinch'
import type { Tree } from '../core/tree.ts'
import { knownNode, revealedNodes, type BaumModus, type GameState } from '../core/game.ts'
import { loadSteckbriefe } from '../data/load.ts'
import type { BlurbData, Lang } from '../core/types.ts'
import { t } from '../i18n/strings.ts'
import { ebeneName } from '../i18n/ebenen.ts'
import { kmText } from '../core/geo.ts'

/**
 * Der aufgedeckte Teil der Weltgliederung, gezeichnet als Kladogramm.
 *
 * Rechtwinklige Haarlinien statt geschwungener Kanten: Die Länge eines Astes
 * bedeutet nichts, die Verzweigung ist die Information. Es ist eine Karte im
 * Sinne eines Registers, keine Landkarte — Norden und Süden gibt es hier nicht,
 * nur "liegt in".
 *
 * Der Ausschnitt wird nach jeder Änderung auf den Inhalt eingepasst, damit die
 * geratenen Städte immer im Bild sind. Wer selbst zoomt oder schiebt, behält seine
 * Ansicht bis zum nächsten Tipp.
 */

/** Platzhalter für die noch unbekannte Lösung. */
const GESUCHT = -1

interface Knoten {
  index: number
  /** Übersprungene Ebenen zwischen diesem Knoten und dem sichtbaren Elternknoten. */
  ausgelassen: number
  children: Knoten[]
}

interface Props {
  tree: Tree
  state: GameState
  lang: Lang
  modus: BaumModus
  /** Baumknoten der Spielstädte, damit Blätter anders gezeichnet werden. */
  stadtVonKnoten: Map<number, number>
  /** Einleitungsabsätze zu den Gebieten, nach GeoNames-Kennung. */
  gebiete: BlurbData
  /** Inhaltsstempel der Steckbriefdatei, damit kein alter Cache-Stand kommt. */
  steckbriefVersion?: string
}

/*
 * Zeilenhöhe je nach Modus.
 *
 * Der volle Baum ist bis zu sieben Ebenen tief und trägt lange Bezirksnamen. Mit
 * der luftigen Zeilenhöhe des Gebietsmodus wird er so hoch, dass die Schrift beim
 * Einpassen schrumpft. Enger gesetzt bleibt er lesbar, ohne dass etwas aus dem
 * Bild fällt.
 */
const MASSE = {
  gebiet: { spalte: 178, reihe: 88 },
  voll: { spalte: 158, reihe: 56 },
} as const

function baueTeilbaum(tree: Tree, sichtbar: Set<number>, gesuchtUnter: number | null): Knoten | null {
  if (sichtbar.size === 0) return null

  const kinder = new Map<number, Array<{ index: number; ausgelassen: number }>>()
  let wurzel = -1

  for (const i of sichtbar) {
    let eltern = tree.parentOf(i)
    let ausgelassen = 0
    while (eltern !== -1 && !sichtbar.has(eltern)) {
      eltern = tree.parentOf(eltern)
      ausgelassen++
    }
    if (eltern === -1) {
      wurzel = i
      continue
    }
    const liste = kinder.get(eltern)
    if (liste) liste.push({ index: i, ausgelassen })
    else kinder.set(eltern, [{ index: i, ausgelassen }])
  }
  if (wurzel === -1) return null

  const bauen = (index: number, ausgelassen: number): Knoten => {
    const eigene = (kinder.get(index) ?? [])
      .sort((a, b) => a.index - b.index)
      .map((k) => bauen(k.index, k.ausgelassen))
    // Die gesuchte Stadt hängt sichtbar unter dem bisher engsten bekannten Gebiet.
    if (index === gesuchtUnter) eigene.push({ index: GESUCHT, ausgelassen: 0, children: [] })
    return { index, ausgelassen, children: eigene }
  }
  return bauen(wurzel, 0)
}

/**
 * Kalt heißt viele Gebietsebenen bis zur Lösung, warm heißt fast dran.
 *
 * Die Klassennamen stehen hier vollständig, weil Tailwind den Quelltext nur
 * statisch durchsucht: ein zusammengebautes 'stroke-' + ton landet nicht im
 * erzeugten CSS.
 */
interface Ton {
  linie: string
  strich: string
}

const KALT: Ton = { linie: 'text-fern', strich: 'stroke-fern' }
const SKALA: Record<number, Ton> = {
  1: { linie: 'text-nah', strich: 'stroke-nah' },
  2: { linie: 'text-mittel', strich: 'stroke-mittel' },
  3: { linie: 'text-weit', strich: 'stroke-weit' },
}
const GESUCHT_TON: Ton = { linie: 'text-zinnober', strich: 'stroke-zinnober' }

function waerme(steps: number): Ton {
  return SKALA[Math.max(1, Math.min(steps, 3))] ?? KALT
}

export function TreeView({ tree, state, lang, modus, stadtVonKnoten, gebiete, steckbriefVersion }: Props) {
  const zoom = useRef<ReactZoomPanPinchRef | null>(null)
  const [gewaehlt, setGewaehlt] = useState<number | null>(null)

  /*
   * Die Steckbriefe der Städte kommen erst, wenn zum ersten Mal eine Stadt
   * angetippt wird. Sie sind die größte der Datendateien und werden für das
   * Spielen selbst nicht gebraucht; sie beim Start mitzuladen würde jede Runde
   * teurer machen, damit ein Tippen günstiger wird.
   */
  const [steckbriefe, setSteckbriefe] = useState<BlurbData | null>(null)
  const [willSteckbriefe, setWillSteckbriefe] = useState(false)

  useEffect(() => {
    if (!willSteckbriefe) return
    let abgebrochen = false
    loadSteckbriefe(lang, steckbriefVersion).then((b) => {
      if (!abgebrochen) setSteckbriefe(b)
    })
    return () => {
      abgebrochen = true
    }
  }, [willSteckbriefe, lang, steckbriefVersion])

  const layout = useMemo(() => {
    const sichtbar = revealedNodes(state, tree, modus)
    // Solange gespielt wird, steht statt der Lösung ein Platzhalter im Baum.
    const gesuchtUnter = state.status === 'laeuft' && !state.zen ? knownNode(state, tree) : null
    const wurzel = baueTeilbaum(tree, sichtbar, gesuchtUnter)
    if (!wurzel) return null

    const { spalte, reihe } = MASSE[modus]
    const gelegt = d3tree<Knoten>().nodeSize([spalte, reihe])(hierarchy<Knoten>(wurzel))

    let minX = Infinity
    let maxX = -Infinity
    let maxY = 0
    gelegt.each((n) => {
      minX = Math.min(minX, n.x)
      maxX = Math.max(maxX, n.x)
      maxY = Math.max(maxY, n.y)
    })

    const rand = spalte / 2 + 20
    return {
      reihe,
      knoten: gelegt.descendants(),
      kanten: gelegt.links(),
      versatzX: -minX + rand,
      breite: maxX - minX + rand * 2,
      hoehe: maxY + reihe,
    }
  }, [tree, state, modus])

  const zuruecksetzen = useCallback(() => zoom.current?.resetTransform(260), [])

  useEffect(() => setGewaehlt(null), [state.targetNode])

  // Nach einem neuen Tipp zurück auf die eingepasste Ansicht, damit die eben
  // hinzugekommene Stadt sicher im Bild ist.
  useEffect(() => {
    zoom.current?.resetTransform(260)
  }, [state.guesses.length, modus])

  if (!layout) {
    return (
      <div className="flex h-full items-center justify-center px-8 text-center">
        <p className="max-w-xs font-tafel text-sm italic leading-relaxed text-flechte">{t(lang, 'baumLeer')}</p>
      </div>
    )
  }

  const proTipp = new Map(state.guesses.map((g) => [g.node, g]))
  const hinweise = new Set(state.hints)

  // Städte und Gebiete führen zu verschiedenen Dateien, beide nach GeoNames-Kennung.
  const gewaehltIstStadt = gewaehlt !== null && stadtVonKnoten.has(gewaehlt)
  const erklaerung =
    gewaehlt === null
      ? undefined
      : gewaehltIstStadt
        ? steckbriefe?.[String(tree.idOf(gewaehlt))]
        : gebiete[String(tree.idOf(gewaehlt))]

  return (
    <div className="relative h-full w-full overflow-hidden">
      <TransformWrapper
        ref={zoom}
        minScale={0.6}
        maxScale={8}
        limitToBounds={false}
        doubleClick={{ mode: 'zoomIn' }}
        wheel={{ step: 0.08 }}
      >
        {/*
          Der Inhalt darf ausdrücklich nicht auf Rahmengröße gezwungen werden.
          Sonst rechnet die Zentrierung mit der Größe des Rahmens statt mit der
          des Baums, und die Knoten landen an falschen Stellen.
        */}
        <TransformComponent wrapperClass="!h-full !w-full" contentClass="!h-full !w-full">
          <svg
            className="h-full w-full"
            viewBox={`0 0 ${layout.breite} ${layout.hoehe}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <g transform={`translate(${layout.versatzX}, ${layout.reihe / 2})`}>
              {layout.kanten.map((kante) => (
                <Ast
                  key={kante.target.data.index}
                  quelle={kante.source}
                  ziel={kante.target}
                  reihe={layout.reihe}
                  ton={
                    kante.target.data.index === GESUCHT
                      ? GESUCHT_TON
                      : proTipp.has(kante.target.data.index)
                        ? waerme(proTipp.get(kante.target.data.index)!.steps)
                        : null
                  }
                />
              ))}

              {layout.knoten.map((n) => {
                const index = n.data.index
                if (index === GESUCHT) return <Gesucht key="gesucht" x={n.x} y={n.y} lang={lang} />

                const tipp = proTipp.get(index)
                const istStadt = stadtVonKnoten.has(index)
                return (
                  <Marke
                    key={index}
                    x={n.x}
                    y={n.y}
                    name={tree.nameOf(index, lang)}
                    /*
                     * Bei einer geratenen Stadt steht unter dem Namen die
                     * Luftlinie statt des ortsueblichen Namens. Waehrend einer
                     * Runde ist die Entfernung das Nuetzlichere; dass Mailand
                     * auch Milano heisst, hilft beim Eingrenzen nicht weiter.
                     */
                    ortsname={
                      tipp ? t(lang, 'luftlinie', { km: kmText(tipp.km, lang) }) : tree.ortIfDistinct(index, lang)
                    }
                    ebene={ebeneName(tree.ebeneOf(index), lang)}
                    istStadt={istStadt}
                    schritte={tipp?.steps}
                    istZiel={index === state.targetNode && state.status !== 'laeuft'}
                    istHinweis={hinweise.has(index)}
                    erklaerbar={istStadt || Boolean(gebiete[String(tree.idOf(index))])}
                    gewaehlt={gewaehlt === index}
                    beiKlick={() => {
                      if (istStadt) setWillSteckbriefe(true)
                      setGewaehlt((v) => (v === index ? null : index))
                    }}
                  />
                )
              })}
            </g>
          </svg>
        </TransformComponent>
      </TransformWrapper>

      <button
        type="button"
        onClick={zuruecksetzen}
        className="absolute bottom-3 right-3 border border-linie bg-kabinett/95 px-3 py-1.5 font-etikett text-[10px] uppercase tracking-etikett text-flechte transition hover:border-flechte hover:text-knochen"
      >
        {t(lang, 'zuruecksetzen')}
      </button>

      {gewaehlt !== null && (erklaerung || gewaehltIstStadt) && (
        <aside className="animate-aufblenden absolute inset-x-0 bottom-0 border-t border-linie bg-kabinett/97 p-4 backdrop-blur">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="etikett">{ebeneName(tree.ebeneOf(gewaehlt), lang) || t(lang, 'gebiet')}</p>
              <p className="mt-0.5 font-tafel text-[15px] text-knochen">
                {tree.nameOf(gewaehlt, lang)}
                {tree.ortIfDistinct(gewaehlt, lang) && (
                  <span className="ml-2 text-[12px] text-flechte">{tree.ortIfDistinct(gewaehlt, lang)}</span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGewaehlt(null)}
              aria-label={t(lang, 'schliessen')}
              className="shrink-0 border border-linie px-2 py-0.5 font-etikett text-[11px] text-flechte transition hover:border-flechte hover:text-knochen"
            >
              ×
            </button>
          </div>
          {erklaerung ? (
            <>
              <p className="mt-2 max-h-28 overflow-y-auto font-tafel text-[13px] leading-relaxed text-knochen/85">
                {erklaerung.text}
              </p>
              <p className="mt-2 font-etikett text-[10px] text-flechte/70">
                <a href={erklaerung.url} target="_blank" rel="noreferrer" className="hover:text-knochen">
                  {t(lang, 'mehrErfahren')}
                </a>
                {' · '}
                {t(lang, erklaerung.lang && erklaerung.lang !== lang ? 'steckbriefQuelleFremd' : 'steckbriefQuelle')}
              </p>
            </>
          ) : (
            <p className="mt-2 font-tafel text-[13px] italic leading-relaxed text-flechte">
              {steckbriefe === null ? t(lang, 'steckbriefLaedt') : t(lang, 'keinSteckbrief')}
            </p>
          )}
        </aside>
      )}
    </div>
  )
}

/** Ein rechtwinkliger Ast. Ausgelassene Ebenen erscheinen gestrichelt mit Zähler. */
function Ast({
  quelle,
  ziel,
  ton,
  reihe,
}: {
  quelle: HierarchyPointNode<Knoten>
  ziel: HierarchyPointNode<Knoten>
  ton: Ton | null
  reihe: number
}) {
  const oben = quelle.y + 15
  const unten = ziel.y - 22
  const knick = quelle.y + reihe * 0.5
  const ausgelassen = ziel.data.ausgelassen
  const farbe = ton ? ton.linie : 'text-ast'

  return (
    <g>
      {/*
        Die waagerechte Schiene ist Struktur und bleibt neutral. Färbte sie
        jeder Ast mit, übermalt der zuletzt gezeichnete alle anderen, und die
        ganze Verzweigung sieht nach dem heißesten Tipp aus.
      */}
      <path
        d={`M${quelle.x},${oben} L${quelle.x},${knick} L${ziel.x},${knick}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
        className="text-ast"
      />
      <path
        d={`M${ziel.x},${knick} L${ziel.x},${unten}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={ton ? 1.5 : 1}
        strokeDasharray={ausgelassen > 0 ? '2 4' : undefined}
        className={farbe}
      />
      {ausgelassen > 0 && (
        <text x={ziel.x + 6} y={(knick + unten) / 2 + 3} className="fill-flechte font-etikett text-[9px]">
          {'+' + ausgelassen}
        </text>
      )}
    </g>
  )
}

/** Der Platzhalter für die gesuchte Stadt. */
function Gesucht({ x, y, lang }: { x: number; y: number; lang: Lang }) {
  const breite = 116
  const hoehe = 36
  return (
    <g transform={`translate(${x - breite / 2}, ${y - hoehe / 2 + 4})`}>
      <title>{t(lang, 'gesuchteStadt')}</title>
      <rect
        width={breite}
        height={hoehe}
        className="fill-zinnober/10 stroke-zinnober"
        strokeWidth={1}
        strokeDasharray="4 3"
      />
      <text x={breite / 2} y={23} textAnchor="middle" className="fill-zinnober font-etikett text-[15px]">
        ???
      </text>
    </g>
  )
}

interface MarkeProps {
  x: number
  y: number
  name: string
  ortsname: string | null
  ebene: string
  istStadt: boolean
  schritte: number | undefined
  istZiel: boolean
  istHinweis: boolean
  erklaerbar: boolean
  gewaehlt: boolean
  beiKlick: () => void
}

/**
 * Gebiete stehen als Beschriftung auf der Linie, Städte als gerahmtes Etikett.
 * Der Unterschied ist inhaltlich: Ein Gebiet ist eine Verzweigung, eine Stadt ein
 * Endpunkt, an dem der Baum aufhört.
 */
function Marke({
  x,
  y,
  name,
  ortsname,
  ebene,
  istStadt,
  schritte,
  istZiel,
  istHinweis,
  erklaerbar,
  gewaehlt,
  beiKlick,
}: MarkeProps) {
  if (!istStadt) {
    const betont = istZiel || istHinweis || gewaehlt
    return (
      <g
        transform={`translate(${x}, ${y})`}
        onClick={erklaerbar ? beiKlick : undefined}
        className={erklaerbar ? 'cursor-pointer' : undefined}
      >
        {erklaerbar && <rect x={-66} y={-20} width={132} height={52} className="fill-transparent" />}
        {ebene && (
          <text textAnchor="middle" y={-6} className="fill-flechte font-etikett text-[9px] uppercase tracking-etikett">
            {ebene}
          </text>
        )}
        <text
          textAnchor="middle"
          y={8}
          className={
            'font-tafel text-[13px] ' + (istHinweis ? 'fill-mittel' : betont ? 'fill-knochen' : 'fill-knochen/75')
          }
        >
          {kuerzen(name, 22)}
        </text>
        <line
          x1={-54}
          x2={54}
          y1={14}
          y2={14}
          stroke="currentColor"
          strokeWidth={betont ? 1 : 0.5}
          className={istHinweis ? 'text-mittel' : gewaehlt ? 'text-nah' : betont ? 'text-flechte' : 'text-ast'}
        />
        {ortsname && (
          <text textAnchor="middle" y={26} className="fill-flechte/70 font-tafel text-[10px] italic">
            {kuerzen(ortsname, 26)}
          </text>
        )}
      </g>
    )
  }

  const breite = 144
  const hoehe = ortsname ? 36 : 26
  const rahmen = istZiel
    ? 'fill-zinnober stroke-zinnober'
    : gewaehlt
      ? 'fill-kabinett stroke-nah'
      : schritte !== undefined
        ? 'fill-kabinett ' + waerme(schritte).strich
        : 'fill-kabinett stroke-ast'

  // Städte sind genauso antippbar wie Gebiete, nur steht dahinter der Steckbrief
  // der Stadt statt der Erklärung zum Gebiet.
  return (
    <g
      transform={`translate(${x - breite / 2}, ${y - hoehe / 2 + 4})`}
      onClick={erklaerbar ? beiKlick : undefined}
      className={'animate-einblenden' + (erklaerbar ? ' cursor-pointer' : '')}
    >
      <rect width={breite} height={hoehe} className={rahmen} strokeWidth={gewaehlt ? 2 : 1} />
      <text
        x={breite / 2}
        y={ortsname ? 15 : 17}
        textAnchor="middle"
        className={'font-tafel text-[12px] ' + (istZiel ? 'fill-tinte font-bold' : 'fill-knochen')}
      >
        {kuerzen(name, 20)}
      </text>
      {ortsname && (
        <text
          x={breite / 2}
          y={28}
          textAnchor="middle"
          className={'font-tafel text-[9px] italic ' + (istZiel ? 'fill-tinte/70' : 'fill-flechte/80')}
        >
          {kuerzen(ortsname, 24)}
        </text>
      )}
    </g>
  )
}

function kuerzen(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}
