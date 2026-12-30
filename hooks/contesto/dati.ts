// Il conto del contesto, ridotto a quello che il pannello mostra. Niente testi della conversazione: solo nomi e numeri.
import type { SessionContextBreakdown } from 'claude-code'

import type { Contesto } from '../../types'

/** Nome in italiano e colore di ogni voce. Una voce nuova dell'app compare col nome che le da' l'app. */
const VOCI: Record<string, { name: string; hex: string }> = {
  messages: { name: 'Messaggi', hex: '#3b8df0' },
  system_prompt: { name: 'Prompt di sistema', hex: '#12a87b' },
  mcp_tools: { name: 'Strumenti MCP', hex: '#ec6a2c' },
  system_tools: { name: 'Strumenti di sistema', hex: '#d3a72f' },
  skills: { name: 'Skill', hex: '#d55f9b' },
  mcp_instructions: { name: 'Istruzioni MCP', hex: '#2fb6c4' },
  custom_agents: { name: 'Agenti', hex: '#6cbf4b' },
  memory_files: { name: 'File di memoria', hex: '#c9835a' },
  autocompact_buffer: { name: 'Riserva', hex: '#777b86' },
  compact_buffer: { name: 'Riserva', hex: '#777b86' },
  free_space: { name: 'Libero', hex: '#3a3d45' },
  mcp_tools_deferred: { name: 'Strumenti MCP a richiesta', hex: '#777b86' },
  system_tools_deferred: { name: 'Strumenti di sistema a richiesta', hex: '#777b86' },
}
const ALTRO = '#9a86f0'

const byWeight = <T extends { tokens: number }>(all: T[]) => all.filter(one => one.tokens > 0).sort((a, b) => b.tokens - a.tokens)

export function riduci(from: SessionContextBreakdown, isExact: boolean): Contesto {
  const servers = new Map<string, { name: string; tokens: number; count: number }>()
  for (const one of from.mcpTools) {
    if (!one.isLoaded) continue
    const old = servers.get(one.serverName) ?? { name: one.serverName, tokens: 0, count: 0 }
    servers.set(one.serverName, { ...old, tokens: old.tokens + one.tokens, count: old.count + 1 })
  }
  const talk = from.messageBreakdown
  return {
    total: from.totalTokens,
    max: from.rawMaxTokens,
    percent: from.percentage,
    limit: from.isAutoCompactEnabled ? from.autoCompactThreshold ?? 0 : 0,
    isExact,
    rows: byWeight(from.categories.map(one => ({
      id: one.id ?? one.name, kind: one.kind, tokens: one.tokens,
      name: VOCI[one.id ?? '']?.name ?? one.name, hex: VOCI[one.id ?? '']?.hex ?? ALTRO,
    }))),
    servers: byWeight([...servers.values()]).slice(0, 12),
    skills: byWeight((from.skills?.skillFrontmatter ?? []).map(one => ({ name: one.name, tokens: one.tokens }))).slice(0, 12),
    talk: talk ? byWeight([
      { name: 'Le tue richieste', tokens: talk.userMessageTokens },
      { name: 'Risposte di Claude', tokens: talk.assistantMessageTokens },
      { name: 'Comandi inviati', tokens: talk.toolCallTokens },
      { name: 'Risultati dei comandi', tokens: talk.toolResultTokens },
      { name: 'Allegati', tokens: talk.attachmentTokens },
    ]) : [],
    tools: talk ? byWeight(talk.toolCallsByType.map(one => ({ name: one.name, tokens: one.callTokens + one.resultTokens }))).slice(0, 8) : [],
  }
}

/** 297900 -> «297,9K». */
export const migliaia = (n: number): string => (n < 1000 ? String(Math.round(n)) : `${(n / 1000).toFixed(1).replace('.', ',').replace(',0', '')}K`)

export function daQuanto(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'adesso'
  if (minutes < 60) return minutes === 1 ? 'un minuto fa' : `${minutes} minuti fa`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours === 1 ? 'un’ora fa' : `${hours} ore fa`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'ieri' : `${days} giorni fa`
}
