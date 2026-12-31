import { expect, mock, test } from 'claude-code/testing'

import { dividiVoci, domandaOf, turniOf, unisci, vociOf } from './sospesi/regole'

type Ui = { drawn: () => Promise<unknown>; unmount: () => Promise<void>; press: (t: { key: string }) => Promise<unknown>; input: (t: { key: string; text: string; kind?: string }) => Promise<unknown> }
const user = (uuid: string, text: string) => ({ role: 'user' as const, uuid, text, toolUses: [] })
const claude = (uuid: string, text: string) => ({ role: 'assistant' as const, uuid, text, toolUses: [] })
const A = 'Fatto. Sul portatile non ho aperto sessioni.\n\n- [ ] Scrivi `/reload-plugins`\n- [x] Già fatto prima\n\n```md\n- [ ] dentro un codice\n```\n\nPerché succede? Non importa.\n\nLa procedura va bene?'
const B = 'Sul portatile non installo nulla finché non me lo dici tu.\n\n| Non ho provato | x |\n|---|---|\n\nChe cosa faccio con l’icona?\n\n```scelte\nTienila\nToglila\n```'

test('sospesi: regole', async () => {
  expect(vociOf({ id: 'a', answer: A }, false).map(one => [one.kind, one.text])).toEqual([['controllo', 'Sul portatile non ho aperto sessioni.'], ['passo', 'Scrivi /reload-plugins']])
  expect(domandaOf(B)).toBe('Che cosa faccio con l’icona?')
  expect(domandaOf('Vuoi? Fatto.')).toBe('')
  const messages = [user('u1', 'x'), claude('a0', 'Lavoro. Non ho ancora visto nulla.'), { ...user('t', ''), toolResults: [{}] }, claude('a', A), user('u2', 'y'), claude('b', B)]
  const end = turniOf(messages, false)
  expect(end.turni.map(one => one.id)).toEqual(['a', 'b'])
  expect(turniOf(messages, true).turni.map(one => one.id)).toEqual(['a'])
  const one = unisci({ voci: [], replies: [] }, end.turni, end.isAnswered, 1)
  expect(dividiVoci(one).ora.map(v => v.kind)).toEqual(['controllo', 'passo', 'via', 'domanda'])
  // Risposta data: la domanda si chiude. Un elenco nuovo prende il posto del vecchio; cio' che e' fatto resta fatto.
  const done = { ...one, voci: one.voci.map(v => (v.kind === 'controllo' ? { ...v, isDone: true as const } : v)) }
  const next = unisci(done, [...end.turni, { id: 'c', answer: '- [ ] Apri una sessione nuova\n\nQuando mi dai il via, copio sul portatile.' }], true, 2)
  const split = dividiVoci(next)
  expect(split.ora.map(v => v.text)).toEqual(['Quando mi dai il via, copio sul portatile.', 'Apri una sessione nuova'].reverse())
  expect(split.fatte.length).toBe(1)
  expect(split.vecchie.map(v => v.kind).sort()).toEqual(['passo', 'via'])
  // Dopo un riassunto i messaggi vecchi mancano, le voci no.
  expect(dividiVoci(unisci(next, [], true, 3)).ora.length).toBe(2)
})

test('sospesi: pannello', async ($, on) => {
  const clock = mock.clock(on)
  const stored = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: stored.get(e.key) }) as never)
  on('store.set', (_$, e) => { stored.set(e.key, e.value); return { value: undefined } as never })
  on('session.messages', () => ({ value: [user('u1', 'x'), claude('a', A), user('u2', 'y'), claude('b', B)] }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('turn.start', (_$, e) => ({ turnId: e.turnId }) as never)
  on('ui.log', () => ({ value: undefined }) as never)
  on('process.open', () => ({ value: { token: 'x' } }) as never)
  on('process.read', async () => { await new Promise<void>(() => {}); return undefined as never })
  on('fs.write', () => ({ value: undefined }) as never)
  const filled: string[] = []
  on('prompt.fill', (_$, e) => { filled.push(e.text); return { isFilled: true } as never })
  await $.command.run({ command: 'sospesi', args: '' } as never)
  const pane = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } } as never) as unknown as Ui
  const text = async () => JSON.stringify(await pane.drawn())
  const first = await text()
  for (const word of ['Da rispondere', 'Che cosa faccio con l’icona?', 'Aspetta il tuo via', 'Scrivi /reload-plugins', 'Da controllare']) expect(first).toContain(word)
  const idOf = (tree: string, word: string) => new RegExp(`"key":"fatta-([^"]+)","label":"Segna fatta: ${word}`).exec(tree)![1]!
  const step = idOf(first, 'Scrivi')
  await pane.press({ key: `riprendi-${step}` })
  expect(filled).toEqual(['A proposito di «Scrivi /reload-plugins»: '])
  await pane.press({ key: `leggi-${step}` })
  const open = await text()
  for (const word of ['La procedura va bene?', '"label":"Chiudi la risposta"']) expect(open).toContain(word)
  await pane.press({ key: `leggi-${step}` })
  expect(await text()).not.toContain('La procedura va bene?')
  await pane.press({ key: `fatta-${step}` })
  expect(await text()).not.toContain('Passaggi da fare')
  await pane.press({ key: 'mostra-fatte' })
  expect(await text()).toContain('Rimetti in sospeso: Scrivi /reload-plugins')
  await pane.press({ key: `fatta-${step}` })
  expect(await text()).toContain('Passaggi da fare')
  await pane.input({ key: 'sospesi-nuova', text: 'Chiamare il cliente', kind: 'submit' })
  await clock.advance(10)
  const all = await text()
  for (const word of ['Aggiunte da te', 'Chiamare il cliente']) expect(all).toContain(word)
  // La domanda si chiude quando parte la risposta dell'utente.
  await $.turn.start({ text: 'Tienila', turnId: 't1' } as never)
  expect(await text()).not.toContain('Che cosa faccio con')
  // Il numero sta anche nella pagina iniziale; l'interruttore in «Aspetto delle risposte».
  await pane.press({ key: 'back' })
  expect(await text()).toContain('cose aspettano te')
  await pane.press({ key: 'drawings' })
  await pane.press({ key: 'pending-on' })
  expect(await text()).toContain('Elenco delle cose in sospeso: spento')
  await pane.press({ key: 'back' })
  expect(await text()).not.toContain('In sospeso')
  expect(stored.get('pendingOn')).toBe(false)
  await pane.unmount()
})

test('sospesi: le spunte valgono in chat e nel pannello, nei due versi', async ($, on) => {
  mock.clock(on)
  const list = 'Da fare:\n\n- [ ] Scrivi `/reload-plugins` nelle sessioni\n- [ ] Apri una **nuova sessione**\n- [ ] Prova un capitolo'
  const stored = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: stored.get(e.key) }) as never)
  on('store.set', (_$, e) => { stored.set(e.key, e.value); return { value: undefined } as never })
  on('session.messages', () => ({ value: [user('u1', 'x'), claude('a', list)] }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('process.open', () => ({ value: { token: 'x' } }) as never)
  on('process.read', async () => { await new Promise<void>(() => {}); return undefined as never })
  await $.command.run({ command: 'sospesi', args: '' } as never)
  const pane = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } } as never) as unknown as Ui
  const chat = await $.ui.mount({ plugin: 'workbay', component: 'AssistantMessage', surface: 'desktop', props: { text: list, isFirstOfReply: true } } as never) as unknown as Ui
  const seen = async (ui: Ui) => JSON.stringify(await ui.drawn())
  const inChat = async (i: number) => new RegExp(`"key":"([^"]*:spunta-${i})"`).exec(await seen(chat))![1]!
  const inPane = async (word: string) => new RegExp(`"key":"(fatta-[^"]+)","label":"[^"]*: ${word}`).exec(await seen(pane))![1]!
  expect(await seen(pane)).toContain('Segna fatta: Scrivi')
  // Dalla chat al pannello.
  await chat.press({ key: await inChat(0) })
  expect(await seen(pane)).not.toContain('Segna fatta: Scrivi')
  expect(await seen(pane)).toContain('Segna fatta: Apri una nuova sessione')
  // Dal pannello alla chat, senza perdere la prima.
  await pane.press({ key: await inPane('Apri una') })
  expect(await seen(chat)).toContain('2 di 3 fatti')
  expect(Object.values(stored.get('spunte') as object)).toEqual(['110'])
  // Tolta in chat, torna in sospeso.
  await chat.press({ key: await inChat(0) })
  expect(await seen(pane)).toContain('Segna fatta: Scrivi')
  expect(await seen(chat)).toContain('1 di 3 fatti')
  await chat.unmount()
  await pane.unmount()
})

test('sospesi: all’avvio l’elenco si rilegge da solo', async ($, on) => {
  const clock = mock.clock(on)
  on('store.get', () => ({ value: undefined }) as never)
  on('session.messages', () => ({ value: [user('u1', 'x'), claude('a', '- [ ] Riavvia il server\n- [ ] Controlla la rete')] }) as never)
  on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
  on('ui.panes', () => ({ value: [] }) as never)
  on('session.surfaces', () => ({ value: [] }) as never)
  on('command.register', (_$, e) => ({ value: { command: e.name } }) as never)
  on('tool.register', (_$, e) => ({ value: { tool: e.name } }) as never)
  await $.session.start({ cwd: 'C:/x', surface: null, isInteractive: false } as never)
  await clock.advance(700)
  const pane = await $.ui.mount({ plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } } as never) as unknown as Ui
  expect(JSON.stringify(await pane.drawn())).toContain('2 cose aspettano te')
  await pane.unmount()
})
