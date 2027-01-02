import { expect, mock, test } from 'claude-code/testing'


import { conti, durata, fraseOf, isServizio, pianoOf, tacche, VUOTA } from './barra/conto'

type Ui = { drawn: () => Promise<unknown>; unmount: () => Promise<void>; press: (t: { key: string }) => Promise<unknown> }
const PLAN = 'mcp__ccd_turn__update_plan'
const items = [{ content: 'Uno', status: 'in_progress' }, { content: 'Due', status: 'pending' }, { content: 'Tre', status: 'pending' }]
const settle = async () => { for (let i = 0; i < 60; i++) await Promise.resolve() }

test('barra: regole', async () => {
  expect(durata(9.6)).toBe('10 s')
  expect(durata(160)).toBe('2 min 40 s')
  expect(durata(3720)).toBe('1 h 2 min')
  expect(fraseOf('Read', { file_path: 'C:\\a\\rete.conf' })).toBe('Leggo: rete.conf')
  expect(fraseOf('Bash', { command: 'x', description: 'Prova', run_in_background: true })).toBe('Eseguo: Prova')
  expect(fraseOf('mcp__mio_server__leggi_dati', {})).toBe('Uso mio server: leggi dati')
  expect(isServizio(PLAN)).toBe(true)
  expect(isServizio('Bash')).toBe(false)
  let plan = pianoOf([], PLAN, { items })
  expect(plan.map(one => one.phase)).toEqual(['run', 'todo', 'todo'])
  plan = pianoOf(plan, PLAN, { advance: true })
  expect(plan.map(one => one.phase)).toEqual(['ok', 'run', 'todo'])
  plan = pianoOf(plan, PLAN, { done: [2], start: 3 })
  expect(plan.map(one => one.phase)).toEqual(['ok', 'ok', 'run'])
  expect(pianoOf(plan, 'mcp__ccd_turn__wrap_up', {}).map(one => one.phase)).toEqual(['ok', 'ok', 'ok'])
  expect(tacche({ ...VUOTA, phase: 'work', steps: [{ id: 1, text: '', phase: 'ok', isCommand: true }] })).toEqual(['ok', 'run'])
  expect(conti(VUOTA)).toEqual({ files: 0, commands: 0, others: 0, bad: 0, redo: 0 })
})

test('barra: dal lavoro al riepilogo', async ($, on) => {
  const clock = mock.clock(on)
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => ({ value: undefined }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('process.open', () => ({ value: { token: 'x' } }) as never)
  on('process.read', async () => { await new Promise<void>(() => {}); return undefined as never })
  on('ui.render', { component: 'AbovePrompt' }, () => ({ type: 'Text', props: {}, children: ['VUOTO'] }) as never)
  let hold: (() => void) | undefined
  let flaky = 0
  on('tool.call', async (_$, e) => {
    const input = e as unknown as Record<string, unknown>
    if (input.command === 'lento') await new Promise<void>(done => { hold = done })
    if (input.command === 'rotto' || (input.command === 'instabile' && flaky-- > 0)) return { result: 'Exit code 1\nhost sconosciuto', isError: true } as never
    if (String(e.tool) === 'Edit') return { result: { structuredPatch: [{ oldStart: 1, newStart: 1, lines: ['-a', '+b', '+c'] }] } } as never
    return { result: { stdout: 'ok', stderr: '' } } as never
  })
  on('turn.complete', (_$, e) => ({ text: e.answer }) as never)
  on('turn.start', (_$, e) => ({ turnId: e.turnId }) as never)
  const begin = () => $.turn.start({ text: 'ciao', turnId: 't' } as never)
  const end = (reason: string, durationMs: number) => $.turn.complete({ answer: 'x', durationMs, isAborted: reason === 'aborted', turnId: 't', reason } as never)
  const call = (tool: string, input: object) => $.tool.call({ tool, ...input } as never)
  const mount = (agentId?: string) => $.ui.mount({ plugin: 'workbay', component: 'AbovePrompt', requestId: agentId ?? 'b', surface: 'desktop', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 90, scroll: { offset: 0, bodyRows: 20 }, view: agentId ? { agentId } : {} } } as never) as unknown as Promise<Ui>
  const ui = await mount()
  const text = async () => { await settle(); return JSON.stringify(await ui.drawn()) }

  // Una risposta senza strumenti non mostra nulla.
  await begin()
  expect(await text()).toContain('VUOTO')
  await end('answer', 900)
  expect(await text()).toContain('VUOTO')

  await begin()
  await call(PLAN, { items })
  expect(await text()).toContain('VUOTO')
  await call('Read', { file_path: 'C:\\a\\uno.txt' })
  expect(await text()).toContain('Penso al prossimo passo')
  const slow = call('Bash', { command: 'lento', description: 'Provo la rete' })
  await settle()
  await clock.advance(3000)
  const live = await text()
  for (const word of ['Eseguo: Provo la rete', 'Tappa 1 di 3: Uno', '3 s']) expect(live).toContain(word)
  hold!()
  await slow
  await call('Bash', { command: 'rotto', description: 'Interrogo il server' })
  await call('Edit', { file_path: 'C:\\a\\uno.txt' })
  await call('Edit', { file_path: 'C:\\a\\uno.txt' })
  await call(PLAN, { advance: true })
  // Il lavoro di un sottoagente non entra nel conto.
  await call('Bash', { command: 'rotto', agentId: 'z' })
  await end('answer', 160_000)
  const done = await text()
  for (const word of ['Finito in 2 min 40 s', '1 file cambiato', '1 comando riuscito', '3 altri passaggi', '1 non riuscito', 'Dettagli']) expect(done).toContain(word)
  expect(done).not.toContain('host sconosciuto')
  await ui.press({ key: 'barra-apri' })
  const open = await text()
  for (const word of ['uno.txt', '+4', '−2', 'Interrogo il server — host sconosciuto']) expect(open).toContain(word)
  const helper = await mount('z')
  expect(JSON.stringify(await helper.drawn())).toContain('VUOTO')
  await helper.unmount()
  await clock.advance(5000)
  expect(await text()).toContain('2 min 40 s')
  await ui.press({ key: 'barra-chiudi' })
  expect(await text()).toContain('VUOTO')

  // La stessa chiamata ripetuta e riuscita non lascia errori; un comando diverso non la salva.
  const row = async (id: string) => {
    const one = await $.ui.mount({ plugin: 'workbay', component: 'ToolUse', requestId: id, surface: 'desktop', props: { tool_use_id: id, tool: 'Bash', input: { command: 'instabile' }, output: 'host sconosciuto', isRunning: false, isErrored: true, isInterrupted: false } } as never) as unknown as Ui
    const seen = JSON.stringify(await one.drawn())
    await one.unmount()
    return seen
  }
  await begin()
  flaky = 2
  await call('Bash', { command: 'instabile', description: 'Pubblico', tool_use_id: 'p1' })
  expect(await row('p1')).toContain('Non riuscito')
  await call('Bash', { command: 'altro', tool_use_id: 'p2' })
  expect(await row('p1')).toContain('Non riuscito')
  await call('Bash', { command: 'instabile', description: 'Ripubblico', tool_use_id: 'p3' })
  await call('Bash', { command: 'instabile', description: 'Pubblico', tool_use_id: 'p4' })
  await call('Bash', { command: 'rotto', description: 'Interrogo', tool_use_id: 'p5' })
  await end('answer', 7000)
  const again = await text()
  for (const word of ['2 comandi riusciti', '2 ripetuti', '1 non riuscito']) expect(again).toContain(word)
  await ui.press({ key: 'barra-apri' })
  expect(await text()).toContain('Interrogo — host sconosciuto')
  expect(await text()).not.toContain('ubblico — ')
  for (const id of ['p1', 'p3']) {
    expect(await row(id)).toContain('Ripetuto, poi riuscito')
    expect(await row(id)).not.toContain('host sconosciuto')
  }
  expect(await row('p5')).toContain('Non riuscito')
  await begin()
  flaky = 1
  await call('Bash', { command: 'instabile', tool_use_id: 'q1' })
  await call('Bash', { command: 'instabile', tool_use_id: 'q2' })
  await end('answer', 7000)
  expect(await text()).toContain('1 ripetuto')
  expect(await text()).not.toContain('non riuscit')
  expect(await text()).not.toContain('Dettagli')

  await begin()
  await call('Read', { file_path: 'a' })
  await end('aborted', 4000)
  expect(await text()).toContain('Interrotto dopo 4 s')

  // Il riepilogo e le richieste pronte stanno insieme; spenta, la barra sparisce e quelle restano.
  await begin()
  await call('Edit', { file_path: 'C:\\a\\uno.txt' })
  await end('answer', 5000)
  for (const word of ['Finito in 5 s', 'Controlla il lavoro']) expect(await text()).toContain(word)
  await $.command.run({ command: 'workbay', args: '' } as never)
  const pane = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } } as never) as unknown as Ui
  await pane.press({ key: 'drawings' })
  await pane.press({ key: 'bar-on' })
  expect(await text()).not.toContain('Finito in 5 s')
  expect(await text()).toContain('Controlla il lavoro')
  await pane.unmount()
  await ui.unmount()
})
