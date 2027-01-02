import { expect, mock, test } from 'claude-code/testing'

import { clawd } from './sottoagenti/figura'
import { fraseOf, nuovo, parte, unisci } from './sottoagenti/conto'

const T = new Date(2026, 11, 30, 10, 0).getTime()
const info = (more: object = {}) => ({ id: 'a1', description: 'Contare i file', type: 'Explore', status: 'running', kind: 'local_agent', taskStatus: 'running', label: '', startTime: T, cwd: '/', tokenCount: 0, tokenSamples: [], hasRow: true, ...more })
const spawn = { tool_use_id: 't', prompt: 'conta', description: 'Contare i file', subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'x', background: true, fork: false }
const fine = (more: object = {}) => ({ agentId: 'a1', turnId: 'x', reason: 'answer', answer: 'Sono **dodici**.', durationMs: 65_000, isAborted: false, ...more })

async function banco($: any, on: any, list: () => object[]) {
  mock.clock(on, { now: T })
  const kept = new Map<string, unknown>()
  on('store.get', (_: unknown, e: { key: string }) => ({ value: kept.get(e.key) }))
  on('store.set', (_: unknown, e: { key: string; value: unknown }) => { kept.set(e.key, e.value); return { value: undefined } })
  on('ui.panes', () => ({ value: [] }))
  on('agent.list', () => ({ value: list() }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }))
  on('tool.call', (_: unknown, e: { command?: string }) => (e.command === 'rotto' ? { result: 'no', isError: true } : { result: {} }))
  on('turn.complete', (_: unknown, e: { answer: string }) => ({ text: e.answer }))
  const ui = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: true } })
  return { ui, kept, text: async () => JSON.stringify(await ui.drawn()) }
}

test('pagina iniziale: compare con un sottoagente, lo segue e mostra la risposta', async ($: any, on: any) => {
  let list: object[] = []
  const { ui, text } = await banco($, on, () => list)
  expect(await text()).not.toContain('Sottoagenti')
  await $.agent.spawn(spawn)
  expect(await text()).toContain('1 al lavoro')
  await $.tool.call({ tool: 'Read', file_path: 'C:/lavoro/README.md', agentId: 'a1' })
  expect(await text()).toContain('Legge: README.md')
  await $.tool.call({ tool: 'Bash', command: 'rotto', agentId: 'a1' })
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  const live = await text()
  expect(live).toContain('2 passaggi')
  expect(live).toContain('1 non riuscito')
  expect(live.indexOf('Sottoagenti')).toBeLessThan(live.indexOf('Contesto'))
  list = [info({ status: 'completed' })]
  await $.turn.complete(fine())
  const end = await text()
  expect(end).toContain('1 min 5 s')
  expect(end).not.toContain('al lavoro')
  await ui.press({ key: 'risposta-a1' })
  expect(await text()).toContain('dodici')
  // L'app lo elenca ancora: dopo «Svuota» non torna.
  await ui.press({ key: 'agenti-svuota' })
  await $.turn.complete(fine({ agentId: 'altro' }))
  expect(await text()).not.toContain('Sottoagenti')
  await ui.unmount()
})

test('errore, sparito dall’elenco, oltre tre conclusi', async ($: any, on: any) => {
  let list: object[] = []
  const { ui, text } = await banco($, on, () => list)
  list = ['a1', 'a2', 'a3', 'a4', 'a5'].map(id => info({ id, description: `Compito ${id}` }))
  await $.turn.complete(fine({ agentId: 'nessuno' }))
  expect(await text()).toContain('5 al lavoro')
  list = []
  await $.turn.complete(fine({ reason: 'error', answer: '' }))
  const end = await text()
  expect(end).toContain('fermato')
  expect(end).not.toContain('al lavoro')
  expect(end).not.toContain('Compito a1')
  await ui.press({ key: 'agenti-tutti' })
  expect(await text()).toContain('Compito a1')
  expect(await text()).toContain('errore')
  await ui.unmount()
})

test('l’interruttore lo spegne', async ($: any, on: any) => {
  const { ui, kept, text } = await banco($, on, () => [])
  await ui.press({ key: 'drawings' })
  await ui.press({ key: 'agents-on' })
  await ui.press({ key: 'back' })
  await $.agent.spawn(spawn)
  expect(await text()).not.toContain('al lavoro')
  expect(kept.get('agentsOn')).toBe(false)
  await ui.unmount()
})

test('conti: limite, ripartenza, tempi', () => {
  let crew = [nuovo('vivo', 'x', 'Explore', T)]
  for (let i = 0; i < 60; i++) crew = parte(crew, `n${i}`, T, { text: 'y', type: 'Explore', model: '', parent: '' }).map(one => (one.id === `n${i}` ? { ...one, state: 'finito' as const, worked: 1000 } : one))
  expect(crew.length).toBe(40)
  expect(crew[0]!.id).toBe('vivo')
  const again = parte(crew, 'n59', T + 5000).find(one => one.id === 'n59')!
  expect([again.state, again.worked, again.since]).toEqual(['lavora', 1000, T + 5000])
  const [seen] = unisci([nuovo('a1', 'x', 'Explore', T)], [info({ status: 'completed' }) as never], T + 4000)
  expect([seen!.state, seen!.worked]).toEqual(['finito', 4000])
})

test('frasi semplici e figure valide', () => {
  expect(fraseOf('Bash', { command: 'cd C:/x && sed -n 1,40p a.ts' })).toBe('Legge dei file')
  expect(fraseOf('Bash', { command: 'X=1; grep -n "a|b" f' })).toBe('Cerca nei file')
  expect(fraseOf('Bash', { command: 'git status', description: 'Guarda lo stato' })).toBe('Esegue: Guarda lo stato')
  expect(fraseOf('Grep', { pattern: 'a\\(|b=>', path: 'C:/x/tipi.d.ts' })).toBe('Cerca nei file: tipi.d.ts')
  for (const posa of ['pensa', 'legge', 'scrive', 'attende', 'finito', 'errore', 'fermato'] as const) expect(clawd(posa)).toMatch(/^<svg .*<\/svg>$/)
})
