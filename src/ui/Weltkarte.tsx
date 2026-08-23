import { useCallback, useEffect, useMemo, useRef } from 'react'
import { geoNaturalEarth1, geoPath, geoCircle } from 'd3-geo'
import { TransformWrapper, TransformComponent, type ReactZoomPanPinchRef } from 'react-zoom-pan-pinch'
import type { GameData, Weltkarte as WeltkarteDaten } from '../data/load.ts'
import { knownNode, type GameState } from '../core/game.ts'
import type { Lang } from '../core/types.ts'
import { t } from '../i18n/strings.ts'
import { kmText } from '../core/geo.ts'

/**
 * Die geratenen Städte auf einer Weltkarte.
 *
 * Der Baum sagt, in welchem Gebiet ein Tipp und die Lösung sich treffen. Die
 * Karte sagt, wo das ist. Beides zusammen ergibt erst das Bild: "Gemeinsames
 * Gebiet Asien" ist eine Auskunft, ein Punkt in Kasachstan mit einem Ring von
 * zweitausend Kilometern darum ist eine Landkarte.
 *
 * Die Umrisse kommen von Natural Earth in der Auflösung 1:110 Millionen, als
 * fertiges GeoJSON neben den übrigen Spieldaten. Es sind keine Kacheln aus dem
 * Netz — die Karte funktioniert offline wie alles andere hier auch.
 */

/** Maße der Zeichenfläche. Das Verhältnis passt zur Natural-Earth-Projektion. */
const BREITE = 980
const HOEHE = 500

/**
 * Ein Grad Großkreis sind rund 111,32 Kilometer. Damit wird aus einer
 * Entfernung der Radius, den d3-geo für einen Kreis auf der Kugel erwartet.
 */
const KM_JE_GRAD = 111.319

/**
 * Wie viele Entfernungsringe gezeichnet werden.
 *
 * Ein Ring sagt "die Lösung liegt irgendwo auf dieser Linie". Zwei schneiden
 * sich in zwei Punkten, drei legen sie fest — das ist die ganze Idee. Mehr als
 * drei helfen nicht weiter und machen die Karte unlesbar, deshalb bekommen nur
 * die drei besten Tipps einen.
 */
const MAX_RINGE = 3

interface Props {
  data: GameData
  state: GameState
  lang: Lang
  karte: WeltkarteDaten | null
}

/** Kalt heißt viele Gebietsebenen bis zur Lösung, warm heißt fast dran. */
function waerme(steps: number): { fuellung: string; strich: string; text: string } {
  if (steps <= 1) return { fuellung: 'fill-nah', strich: 'stroke-nah', text: 'fill-nah' }
  if (steps === 2) return { fuellung: 'fill-mittel', strich: 'stroke-mittel', text: 'fill-mittel' }
  if (steps === 3) return { fuellung: 'fill-weit', strich: 'stroke-weit', text: 'fill-weit' }
  return { fuellung: 'fill-fern', strich: 'stroke-fern', text: 'fill-fern' }
}

export function Weltkarte({ data, state, lang, karte }: Props) {
  const zoom = useRef<ReactZoomPanPinchRef | null>(null)

  const projektion = useMemo(() => {
    if (!karte) return null
    /*
     * Natural Earth als Projektion: ein Kompromiss, der weder Flächen noch
     * Winkel exakt trifft, dafür aber keine davon so grob verzerrt wie Mercator.
     * Grönland soll nicht größer aussehen als Afrika.
     */
    return geoNaturalEarth1().fitSize([BREITE, HOEHE], karte)
  }, [karte])

  const pfad = useMemo(() => (projektion ? geoPath(projektion) : null), [projektion])

  /**
   * Die Länder, die im bereits bekannten Gebiet liegen.
   *
   * Weiß der Spieler nur "Asien", leuchtet ganz Asien. Weiß er "Japan", nur
   * Japan. Ist er schon eine Ebene tiefer als das Land — in einer Präfektur
   * etwa —, dann bleibt es beim Land: Umrisse unterhalb der Staatsgrenze führt
   * diese Auflösung nicht.
   */
  const hervorgehoben = useMemo(() => {
    const bekannt = knownNode(state, data.tree)
    // Die Wurzel wäre die ganze Welt. Alles zu betonen betont nichts.
    if (data.tree.parentOf(bekannt) === -1) return new Set<string>()

    const land = data.tree.vorfahrAufEbene(bekannt, 'land')
    if (land >= 0) {
      const iso = data.laenderIso[String(land)]
      return new Set(iso ? [iso] : [])
    }

    const out = new Set<string>()
    for (const [index, iso] of Object.entries(data.laenderIso)) {
      if (data.tree.isAncestorOf(bekannt, Number(index))) out.add(iso)
    }
    return out
  }, [data, state])

  /** Die Tipps mit ihren Koordinaten, der beste zuerst. */
  const tipps = useMemo(
    () =>
      state.guesses
        .map((g) => ({ ...g, ort: data.staedte[g.stadt] }))
        .sort((a, b) => a.km - b.km),
    [data, state],
  )

  const ziel = state.status !== 'laeuft' ? data.staedte[state.target] : null

  const zuruecksetzen = useCallback(() => zoom.current?.resetTransform(260), [])

  // Nach einem neuen Tipp zurück auf die eingepasste Ansicht.
  useEffect(() => {
    zoom.current?.resetTransform(260)
  }, [state.guesses.length])

  if (!karte || !pfad || !projektion) {
    return (
      <div className="flex h-full items-center justify-center px-8 text-center">
        <p className="animate-pulse font-tafel text-sm italic text-flechte">{t(lang, 'karteLaedt')}</p>
      </div>
    )
  }

  const punkt = (lat: number, lon: number): [number, number] | null => {
    const p = projektion([lon, lat])
    return p ? [p[0], p[1]] : null
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <TransformWrapper
        ref={zoom}
        minScale={0.8}
        maxScale={16}
        limitToBounds={false}
        doubleClick={{ mode: 'zoomIn' }}
        wheel={{ step: 0.08 }}
      >
        <TransformComponent wrapperClass="!h-full !w-full" contentClass="!h-full !w-full">
          <svg
            className="h-full w-full"
            viewBox={`0 0 ${BREITE} ${HOEHE}`}
            preserveAspectRatio="xMidYMid meet"
          >
            {/* Die Landmassen. Ein Grundton, damit die Tipps darauf zur Geltung kommen. */}
            <g>
              {karte.features.map((f) => {
                const d = pfad(f)
                if (!d) return null
                // Natural Earth fuehrt die ISO-Nummer als Zahl oder als Text.
                const iso = String(f.id)
                const betont = hervorgehoben.has(iso)
                return (
                  <path
                    key={iso}
                    d={d}
                    className={
                      (betont ? 'fill-nah/25 stroke-nah/70 ' : 'fill-fach stroke-linie ') + 'transition-colors'
                    }
                    strokeWidth={betont ? 0.8 : 0.4}
                  >
                    <title>{f.properties?.name ?? ''}</title>
                  </path>
                )
              })}
            </g>

            {/*
              Entfernungsringe um die besten Tipps. Auf jedem Ring liegt die
              Lösung; wo drei sich schneiden, steht sie.
            */}
            <g>
              {tipps.slice(0, MAX_RINGE).map((g) => {
                if (g.correct || g.km <= 0) return null
                const kreis = geoCircle()
                  .center([g.ort.lon, g.ort.lat])
                  .radius(g.km / KM_JE_GRAD)()
                const d = pfad(kreis)
                if (!d) return null
                return (
                  <path
                    key={'ring' + g.stadt}
                    d={d}
                    fill="none"
                    strokeWidth={1.2}
                    strokeDasharray="4 4"
                    className={waerme(g.steps).strich + ' opacity-70'}
                  />
                )
              })}
            </g>

            {/* Die geratenen Städte. */}
            <g>
              {tipps.map((g) => {
                const p = punkt(g.ort.lat, g.ort.lon)
                if (!p) return null
                const ton = waerme(g.steps)
                const name = data.tree.nameOf(g.node, lang)
                return (
                  <g key={g.stadt} transform={`translate(${p[0]}, ${p[1]})`}>
                    <circle
                      r={g.correct ? 5 : 3.5}
                      className={g.correct ? 'fill-zinnober stroke-zinnober' : ton.fuellung + ' ' + ton.strich}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={-7}
                      textAnchor="middle"
                      className={'font-tafel text-[9px] ' + (g.correct ? 'fill-zinnober' : ton.text)}
                    >
                      {name}
                    </text>
                    <title>{name + ' · ' + kmText(g.km, lang)}</title>
                  </g>
                )
              })}
            </g>

            {/* Nach dem Spielende die Lösung. */}
            {ziel &&
              (() => {
                const p = punkt(ziel.lat, ziel.lon)
                if (!p) return null
                return (
                  <g transform={`translate(${p[0]}, ${p[1]})`}>
                    <circle r={9} className="fill-none stroke-zinnober" strokeWidth={1.5} />
                    <circle r={3} className="fill-zinnober" />
                    <text
                      y={-13}
                      textAnchor="middle"
                      className="fill-zinnober font-tafel text-[11px] font-bold"
                    >
                      {data.tree.nameOf(state.targetNode, lang)}
                    </text>
                  </g>
                )
              })()}
          </svg>
        </TransformComponent>
      </TransformWrapper>

      {state.guesses.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-10 flex justify-center px-8">
          <p className="max-w-xs text-center font-tafel text-sm italic leading-relaxed text-flechte">
            {t(lang, 'karteLeer')}
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={zuruecksetzen}
        className="absolute bottom-3 right-3 border border-linie bg-kabinett/95 px-3 py-1.5 font-etikett text-[10px] uppercase tracking-etikett text-flechte transition hover:border-flechte hover:text-knochen"
      >
        {t(lang, 'zuruecksetzen')}
      </button>

      <p className="absolute bottom-3 left-3 font-etikett text-[9px] text-flechte/60">
        {t(lang, 'karteQuelle')}
      </p>
    </div>
  )
}
