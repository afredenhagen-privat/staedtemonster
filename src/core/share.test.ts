import { describe, expect, it } from 'vitest'
import { buildShareText, feldFuer, groessenKurz } from './share.ts'
import type { GameState, GuessResult } from './game.ts'

function tipp(steps: number, correct = false): GuessResult {
  return { stadt: steps, node: steps, lca: 0, steps, km: steps * 100, correct, insideTarget: false, isBest: false }
}

function runde(guesses: GuessResult[], status: GameState['status'], maxGuesses = 20): GameState {
  return { target: 0, targetNode: 0, guesses, hints: [], maxGuesses, status, zen: false }
}

describe('feldFuer', () => {
  it('faerbt getroffen gruen und ganz kalt weiss', () => {
    expect(feldFuer(0)).toBe('🟩')
    expect(feldFuer(4)).toBe('⬜')
  })

  it('bleibt bei sehr weiten Tipps beim kaeltesten Feld', () => {
    expect(feldFuer(9)).toBe('⬜')
  })
})

describe('groessenKurz', () => {
  it('kuerzt Tausender und Millionen', () => {
    expect(groessenKurz(150_000, 'de')).toBe('150 Tsd.')
    expect(groessenKurz(1_000_000, 'de')).toBe('1 Mio.')
    expect(groessenKurz(500_000, 'en')).toBe('500k')
    expect(groessenKurz(5_000_000, 'en')).toBe('5M')
  })

  it('nennt den ganzen Pool beim Namen', () => {
    expect(groessenKurz(0, 'de')).toBe('alle Größen')
  })
})

describe('buildShareText', () => {
  it('schreibt Kopfzeile, Ergebnis und Felderblock', () => {
    const text = buildShareText(runde([tipp(3), tipp(1), tipp(0, true)], 'gewonnen'), {
      lang: 'de',
      mindestgroesse: 150_000,
      puzzle: 42,
    })
    expect(text.split('\n')[0]).toBe('Städtemonster #42 · ab 150 Tsd.  3/20')
    expect(text).toContain('🟦🟧🟩')
  })

  it('setzt bei einer verlorenen Runde ein X', () => {
    const text = buildShareText(runde([tipp(3)], 'verloren', 10), {
      lang: 'de',
      mindestgroesse: 0,
    })
    expect(text).toContain('X/10')
  })

  it('schreibt ohne Limit das Unendlichzeichen statt null', () => {
    const text = buildShareText(runde([tipp(0, true)], 'gewonnen', Infinity), {
      lang: 'de',
      mindestgroesse: 0,
    })
    expect(text).toContain('1/∞')
    expect(text).not.toContain('Infinity')
  })

  it('laesst die Raetselnummer weg, wenn es keine gibt', () => {
    const text = buildShareText(runde([tipp(0, true)], 'gewonnen'), {
      lang: 'de',
      mindestgroesse: 1_000_000,
    })
    expect(text.startsWith('Städtemonster · ab 1 Mio.')).toBe(true)
  })

  it('bricht lange Runden alle fuenf Felder um', () => {
    const viele = Array.from({ length: 12 }, () => tipp(2))
    const text = buildShareText(runde(viele, 'verloren'), { lang: 'de', mindestgroesse: 0 })
    const zeilen = text.split('\n').slice(1)
    expect(zeilen).toHaveLength(3)
    expect([...zeilen[0]]).toHaveLength(5)
    expect([...zeilen[2]]).toHaveLength(2)
  })

  it('haengt die Adresse an, wenn eine mitkommt', () => {
    const text = buildShareText(runde([tipp(0, true)], 'gewonnen'), {
      lang: 'de',
      mindestgroesse: 0,
      url: 'https://example.org/',
    })
    expect(text.endsWith('https://example.org/')).toBe(true)
  })
})
