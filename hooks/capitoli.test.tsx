import { expect, test } from 'claude-code/testing'

import { capitoliOf } from './capitoli/regole'

type Ui = { drawn: () => Promise<unknown>; unmount: () => Promise<void>; press: (t: { key: string }) => Promise<unknown> }
const fill = 'Il servizio parte prima della rete e quindi non trova il disco condiviso. '.repeat(7).trim()
const LONG = [
  'Ho trovato la causa.', '', '**Causa**', '', fill, '', '```bash', '**non e’ un titolo**', '```', '',
  '**Come risolvere**', '', '- Avvio ritardato', '- Un riavvio', '', '> Attenzione: il riavvio ferma le copie in corso.', '', fill, '',
  '**Come verificare**', '', '| Voce | Stato |', '|---|---|', '| Copia | OK |', '', fill, '', 'Procedo?', '', '```scelte', 'Sì', 'No', '```',
].join('\n')

test('capitoli: regole', async () => {
  const split = capitoliOf(LONG)!
  expect(split.intro).toBe('Ho trovato la causa.')
  expect(split.chapters.map(one => one.title)).toEqual(['Causa', 'Come risolvere', 'Come verificare'])
  expect(split.chapters[0]!.body).toContain('**non e’ un titolo**')
  expect(split.chapters[1]!.hint).toBe('Avvio ritardato')
  expect(split.chapters[1]!.notices).toEqual(['> Attenzione: il riavvio ferma le copie in corso.'])
  expect(split.tail).toBe('Procedo?\n\n```scelte\nSì\nNo\n```')
  // Nessuna parola persa: i pezzi, rimessi insieme, sono la risposta.
  const words = (text: string) => text.replace(/\*\*/g, '').split(/\s+/).filter(Boolean)
  expect(words([split.intro, ...split.chapters.flatMap(one => [one.title, one.body]), split.tail].join('\n'))).toEqual(words(LONG))
  expect(capitoliOf('**A**\nx\n**B**\ny\n**C**\nz')).toBe(undefined)
  expect(capitoliOf(LONG.replace('**Causa**', 'Causa'))).toBe(undefined)
  expect(capitoliOf(`${LONG}\n\n\`\`\`bash\nls`)).toBe(undefined)
  expect(capitoliOf(`# T\n\n## A\n${fill}\n### A1\nx\n## B\n${fill}\n## C\n${fill}`)!.chapters.map(one => one.title)).toEqual(['A', 'B', 'C'])
  expect(capitoliOf(`## A\n${fill}\n## B\n${fill}\n# X\nx\n## C\n${fill}`)).toBe(undefined)
})

test('capitoli: si aprono, si chiudono, si spengono', async ($, on) => {
  const stored = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: stored.get(e.key) }) as never)
  on('store.set', (_$, e) => { stored.set(e.key, e.value); return { value: undefined } as never })
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('process.open', () => ({ value: { token: 'x' } }) as never)
  on('process.read', async () => { await new Promise<void>(() => {}); return undefined as never })
  // Nessun disegno finto al posto dell'app: il testo di un capitolo semplice deve esserci davvero.
  const mount = (text: string, requestId: string) => $.ui.mount({ plugin: 'workbay', component: 'AssistantMessage', requestId, surface: 'desktop', props: { text, isFirstOfReply: true } } as never) as unknown as Promise<Ui>
  const ui = await mount(LONG, 'a')
  const text = async () => JSON.stringify(await ui.drawn())
  const first = await text()
  for (const word of ['Ho trovato la causa.', '3 capitoli', 'Chiudi tutti', 'non e’ un titolo', 'Un riavvio', 'Copia tabella', 'Procedo?']) expect(first).toContain(word)
  expect(first).not.toContain('"engine"')
  // Una risposta di solo testo: e' il caso che nell'app restava vuoto.
  const simple = await mount(['Uno', 'Due', 'Tre'].map(one => `**${one}**\n\nTesto ${one}. ${fill}`).join('\n\n'), 'c')
  const shown = JSON.stringify(await simple.drawn())
  for (const word of ['Testo Uno', 'Testo Due', 'Testo Tre']) expect(shown).toContain(word)
  expect(shown).not.toContain('"engine"')
  await simple.unmount()
  const key = /cap-tutti-([a-z0-9]+)/.exec(first)![1]!
  await ui.press({ key: `cap-apri-${key}-2` })
  expect(await text()).not.toContain('Copia tabella')
  await ui.press({ key: `cap-tutti-${key}` })
  expect(await text()).toContain('Copia tabella')
  await ui.press({ key: `cap-tutti-${key}` })
  const closed = await text()
  // Chiusi, restano in vista i rischi e la domanda.
  for (const word of ['Apri tutti', 'l riavvio ferma le copie', 'Procedo?']) expect(closed).toContain(word)
  expect(closed).not.toContain('Un riavvio')
  const short = await mount('**Uno**\nBreve.', 'b')
  expect(JSON.stringify(await short.drawn())).not.toContain('capitoli')
  // L'interruttore sta in «Aspetto delle risposte».
  await $.command.run({ command: 'workbay', args: '' } as never)
  const pane = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } } as never) as unknown as Ui
  await pane.press({ key: 'drawings' })
  await pane.press({ key: 'chapters-on' })
  await pane.unmount()
  expect(await text()).not.toContain('Apri tutti')
  expect(stored.get('chaptersOn')).toBe(false)
  await short.unmount()
  await ui.unmount()
})
