import { expect, mock, test } from 'claude-code/testing'

import { isNuova } from './versione'

const HOME = { plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: true } } as never

test('confronto dei numeri di versione', async () => {
  expect(isNuova('1.10.0', '1.9.9')).toBe(true)
  expect(isNuova('1.0.0', '1.0.0')).toBe(false)
  expect(isNuova('0.9.0', '1.0.0')).toBe(false)
  expect(isNuova('2.0.0 & calc', '1.0.0')).toBe(false)
  expect(isNuova('', '1.0.0')).toBe(false)
})

test('avviso: compare, installa con due comandi fissi, si spegne senza piu\' chiedere in rete', async ($, on) => {
  mock.clock(on, { now: 100_000_000 })
  const kept = new Map<string, unknown>()
  const asked: string[] = []
  const ran: string[][] = []
  let exitCode = 1
  on('store.get', (_$, e) => ({ value: kept.get((e as { key: string }).key) }) as never)
  on('store.set', (_$, e) => { const { key, value } = e as { key: string; value: unknown }; kept.set(key, value); return { value: undefined } as never })
  on('fs.read', () => ({ value: '{"version":"0.1.0"}' }) as never)
  on('http.fetch', (_$, e) => { asked.push((e as { url: string }).url); return { value: { ok: true, status: 200, headers: {}, text: '{"version":"0.2.0"}' } } as never })
  on('session.info', () => ({ value: { platform: 'windows' } }) as never)
  on('process.run', (_$, e) => { ran.push([...(e as { argv: string[] }).argv]); return { value: { exitCode, stdout: '', stderr: '' } } as never })
  const ui = await $.ui.mount(HOME)
  const text = async () => JSON.stringify(await ui.drawn())
  expect(await text()).not.toContain('uscita la versione')
  // Spento e riacceso: l'accensione controlla subito.
  await ui.press({ key: 'drawings' })
  await ui.press({ key: 'updates-on' })
  expect(asked.length).toBe(0)
  await ui.press({ key: 'updates-on' })
  expect(asked).toEqual(['https://raw.githubusercontent.com/EdoardoDevelop/workbay/main/.claude-plugin/plugin.json'])
  await ui.press({ key: 'back' })
  expect(await text()).toContain('0.2.0')
  await ui.press({ key: 'release-install' })
  expect(await text()).toContain('Non riuscito')
  exitCode = 0
  ran.length = 0
  await ui.press({ key: 'release-install' })
  expect(ran.map(one => one.at(-1))).toEqual(['claude plugin marketplace update workbay', 'claude plugin update workbay@workbay'])
  expect(await text()).toContain('/reload-plugins')
  await ui.unmount()
})
