import { expect, mock, test } from 'claude-code/testing'

import { leggi, righe } from './limiti/dati'

const NOW = new Date(2026, 11, 30, 10, 0).getTime()
const iso = (...at: [number, number, number, number, number]) => new Date(...at).toISOString()

test('righe: azzeramento oggi, altro giorno, lontano, scaduto, mai iniziato', async () => {
  const of = (percentUsed: number, resetsAt?: string) => righe(leggi([{ kind: 'five_hour', percentUsed, ...(resetsAt && { resetsAt }) }], NOW), NOW)[0]!
  expect(of(12.4, iso(2026, 11, 30, 13, 5))).toEqual({ kind: 'five_hour', name: 'Limite di 5 ore', percent: 12, note: 'Si azzera alle 13:05' })
  expect(of(46, iso(2026, 11, 31, 13, 0)).note).toBe('Si azzera gio 13:00')
  expect(of(46, iso(2027, 0, 6, 9, 0)).note).toBe('Si azzera mer 6/1 09:00')
  expect(of(80, iso(2026, 11, 30, 9, 0))).toEqual({ kind: 'five_hour', name: 'Limite di 5 ore', percent: 0, note: 'Inizia con il primo messaggio' })
  expect(of(0).note).toBe('Inizia con il primo messaggio')
})

test('pagina iniziale: i limiti dopo una risposta, e spariscono con l\'interruttore', async ($, on) => {
  mock.clock(on, { now: NOW })
  const kept = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: kept.get((e as { key: string }).key) }) as never)
  on('store.set', (_$, e) => { const { key, value } = e as { key: string; value: unknown }; kept.set(key, value); return { value: undefined } as never })
  on('ui.panes', () => ({ value: [] }) as never)
  on('session.measure', (_$, e) => ({ changed: e.changed }) as never)
  const ui = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: true } } as never)
  const text = async () => JSON.stringify(await ui.drawn())
  expect(await text()).toContain('dopo la prossima risposta')
  await $.session.measure({ context: { window: 1 }, rateLimits: [{ kind: 'seven_day', percentUsed: 91, resetsAt: iso(2026, 11, 31, 13, 0) }], changed: ['rateLimits'] } as never)
  const shown = await text()
  expect(shown).toContain('Si azzera gio 13:00')
  expect(shown.indexOf('Contesto')).toBeLessThan(shown.indexOf('Limiti del piano'))
  expect(shown.indexOf('Limiti del piano')).toBeLessThan(shown.indexOf('Questo PC'))
  expect(kept.has('limits')).toBe(true)
  await ui.press({ key: 'drawings' })
  await ui.press({ key: 'limits-on' })
  await ui.press({ key: 'back' })
  expect(await text()).not.toContain('Limiti del piano')
  expect(kept.get('limitsOn')).toBe(false)
  await ui.unmount()
})
