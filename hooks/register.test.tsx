import type { Register } from 'claude-code'
import { expect, test } from 'claude-code/testing'

// Il pannello parte dalla raccolta: Accesso remoto si apre dalla sua scheda.
const remote = async (ui: { press: (target: { key: string }) => Promise<unknown> }) => {
  await ui.press({ key: 'remote' })
}

const PANE = {
  plugin: 'workbay',
  component: 'Pane',
  requestId: 'workbay',
  props: {
    title: 'Workbay',
    isFocused: false,
    bodyColumns: 50,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

test('il pannello si disegna e i pulsanti cambiano, su ogni superficie', async $ => {
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const label = async (key: string) => (await ui.find({ key }) as unknown as { props: { label: string } } | undefined)?.props.label
    await remote(ui)
    expect(await ui.find({ type: 'Text', text: /Nessuna connessione/ })).toBeDefined()
    expect(await label('https')).toBe('HTTPS: spento')
    expect(await label('trust')).toBe('Aggiungi a TrustedHosts: acceso')
    for (const key of ['host', 'port', 'user']) {
      expect((await ui.find({ key }))?.props.submitLabel).toBeUndefined()
    }
    await ui.press({ key: 'https' })
    expect(await label('https')).toBe('HTTPS: acceso')
    expect(await ui.find({ key: 'trust' })).toBeUndefined()
    await ui.press({ key: 'https' })
    await ui.press({ key: 'back' })
    expect(await ui.find({ key: 'host' })).toBeUndefined()
    await ui.unmount()
  }
})

test('un indirizzo non valido non avvia nulla', async ($, on) => {
  let opened = 0
  on('process.open', () => {
    opened++
    throw new Error('no')
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await remote(ui)
  await ui.input({ key: 'host', text: "pc'; calc" })
  await ui.press({ key: 'connect' })
  expect(await ui.find({ type: 'Text', text: /Scrivi il nome/ })).toBeDefined()
  expect(opened).toBe(0)
  await ui.unmount()
})

test('senza connessione lo strumento rifiuta', async $ => {
  const answer = await $.tool.call({
    tool: 'mcp__workbay__winrm_run',
    command: 'hostname',
  } as never)
  expect(JSON.stringify(answer)).toContain('No PC is connected')
})

test('collega, chiede conferma, esegue e disconnette', async ($, on) => {
  const sent: Record<string, unknown>[] = []
  const pieces: string[] = []
  let wake = () => {}
  let answer = 'Annulla'
  const questions: string[] = []
  on('process.open', () => ({ value: { token: 'finto' } }) as never)
  on('process.close', () => ({ value: undefined }) as never)
  on('process.send', (_, e) => {
    const body = JSON.parse((e as unknown as { text: string }).text)
    sent.push(body)
    pieces.push(JSON.stringify({ id: body.id, ok: true, text: 'PC-PROVA', open: true }) + '\n')
    wake()
    return { value: undefined } as never
  })
  on('process.read', async () => {
    while (pieces.length === 0) await new Promise<void>(resolve => { wake = resolve })
    return { value: { stream: 'stdout', text: pieces.shift() } } as never
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const { questions: asked } = e as unknown as { questions: { question: string }[] }
    const question = asked[0]!.question
    questions.push(question)
    return { result: { questions: asked, answers: { [question]: answer } } } as never
  })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await remote(ui)
  // Scrivere e premere Invio nel campo avvia la connessione.
  await ui.input({ key: 'host', text: 'pc-prova' })
  for (let i = 0; i < 50 && !(await ui.find({ key: 'stop', text: /Disconnetti/ })); i++) await Promise.resolve()
  expect(await ui.find({ type: 'Text', text: /^pc-prova$/ })).toBeDefined()
  expect(sent[0]).toMatchObject({ op: 'connect', host: 'pc-prova', port: 5985, trust: true })

  const call = () =>
    $.tool.call({ tool: 'mcp__workbay__winrm_run', command: 'hostname' } as never)
  expect(JSON.stringify(await call())).toContain('declined')
  expect(sent.length).toBe(1)
  expect(questions[0]).toContain('hostname')

  answer = 'Esegui'
  expect(JSON.stringify(await call())).toContain('PC-PROVA')
  expect(sent[1]).toMatchObject({ op: 'run', command: 'hostname', timeout: 60 })
  answer = 'Esegui tutti fino alla disconnessione'
  await call()
  const before = questions.length
  await call()
  expect(questions.length).toBe(before)
  const bad = () => $.tool.call({ tool: 'mcp__workbay__winrm_run', command: 'Restart-Computer -Force' } as never)
  // «Esegui tutti» qui non e' tra le risposte: non vale come un si'.
  expect(JSON.stringify(await bad())).not.toContain('PC-PROVA')
  answer = 'Annulla'
  expect(JSON.stringify(await bad())).toContain('declined')
  expect(questions.length).toBe(before + 2)
  answer = 'Esegui'
  expect(JSON.stringify(await bad())).toContain('PC-PROVA')
  expect(questions.length).toBe(before + 3)

  await ui.press({ key: 'stop' })
  expect(await ui.find({ type: 'Text', text: /Nessuna connessione/ })).toBeDefined()
  expect(JSON.stringify(await call())).toContain('No PC is connected')
  await ui.unmount()
})

test('i comandi aprono lo stesso pannello sulla vista giusta', async ($, on) => {
  const opened: unknown[] = []
  on('ui.open', (_, e) => {
    opened.push((e as unknown as { id: string }).id)
    return { value: { isPlaced: true } } as never
  })
  on('process.open', () => { throw new Error('no') })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await $.command.run({ command: 'accesso-remoto', args: '' } as never)
  expect(await ui.find({ key: 'connect' })).toBeDefined()
  await $.command.run({ command: 'workbay', args: '' } as never)
  expect(await ui.find({ key: 'connect' })).toBeUndefined()
  expect(await ui.find({ key: 'remote' })).toBeDefined()
  expect(opened).toEqual(['workbay', 'workbay'])
  await ui.unmount()
})

// Il kit non chiude i pannelli da solo: lo fa questa mod di prova.
const closer = {
  name: 'chiude',
  register: ((on: Parameters<Register>[0]) => {
    on('command.run', { command: 'chiudi' }, async $ => {
      await $.ui.close({ id: 'workbay' })
      return { text: '' }
    })
  }) as Register,
}

test('la raccolta mostra i valori del PC e li ferma alla chiusura', { plugins: [closer] }, async ($, on) => {
  const calls: string[] = []
  const pieces = ['{"cpu":5,"ram":54,"disks":[{"name":"C:","free":5774278656,"total":255000000000}],', '"down":678,"up":1578000}\n']
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('process.open', (_, e) => {
    calls.push((e as unknown as { argv: string[] }).argv.at(-1)!.split('/').pop()!)
    return { value: { token: 'finto' } } as never
  })
  on('process.close', () => {
    calls.push('chiuso')
    return { value: undefined } as never
  })
  on('process.read', async () => {
    if (pieces.length === 0) await new Promise<void>(() => {})
    return { value: { stream: 'stdout', text: pieces.shift() } } as never
  })
  on('ui.close', () => ({ value: undefined }) as never)

  await $.command.run({ command: 'workbay', args: '' } as never)
  const ui = await $.ui.mount({
    ...PANE, surface: 'desktop',
  })
  for (let i = 0; i < 50 && !(await ui.find({ type: 'Text', text: /5%/ })); i++) await Promise.resolve()
  expect(await ui.find({ type: 'Text', text: /^54%$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /5,8 GB liberi/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /↓ 678 B\/s/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /↑ 1,6 MB\/s/ })).toBeDefined()

  await $.command.run({ command: 'chiudi', args: '' } as never)
  expect(calls).toEqual(['stats.ps1', 'chiuso'])
  await ui.unmount()
})

test('SSH: porta 22, utente obbligatorio, ponte suo e strumento suo', async ($, on) => {
  const sent: Record<string, unknown>[] = []
  const pieces: string[] = []
  const opened: string[] = []
  let wake = () => {}
  on('process.open', (_, e) => {
    opened.push((e as unknown as { argv: string[] }).argv.at(-1)!.split('/').pop()!)
    return { value: { token: 'finto' } } as never
  })
  on('process.close', () => ({ value: undefined }) as never)
  on('process.send', (_, e) => {
    const body = JSON.parse((e as unknown as { text: string }).text)
    sent.push(body)
    pieces.push(JSON.stringify({ id: body.id, ok: true, text: 'Linux 6.8', open: true }) + '\n')
    wake()
    return { value: undefined } as never
  })
  on('process.read', async () => {
    while (pieces.length === 0) await new Promise<void>(resolve => { wake = resolve })
    return { value: { stream: 'stdout', text: pieces.shift() } } as never
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => ({ result: { questions: e.questions, answers: { [e.questions[0]!.question]: 'Esegui' } } }) as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await remote(ui)
  await ui.press({ key: 'kind-linux' })
  expect(await ui.find({ key: 'https' })).toBeUndefined()
  await ui.input({ key: 'user', text: '' })
  await ui.input({ key: 'host', text: 'server-prova' })
  expect(await ui.find({ type: 'Text', text: /Scrivi l’utente/ })).toBeDefined()
  await ui.input({ key: 'user', text: '-oProxyCommand' })
  expect(await ui.find({ type: 'Text', text: /non è valido/ })).toBeDefined()
  expect(opened).toEqual([])
  await ui.input({ key: 'user', text: 'admin' })
  for (let i = 0; i < 50 && !(await ui.find({ key: 'stop', text: /Disconnetti/ })); i++) await Promise.resolve()
  expect(opened).toEqual(['ssh.ps1'])
  expect(sent[0]).toMatchObject({ op: 'connect', host: 'server-prova', port: 22, user: 'admin' })
  expect(await ui.find({ type: 'Text', text: /Linux 6\.8/ })).toBeDefined()
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__workbay__winrm_run', command: 'x' } as never))).toContain('ssh_run')
  expect(sent.length).toBe(1)
  await $.tool.call({ tool: 'mcp__workbay__ssh_run', command: 'uptime' } as never)
  expect(sent[1]).toMatchObject({ op: 'run', command: 'uptime' })
  await ui.press({ key: 'stop' })
  await ui.unmount()
})

test('il pannello si apre da solo una volta per sessione, e si può spegnere', async ($, on) => {
  let opened = 0
  let stored: unknown
  on('store.get', (_, e) => ({ value: (e as { key: string }).key === 'openOn' ? stored : undefined }) as never)
  on('store.set', (_, e) => { if ((e as { key: string }).key === 'openOn') stored = (e as { value: unknown }).value; return { value: undefined } as never })
  on('process.open', () => { throw new Error('no') })
  on('ui.panes', () => ({ value: [] }) as never)
  on('session.surfaces', () => ({ value: ['desktop'] }) as never)
  on('ui.open', (_, e) => {
    opened++
    expect((e as { focus?: boolean }).focus).toBeUndefined()
    return { value: { isPlaced: true } } as never
  })
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  const attach = async () => {
    await $.session.attach({ surface: 'desktop', clientId: 'a' } as never)
    for (let i = 0; i < 3000; i++) await Promise.resolve()
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'drawings' })
  await ui.press({ key: 'open-on' })
  expect(stored).toBe(false)
  await attach()
  expect(opened).toBe(0)
  await ui.press({ key: 'open-on' })
  await attach()
  expect(opened).toBe(1)
  await attach()
  expect(opened).toBe(1)
  await ui.unmount()
})
