import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameData } from '../data/load.ts'
import type { GameState } from '../core/game.ts'
import { alreadyGuessed, staedteImGebiet, knownNode } from '../core/game.ts'
import type { Lang } from '../core/types.ts'
import { t } from '../i18n/strings.ts'

/**
 * Eingabefeld mit Autovervollständigung.
 *
 * Gesucht wird gleichzeitig im deutschen, englischen und ortsüblichen Namen. Der
 * Index ist umlautunempfindlich, "muenchen" findet also München.
 */

interface Props {
  data: GameData
  state: GameState
  lang: Lang
  disabled?: boolean
  onGuess: (stadt: number) => void
}

export function GuessInput({ data, state, lang, disabled, onGuess }: Props) {
  const [text, setText] = useState('')
  const [aktiv, setAktiv] = useState(0)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [fokus, setFokus] = useState(false)
  // Wohin die Vorschlagsliste aufklappt und wie hoch sie werden darf.
  const [klappe, setKlappe] = useState({ nachOben: false, maxHoehe: 288 })
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const schliessTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  /**
   * Bei leerer Eingabe: die Städte des bereits eingegrenzten Gebiets anbieten,
   * sofern es wenige genug sind. Sonst die Treffer zur Eingabe.
   */
  const gebiet = useMemo(() => {
    if (text.trim().length > 0) return null
    const node = knownNode(state, data.tree)
    if (data.tree.parentOf(node) === -1) return null
    const treffer = staedteImGebiet(data.tree, data.stadtKnoten, node, 30)
    return treffer && treffer.length > 0 ? { node, staedte: treffer } : null
  }, [data, state, text])

  /*
   * Zwölf statt acht Vorschläge: Bei einem Wort wie "San", das in vielen
   * Ortsnamen steckt, war die Liste vorher voll, bevor die gemeinte Stadt
   * überhaupt drankam. Die Liste scrollt ohnehin.
   */
  const vorschlaege = useMemo(() => {
    if (text.trim().length < 1) return gebiet ? gebiet.staedte.slice(0, 30) : []
    return data.search.search(text, 12, (stadt) => data.tree.nameOf(data.staedte[stadt].node, lang))
  }, [data, text, gebiet, lang])

  useEffect(() => setAktiv(0), [text, gebiet])

  /*
   * Die Vorschlagsliste klappt zu der Seite auf, wo mehr Platz ist, und wird auf
   * genau diesen Platz begrenzt. Ohne das verschwindet sie, sobald das
   * Eingabefeld weit unten sitzt, und auf niedrigen Fenstern ragt sie auch nach
   * oben aus dem Bild.
   */
  useEffect(() => {
    const messen = () => {
      const box = inputRef.current?.getBoundingClientRect()
      if (!box) return
      const luft = 12
      const platzUnten = window.innerHeight - box.bottom - luft
      const platzOben = box.top - luft
      const nachOben = platzUnten < 260 && platzOben > platzUnten
      setKlappe({
        nachOben,
        maxHoehe: Math.max(120, Math.min(288, nachOben ? platzOben : platzUnten)),
      })
    }
    messen()
    window.addEventListener('resize', messen)
    return () => window.removeEventListener('resize', messen)
  }, [fokus, vorschlaege.length])

  useEffect(() => {
    if (!meldung) return
    const timer = setTimeout(() => setMeldung(null), 2200)
    return () => clearTimeout(timer)
  }, [meldung])

  // Die aktive Zeile in den sichtbaren Bereich holen.
  useEffect(() => {
    listRef.current?.children[aktiv]?.scrollIntoView({ block: 'nearest' })
  }, [aktiv])

  useEffect(() => () => { if (schliessTimer.current) clearTimeout(schliessTimer.current) }, [])

  /*
   * Beim Verlassen des Feldes schliesst die Liste verzögert, damit ein Klick
   * auf einen Vorschlag noch ankommt. Der Timer muss aber abgebrochen werden,
   * sobald das Feld den Fokus zurückbekommt: Sonst schliesst ein alter Timer
   * die Liste, obwohl längst wieder getippt wird, und beim nächsten Wort
   * erscheinen keine Vorschläge mehr.
   */
  function oeffnen(): void {
    if (schliessTimer.current) {
      clearTimeout(schliessTimer.current)
      schliessTimer.current = null
    }
    setFokus(true)
  }

  function spaeterSchliessen(): void {
    if (schliessTimer.current) clearTimeout(schliessTimer.current)
    schliessTimer.current = setTimeout(() => {
      schliessTimer.current = null
      setFokus(false)
    }, 150)
  }

  function absenden(stadt: number | undefined): void {
    if (stadt === undefined) {
      setMeldung(t(lang, 'nichtGefunden'))
      return
    }
    if (alreadyGuessed(state, stadt)) {
      setMeldung(t(lang, 'schonGeraten'))
      return
    }
    onGuess(stadt)
    setText('')
    inputRef.current?.focus()
  }

  function beiTaste(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setAktiv((i) => Math.min(i + 1, vorschlaege.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setAktiv((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      absenden(vorschlaege[aktiv] ?? data.search.exact(text) ?? undefined)
    } else if (e.key === 'Escape') {
      setText('')
    }
  }

  return (
    <div className="relative">
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value)
            // Wer tippt, will Vorschläge sehen, auch wenn der Zustand aus
            // irgendeinem Grund auf "nicht fokussiert" stand.
            oeffnen()
          }}
          onKeyDown={beiTaste}
          onFocus={oeffnen}
          onBlur={spaeterSchliessen}
          placeholder={t(lang, 'eingabe')}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={t(lang, 'eingabe')}
          className="w-full border border-linie bg-kabinett px-4 py-3 font-tafel text-[15px] text-knochen placeholder-flechte/60 outline-none transition focus:border-nah disabled:opacity-50"
        />
        <button
          type="button"
          disabled={disabled || vorschlaege.length === 0}
          onClick={() => absenden(vorschlaege[aktiv])}
          className="shrink-0 border border-nah bg-nah/15 px-5 py-3 font-etikett text-[11px] uppercase tracking-etikett text-nah transition hover:bg-nah hover:text-tinte disabled:opacity-30 disabled:hover:bg-nah/15 disabled:hover:text-nah"
        >
          {t(lang, 'raten')}
        </button>
      </div>

      {meldung && <p className="mt-2 text-[13px] text-mittel">{meldung}</p>}

      {gebiet && vorschlaege.length > 0 && (
        <p className="etikett mt-2">
          {t(lang, 'staedteIn', {
            n: vorschlaege.length,
            gebiet: data.tree.nameOf(gebiet.node, lang),
          })}
        </p>
      )}

      {vorschlaege.length > 0 && !disabled && fokus && (
        <ul
          ref={listRef}
          // Verhindert, dass das Eingabefeld beim Klick auf einen Vorschlag
          // überhaupt den Fokus verliert. Damit entfällt das Timer-Spiel.
          onMouseDown={(e) => e.preventDefault()}
          style={{ maxHeight: klappe.maxHoehe }}
          className={
            'absolute z-20 w-full overflow-y-auto border border-linie bg-kabinett shadow-2xl shadow-tinte ' +
            (klappe.nachOben ? 'bottom-full mb-1' : 'mt-1')
          }
        >
          {vorschlaege.map((stadt, i) => {
            const node = data.staedte[stadt].node
            const schonGeraten = alreadyGuessed(state, stadt)
            /*
             * Rechts steht das Land, nicht der ortsübliche Name.
             *
             * Springfield gibt es zwölfmal, Tripoli zweimal auf zwei Kontinenten.
             * Ohne das Land ist die Liste nicht zu unterscheiden — und verraten
             * wird nichts, denn wer eine Stadt eintippt, weiß ohnehin, wo sie liegt.
             */
            const land = data.tree.vorfahrAufEbene(node, 'land')
            return (
              <li key={stadt}>
                <button
                  type="button"
                  onMouseEnter={() => setAktiv(i)}
                  onClick={() => absenden(stadt)}
                  className={
                    'flex w-full items-baseline justify-between gap-3 border-l-2 px-4 py-2 text-left transition ' +
                    (i === aktiv ? 'border-l-nah bg-fach' : 'border-l-transparent') +
                    (schonGeraten ? ' opacity-35' : '')
                  }
                >
                  <span className="truncate font-tafel text-[14px] text-knochen">
                    {data.tree.nameOf(node, lang)}
                  </span>
                  <span className="shrink-0 font-etikett text-[10px] uppercase tracking-etikett text-flechte">
                    {land >= 0 ? data.tree.nameOf(land, lang) : ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
