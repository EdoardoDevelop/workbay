import { expect, mock, test } from 'claude-code/testing'

import { changeOf, describe } from './attivita'
import { readEvents } from './consiglio'
import { SAMPLES } from './ricche/samples'
import { ITALIANO } from './temi/italiano'
import { LOOKS } from './temi/colori'
import { THEMES } from './temi/themes'

const PANE = {
  plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop',
  props: { title: 'Workbay', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

/** Orologio e archivio finti, che il motore di prova non offre da solo. */
const basics = (on: Parameters<NonNullable<Parameters<typeof test>[1]>>[1]) => {
  mock.clock(on)
  const kept = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: kept.get(e.key) }) as never)
  on('store.set', (_$, e) => { kept.set(e.key, e.value); return { value: undefined } as never })
  on('store.delete', (_$, e) => { kept.delete(e.key); return { value: undefined } as never })
  return kept
}

test('attività: passi, file cambiati e limiti', async ($, on) => {
  basics(on)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('tool.call', { tool: 'Edit' }, () => ({
    result: { filePath: 'C:/x/rete.conf', structuredPatch: [{ oldStart: 3, oldLines: 2, newStart: 3, newLines: 3, lines: [' vlan 10', '-ip 1', '+ip 2', '+ip 3'] }] },
  }) as never)
  on('tool.call', { tool: 'Bash' }, () => ({ deny: 'no' }) as never)
  const edited = await $.tool.call({ tool: 'Edit', file_path: 'C:/x/rete.conf', old_string: 'a', new_string: 'b' } as never)
  expect((edited as { deny?: string }).deny).toBeUndefined()
  await $.tool.call({ tool: 'Edit', file_path: 'C:/x/rete.conf', old_string: 'a', new_string: 'b' } as never)
  const refused = await $.tool.call({ tool: 'Bash', command: 'ping 10.0.0.1' } as never)
  expect((refused as { deny?: string }).deny).toBe('no')
  await $.session.measure({
    context: { window: 200000, percent: 42 }, rateLimits: [{ kind: 'five_hour', percentUsed: 91.2, resetsAt: '2026-12-27T18:00:00Z' }], cost: { usd: 1.5 }, changed: ['context'],
  } as never).catch(() => undefined)

  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'activity' })
  const seen = JSON.stringify(await ui.drawn())
  expect(seen).toContain('Modifica rete.conf')
  expect(seen).toContain('ping 10.0.0.1')
  expect(seen).toContain('File cambiati')
  await ui.press({ key: 'open-C:/x/rete.conf' })
  const code = await ui.find({ type: 'Code' })
  expect(String(code?.props.source)).toContain('@@ -3,2 +3,3 @@\n vlan 10\n-ip 1\n+ip 2\n+ip 3')
  expect(JSON.stringify(await ui.drawn())).toContain('"4"')
  await ui.unmount()
})

test('attività: descrizioni e file lunghi', async () => {
  expect(describe('Read', { file_path: 'C:\\a\\b.ts' })).toBe('Legge b.ts')
  expect(describe('mcp__rete__pc_check', {})).toBe('rete: pc check')
  const long = changeOf('Write', { content: `${Array.from({ length: 200 }, (_, i) => `r${i}`).join('\n')}\n` }, { type: 'create', structuredPatch: [] })
  expect(long?.added).toBe(200)
  expect(long?.isCut).toBe(true)
  expect(long?.patch.split('\n')[0]).toBe('@@ -0,0 +1,80 @@')
  expect(long?.patch.split('\n').length).toBe(81)
})

test('consiglio: risposte, sintesi, scelta ricordata e conferma dello strumento', async ($, on) => {
  const kept = basics(on)
  const asked: string[] = []
  let question = ''
  let reply = 'Annulla'
  on('tool.call', { tool: 'AskUserQuestion' }, (_$, e) => {
    question = JSON.stringify(e)
    return { result: { questions: e.questions, answers: { [e.questions[0]!.question]: reply } } } as never
  })
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }) as never)
  on('model.complete', (_$, e) => {
    asked.push(e.model)
    const text = String(e.prompt).includes('<parere') ? 'SINTESI' : `parere di ${e.model}`
    return { value: { isAnswered: true, text, usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } } as never
  })
  await $.command.run({ command: 'consiglio', args: '' } as never)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'seat-agy' })).toBeUndefined()
  await ui.press({ key: 'ask' })
  expect(JSON.stringify(await ui.drawn())).toContain('Scrivi prima la domanda')
  await ui.input({ key: 'question', text: 'VLAN o reti separate?' })
  for (let i = 0; i < 50 && !JSON.stringify(await ui.drawn()).includes('SINTESI'); i++) await new Promise<void>(done => { void Promise.resolve().then(() => done()) })
  const seen = JSON.stringify(await ui.drawn())
  expect(seen).toContain('SINTESI')
  expect(seen).toContain('parere di sonnet')
  expect(asked).toEqual(['opus', 'sonnet', 'opus'])
  await ui.press({ key: 'seat-haiku' })
  expect(JSON.stringify(await ui.drawn())).toContain('Claude Haiku, scelto')

  expect(kept.get('consiglio')).toEqual(['opus', 'sonnet', 'haiku'])

  const no = await $.tool.call({ tool: 'mcp__workbay__consiglio', question: 'Domanda due' } as never)
  expect(JSON.stringify(no)).toContain('declined')
  expect(question).toContain('Domanda due')
  expect(question).toContain('Claude Haiku (Anthropic)')
  expect(asked.length).toBe(3)
  reply = 'Chiedi'
  const yes = await $.tool.call({ tool: 'mcp__workbay__consiglio', question: 'Domanda due' } as never)
  expect(JSON.stringify(yes)).toContain('## Sintesi')
  await ui.unmount()
})

test('consiglio: legge gli eventi di OpenCode', async () => {
  expect(readEvents('x\n{"type":"text","sessionID":"ses_1","part":{"text":"ciao"}}\n')).toEqual({ text: 'ciao', error: '', session: 'ses_1' })
  expect(readEvents('{"type":"error","sessionID":"a & b","error":{"message":"502"}}')).toEqual({ text: '', error: '502', session: '' })
})

test('disegni: ogni formato si disegna, si spegne dal pannello', async ($, on) => {
  const kept = basics(on)
  const message = (text: string) => ({ plugin: 'workbay', component: 'AssistantMessage', surface: 'desktop', props: { text, isSummary: false } }) as never
  for (const [name, text] of Object.entries(SAMPLES)) {
    const ui = await $.ui.mount(message(`Ecco:\n\n${text}\n\nfine`)) as unknown as { drawn: () => Promise<unknown>; unmount: () => Promise<void> }
    const seen = JSON.stringify(await ui.drawn())
    if (!seen.includes('<svg') || seen.includes('non riuscito')) throw new Error(`${name}: ${seen.slice(0, 400)}`)
    await ui.unmount()
  }
  const pane = await $.ui.mount(PANE)
  await pane.press({ key: 'drawings' })
  await pane.press({ key: 'draw-on' })
  expect(JSON.stringify(await pane.drawn())).toContain('Schemi, grafici e formule: spento')
  expect(kept.get('drawOn')).toBe(false)
  await pane.unmount()
})

test('temi: tutti hanno un nome italiano; un clic applica, togli cancella', async ($, on) => {
  const kept = basics(on)
  for (const theme of THEMES) expect(ITALIANO[theme.id] ?? ITALIANO[theme.id.replace(/-night$/, '')]).toBeDefined()
  const set: string[] = []
  on('theme.set', (_$, e) => { set.push(JSON.stringify(e)); return { value: { isDrawn: true } } as never })
  on('theme.clear', () => { set.push('clear'); return { value: undefined } as never })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'themes' })
  await ui.press({ key: 'theme-aurora' })
  expect(kept.get('tema')).toBe('aurora')
  expect(set[0]).toContain('"scene":"aurora"')
  expect((await ui.find({ key: 'theme-aurora' }))?.props.label).toBe('Aurora, in uso')
  const back = await $.ui.mount({ plugin: 'workbay', component: 'Backdrop', surface: 'desktop', props: { plugin: 'workbay', scene: 'aurora' } } as never) as unknown as { drawn: () => Promise<unknown>; unmount: () => Promise<void> }
  expect(JSON.stringify(await back.drawn())).toContain('<svg')
  await back.unmount()
  await ui.press({ key: 'none' })
  expect(set.at(-1)).toBe('clear')
  expect(kept.has('tema')).toBe(false)
  await ui.unmount()
})

test('temi di colore: si applicano tutti, la scena della pioggia e i puntini di Claudecord', async ($, on) => {
  const kept = basics(on)
  const ids = [...THEMES, ...LOOKS].map(one => one.id)
  expect(new Set(ids).size).toBe(ids.length)
  const set: { colors?: unknown; style?: unknown; overrideColorScheme?: string; backdrop?: { scene?: string } }[] = []
  on('theme.set', (_$, e) => { set.push(e as never); return { value: { isDrawn: true } } as never })
  on('theme.clear', () => ({ value: undefined }) as never)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'themes' })
  for (const window of ['dark', 'light']) {
    await ui.press({ key: `window-${window}` })
    for (const look of LOOKS.filter(one => one.window === window)) {
      await ui.press({ key: `theme-${look.id}` })
      expect(kept.get('tema')).toBe(look.id)
      expect(set.at(-1)?.colors).toBeDefined()
      expect(set.at(-1)?.overrideColorScheme).toBe(window)
      expect(set.at(-1)?.style !== undefined).toBe(look.id.startsWith('claudecord-'))
    }
  }
  expect(set.at(-1)?.backdrop?.scene).toBe('pioggia')
  const mount = async (component: string, props: object) => await $.ui.mount({ plugin: 'workbay', component, surface: 'desktop', props } as never) as unknown as { drawn: () => Promise<unknown>; unmount: () => Promise<void> }
  const rain = await mount('Backdrop', { plugin: 'workbay', scene: 'pioggia' })
  const scene = JSON.stringify(await rain.drawn())
  expect(scene).toContain('<svg')
  expect(scene.length).toBeLessThan(131072)
  await rain.unmount()
  await ui.press({ key: 'window-dark' })
  await ui.press({ key: 'theme-claudecord-ash' })
  const wait = await mount('Spinner', { mode: 'responding', word: 'Working', message: null })
  expect(JSON.stringify(await wait.drawn())).toContain('sta scrivendo')
  await wait.unmount()
  await ui.unmount()
})

test('il pulsante col logo apre e chiude il pannello', async ($, on) => {
  basics(on)
  const opened: string[] = []
  on('ui.open', (_$, e) => { opened.push(e.id); return { value: { isPlaced: true } } as never })
  on('process.open', () => { throw new Error('no') })
  on('ui.panes', () => ({ value: opened.map(id => ({ id })) }) as never)
  on('ui.close', (_$, e) => { opened.splice(0); return { value: undefined, id: e.id } as never })
  const mountBand = async (surface: string, requestId: string) => await $.ui.mount({
    plugin: 'workbay', component: 'AbovePrompt', surface, requestId, props: { hasSurvey: false, bodyColumns: 80, maxRows: 12, scroll: { offset: 0, bodyRows: 1 }, view: {} },
  } as never) as unknown as { press: (target: { key: string }) => Promise<unknown>; drawn: () => Promise<unknown>; unmount: () => Promise<void> }
  for (const [surface, id] of [['vscode', 'above-prompt'], ['desktop', 'above-prompt-draft']] as const) {
    const band = await mountBand(surface, id)
    expect(JSON.stringify(await band.drawn())).toContain('stroke-linecap')
    // Senza, l'app stacca la scritta dall'icona e la porta al bordo destro.
    expect(JSON.stringify(await band.drawn())).toContain('"position":"relative"')
    await band.press({ key: 'open-workbay' })
    expect(opened).toEqual(['workbay'])
    await band.press({ key: 'open-workbay' })
    expect(opened).toEqual([])
    await band.unmount()
  }
  // Dopo il primo messaggio la riga sparisce: c'e' il logo a lato.
  const later = await mountBand('desktop', 'above-prompt')
  expect(JSON.stringify(await later.drawn()) ?? '').not.toContain('stroke-linecap')
  await later.unmount()

  // Nell'app: accanto alla casella, e sopra l'angolo quando a lato non c'e' posto.
  for (const maxColumns of [12, 3, 0]) {
    const beside = await $.ui.mount({
      plugin: 'workbay', component: 'BesidePrompt', surface: 'desktop', props: { maxColumns, floatRows: 20, floatColumns: 80, isWorking: false, view: {} },
    } as never) as unknown as { pointer: (event: object) => Promise<void>; drawn: (scope?: object) => Promise<unknown>; unmount: () => Promise<void> }
    expect(JSON.stringify(await beside.drawn()).includes('"anchor":"above"')).toBe(maxColumns === 0)
    // Col mouse sopra l'icona si accende, uscendo torna com'era.
    await beside.pointer({ type: 'enter', x: 0, y: 0 })
    expect(JSON.stringify(await beside.drawn({ in: 'logo' }))).toContain('#ff9a70')
    await beside.pointer({ type: 'leave', x: 0, y: 0 })
    expect(JSON.stringify(await beside.drawn({ in: 'logo' }))).not.toContain('#ff9a70')
    // Dall'angolo in alto a sinistra a quello in basso a destra: vale tutta l'area, non solo il disegno.
    const right = maxColumns === 3 ? 2 : 3
    for (const [wanted, x, y] of [[['workbay'], 0, 0], [[], right, 1]] as const) {
      await beside.pointer({ type: 'down', x, y, button: 'left' })
      await beside.pointer({ type: 'up', x, y, button: 'left' })
      expect(opened).toEqual(wanted)
    }
    await beside.unmount()
  }
})
