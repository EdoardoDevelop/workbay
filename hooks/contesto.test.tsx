import { expect, mock, test } from 'claude-code/testing'

const PANE = { plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: true } } as never

test('contesto: voci pesate, dettagli apribili, conto preciso solo a richiesta, compressione con conferma', async ($, on) => {
  const asked: string[] = []
  let answer = 'Annulla'
  let compacted = 0
  mock.clock(on)
  on('session.usage', (_$, e) => {
    asked.push(String((e as { breakdown?: string }).breakdown))
    const row = (id: string | undefined, name: string, tokens: number, kind: string) => ({ ...(id && { id }), name, tokens, kind, color: 'x', isDeferred: kind === 'deferred' })
    return { value: {
      startedAt: 0, rateLimits: [],
      context: { window: 400000, breakdown: {
        totalTokens: 330000, maxTokens: 400000, rawMaxTokens: 400000, percentage: 83, autoCompactThreshold: 367000, isAutoCompactEnabled: true, autocompactSource: 'auto', gridRows: [], model: 'm', memoryFiles: [], agents: [], apiUsage: null,
        categories: [
          row('system_prompt', 'System prompt', 22700, 'used'), row('messages', 'Messages', 245400, 'used'), row(undefined, 'Nuova voce', 1900, 'used'),
          row('free_space', 'Free space', 37000, 'free'), row('mcp_tools_deferred', 'MCP tools (deferred)', 177100, 'deferred'),
        ],
        mcpTools: [
          { name: 'a', serverName: 'uno', tokens: 1200, isLoaded: true }, { name: 'b', serverName: 'uno', tokens: 800, isLoaded: true }, { name: 'c', serverName: 'due', tokens: 9000, isLoaded: false },
        ],
        skills: { totalSkills: 1, includedSkills: 1, tokens: 300, skillFrontmatter: [{ name: 'pdf', source: 'plugin', tokens: 300 }] },
        messageBreakdown: { toolCallTokens: 100, toolResultTokens: 5000, attachmentTokens: 0, assistantMessageTokens: 700, userMessageTokens: 90, redirectedContextTokens: 0, unattributedTokens: 0, toolCallsByType: [{ name: 'Bash', callTokens: 100, resultTokens: 4900 }], attachmentsByType: [] },
      } },
    } } as never
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_$, e) => {
    return { result: { questions: e.questions, answers: { [e.questions[0]!.question]: answer } } } as never
  })
  on('session.compact', () => { compacted++; return { messages: [{ role: 'user', text: 'riassunto', toolUses: [] }] } as never })
  const ui = await $.ui.mount(PANE)
  const text = async () => JSON.stringify(await ui.drawn())
  await ui.press({ key: 'ctx-read' })
  expect(asked).toEqual(['summary'])
  // Chiusi, i dettagli non si vedono.
  expect(await text()).not.toContain('Prompt di sistema')
  await ui.press({ key: 'ctx-more' })
  const shown = await text()
  expect(shown).toContain('83')
  expect(shown).toContain('330K')
  expect(shown).toContain('37K')
  expect(shown).toContain('Nuova voce')
  expect(shown.indexOf('Messaggi')).toBeLessThan(shown.indexOf('Prompt di sistema'))
  expect(shown).not.toContain('Risultati dei comandi')
  await ui.press({ key: 'ctx-talk' })
  expect(await text()).toContain('Risultati dei comandi')
  expect(await text()).toContain('Bash')
  // Solo gli strumenti caricati contano.
  await ui.press({ key: 'ctx-servers' })
  expect(await text()).toContain('uno (2)')
  expect(await text()).not.toContain('due (1)')
  await ui.press({ key: 'ctx-exact' })
  expect(asked.at(-1)).toBe('full')
  // Senza il si' non si comprime.
  await ui.press({ key: 'ctx-compact' })
  expect(compacted).toBe(0)
  answer = 'Comprimi'
  await ui.press({ key: 'ctx-compact' })
  expect(compacted).toBe(1)
  await ui.unmount()
})
