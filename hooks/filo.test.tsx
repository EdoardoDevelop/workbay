import { expect, mock, test } from 'claude-code/testing'

import { conStella, domandeOf, isDomanda, oraDi, primaRiga, pulisci } from './filo/regole'

type Ui = { drawn: () => Promise<unknown>; unmount: () => Promise<void>; press: (t: { key: string }) => Promise<unknown>; input: (t: { key: string; text: string; kind?: string }) => Promise<unknown> }
const user = (uuid: string, text: string) => ({ role: 'user' as const, uuid, text, toolUses: [] })
const claude = (text: string) => ({ role: 'assistant' as const, uuid: 'r', text, toolUses: [] })


test('filo: regole', async () => {
  expect(pulisci('<system-reminder>nota</system-reminder>\nPerché  il backup\nnon parte?')).toBe('Perché il backup non parte?')
  expect(pulisci('<command-name>/workbay</command-name><command-args></command-args>')).toBe('/workbay')
  for (const text of ['', '<task-notification> x', '[Request interrupted by user]', 'This session is being continued from']) expect(isDomanda(text)).toBe(false)
  expect(primaRiga('```bash\nls\n```\n## **Causa** del [guasto](x)\nTesto')).toBe('Causa del guasto')
  const messages = [user('u1', 'Prima domanda'), claude('Lavoro'), { ...user('u2', ''), toolResults: [{}] }, claude('Risposta uno'), user('u3', 'ok'), claude('Fatto'), user('u4', 'ok')]
  // Le righe disegnate hanno un nome loro: si abbinano per testo, una volta ciascuna.
  const seen = [{ id: 'z0', text: 'Vecchissima', isPersona: true }, { id: 'a', text: 'Prima domanda', isPersona: true }, { id: 'b', text: 'ok', isPersona: true }, { id: 'c', text: 'ok', isPersona: true }, { id: 'n', text: 'avviso', isPersona: false }]
  const all = domandeOf(messages, seen, [], { text: 'ok', at: 5 })
  expect(all.map(one => [one.id, one.text, one.answer, one.at])).toEqual([['z0', 'Vecchissima', '', 0], ['a', 'Prima domanda', 'Risposta uno', 0], ['b', 'ok', 'Fatto', 0], ['c', 'ok', '', 5]])
  // Dopo un riassunto i messaggi vecchi non ci sono piu': le domande gia' note restano, prima delle nuove.
  const after = domandeOf([user('u9', 'Nuova')], [], all)
  expect(after.map(one => one.text)).toEqual(['Vecchissima', 'Prima domanda', 'ok', 'ok', 'Nuova'])
  expect(after[3]!.at).toBe(5)
  const star = { id: 'a', kind: 'testo' as const, text: ' x ', at: 1 }
  expect(conStella(conStella([], star), star)).toEqual([{ ...star, text: 'x' }])
  expect(oraDi(0, 1)).toBe('')
})

test('filo: elenco, salto, stelle e spento', async ($, on) => {
  const clock = mock.clock(on)
  const stored = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: stored.get(e.key) }) as never)
  on('store.set', (_$, e) => { stored.set(e.key, e.value); return { value: undefined } as never })
  on('session.messages', () => ({ value: [user('u1', 'Perché il backup non parte?'), claude('Il servizio parte prima della rete.'), user('u2', 'Prepara la mail')] }) as never)
  on('command.register', () => ({ value: undefined }) as never)
  on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('fs.write', () => ({ value: undefined }) as never)
  on('process.open', () => ({ value: { token: 'x' } }) as never)
  on('process.read', async () => { await new Promise<void>(() => {}); return undefined as never })
  on('ui.toast', () => ({ value: undefined }) as never)
  const filled: string[] = []
  on('prompt.fill', (_$, e) => { filled.push(e.text); return { isFilled: true } as never })
  on('ui.render', { component: 'UserMessage' }, () => ({ type: 'Text', props: {}, children: ['RIGA'] }) as never)
  on('ui.render', { component: 'ContextMenu' }, () => ({ type: 'Box', props: {}, children: [] }) as never)
  const row = await $.ui.mount({ plugin: 'workbay', component: 'UserMessage', requestId: 'u1', surface: 'desktop', props: { text: 'Perché il backup non parte?', origin: { kind: 'composer' }, isExpanded: true } } as never) as unknown as Ui
  expect(JSON.stringify(await row.drawn())).toContain('RIGA')
  await $.command.run({ command: 'filo', args: '' } as never)
  const pane = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Filo', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } } as never) as unknown as Ui
  const text = async () => JSON.stringify(await pane.drawn())
  const first = await text()
  for (const word of ['Domande 2', 'Perché il backup non parte?', 'Il servizio parte prima della rete.', 'Prepara la mail']) expect(first).toContain(word)
  expect(first.indexOf('Prepara la mail')).toBeLessThan(first.indexOf('Perché il backup'))

  // La risposta si apre sotto la domanda, e si richiude.
  await pane.press({ key: 'leggi-u1' })
  expect(await text()).toContain('"type":"Markdown","props":{"text":"Il servizio parte prima della rete."}')
  await pane.press({ key: 'leggi-u2' })
  expect(await text()).toContain('non è tra i messaggi della sessione')
  await pane.press({ key: 'leggi-u2' })
  expect(await text()).not.toContain('"Markdown"')

  await pane.press({ key: 'stella-u1' })
  expect(await text()).toContain('★ Salvati 1')
  const menu = await $.ui.mount({ plugin: 'workbay', component: 'ContextMenu', requestId: 'm', surface: 'desktop', props: { row: { component: 'AssistantMessage', requestId: 'x9' }, code: { text: 'Restart-Service spooler', isBlock: true } } } as never) as unknown as Ui
  expect(JSON.stringify(await menu.drawn())).not.toContain('Chiedi su questo')
  await menu.press({ key: 'salva-filo' })
  const both = await $.ui.mount({ plugin: 'workbay', component: 'ContextMenu', requestId: 'm3', surface: 'desktop', props: { selection: { text: 'un pezzo' } } } as never) as unknown as Ui
  for (const word of ['Chiedi su questo', 'Salva nel filo']) expect(JSON.stringify(await both.drawn())).toContain(word)
  await both.unmount()
  await pane.press({ key: 'tab-stelle' })
  const saved = await text()
  for (const word of ['★ Salvati 2', 'Restart-Service spooler', 'Comando o codice', 'Perché il backup non parte?']) expect(saved).toContain(word)
  await pane.press({ key: 'usa-0' })
  expect(filled).toEqual(['Restart-Service spooler'])
  await pane.press({ key: 'via-0' })
  expect(await text()).not.toContain('Restart-Service')
  await pane.press({ key: 'tab-domande' })
  await pane.input({ key: 'filo-cerca', text: 'mail', kind: 'change' })
  const filtered = await text()
  expect(filtered).toContain('Prepara la mail')
  expect(filtered).not.toContain('Perché il backup')
  await clock.advance(1000)
  // L'interruttore sta in «Aspetto delle risposte», con gli altri.
  await pane.press({ key: 'back' })
  expect(await text()).toContain('Filo della conversazione')
  await pane.press({ key: 'drawings' })
  expect(await text()).toContain('Filo della conversazione e «Salva nel filo»: acceso')
  await pane.press({ key: 'thread-on' })
  expect(await text()).toContain('Filo della conversazione e «Salva nel filo»: spento')
  expect(stored.get('threadOn')).toBe(false)
  await pane.press({ key: 'back' })
  expect(await text()).not.toContain('Filo della conversazione')
  const off = await $.ui.mount({ plugin: 'workbay', component: 'ContextMenu', requestId: 'm2', surface: 'desktop', props: { code: { text: 'x', isBlock: true } } } as never) as unknown as Ui
  expect(JSON.stringify(await off.drawn())).not.toContain('Salva nel filo')
  await off.unmount()
  for (const ui of [menu, row, pane]) await ui.unmount()
})
