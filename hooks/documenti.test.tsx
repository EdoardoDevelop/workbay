import { expect, test } from 'claude-code/testing'

import { dividi, nomeOf, normale, siApre, trova } from './documenti/regole'

type Ui = { drawn: () => Promise<unknown>; unmount: () => Promise<void>; press: (t: { key: string }) => Promise<unknown>; input: (t: { key: string; text: string; kind?: string }) => Promise<unknown> }
const CWD = 'C:\\Lavoro'
const use = (tool: string, input: object, text = '') => ({ role: 'assistant' as const, text: '', toolUses: [{ tool_use_id: tool, tool, input, text }] })
const CHAT = [
  { role: 'user' as const, text: 'guarda "C:\\Clienti\\Rossi srl\\offerta 2.pdf", poi rispondi [Image: source: C:\\t\\images\\3.png]', toolUses: [] },
  { role: 'user' as const, text: 'Base directory for this skill: C:\\x\\look.md', toolUses: [] },
  use('Read', { file_path: 'C:/Lavoro/note.md' }), use('Read', { file_path: 'C:/Lavoro/codice.ts' }),
  use('Write', { file_path: 'C:/Lavoro/relazione.docx' }), use('Write', { file_path: 'C:/Lavoro/a.ts' }),
  use('mcp__docs__document_create', {}, 'Creato C:\\Lavoro\\preventivo.xlsx'), use('mcp__art__publish_files', {}, 'https://claude.ai/code/artifact/12345678-aaaa'),
  use('SendUserFile', { files: ['relazione.docx', 'C:/Lavoro/script.ps1'] }),
]

test('documenti: regole', async () => {
  const all = trova([], CHAT, CWD)
  expect(all.map(one => [nomeOf(one.path), one.kind])).toEqual([
    ['offerta 2.pdf', 'allegato'], ['Immagine incollata 3', 'allegato'], ['note.md', 'letto'], ['preventivo.xlsx', 'creato'], ['Pagina 12345678', 'creato'], ['relazione.docx', 'consegnato'], ['script.ps1', 'consegnato'],
  ])
  expect(siApre('C:\\a\\script.ps1') || siApre('C:\\a\\macro.xlsm') || siApre('C:\\a\\x.pdf.exe')).toBe(false)
  expect(normale('..\\altro\\a.pdf', CWD)).toBe('C:\\altro\\a.pdf')
  for (const bad of ['a.pdf', 'https://evil.example/a.pdf', 'C:\\a"b.pdf', '']) expect(normale(bad, '')).toBe('')
  // Fissato resta fissato, tolto resta tolto; dopo un riassunto le voci restano.
  const mine = all.map(one => (one.kind === 'letto' ? { ...one, isPinned: true as const } : nomeOf(one.path) === 'script.ps1' ? { ...one, isHidden: true as const } : one))
  const again = dividi(trova(mine, CHAT, CWD), '')
  expect(again.fissati.map(one => nomeOf(one.path))).toEqual(['note.md'])
  expect(again.altri.map(one => nomeOf(one.path))).toEqual(['relazione.docx', 'Pagina 12345678', 'preventivo.xlsx', 'Immagine incollata 3', 'offerta 2.pdf'])
  expect(trova(mine, [], CWD).length).toBe(7)
  expect(dividi(all, 'rossi').altri.length).toBe(1)
})

test('documenti: pannello', async ($, on) => {
  const stored = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: stored.get(e.key) }) as never)
  on('store.set', (_$, e) => { stored.set(e.key, e.value); return { value: undefined } as never })
  on('session.messages', () => ({ value: CHAT }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('process.open', () => ({ value: { token: 'x' } }) as never)
  on('process.read', async () => { await new Promise<void>(() => {}); return undefined as never })
  on('fs.write', () => ({ value: undefined }) as never)
  on('fs.exists', (_$, e) => ({ value: !e.path.includes('preventivo') }) as never)
  const [ran, filled]: [{ argv: string; file: string }[], string[]] = [[], []]
  on('process.run', (_$, e) => { ran.push({ argv: e.argv.join(' '), file: String(e.init?.env?.WORKBAY_FILE) }); return { value: { exitCode: 0, stdout: '', stderr: '' } } as never })
  on('prompt.fill', (_$, e) => { filled.push(e.text); return { isFilled: true } as never })
  await $.command.run({ command: 'documenti', args: '' } as never)
  const pane = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } } as never) as unknown as Ui
  const text = async () => JSON.stringify(await pane.drawn())
  const first = await text()
  for (const word of ['offerta 2.pdf', 'Consegnato da Claude', 'Non c’è più', 'solo letti da Claude (1)']) expect(first).toContain(word)
  expect(first).not.toContain('Fissati in alto')
  const pdf = 'c:\\clienti\\rossi srl\\offerta 2.pdf'
  await pane.press({ key: `fissa-${pdf}` })
  const pinned = await text()
  expect(pinned).toContain('Fissati in alto')
  expect(pinned.indexOf('offerta 2.pdf')).toBeLessThan(pinned.indexOf('script.ps1'))
  await pane.press({ key: `apri-${pdf}` })
  await pane.press({ key: `mostra-${pdf}` })
  expect(ran.map(one => one.file)).toEqual(['C:\\Clienti\\Rossi srl\\offerta 2.pdf', 'C:\\Clienti\\Rossi srl\\offerta 2.pdf'])
  expect(ran.some(one => one.argv.includes('offerta'))).toBe(false)
  // Uno script si mostra nella cartella, non si apre.
  const script = JSON.stringify('c:\\lavoro\\script.ps1').slice(1, -1)
  expect(first).toContain(`mostra-${script}`)
  expect(first).not.toContain(`apri-${script}`)
  await pane.press({ key: `usa-${pdf}` })
  expect(filled).toEqual(['«C:\\Clienti\\Rossi srl\\offerta 2.pdf» '])
  await pane.press({ key: `via-${pdf}` })
  expect(await text()).not.toContain('offerta 2.pdf')
  await pane.input({ key: 'docs-nuovo', text: 'preventivo.pdf', kind: 'submit' })
  expect(await text()).toContain('Scrivi il percorso intero')
  await pane.input({ key: 'docs-nuovo', text: '"D:\\Contratti\\contratto.pdf"', kind: 'submit' })
  expect(await text()).toContain('contratto.pdf')
  // Il numero sta anche nella pagina iniziale; l'interruttore in «Aspetto delle risposte».
  await pane.press({ key: 'back' })
  expect(await text()).toContain('fissati in alto: 1')
  await pane.press({ key: 'drawings' })
  await pane.press({ key: 'docs-on' })
  expect(await text()).toContain('Elenco dei documenti della conversazione: spento')
  await pane.press({ key: 'back' })
  expect(await text()).not.toContain('fissati in alto')
  expect(stored.get('docsOn')).toBe(false)
  await pane.unmount()
})
