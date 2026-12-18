import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  loadGameData,
  loadGebiete,
  loadWeltkarte,
  textVersion,
  type GameData,
  type Weltkarte as WeltkarteDaten,
} from './data/load.ts'
import type { Ansicht, Thema } from './data/storage.ts'
import {
  ladeEinstellungen,
  speichereEinstellungen,
  speichereTagesErgebnis,
  ladeTagesErgebnis,
  buchePartie,
} from './data/storage.ts'
import {
  applyGuess,
  canTakeHint,
  createGame,
  takeHint,
  GUESS_OPTIONS,
  type GameState,
} from './core/game.ts'
import { dayKey, dailyIndex, puzzleNumber } from './core/daily.ts'
import { entfernungKm, kmText } from './core/geo.ts'
import { groessenKurz } from './core/share.ts'
import type { BlurbData, Lang } from './core/types.ts'
import { t, zahl } from './i18n/strings.ts'
import { GuessInput } from './ui/GuessInput.tsx'
import { GuessList } from './ui/GuessList.tsx'
import { Herkunft } from './ui/Herkunft.tsx'
import { Weltkarte } from './ui/Weltkarte.tsx'
import { TreeView } from './ui/TreeView.tsx'
import { HubLink } from './ui/HubLink.tsx'
import { ResultCard } from './ui/ResultCard.tsx'
import { Vollbild } from './ui/Vollbild.tsx'

type Modus = 'tag' | 'endlos' | 'zen'

/**
 * Waehlbare Mindestgroessen. Null heisst: der ganze Pool.
 *
 * Dieselben Zahlen stehen in tools/config.ts, und Schritt 5 prueft, dass jede
 * davon noch genug Staedte uebrig laesst.
 */
const MINDESTGROESSEN = [0, 150_000, 500_000, 1_000_000, 5_000_000] as const

/** Die drei Ansichten des grossen Feldes: Weltkarte, Gebietsbaum, voller Baum. */
const ANSICHTEN = ['karte', 'gebiet', 'voll'] as const

const ansichtName =
  (lang: Lang) =>
  (a: Ansicht): string =>
    t(lang, a === 'karte' ? 'ansichtKarte' : a === 'gebiet' ? 'baumGebiet' : 'baumVoll')

/** Feste leere Auswahl. Als Konstante, damit sie keinen Effekt neu auslöst. */
const LEER: number[] = []

/**
 * Wie viele Städte sind mindestens so groß?
 *
 * Die Liste ist nach Einwohnerzahl absteigend sortiert, deshalb ist die Antwort
 * eine Grenze und kein Durchlauf: Alles davor ist groß genug, alles danach nicht.
 */
function anzahlAb(d: GameData, min: number): number {
  let lo = 0
  let hi = d.staedte.length
  while (lo < hi) {
    const mitte = (lo + hi) >> 1
    if (d.staedte[mitte].einwohner >= min) lo = mitte + 1
    else hi = mitte
  }
  return lo
}

/**
 * Die Städte, aus denen das Ziel kommen darf.
 *
 * Erst die Größe, dann die Herkunft. Sind Länder gewählt, entscheiden sie allein;
 * sonst entscheiden die Kontinente. Das ist keine Sonderregel, sondern die
 * Reihenfolge, in der die Oberfläche fragt: Die Länderliste zeigt ohnehin nur
 * Länder der gewählten Kontinente.
 *
 * Bliebe nach dem Filtern nichts übrig, gilt wieder die ganze Größenklasse:
 * lieber eine Stadt aus einem anderen Land als eine Runde, die gar nicht erst
 * anfängt. Die Oberfläche verhindert diesen Fall ohnehin, indem sie leere
 * Gebiete nicht anbietet.
 */
function waehlbareStaedte(d: GameData, min: number, kontinente: number[], laender: number[]): number[] {
  const grenze = anzahlAb(d, min)
  const alle: number[] = []
  for (let i = 0; i < grenze; i++) alle.push(i)

  const knoten = (ids: number[]): Set<number> =>
    new Set(ids.map((id) => d.tree.indexOfId(id)).filter((i): i is number => i !== undefined))

  if (laender.length > 0) {
    const erlaubt = knoten(laender)
    const treffer = alle.filter((i) => erlaubt.has(d.landVonStadt[i]))
    return treffer.length > 0 ? treffer : alle
  }
  if (kontinente.length > 0) {
    const erlaubt = knoten(kontinente)
    const treffer = alle.filter((i) => erlaubt.has(d.kontinentVonStadt[i]))
    return treffer.length > 0 ? treffer : alle
  }
  return alle
}

/** Wie viele Städte dieser Größenklasse liegen je Land beziehungsweise Kontinent? */
function zaehleJeGebiet(d: GameData, min: number): { land: Map<number, number>; kontinent: Map<number, number> } {
  const land = new Map<number, number>()
  const kontinent = new Map<number, number>()
  const grenze = anzahlAb(d, min)
  for (let i = 0; i < grenze; i++) {
    const l = d.landVonStadt[i]
    const k = d.kontinentVonStadt[i]
    if (l >= 0) land.set(l, (land.get(l) ?? 0) + 1)
    if (k >= 0) kontinent.set(k, (kontinent.get(k) ?? 0) + 1)
  }
  return { land, kontinent }
}

export function App() {
  const [data, setData] = useState<GameData | null>(null)
  const [fehler, setFehler] = useState(false)

  const anfang = useMemo(ladeEinstellungen, [])
  const [lang, setLang] = useState<Lang>(anfang.lang)
  const [mindestgroesse, setMindestgroesse] = useState<number>(anfang.mindestgroesse)
  const [ansicht, setAnsicht] = useState<Ansicht>(anfang.ansicht)
  const [thema, setThema] = useState<Thema>(anfang.thema)
  const [maxGuesses, setMaxGuesses] = useState<number>(anfang.maxGuesses)
  const [kontinente, setKontinente] = useState<number[]>(anfang.kontinente)
  const [laender, setLaender] = useState<number[]>(anfang.laender)
  const [modus, setModus] = useState<Modus>('tag')
  const [state, setState] = useState<GameState | null>(null)
  const [baumOffen, setBaumOffen] = useState(false)
  const [vollbild, setVollbild] = useState(false)
  const [gebiete, setGebiete] = useState<BlurbData>({})
  const [weltkarte, setWeltkarte] = useState<WeltkarteDaten | null>(null)

  useEffect(() => {
    loadGameData().then(setData, () => setFehler(true))
  }, [])

  useEffect(() => {
    speichereEinstellungen({ lang, mindestgroesse, ansicht, thema, maxGuesses, kontinente, laender })
  }, [lang, mindestgroesse, ansicht, thema, maxGuesses, kontinente, laender])

  /*
   * Die Farbwahl hängt am Wurzelelement, damit sie ohne Ausnahme für alles
   * gilt, auch für das Vollbild. Ohne gesetztes data-theme entscheidet die
   * Systemeinstellung, das regelt index.css.
   */
  useEffect(() => {
    const wurzel = document.documentElement
    if (thema === 'system') wurzel.removeAttribute('data-theme')
    else wurzel.setAttribute('data-theme', thema)

    // Die Adressleiste auf dem Handy soll mitziehen.
    const marke = document.querySelector('meta[name="theme-color"]')
    if (marke) {
      const grund = getComputedStyle(document.body).backgroundColor
      marke.setAttribute('content', grund)
    }
  }, [thema])

  // Erklärungen zu den Gebieten kommen nach, sobald die Spieldaten stehen: Erst
  // mit ihnen ist der Inhaltsstempel bekannt, der die richtige Fassung holt.
  useEffect(() => {
    if (!data) return
    let abgebrochen = false
    loadGebiete(lang, textVersion(data, 'gebiete.' + lang + '.json')).then((g) => {
      if (!abgebrochen) setGebiete(g)
    })
    return () => {
      abgebrochen = true
    }
  }, [data, lang])

  /*
   * Die Umrisse kommen erst, wenn jemand die Karte tatsächlich aufschlägt.
   * Fünfzig Kilobyte für eine Ansicht, die vielleicht nie benutzt wird, wären
   * bei jedem Start bezahlt.
   */
  useEffect(() => {
    if (ansicht !== 'karte' || weltkarte) return
    let abgebrochen = false
    loadWeltkarte().then((k) => {
      if (!abgebrochen) setWeltkarte(k)
    })
    return () => {
      abgebrochen = true
    }
  }, [ansicht, weltkarte])

  /**
   * Wählt eine Zielstadt und startet eine Runde.
   *
   * Das Tagesrätsel bekommt immer eine leere Herkunftsauswahl: Es soll für alle
   * dasselbe sein, und das wäre es mit einem persönlichen Filter nicht. Die
   * Mindestgröße bleibt dagegen wirksam — sie ist der Salz-Wert der Tagesreihe,
   * jede Größenklasse hat also ihr eigenes Tagesrätsel.
   */
  const starte = useCallback(
    (d: GameData, m: Modus, min: number, versuche: number, kont: number[], land: number[]) => {
      const auswahl = waehlbareStaedte(d, min, kont, land)
      if (auswahl.length === 0) {
        setState(null)
        return
      }

      const index =
        m === 'tag'
          ? auswahl[dailyIndex(dayKey(), auswahl.length, 'groesse' + min)]
          : auswahl[Math.floor(Math.random() * auswahl.length)]

      setState(createGame(index, d.staedte[index].node, { zen: m === 'zen', maxGuesses: versuche }))
    },
    [],
  )

  // Eine andere Versuchszahl mitten in der Runde wäre mehrdeutig: Wer schon
  // fünfundzwanzig Mal geraten hat und auf zehn stellt, hätte rückwirkend
  // verloren. Es beginnt deshalb eine neue Runde, wie bei der Größe auch.
  const zielKontinente = modus === 'tag' ? LEER : kontinente
  const zielLaender = modus === 'tag' ? LEER : laender
  useEffect(() => {
    if (data) starte(data, modus, mindestgroesse, maxGuesses, zielKontinente, zielLaender)
  }, [data, modus, mindestgroesse, maxGuesses, zielKontinente, zielLaender, starte])

  // Tagesergebnis festhalten, damit es nach dem Neuladen erhalten bleibt.
  useEffect(() => {
    if (!state || modus !== 'tag' || state.status === 'laeuft') return
    speichereTagesErgebnis({
      tag: dayKey(),
      mindestgroesse,
      gewonnen: state.status === 'gewonnen',
      versuche: state.guesses.length,
      verlauf: state.guesses.map((g) => g.steps),
    })
    buchePartie(state.status === 'gewonnen', state.guesses.length)
  }, [state?.status, modus, mindestgroesse])

  const zahlen = useMemo(() => (data ? zaehleJeGebiet(data, mindestgroesse) : null), [data, mindestgroesse])

  if (fehler) {
    return (
      <Zentriert>
        <p className="font-tafel text-knochen">{t(lang, 'ladefehler')}</p>
        <button
          type="button"
          onClick={() => location.reload()}
          className="mt-5 border border-nah bg-nah/15 px-4 py-2 font-etikett text-[11px] uppercase tracking-etikett text-nah transition hover:bg-nah hover:text-tinte"
        >
          {t(lang, 'erneutVersuchen')}
        </button>
      </Zentriert>
    )
  }

  if (!data || !state || !zahlen) {
    return (
      <Zentriert>
        <p className="animate-pulse font-tafel italic text-flechte">{t(lang, 'laedt')}</p>
      </Zentriert>
    )
  }

  const schonGespielt = modus === 'tag' ? ladeTagesErgebnis(dayKey(), mindestgroesse) : null
  const fertig = state.status !== 'laeuft'
  const hinweisMoeglich = canTakeHint(state, data.tree)
  // Ohne Limit gibt es nichts abzuzählen, egal ob das am Zen-Modus liegt oder
  // an der eingestellten Versuchszahl.
  const ohneLimit = !Number.isFinite(state.maxGuesses)
  const uebrig = ohneLimit ? null : state.maxGuesses - state.guesses.length
  const letzterTipp = state.guesses.at(-1)

  /*
   * Die Luftlinie wird hier gerechnet und nicht in der Spiellogik: Dort steht
   * ein Baum aus Indizes, und Koordinaten waeren eine zweite Datenquelle, die
   * nur durchgereicht wuerde.
   */
  const ziel = data.staedte[state.target]
  const eingabe = (
    <GuessInput
      data={data}
      state={state}
      lang={lang}
      onGuess={(stadt) => {
        const getippt = data.staedte[stadt]
        const km = entfernungKm(getippt.lat, getippt.lon, ziel.lat, ziel.lon)
        setState(applyGuess(state, data.tree, stadt, getippt.node, km))
      }}
    />
  )

  const ergebnis = (
    <ResultCard
      data={data}
      state={state}
      lang={lang}
      mindestgroesse={mindestgroesse}
      puzzle={modus === 'tag' ? puzzleNumber(dayKey()) : undefined}
      onNewRound={() =>
        starte(data, modus === 'tag' ? 'endlos' : modus, mindestgroesse, maxGuesses, kontinente, laender)
      }
    />
  )

  const tafelInhalt =
    ansicht === 'karte' ? (
      <Weltkarte data={data} state={state} lang={lang} karte={weltkarte} />
    ) : (
      <TreeView
        tree={data.tree}
        state={state}
        lang={lang}
        modus={ansicht}
        stadtVonKnoten={data.stadtVonKnoten}
        gebiete={gebiete}
        steckbriefVersion={textVersion(data, 'steckbriefe.' + lang + '.json')}
      />
    )

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1500px] flex-col gap-5 p-4 lg:flex-row lg:items-start lg:gap-8 lg:p-8">
      <div className="flex w-full flex-col gap-5 lg:max-w-sm">
        <header className="border-b border-linie pb-4">
          <HubLink className="etikett mb-2 inline-block py-1 transition hover:text-knochen" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-tafel text-[28px] leading-none tracking-tight text-knochen">
                {t(lang, 'titel')}
              </h1>
              <p className="mt-1.5 max-w-[26ch] font-tafel text-[13px] italic leading-snug text-flechte">
                {t(lang, 'untertitel')}
              </p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={() => setThema(naechstesThema(thema))}
                title={t(lang, 'themaWechseln')}
                className="etikett border border-linie px-2 py-1 transition hover:border-flechte hover:text-knochen"
              >
                {t(lang, thema === 'hell' ? 'themaHell' : thema === 'dunkel' ? 'themaDunkel' : 'themaSystem')}
              </button>
              <button
                type="button"
                onClick={() => setLang(lang === 'de' ? 'en' : 'de')}
                className="etikett border border-linie px-2 py-1 transition hover:border-flechte hover:text-knochen"
              >
                {t(lang, 'sprache')}
              </button>
            </div>
          </div>
        </header>

        <div>
          <Segmente
            werte={['tag', 'endlos', 'zen'] as const}
            aktiv={modus}
            beschriften={(m) => t(lang, m === 'tag' ? 'modusTag' : m === 'endlos' ? 'modusEndlos' : 'modusZen')}
            waehlen={setModus}
          />
          <p className="mt-2 text-[12px] leading-snug text-flechte">
            {t(
              lang,
              modus === 'tag'
                ? 'modusTagBeschreibung'
                : modus === 'endlos'
                  ? 'modusEndlosBeschreibung'
                  : 'modusZenBeschreibung',
            )}
          </p>
        </div>

        <div>
          <div className="flex items-center gap-3">
            <span className="etikett">{t(lang, 'groesse')}</span>
            <Segmente
              werte={MINDESTGROESSEN}
              aktiv={mindestgroesse}
              beschriften={(n) => (n === 0 ? t(lang, 'groesseAlle') : groessenKurz(n, lang))}
              waehlen={setMindestgroesse}
              schmal
            />
          </div>
          <p className="mt-2 text-[12px] leading-snug text-flechte">{t(lang, 'groesseHinweis')}</p>
        </div>

        {/*
          Die Herkunftsauswahl fehlt im Tagesrätsel mit Absicht: Dort soll für alle
          dieselbe Stadt gesucht sein, und ein persönlicher Filter wäre genau das
          nicht. Die Zeile darunter sagt das, statt die Auswahl kommentarlos
          verschwinden zu lassen.
        */}
        {modus === 'tag' ? (
          <p className="text-[12px] leading-snug text-flechte">{t(lang, 'filterTag')}</p>
        ) : (
          <Herkunft
            data={data}
            lang={lang}
            anzahlJeKontinent={zahlen.kontinent}
            anzahlJeLand={zahlen.land}
            kontinente={kontinente}
            laender={laender}
            setzeKontinente={setKontinente}
            setzeLaender={setLaender}
          />
        )}

        {/*
          Im Zen-Modus gibt es grundsätzlich kein Limit. Die Auswahl dort
          anzubieten hieße, eine Einstellung zu zeigen, die nichts bewirkt.
        */}
        {modus !== 'zen' && (
          <div>
            <div className="flex items-center gap-3">
              <span className="etikett">{t(lang, 'versucheFeld')}</span>
              <Segmente
                werte={GUESS_OPTIONS}
                aktiv={maxGuesses}
                beschriften={(n) => (Number.isFinite(n) ? String(n) : t(lang, 'ohneLimit'))}
                waehlen={setMaxGuesses}
                schmal
              />
            </div>
            <p className="mt-2 text-[12px] leading-snug text-flechte">{t(lang, 'versucheHinweis')}</p>
          </div>
        )}

        {schonGespielt && !fertig && (
          <p className="border-l-2 border-l-linie bg-kabinett/60 px-4 py-2.5 text-[13px] text-flechte">
            {t(lang, 'schonGespielt')}
          </p>
        )}

        {!fertig && (
          <div className="space-y-3">
            {eingabe}

            <div className="flex items-center justify-between">
              <span className="etikett">
                {ohneLimit
                  ? t(lang, 'versucheZen', { n: state.guesses.length + 1 })
                  : t(lang, 'versuche', { n: state.guesses.length + 1, max: state.maxGuesses })}
              </span>
              <div className="flex items-center gap-3">
                {uebrig !== null && <Vorrat uebrig={uebrig} gesamt={state.maxGuesses} />}
                <button
                  type="button"
                  disabled={!hinweisMoeglich}
                  onClick={() => setState(takeHint(state, data.tree))}
                  className="etikett border border-linie px-2 py-1 transition enabled:hover:border-mittel enabled:hover:text-mittel disabled:opacity-30"
                >
                  {t(lang, 'hinweisNehmen')}
                </button>
              </div>
            </div>
          </div>
        )}

        {fertig && ergebnis}

        <div className="flex gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => setBaumOffen((v) => !v)}
            className="etikett flex-1 border border-linie px-4 py-2.5 text-left transition hover:border-flechte hover:text-knochen"
          >
            {t(lang, 'baum')} {baumOffen ? '−' : '+'}
          </button>
          <button
            type="button"
            onClick={() => setVollbild(true)}
            className="etikett border border-linie px-4 py-2.5 transition hover:border-flechte hover:text-knochen"
          >
            {t(lang, 'vollbild')}
          </button>
        </div>

        {baumOffen && !vollbild && (
          <div className="h-[62vh] lg:hidden">
            <Plattenrahmen lang={lang} ansicht={ansicht} setzeAnsicht={setAnsicht}>
              {tafelInhalt}
            </Plattenrahmen>
          </div>
        )}

        <GuessList data={data} state={state} lang={lang} />

        <footer className="mt-auto border-t border-linie pt-4 font-etikett text-[10px] leading-relaxed text-flechte/60">
          <p>
            {t(lang, 'datenstand', {
              datum: data.meta.builtAt,
              staedte: zahl(data.meta.counts.staedte, lang),
              laender: data.meta.counts.laender,
            })}
          </p>
          <p className="mt-1">
            {t(lang, 'groessePool', {
              dach: zahl(data.meta.grenzen.dach, lang),
              europa: zahl(data.meta.grenzen.europa, lang),
              welt: zahl(data.meta.grenzen.welt, lang),
            })}
          </p>
          <p className="mt-1">{t(lang, 'quellen')}</p>
        </footer>
      </div>

      {/*
        Feste Höhe, nicht min-height: Die Karte soll ein Fenster sein, in das
        hineingezoomt wird. Wächst der Bereich stattdessen mit dem Inhalt, wird
        das Einpassen wirkungslos und die Seite scrollt an den Ästen entlang.
      */}
      {!vollbild && (
        <div className="hidden flex-1 lg:sticky lg:top-8 lg:block lg:h-[calc(100dvh-4rem)]">
          <Plattenrahmen
            lang={lang}
            ansicht={ansicht}
            setzeAnsicht={setAnsicht}
            beiVollbild={() => setVollbild(true)}
          >
            {tafelInhalt}
          </Plattenrahmen>
        </div>
      )}

      {vollbild && (
        <Vollbild
          lang={lang}
          beiSchliessen={() => setVollbild(false)}
          steuerung={
            <Segmente
              werte={ANSICHTEN}
              aktiv={ansicht}
              beschriften={ansichtName(lang)}
              waehlen={setAnsicht}
              schmal
              titel={t(lang, 'baumModusHilfe')}
            />
          }
          tafelGerahmt={!fertig}
          tafel={
            fertig ? (
              /*
               * Nach dem Spielende dieselbe Ergebniskarte wie in der Seitenspalte,
               * mit Bild, Steckbrief und voller Lage. Vorher stand hier nur eine
               * Zeile, und wer im Vollbild spielte, bekam die Stadt, die er gerade
               * gesucht hatte, nie zu sehen.
               */
              ergebnis
            ) : (
              <div className="space-y-2">
                {eingabe}
                <div className="flex items-center justify-between gap-3">
                  <span className="etikett">
                    {ohneLimit
                      ? t(lang, 'versucheZen', { n: state.guesses.length + 1 })
                      : t(lang, 'versuche', { n: state.guesses.length + 1, max: state.maxGuesses })}
                  </span>
                  {letzterTipp && (
                    <span className="truncate text-[12px] text-flechte">
                      {letzterTipp.correct
                        ? t(lang, 'gefunden')
                        : data.tree.nameOf(letzterTipp.lca, lang) +
                          ' · ' +
                          (letzterTipp.steps === 1
                            ? t(lang, 'nochEinSchritt')
                            : t(lang, 'nochSchritte', { n: letzterTipp.steps })) +
                          ' · ' +
                          t(lang, 'luftlinie', { km: kmText(letzterTipp.km, lang) })}
                    </span>
                  )}
                </div>
              </div>
            )
          }
        >
          {tafelInhalt}
        </Vollbild>
      )}
    </div>
  )
}

/**
 * Rahmen um die Karte, mit der Umschaltung zwischen den beiden Ansichten.
 * Die Leiste oben ist bewusst schmal: Die Karte ist der Hauptdarsteller.
 */
function Plattenrahmen({
  lang,
  ansicht,
  setzeAnsicht,
  beiVollbild,
  children,
}: {
  lang: Lang
  ansicht: Ansicht
  setzeAnsicht: (a: Ansicht) => void
  beiVollbild?: () => void
  children: React.ReactNode
}) {
  return (
    <div className="flex h-full flex-col border border-linie bg-kabinett/40">
      <div className="flex items-center justify-between gap-3 border-b border-linie px-3 py-2">
        <span className="etikett">{t(lang, 'baum')}</span>
        <div className="flex items-center gap-2">
          <Segmente
            werte={ANSICHTEN}
            aktiv={ansicht}
            beschriften={ansichtName(lang)}
            waehlen={setzeAnsicht}
            schmal
            titel={t(lang, 'baumModusHilfe')}
          />
          {beiVollbild && (
            <button
              type="button"
              onClick={beiVollbild}
              className="etikett border border-linie px-2.5 py-1 transition hover:border-flechte hover:text-knochen"
            >
              {t(lang, 'vollbild')}
            </button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )
}

/** Schmale Segmentleiste im Etikettensatz. Hairlines statt Kacheln. */
function Segmente<T extends string | number>({
  werte,
  aktiv,
  beschriften,
  waehlen,
  schmal,
  titel,
}: {
  werte: readonly T[]
  aktiv: T
  beschriften: (wert: T) => string
  waehlen: (wert: T) => void
  schmal?: boolean
  titel?: string
}) {
  return (
    <div className="flex border border-linie" title={titel}>
      {werte.map((w, i) => (
        <button
          key={String(w)}
          type="button"
          onClick={() => waehlen(w)}
          aria-pressed={w === aktiv}
          className={
            'font-etikett uppercase tracking-etikett transition ' +
            (schmal ? 'px-2 py-1 text-[10px]' : 'flex-1 px-3 py-2 text-[11px]') +
            (i > 0 ? ' border-l border-l-linie' : '') +
            (w === aktiv ? ' bg-nah/15 text-nah' : ' text-flechte hover:bg-fach hover:text-knochen')
          }
        >
          {beschriften(w)}
        </button>
      ))}
    </div>
  )
}

/**
 * Verbleibende Versuche als Strichliste statt als Zahl.
 *
 * Mehr als zwanzig Striche werden zur Zaunlatte, deshalb steht bei größeren
 * Vorräten ein Strich für mehrere Versuche. Aufgerundet wird bewusst: Solange
 * noch ein Versuch übrig ist, soll auch noch ein Strich stehen.
 */
function Vorrat({ uebrig, gesamt }: { uebrig: number; gesamt: number }) {
  const striche = Math.min(gesamt, 20)
  const voll = Math.ceil((Math.max(0, uebrig) / gesamt) * striche)
  return (
    <span className="flex items-end gap-[2px]" aria-label={String(uebrig)}>
      {Array.from({ length: striche }, (_, i) => (
        <span key={i} className={'block w-[2px] ' + (i < voll ? 'h-3 bg-flechte' : 'h-1.5 bg-linie')} />
      ))}
    </span>
  )
}

/** System, hell, dunkel und wieder von vorn. */
function naechstesThema(jetzt: Thema): Thema {
  return jetzt === 'system' ? 'hell' : jetzt === 'hell' ? 'dunkel' : 'system'
}

function Zentriert({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">{children}</div>
}
