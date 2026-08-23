import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { geoNaturalEarth1, geoPath, geoCircle } from 'd3-geo'
import { TransformWrapper, TransformComponent, type ReactZoomPanPinchRef } from 'react-zoom-pan-pinch'
import type { GameData, Weltkarte as WeltkarteDaten } from '../data/load.ts'
import { loadWeltkarteDetail } from '../data/load.ts'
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
 * Die Umrisse kommen von Natural Earth, als fertiges GeoJSON neben den übrigen
 * Spieldaten. Es sind keine Kacheln aus dem Netz — die Karte funktioniert
 * offline wie alles andere hier auch.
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

/**
 * Ab welcher Vergrößerung die feine Karte nachgeladen wird.
 *
 * Bei doppelter Vergrößerung fängt die grobe Auflösung an, eckig zu werden —
 * dänische Inseln verschwinden, die Adria wird zum Rechteck. Vorher lohnt der
 * Nachschlag nicht: Es sind vierhundert Kilobyte, und in der Weltansicht wäre
 * kein einziger Meter davon zu sehen.
 */
const DETAIL_AB = 2.2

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

  /**
   * Die aktuelle Vergrößerung.
   *
   * Sie wird gebraucht, um alles gegenzurechnen, was keine Landkarte ist:
   * Punkte und Beschriftungen. Ohne das wächst beim Hineinzoomen der ganze
   * Bildschirminhalt gleichmäßig mit, und man sieht am Ende genau dasselbe wie
   * vorher, nur größer — der Zoom bringt dann keinen Gewinn an Erkennbarkeit.
   */
  const [zoomStufe, setZoomStufe] = useState(1)
  const [detail, setDetail] = useState<WeltkarteDaten | null>(null)
  const [detailLaedt, setDetailLaedt] = useState(false)

  /**
   * Die feine Karte kommt erst, wenn wirklich hineingezoomt wird, und bleibt
   * dann. Ein Zurückschalten auf die grobe wäre sichtbares Flackern für nichts:
   * Sie liegt danach ohnehin im Cache.
   *
   * Dass ein Abruf schon läuft, merkt sich eine Referenz und kein Zustand. Mit
   * Zustand hing das Nachladen fest: Der Effekt setzte "lädt gerade", das
   * änderte seine eigene Abhängigkeit, sein Aufräumer brach den eben erst
   * gestarteten Abruf ab — und beim nächsten Durchlauf verhinderte genau dieses
   * "lädt gerade" einen neuen Versuch.
   */
  const angefordert = useRef(false)
  useEffect(() => {
    if (zoomStufe < DETAIL_AB || angefordert.current) return
    angefordert.current = true
    setDetailLaedt(true)
    loadWeltkarteDetail().then((k) => {
      if (k.features.length > 0) setDetail(k)
      setDetailLaedt(false)
    })
  }, [zoomStufe])

  const umrisse = detail ?? karte

  const projektion = useMemo(() => {
    if (!umrisse || umrisse.features.length === 0) return null
    /*
     * Natural Earth als Projektion: ein Kompromiss, der weder Flächen noch
     * Winkel exakt trifft, dafür aber keine davon so grob verzerrt wie Mercator.
     * Grönland soll nicht größer aussehen als Afrika.
     *
     * Eingepasst wird immer auf die grobe Karte. Die feine reicht ein paar
     * Inseln weiter nach außen, und ohne diesen festen Bezug spränge das Bild
     * in dem Moment, in dem sie ankommt.
     */
    return geoNaturalEarth1().fitSize([BREITE, HOEHE], karte ?? umrisse)
  }, [umrisse, karte])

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

  /**
   * Die Landmassen, einmal gezeichnet und dann liegen gelassen.
   *
   * Sie hängen ausdrücklich nicht an der Vergrößerung: Ihre Linienstärke hält
   * das SVG selbst konstant (non-scaling-stroke), und so muss React beim Zoomen
   * keine zweihundert Pfade anfassen.
   */
  const laender = useMemo(() => {
    if (!umrisse || !pfad) return null
    return umrisse.features.map((f) => {
      const d = pfad(f)
      if (!d) return null
      // Natural Earth führt die ISO-Nummer als Zahl oder als Text.
      const iso = String(f.id)
      const betont = hervorgehoben.has(iso)
      return (
        <path
          key={iso}
          d={d}
          vectorEffect="non-scaling-stroke"
          className={betont ? 'fill-nah/25 stroke-nah/70' : 'fill-fach stroke-linie'}
          strokeWidth={betont ? 0.9 : 0.5}
        >
          <title>{f.properties?.name ?? ''}</title>
        </path>
      )
    })
  }, [umrisse, pfad, hervorgehoben])

  /** Die Tipps mit ihren Koordinaten, der beste zuerst. */
  const tipps = useMemo(
    () => state.guesses.map((g) => ({ ...g, ort: data.staedte[g.stadt] })).sort((a, b) => a.km - b.km),
    [data, state],
  )

  const ziel = state.status !== 'laeuft' ? data.staedte[state.target] : null

  const zuruecksetzen = useCallback(() => zoom.current?.resetTransform(260), [])

  // Nach einem neuen Tipp zurück auf die eingepasste Ansicht.
  useEffect(() => {
    zoom.current?.resetTransform(260)
  }, [state.guesses.length])

  if (!umrisse || !pfad || !projektion) {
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

  /** Bildschirmmaß in Kartenmaß: Was hier durchgeht, bleibt beim Zoomen gleich groß. */
  const fest = (px: number): number => px / zoomStufe

  return (
    <div className="relative h-full w-full overflow-hidden">
      <TransformWrapper
        ref={zoom}
        minScale={0.8}
        maxScale={40}
        limitToBounds={false}
        doubleClick={{ mode: 'zoomIn' }}
        wheel={{ step: 0.08 }}
        onTransformed={(_ref, zustand) => {
          // Auf zwei Stellen gerundet, damit nicht jede Mausradbewegung ein
          // Neuzeichnen der Beschriftungen auslöst.
          const gerundet = Math.round(zustand.scale * 100) / 100
          setZoomStufe((jetzt) => (jetzt === gerundet ? jetzt : gerundet))
        }}
      >
        <TransformComponent wrapperClass="!h-full !w-full" contentClass="!h-full !w-full">
          <svg
            className="h-full w-full"
            viewBox={`0 0 ${BREITE} ${HOEHE}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <g>{laender}</g>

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
                    vectorEffect="non-scaling-stroke"
                    strokeWidth={1.2}
                    strokeDasharray="5 5"
                    className={waerme(g.steps).strich + ' opacity-70'}
                  />
                )
              })}
            </g>

            {/*
              Die geratenen Städte. Punktgröße und Schrift werden gegen die
              Vergrößerung gerechnet: Beim Hineinzoomen rücken die Städte
              auseinander, statt dass die Beschriftung mit ihnen wächst.
            */}
            <g>
              {tipps.map((g) => {
                const p = punkt(g.ort.lat, g.ort.lon)
                if (!p) return null
                const ton = waerme(g.steps)
                const name = data.tree.nameOf(g.node, lang)
                return (
                  <g key={g.stadt} transform={`translate(${p[0]}, ${p[1]})`}>
                    <circle
                      r={fest(g.correct ? 5 : 3.5)}
                      vectorEffect="non-scaling-stroke"
                      className={g.correct ? 'fill-zinnober stroke-zinnober' : ton.fuellung + ' ' + ton.strich}
                      strokeWidth={1}
                    />
                    <text
                      y={fest(-7)}
                      textAnchor="middle"
                      fontSize={fest(9)}
                      className={'font-tafel ' + (g.correct ? 'fill-zinnober' : ton.text)}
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
                    <circle
                      r={fest(9)}
                      className="fill-none stroke-zinnober"
                      vectorEffect="non-scaling-stroke"
                      strokeWidth={1.5}
                    />
                    <circle r={fest(3)} className="fill-zinnober" />
                    <text
                      y={fest(-13)}
                      textAnchor="middle"
                      fontSize={fest(11)}
                      className="fill-zinnober font-tafel font-bold"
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
        {detailLaedt ? t(lang, 'karteDetailLaedt') : t(lang, 'karteQuelle')}
      </p>
    </div>
  )
}
