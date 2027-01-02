import { expect, mock, test } from 'claude-code/testing'

const PANE = { plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: true } } as never
const DONE = { isRunning: false, isErrored: false, isInterrupted: false }
const PERICOLO = 'Remove-Item D:\\Archivio -Recurse -Force'

async function banco($: any, on: any, risponde: (question: string) => string) {
  mock.clock(on)
  const kept = new Map<string, unknown>()
  const ran: string[] = []
  on('store.get', (_: unknown, e: any) => ({ value: kept.get(e.key) }))
  on('store.set', (_: unknown, e: any) => { kept.set(e.key, e.value); return { value: undefined } })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.render', { component: 'ToolUse' }, () => ({ type: 'Text', props: {}, children: ['APP'] }))
  on('tool.run', (_: unknown, e: any) => {
    if (e.tool === 'AskUserQuestion') {
      const question = e.questions[0].question
      return { result: { questions: e.questions, answers: { [question]: risponde(question) } } }
    }
    ran.push(e.command)
    return { result: {} }
  })
  const call = (command: string, id: string) => $.tool.call({ tool: 'PowerShell', command, tool_use_id: id })
  const row = async (command: string) => {
    const ui = await $.ui.mount({ plugin: 'workbay', component: 'ToolUse', requestId: 'r', surface: 'desktop', props: { tool_use_id: 'r', tool: 'PowerShell', input: { command, description: 'Pulisce' }, output: { stdout: 'fatto', stderr: '' }, ...DONE } })
    const text = JSON.stringify(await ui.drawn())
    await ui.unmount()
    return text
  }
  return { kept, ran, call, row }
}

test('controllo: domanda, segno nella riga, elenco e interruttore', async ($: any, on: any) => {
  let answer = 'Non eseguire'
  const asked: string[] = []
  const { kept, ran, call, row } = await banco($, on, question => { asked.push(question); return answer })

  expect((await call(PERICOLO, 'a')).deny).toContain('did not approve')
  expect(ran).toEqual([])
  expect(asked[0]).toContain(PERICOLO)
  answer = 'Esegui'
  expect((await call(PERICOLO, 'b')).deny).toBeUndefined()
  await call('Get-Date', 'c')
  await call('Restart-Service Spooler', 'd')
  expect(asked.length).toBe(2)
  expect(ran).toEqual([PERICOLO, 'Get-Date', 'Restart-Service Spooler'])

  expect(await row(PERICOLO)).toContain('Cancella con tutto il contenuto')
  expect(await row('Get-Date')).not.toContain('Pericoloso')
  const calls = ['x', 'y'].map(id => ({ tool_use_id: id, tool: 'PowerShell', input: { command: id === 'x' ? PERICOLO : 'Get-Date' }, output: { stdout: 'ok', stderr: '' }, ...DONE }))
  const group = await $.ui.mount({ plugin: 'workbay', component: 'ToolGroup', requestId: 'g', surface: 'desktop', props: { calls, isActive: false, isExpanded: false, isCallsOnly: true } })
  expect(JSON.stringify(await group.drawn())).toContain('1 pericoloso')
  await group.unmount()

  const ui = await $.ui.mount(PANE)
  await $.command.run({ command: 'attivita', args: '' })
  const list = JSON.stringify(await ui.drawn())
  for (const word of ['Comandi segnalati  3', 'chiesta conferma · eseguito', 'chiesta conferma · non eseguito']) expect(list).toContain(word)
  await ui.press({ key: 'segnalati-svuota' })
  expect(JSON.stringify(await ui.drawn())).not.toContain('Comandi segnalati')
  await $.command.run({ command: 'workbay', args: '' })
  await ui.press({ key: 'drawings' })
  await ui.input({ key: 'check-prova', text: 'robocopy D:\\Dati E:\\Copia /MIR' })
  expect(JSON.stringify(await ui.drawn())).toContain('ti chiederebbe conferma')
  await ui.press({ key: 'check-on' })
  expect(kept.get('checkOn')).toBe(false)
  await ui.unmount()
  await call(PERICOLO, 'e')
  expect(asked.length).toBe(2)
  expect(await row(PERICOLO)).not.toContain('Pericoloso')
})

test('controllo: se la domanda non si può fare, il comando non parte', async ($: any, on: any) => {
  const { ran, call } = await banco($, on, () => { throw new Error('chiusa') })
  expect((await call(PERICOLO, 'a')).deny).toContain('did not approve')
  expect(ran).toEqual([])
})
