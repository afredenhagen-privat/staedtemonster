import { useMemo, useState } from 'react'
import type { GameData } from '../data/load.ts'
import type { Lang } from '../core/types.ts'
import { t } from '../i18n/strings.ts'
import { normalize } from '../core/search.ts'

/**
 * Auswahl der Herkunft: Kontinente und Länder.
 *
 * Die Kontinente stehen offen da, es sind sechs. Die Länder nicht: Es sind über
 * hundertfünfzig, und eine Liste dieser Länge oberhalb des Eingabefelds würde
 * das Spiel selbst nach unten drücken. Sie klappt deshalb auf, mit Suchfeld,
 * und darüber steht in einer Zeile, was gerade eingestellt ist.
 *
 * Sortiert wird nach Zahl der Städte, nicht alphabetisch. Wer die Liste
 * überfliegt, sucht meistens ein Land mit vielen Städten; wer ein bestimmtes
 * sucht, tippt es ins Feld.
 */

interface Props {
  data: GameData
  lang: Lang
  /** Knotenindizes je Stadt bis zur eingestellten Mindestgröße. */
  anzahlJeKontinent: Map<number, number>
  anzahlJeLand: Map<number, number>
  /** GeoNames-Kennungen. Leere Liste heißt "alle". */
  kontinente: number[]
  laender: number[]
  setzeKontinente: (ids: number[]) => void
  setzeLaender: (ids: number[]) => void
}

export function Herkunft({
  data,
  lang,
  anzahlJeKontinent,
  anzahlJeLand,
  kontinente,
  laender,
  setzeKontinente,
  setzeLaender,
}: Props) {
  const [offen, setOffen] = useState(false)
  const [suche, setSuche] = useState('')
  const [alleZeigen, setAlleZeigen] = useState(false)

  const kontinentListe = useMemo(
    () =>
      [...data.kontinente].sort((a, b) =>
        data.tree.nameOf(a, lang).localeCompare(data.tree.nameOf(b, lang), lang),
      ),
    [data, lang],
  )

  const gewaehlteKontinente = new Set(
    kontinente.map((id) => data.tree.indexOfId(id)).filter((i): i is number => i !== undefined),
  )
  const gewaehlteLaender = new Set(
    laender.map((id) => data.tree.indexOfId(id)).filter((i): i is number => i !== undefined),
  )

  /**
   * Die Länder zur Auswahl: eingeschränkt auf die gewählten Kontinente, sortiert
   * nach Zahl der Städte, gefiltert über das Suchfeld.
   *
   * Ein Land, das gerade gewählt ist, bleibt immer in der Liste — sonst könnte
   * man es nicht mehr abwählen, sobald der Kontinentfilter darüber wechselt.
   */
  const landListe = useMemo(() => {
    const q = normalize(suche)
    return data.laender
      .filter((node) => {
        if (gewaehlteLaender.has(node)) return true
        if ((anzahlJeLand.get(node) ?? 0) === 0) return false
        if (gewaehlteKontinente.size > 0) {
          const kontinent = data.tree.vorfahrAufEbene(node, 'kontinent')
          if (!gewaehlteKontinente.has(kontinent)) return false
        }
        if (!q) return true
        return normalize(data.tree.nameOf(node, lang)).includes(q)
      })
      .sort((a, b) => (anzahlJeLand.get(b) ?? 0) - (anzahlJeLand.get(a) ?? 0))
  }, [data, lang, suche, anzahlJeLand, kontinente, laender])

  const sichtbar = alleZeigen || suche ? landListe : landListe.slice(0, 24)

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="etikett">{t(lang, 'kontinente')}</span>
        <button
          type="button"
          onClick={() => {
            setzeKontinente([])
            setzeLaender([])
          }}
          aria-pressed={kontinente.length === 0 && laender.length === 0}
          className={
            'border px-2 py-1 font-etikett text-[10px] uppercase tracking-etikett transition ' +
            (kontinente.length === 0 && laender.length === 0
              ? 'border-nah bg-nah/15 text-nah'
              : 'border-linie text-flechte hover:border-flechte hover:text-knochen')
          }
        >
          {t(lang, 'filterAlle')}
        </button>
        {/*
          Ein Klick wählt einen Kontinent allein aus. Zum Ausschließen eines
          einzigen wären das sonst fünf Klicks: erst der Kontinent, dann umkehren.
        */}
        <button
          type="button"
          disabled={kontinente.length === 0}
          onClick={() => {
            setzeKontinente(umkehren(kontinente, kontinentListe, data, anzahlJeKontinent))
            setzeLaender([])
          }}
          className="border border-linie px-2 py-1 font-etikett text-[10px] uppercase tracking-etikett text-flechte transition enabled:hover:border-flechte enabled:hover:text-knochen disabled:opacity-25"
        >
          {t(lang, 'filterUmkehren')}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {kontinentListe.map((node) => {
          const anzahl = anzahlJeKontinent.get(node) ?? 0
          const gewaehlt = gewaehlteKontinente.has(node)
          return (
            <button
              key={node}
              type="button"
              disabled={anzahl === 0}
              aria-pressed={gewaehlt}
              onClick={() => {
                setzeKontinente(umschalten(kontinente, data.tree.idOf(node)))
                setzeLaender([])
              }}
              className={
                'border px-2 py-1 text-left font-etikett text-[10px] uppercase tracking-etikett transition disabled:opacity-25 ' +
                (gewaehlt
                  ? 'border-nah bg-nah/15 text-nah'
                  : 'border-linie text-flechte enabled:hover:border-flechte enabled:hover:text-knochen')
              }
            >
              {data.tree.nameOf(node, lang)}
              <span className="ml-1.5 tabular-nums opacity-60">{anzahl}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="etikett">{t(lang, 'laender')}</span>
        <button
          type="button"
          onClick={() => setOffen((v) => !v)}
          className="etikett border border-linie px-2 py-1 transition hover:border-flechte hover:text-knochen"
        >
          {laenderZusammenfassung(data, lang, gewaehlteLaender)} {offen ? '−' : '+'}
        </button>
        {laender.length > 0 && (
          <button
            type="button"
            onClick={() => setzeLaender([])}
            className="etikett border border-linie px-2 py-1 transition hover:border-flechte hover:text-knochen"
          >
            {t(lang, 'filterAlle')}
          </button>
        )}
      </div>

      {offen && (
        <div className="mt-2 border border-linie bg-kabinett/40 p-3">
          <input
            type="text"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            placeholder={t(lang, 'laenderSuche')}
            autoComplete="off"
            spellCheck={false}
            aria-label={t(lang, 'laenderSuche')}
            className="w-full border border-linie bg-kabinett px-3 py-2 font-tafel text-[14px] text-knochen placeholder-flechte/60 outline-none transition focus:border-nah"
          />

          <div className="mt-2 flex flex-wrap gap-1.5">
            {sichtbar.map((node) => {
              const anzahl = anzahlJeLand.get(node) ?? 0
              const gewaehlt = gewaehlteLaender.has(node)
              return (
                <button
                  key={node}
                  type="button"
                  disabled={anzahl === 0 && !gewaehlt}
                  aria-pressed={gewaehlt}
                  onClick={() => setzeLaender(umschalten(laender, data.tree.idOf(node)))}
                  className={
                    'border px-2 py-1 text-left font-etikett text-[10px] uppercase tracking-etikett transition disabled:opacity-25 ' +
                    (gewaehlt
                      ? 'border-nah bg-nah/15 text-nah'
                      : 'border-linie text-flechte enabled:hover:border-flechte enabled:hover:text-knochen')
                  }
                >
                  {data.tree.nameOf(node, lang)}
                  <span className="ml-1.5 tabular-nums opacity-60">{anzahl}</span>
                </button>
              )
            })}
          </div>

          {!suche && landListe.length > sichtbar.length && (
            <button
              type="button"
              onClick={() => setAlleZeigen(true)}
              className="etikett mt-2 underline underline-offset-2 hover:text-knochen"
            >
              {t(lang, 'laenderMehr', { n: landListe.length })}
            </button>
          )}
          {!suche && alleZeigen && (
            <button
              type="button"
              onClick={() => setAlleZeigen(false)}
              className="etikett mt-2 underline underline-offset-2 hover:text-knochen"
            >
              {t(lang, 'laenderWeniger')}
            </button>
          )}
        </div>
      )}

      <p className="mt-2 text-[12px] leading-snug text-flechte">{t(lang, 'filterHinweis')}</p>
    </div>
  )
}

/**
 * Schaltet einen Eintrag an oder aus.
 *
 * Eine leere Auswahl bedeutet "alle", deshalb wird beim ersten Klick nicht ein
 * Eintrag an-, sondern alle anderen abgewählt: Wer auf "Europa" tippt, will
 * Europa spielen und nicht Europa zu einer Auswahl hinzufügen, die ohnehin schon
 * die ganze Welt enthält. Der letzte verbleibende Eintrag lässt sich abwählen —
 * dann steht die Auswahl wieder auf "alle", und das ist hier die richtige
 * Umkehrung.
 */
function umschalten(jetzt: number[], id: number): number[] {
  if (jetzt.length === 0) return [id]
  if (!jetzt.includes(id)) return [...jetzt, id].sort((a, b) => a - b)
  return jetzt.filter((i) => i !== id)
}

/**
 * Kehrt die Auswahl um: aus "nur Europa" wird "alles außer Europa".
 *
 * Kontinente ohne Städte in dieser Größenklasse bleiben draußen, sie wären nur
 * eine Auswahl ohne Wirkung. Waren alle gewählt, bliebe nichts übrig — dann
 * bleibt es, wie es ist.
 */
function umkehren(
  jetzt: number[],
  alle: number[],
  data: GameData,
  anzahl: Map<number, number>,
): number[] {
  if (jetzt.length === 0) return jetzt
  const rest = alle
    .filter((node) => !jetzt.includes(data.tree.idOf(node)) && (anzahl.get(node) ?? 0) > 0)
    .map((node) => data.tree.idOf(node))
  return rest.length > 0 ? rest : jetzt
}

function laenderZusammenfassung(data: GameData, lang: Lang, gewaehlt: Set<number>): string {
  if (gewaehlt.size === 0) return lang === 'de' ? 'alle' : 'all'
  if (gewaehlt.size <= 2) {
    return [...gewaehlt].map((node) => data.tree.nameOf(node, lang)).join(', ')
  }
  return gewaehlt.size + (lang === 'de' ? ' gewählt' : ' selected')
}
