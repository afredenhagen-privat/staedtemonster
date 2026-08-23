import { describe, expect, it } from 'vitest'
import { entfernungKm, kmText } from './geo.ts'

/** Ein paar Staedte mit ihren Koordinaten, wie GeoNames sie fuehrt. */
const KOELN = [50.933, 6.95] as const
const DUESSELDORF = [51.222, 6.776] as const
const BERLIN = [52.524, 13.411] as const
const TOKIO = [35.69, 139.692] as const
const SYDNEY = [-33.868, 151.209] as const

const km = (a: readonly [number, number], b: readonly [number, number]): number =>
  entfernungKm(a[0], a[1], b[0], b[1])

describe('entfernungKm', () => {
  it('ist null zwischen einem Punkt und sich selbst', () => {
    expect(km(KOELN, KOELN)).toBe(0)
  })

  it('rechnet kurze Strecken richtig', () => {
    // Koeln nach Duesseldorf sind rund 34 Kilometer Luftlinie.
    expect(km(KOELN, DUESSELDORF)).toBeGreaterThan(30)
    expect(km(KOELN, DUESSELDORF)).toBeLessThan(38)
  })

  it('rechnet mittlere Strecken richtig', () => {
    // Koeln nach Berlin sind rund 477 Kilometer.
    expect(km(KOELN, BERLIN)).toBeGreaterThan(465)
    expect(km(KOELN, BERLIN)).toBeLessThan(490)
  })

  it('rechnet ueber den halben Erdball richtig', () => {
    // Berlin nach Tokio sind rund 8.900 Kilometer.
    expect(km(BERLIN, TOKIO)).toBeGreaterThan(8800)
    expect(km(BERLIN, TOKIO)).toBeLessThan(9000)
    // Koeln nach Sydney sind rund 16.300 Kilometer, fast die halbe Erde.
    expect(km(KOELN, SYDNEY)).toBeGreaterThan(16_000)
    expect(km(KOELN, SYDNEY)).toBeLessThan(16_600)
  })

  it('ist unabhaengig von der Reihenfolge', () => {
    expect(km(KOELN, TOKIO)).toBeCloseTo(km(TOKIO, KOELN), 6)
  })

  it('kommt ueber den Datumswechsel hinweg auf den kurzen Weg', () => {
    // Zwei Punkte beiderseits des 180. Laengengrads sind nah beieinander und
    // nicht einmal um die Erde herum.
    expect(entfernungKm(0, 179.5, 0, -179.5)).toBeLessThan(120)
  })
})

describe('kmText', () => {
  it('rundet ab zehn Kilometern auf ganze Zahlen', () => {
    expect(kmText(511.7, 'de')).toBe('512 km')
    expect(kmText(8918.2, 'de')).toBe('8.918 km')
    expect(kmText(8918.2, 'en')).toBe('8,918 km')
  })

  it('haelt unter zehn Kilometern eine Nachkommastelle', () => {
    expect(kmText(4.27, 'de')).toBe('4,3 km')
    expect(kmText(0, 'de')).toBe('0 km')
  })
})
