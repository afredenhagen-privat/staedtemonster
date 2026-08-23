import { useEffect, useState } from 'react'
import type { GameData } from '../data/load.ts'
import { bildUrl, loadBilder, loadSteckbriefe, textVersion } from '../data/load.ts'
import type { GameState } from '../core/game.ts'
import type { BildInfo, Blurb, Lang } from '../core/types.ts'
import { t, zahl } from '../i18n/strings.ts'
import { ebeneName } from '../i18n/ebenen.ts'
import { buildShareText, copyToClipboard } from '../core/share.ts'

/**
 * Ergebnisschirm. Zeigt Lösung, Bild, Steckbrief und die vollständige Lage,
 * inklusive der Verwaltungsebenen, die im Spielbaum weggefaltet wurden.
 */

interface Props {
  data: GameData
  state: GameState
  lang: Lang
  mindestgroesse: number
  puzzle?: number
  onNewRound: () => void
}

export function ResultCard({ data, state, lang, mindestgroesse, puzzle, onNewRound }: Props) {
  const [blurb, setBlurb] = useState<Blurb | null>(null)
  const [bild, setBild] = useState<BildInfo | null>(null)
  const [kopiert, setKopiert] = useState(false)
  const [bildKaputt, setBildKaputt] = useState(false)

  const stadt = data.stadtVonKnoten.get(state.targetNode)
  const einwohner = stadt !== undefined ? data.staedte[stadt].einwohner : 0
  const id = data.tree.idOf(state.targetNode)
  const textFassung = textVersion(data, 'steckbriefe.' + lang + '.json')
  const bildFassung = textVersion(data, 'bilder.json')

  useEffect(() => {
    let abgebrochen = false
    setBlurb(null)
    loadSteckbriefe(lang, textFassung).then((alle) => {
      if (!abgebrochen) setBlurb(alle[String(id)] ?? null)
    })
    return () => {
      abgebrochen = true
    }
  }, [id, lang, textFassung])

  useEffect(() => {
    let abgebrochen = false
    setBild(null)
    setBildKaputt(false)
    loadBilder(bildFassung).then((alle) => {
      if (!abgebrochen) setBild(alle[String(id)] ?? null)
    })
    return () => {
      abgebrochen = true
    }
  }, [id, bildFassung])

  const gewonnen = state.status === 'gewonnen'
  const pfad = pfadMitZwischenebenen(data, state.targetNode, lang)
  const ortsname = data.tree.ortIfDistinct(state.targetNode, lang)

  async function teilen(): Promise<void> {
    const text = buildShareText(state, { lang, mindestgroesse, puzzle })
    if (await copyToClipboard(text)) {
      setKopiert(true)
      setTimeout(() => setKopiert(false), 2200)
    }
  }

  return (
    <div
      className={
        'animate-aufblenden overflow-hidden border ' +
        (gewonnen ? 'border-zinnober/60 bg-zinnober/5' : 'border-linie bg-kabinett')
      }
    >
      <div className="px-5 pt-5">
        <p className={'etikett ' + (gewonnen ? 'text-zinnober' : 'text-flechte')}>
          {gewonnen ? t(lang, 'gewonnen') : t(lang, 'verloren')}
          {gewonnen && ' · ' + t(lang, 'inVersuchen', { n: state.guesses.length })}
        </p>
        <h2 className="mt-1.5 font-tafel text-[26px] leading-tight text-knochen">
          {data.tree.nameOf(state.targetNode, lang)}
        </h2>
        <p className="text-[13px] text-flechte">
          {ortsname ? ortsname + ' · ' : ''}
          {t(lang, 'einwohner', { n: zahl(einwohner, lang) })}
        </p>
      </div>

      {bild && !bildKaputt && (
        <figure className="mt-4">
          <img
            src={bildUrl(data, bild.url)}
            alt={data.tree.nameOf(state.targetNode, lang)}
            // Bewusst eager: Es ist das einzige Bild des Schirms und immer sichtbar,
            // sobald der Schirm erscheint. Verzögertes Laden brachte hier nichts
            // außer einer sichtbaren Lücke.
            decoding="async"
            onError={() => setBildKaputt(true)}
            className="h-56 w-full bg-tinte object-cover"
          />
          <figcaption className="px-5 py-2 font-etikett text-[10px] text-flechte/80">
            <a href={bild.seite} target="_blank" rel="noreferrer" className="hover:text-knochen">
              {t(lang, 'bildVon', { autor: bild.autor, lizenz: bild.lizenz })}
            </a>
          </figcaption>
        </figure>
      )}

      {bildKaputt && (
        <div className="mt-4 flex h-24 items-center justify-center bg-tinte/60 text-[13px] text-flechte">
          {t(lang, 'offline')}
        </div>
      )}

      {blurb && (
        <div className="px-5 pt-3">
          <p className="font-tafel text-[14px] leading-relaxed text-knochen/90">{blurb.text}</p>
          <p className="mt-2 font-etikett text-[10px] text-flechte/80">
            <a href={blurb.url} target="_blank" rel="noreferrer" className="hover:text-knochen">
              {t(lang, 'mehrErfahren')}
            </a>
            {' · '}
            {t(lang, blurb.lang && blurb.lang !== lang ? 'steckbriefQuelleFremd' : 'steckbriefQuelle')}
          </p>
        </div>
      )}

      <details className="group px-5 pt-4">
        <summary className="etikett cursor-pointer hover:text-knochen">{t(lang, 'vollerPfad')}</summary>
        <ol className="mt-2 space-y-0.5 text-xs">
          {pfad.map((eintrag, i) => (
            <li
              key={i}
              style={{ paddingLeft: Math.min(i, 14) * 8 }}
              className={eintrag.gefaltet ? 'text-flechte/50' : 'text-knochen/80'}
            >
              {eintrag.ebene && <span className="etikett mr-2">{eintrag.ebene}</span>}
              <span className="font-tafel">{eintrag.name}</span>
            </li>
          ))}
        </ol>
      </details>

      <div className="flex flex-wrap gap-2 p-5">
        <button
          type="button"
          onClick={onNewRound}
          className="border border-nah bg-nah/15 px-4 py-2.5 font-etikett text-[11px] uppercase tracking-etikett text-nah transition hover:bg-nah hover:text-tinte"
        >
          {t(lang, 'neueRunde')}
        </button>
        <button
          type="button"
          onClick={teilen}
          className="border border-linie px-4 py-2.5 font-etikett text-[11px] uppercase tracking-etikett text-flechte transition hover:border-flechte hover:text-knochen"
        >
          {kopiert ? t(lang, 'kopiert') : t(lang, 'teilen')}
        </button>
      </div>
    </div>
  )
}

interface PfadEintrag {
  name: string
  ebene: string
  /** Zwischenebene, die im Spielbaum weggefaltet wurde. */
  gefaltet: boolean
}

/**
 * Die Lage von oben nach unten, angereichert um die Verwaltungsebenen, die beim
 * Zusammenfalten aus dem Spielbaum geflogen sind. Für das Spiel waren sie
 * belanglos — ein Regierungsbezirk mit einer einzigen Stadt beantwortet keine
 * Frage —, zum Nachlesen sind sie das Interessanteste.
 */
function pfadMitZwischenebenen(data: GameData, blatt: number, lang: Lang): PfadEintrag[] {
  const knoten = data.tree.pathToRoot(blatt).reverse()
  const out: PfadEintrag[] = []

  for (const i of knoten) {
    for (const name of [...(data.hidden[String(i)] ?? [])].reverse()) {
      out.push({ name, ebene: '', gefaltet: true })
    }
    out.push({
      name: data.tree.nameOf(i, lang),
      ebene: ebeneName(data.tree.ebeneOf(i), lang),
      gefaltet: false,
    })
  }
  return out
}
