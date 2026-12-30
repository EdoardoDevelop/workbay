import { expect, mock, test } from 'claude-code/testing'

import { citazione, consigliOf, domandaOf, fermaDa, ripresaOf } from './aiuti/regole'
import { accorcia, azioneOf, erroreOf, isNostro, riassunto, testoOf } from './passaggi/passi'

type On = Parameters<NonNullable<Parameters<typeof test>[1]>>[1]
const basics = (on: On) => {
  const clock = mock.clock(on)
  const kept = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: kept.get(e.key) }) as never)
  on('store.set', (_$, e) => { kept.set(e.key, e.value); return { value: undefined } as never })
  return { clock, kept }
}
type Ui = { drawn: () => Promise<unknown>; unmount: () => Promise<void>; press: (t: { key: string }) => Promise<unknown> }
const DONE = { isRunning: false, isErrored: false, isInterrupted: false }

test('passaggi: parole, risultati ed errori', async () => {
  expect(azioneOf('Read', { file_path: 'C:\\a\\rete.conf' })).toMatchObject({ now: 'Leggo', done: 'Letto', what: 'rete.conf', full: 'C:\\a\\rete.conf' })
  expect(azioneOf('Bash', { command: 'rm x', description: 'Pulisce' })).toMatchObject({ what: 'Pulisce', full: 'rm x' })
  for (const [tool, input, output] of [
    ['mcp__altro__cosa', {}, ''], ['AskUserQuestion', {}, ''], ['Agent', {}, ''], ['Bash', { command: 'x', run_in_background: true }, ''],
    ['Bash', { command: 'x' }, { stdout: '', backgroundTaskId: 'b1' }], ['Read', { file_path: 'a.png' }, { type: 'image' }],
  ] as const) expect(isNostro(tool, input, output)).toBe(false)
  expect(testoOf('Bash', { stdout: '\u001b[31mrosso\u001b[0m\r\n', stderr: 'avviso' })).toBe('rosso\n\navviso')
  expect(testoOf('Read', { type: 'text', file: { content: 'a' } })).toBe('a')
  expect(testoOf('Glob', { filenames: ['a', 'b'] })).toBe('a\nb')
  expect(accorcia('r\n'.repeat(100)).left).toBe(40)
  expect(erroreOf('Bash', '<tool_use_error>Exit code 1\nfile non trovato</tool_use_error>')).toBe('file non trovato')
  expect(erroreOf('Bash', 'Error: Exit code 1\nfile non trovato')).toBe('file non trovato')
  expect(testoOf('ToolSearch', { matches: ['a', 'b'], query: 'x' })).toBe('a\nb')
  expect(riassunto([{ tool: 'Read' }, { tool: 'Read' }, { tool: 'Bash' }, { tool: 'Skill' }])).toBe('Letto 2 file, eseguito 1 comando, 1 altro passaggio')
})

test('passaggi: righe, gruppi, errori in vista e ritorno alla riga dell’app', async ($, on) => {
  basics(on)
  const native: string[] = []
  on('ui.render', { component: 'ToolUse' }, (_$, e) => { native.push(e.props.tool); return { type: 'Text', props: {}, children: ['APP'] } as never })
  const row = (props: object) => $.ui.mount({ plugin: 'workbay', component: 'ToolUse', requestId: 't1', surface: 'desktop', props: { tool_use_id: 't1', ...DONE, ...props } } as never) as unknown as Promise<Ui>
  const ui = await row({ tool: 'Bash', input: { command: 'del segreto.txt', description: 'Elenca' }, output: { stdout: 'risposta vera', stderr: '' } })
  expect(JSON.stringify(await ui.drawn())).toContain('Eseguito')
  expect(JSON.stringify(await ui.drawn())).not.toContain('risposta vera')
  await ui.press({ key: 'apri-t1' })
  const open = JSON.stringify(await ui.drawn())
  for (const word of ['del segreto.txt', 'risposta vera']) expect(open).toContain(word)
  await ui.unmount()

  const bad = await row({ tool_use_id: 't2', tool: 'Read', input: { file_path: 'x.txt' }, output: 'File inesistente', isErrored: true })
  for (const word of ['Non riuscito', 'File inesistente']) expect(JSON.stringify(await bad.drawn())).toContain(word)
  await bad.unmount()
  const mute = await row({ tool_use_id: 't3', tool: 'Bash', input: { command: 'ls' } })
  await mute.press({ key: 'apri-t3' })
  const muted = JSON.stringify(await mute.drawn())
  expect(muted).toContain('APP')
  expect(muted).not.toContain('Nessun testo')
  await mute.unmount()
  native.length = 0
  const other = await row({ tool: 'mcp__altro__cosa', input: {}, output: 'x' })
  await other.drawn()
  expect(native).toEqual(['mcp__altro__cosa'])
  await other.unmount()

  const calls = [
    { tool_use_id: 'a', tool: 'Read', input: { file_path: 'uno.txt' }, output: { type: 'text', file: { content: 'testo' } }, ...DONE },
    { tool_use_id: 'b', tool: 'Bash', input: { command: 'ping x' }, output: 'host sconosciuto', ...DONE, isErrored: true },
  ]
  const group = await $.ui.mount({ plugin: 'workbay', component: 'ToolGroup', requestId: 'g1', surface: 'desktop', props: { calls, isActive: false, isExpanded: false, isCallsOnly: true } } as never) as unknown as Ui
  const closed = JSON.stringify(await group.drawn())
  for (const word of ['Letto 1 file, eseguito 1 comando', '1 non riuscito', 'host sconosciuto']) expect(closed).toContain(word)
  expect(closed).not.toContain('uno.txt')
  await group.press({ key: 'apri-gruppo-a' })
  expect(JSON.stringify(await group.drawn())).toContain('uno.txt')
  await group.unmount()
})

test('aiuti: regole', async () => {
  const of = (answer: string, files: string[] = [], reason = 'answer') => consigliOf({ answer, files, reason }).map(([label]) => label)
  expect(of('Fatto.')).toEqual([])
  expect(of('Fatto.', ['a.ts'])).toEqual(['Controlla il lavoro', 'Cosa è cambiato'])
  expect(of('Fatto. Procedo?', ['a.ts'])).toEqual([])
  expect(of('x\n```scelte\nUna\nDue\n```', ['a.ts'])).toEqual([])
  expect(of('', [], 'error')).toEqual(['Riprendi'])
  expect(of('Usa:\n```powershell\nGet-Service\n```\ncon 192.0.2.1, 192.0.2.2 e 192.0.2.3.')).toEqual(['Spiega il comando', 'Fai uno schema'])
  expect(domandaOf('## Titolo?\nTesto.\n\nHo finito. **Vuoi** procedere?')).toBe('Vuoi procedere?')
  expect(ripresaOf(5, ' ciao  a te ', '# T\nHo cambiato la rete. Poi altro.', ['C:\\a\\b.ts'])).toEqual({ at: 5, question: 'ciao a te', answer: 'Ho cambiato la rete.', open: '', files: ['b.ts'] })
  expect([fermaDa(3600_000), fermaDa(5 * 3600_000), fermaDa(72 * 3600_000)]).toEqual(['da un’ora', 'da 5 ore', 'da 3 giorni'])
  expect(citazione('a\nb')).toBe('> a\n> b\n\n')
})

test('aiuti: sopra la casella, bentornato e menu', async ($, on) => {
  const { clock } = basics(on)
  const filled: { text: string; mode?: string }[] = []
  on('prompt.fill', (_$, e) => { filled.push({ text: e.text, mode: e.mode }); return { isFilled: true } as never })
  on('turn.complete', (_$, e) => ({ text: e.answer }) as never)
  on('ui.render', { component: 'AbovePrompt' }, () => ({ type: 'Text', props: {}, children: ['VUOTO'] }) as never)
  const band = await $.ui.mount({
    plugin: 'workbay', component: 'AbovePrompt', requestId: 'x', surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} },
  } as never) as unknown as Ui
  const complete = (answer: string) => $.turn.complete({ answer, durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as never)
  await complete('Usa:\n```bash\nls\n```\nFatto così.')
  expect(JSON.stringify(await band.drawn())).toContain('Spiega il comando')
  await band.press({ key: 'aiuto-0' })
  expect(filled[0]).toEqual({ text: 'Spiegami riga per riga l’ultimo comando e che rischi ha.', mode: 'insert' })
  await band.press({ key: 'aiuti-chiudi' })
  expect(JSON.stringify(await band.drawn())).toContain('VUOTO')
  await clock.advance(3 * 3600_000 + 1000)
  for (let i = 0; i < 20 && !JSON.stringify(await band.drawn()).includes('Bentornato'); i++) await clock.settle()
  const back = JSON.stringify(await band.drawn())
  for (const word of ['ferma da 3 ore', 'Fatto così.']) expect(back).toContain(word)
  await clock.advance(2 * 3600_000)
  for (let i = 0; i < 20 && !JSON.stringify(await band.drawn()).includes('da 5 ore'); i++) await clock.settle()
  expect(JSON.stringify(await band.drawn())).toContain('ferma da 5 ore')
  await band.press({ key: 'aiuti-chiudi' })
  await clock.advance(2 * 3600_000)
  await clock.settle()
  expect(JSON.stringify(await band.drawn())).toContain('VUOTO')
  await band.unmount()

  const menu = await $.ui.mount({ plugin: 'workbay', component: 'ContextMenu', requestId: 'm', surface: 'desktop', props: { selection: { text: 'riga uno\nriga due' } } } as never) as unknown as Ui
  await menu.press({ key: 'chiedi' })
  expect(filled[1]).toEqual({ text: '> riga uno\n> riga due\n\n', mode: 'insert' })
  await menu.unmount()
})
