import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register } from 'claude-code'

import { onFine, onInizio, onStrumento } from './aiuti/registra'
import { onBarraDopo, onBarraFine, onBarraInizio, onBarraPrima, onBarraRipetuti } from './barra/registra'
import { drawSegnalati, onControllo, onControlloFine } from './controllo/registra'
import { onDocumentiFine } from './documenti/registra'
import { onFiloFine, onFiloInizio } from './filo/registra'
import { onSottoagenteEsito, onSottoagenteFine, onSottoagenteParte, onSottoagentePasso } from './sottoagenti/registra'
import { onSospesiFine, onSospesiInizio } from './sospesi/registra'
import { onRisposta, onTurno } from './impara/impara'
import { mostra } from './impara/registra'
import type { Attivita, Modifica, Passo, Uso, View } from '../types'
import { pezzi, RIQUADRO } from './quieta'
import { segnaRipetuti } from './passaggi/registra'
import { onMisura } from './contesto/registra'
import { onLimiti } from './limiti/registra'

const PANE = 'workbay'
const EMPTY: Attivita = { steps: [], files: [], open: '', isBusy: false, usage: null }
const view = atom({ plugin: 'workbay', key: 'view' } as const, 'home' as View, { shape: 'view-1' })
const activity = atom({ plugin: 'workbay', key: 'activity' } as const, EMPTY, { shape: 'activity-1' })
let nextId = 1
/** I tentativi non riusciti di questa risposta, per chiamata: se la stessa poi riesce non sono piu' errori. */
const mancati = new Map<string, { step: number; bar: number; use: string }[]>()

/** La stessa chiamata: per un comando conta il comando, non la descrizione. */
export const chiaveOf = (tool: string, input: Record<string, unknown>): string => {
  const { tool_use_id: _id, agentId, ...rest } = input
  return JSON.stringify([agentId ?? '', tool, tool === 'Bash' || tool === 'PowerShell' ? input.command : rest])
}

async function onEsito($: EngineInterface, key: string, ok: boolean, one: { step: number; bar: number; use: string }) {
  const before = mancati.get(key) ?? []
  if (!ok) { mancati.set(key, [...before, one]); return }
  if (before.length === 0) return
  mancati.delete(key)
  const steps = before.map(old => old.step)
  await update($, activity, (old): Attivita => ({ ...old, steps: old.steps.map(step => (steps.includes(step.id) ? { ...step, phase: 'redone' as const } : step)) }))
  await onBarraRipetuti($, before.map(old => old.bar))
  await segnaRipetuti($, before.map(old => old.use).filter(use => use !== ''))
}

const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path
const cut = (text: string, max = 90) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/** Una riga che dice che cosa fa uno strumento. */
export const describe = (tool: string, input: Record<string, unknown>): string => {
  const of = (name: string) => (typeof input[name] === 'string' ? (input[name] as string) : '')
  const file = nameOf(of('file_path') || of('notebook_path') || of('path'))
  switch (tool) {
    case 'Read': return `Legge ${file}`
    case 'Edit': case 'NotebookEdit': return `Modifica ${file}`
    case 'Write': return `Scrive ${file}`
    case 'Bash': case 'PowerShell': return cut(of('description') || of('command'))
    case 'Grep': case 'Glob': return `Cerca ${cut(of('pattern'), 60)}`
    case 'WebSearch': return `Cerca sul web: ${cut(of('query'), 70)}`
    case 'WebFetch': return `Legge ${cut(of('url'), 70)}`
    case 'Agent': return `Sottoagente: ${cut(of('description'), 70)}`
    case 'Skill': return `Abilità: ${of('skill')}`
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool)
  return mcp ? `${mcp[1]!.replace(/_/g, ' ')}: ${mcp[2]!.replace(/_/g, ' ')}` : tool
}

type Hunk = { oldStart: number; newStart: number; lines: string[] }
const MAX_LINES = 80

/** Le righe cambiate di un file, come le disegna `Code` con format 'diff'; il troppo lungo si ferma a 80 righe. */
export const changeOf = (tool: string, input: Record<string, unknown>, result: unknown): Omit<Modifica, 'path'> | undefined => {
  const out = result as { structuredPatch?: Hunk[]; type?: string } | null | undefined
  let hunks = Array.isArray(out?.structuredPatch) ? out.structuredPatch : []
  if (hunks.length === 0 && tool === 'Write' && out?.type === 'create' && typeof input.content === 'string') {
    hunks = [{ oldStart: 0, newStart: 1, lines: input.content.replace(/\n$/, '').split('\n').map(line => `+${line}`) }]
  }
  if (hunks.length === 0) return undefined
  const all = hunks.flatMap(hunk => hunk.lines)
  let room = MAX_LINES
  const parts: string[] = []
  for (const hunk of hunks) {
    const lines = hunk.lines.filter(line => !line.startsWith('\\')).slice(0, room)
    if (lines.length === 0) break
    room -= lines.length
    const olds = lines.filter(line => !line.startsWith('+')).length
    const news = lines.filter(line => !line.startsWith('-')).length
    // I caratteri di controllo farebbero rifiutare il disegno.
    parts.push(`@@ -${hunk.oldStart},${olds} +${hunk.newStart},${news} @@`, ...lines.map(line => line.slice(0, 400).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')))
  }
  return {
    added: all.filter(line => line.startsWith('+')).length,
    removed: all.filter(line => line.startsWith('-')).length,
    patch: parts.join('\n'),
    isCut: all.length > MAX_LINES,
  }
}

async function start($: EngineInterface, tool: string, input: Record<string, unknown>, isHelper: boolean): Promise<number> {
  const id = nextId++
  const step: Passo = { id, text: describe(tool, input), phase: 'running', isHelper, seconds: 0 }
  await update($, activity, (old): Attivita => ({ ...old, steps: [...old.steps, step].slice(-30) }))
  return id
}

async function finish($: EngineInterface, id: number, ok: boolean, seconds: number, change?: Modifica) {
  await update($, activity, (old): Attivita => {
    const before = change && old.files.find(one => one.path === change.path)
    return {
      ...old,
      steps: old.steps.map(one => (one.id === id ? { ...one, phase: ok ? ('ok' as const) : ('failed' as const), seconds } : one)),
      files: change
        ? [
          { ...change, added: change.added + (before?.added ?? 0), removed: change.removed + (before?.removed ?? 0) },
          ...old.files.filter(one => one.path !== change.path),
        ].slice(0, 40)
        : old.files,
    }
  })
}

type Measured = {
  context: { percent?: number }
  rateLimits: readonly { kind: string; percentUsed: number; resetsAt?: string }[]
  cost?: { usd: number }
}
const usageOf = (from: Measured): Uso => ({
  context: from.context.percent ?? 0,
  limits: from.rateLimits
    .filter(one => one.kind === 'five_hour' || one.kind === 'seven_day')
    .map(one => ({ kind: one.kind as 'five_hour' | 'seven_day', percent: Math.round(one.percentUsed), resetsAt: one.resetsAt ?? '' })),
  usd: from.cost?.usd ?? 0,
})

export async function openAttivita($: EngineInterface) {
  await update($, view, (): View => 'activity')
  const usage = await $.session.usage().catch(() => undefined)
  if (usage) await update($, activity, (old): Attivita => ({ ...old, usage: usageOf(usage) }))
}

const two = (value: number) => String(value).padStart(2, '0')
const when = (iso: string, kind: string) => {
  const at = new Date(iso)
  if (iso === '' || Number.isNaN(at.getTime())) return ''
  const time = `${two(at.getHours())}:${two(at.getMinutes())}`
  return kind === 'five_hour' ? `riparte alle ${time}` : `riparte il ${at.getDate()}/${at.getMonth() + 1} alle ${time}`
}

/** All'avvio della sessione: il motore ammette un solo aggancio, quello di register.tsx. */
export async function startAttivita($: EngineInterface) {
  await update($, activity, (old): Attivita => ({
    ...old, isBusy: false, steps: old.steps.filter(one => one.phase !== 'running'),
  }))
  nextId = Math.max(0, ...(await read($, activity)).steps.map(one => one.id)) + 1
  await $.command.register({ name: 'attivita', description: 'Mostra dal vivo che cosa fa Claude, i file cambiati e i limiti', immediate: true })
}

export function registerAttivita(on: Parameters<Register>[0]) {
  on('command.run', { command: 'attivita' }, async $ => {
    await openAttivita($)
    await $.ui.open({ id: PANE, title: 'Workbay', focus: true })

    return { text: 'Attività aperta.' }
  })

  // La chiamata passa com'e' e il suo esito torna com'e'; solo un comando pericoloso puo' fermarsi prima, a una domanda.
  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    const tool = String(e.tool)
    const began = await $.clock.now()
    const id = await start($, tool, input, typeof input.agentId === 'string').catch(() => 0)
    const bar = typeof input.agentId === 'string' ? 0 : await onBarraPrima($, tool, input).catch(() => 0)
    const key = chiaveOf(tool, input)
    const mine = { step: id, bar, use: typeof input.tool_use_id === 'string' ? input.tool_use_id : '' }
    const agent = typeof input.agentId === 'string' ? input.agentId : ''
    if (agent !== '') await onSottoagentePasso($, agent, tool, input).catch(() => undefined)
    const seconds = async () => Math.round((await $.clock.now()) - began) / 1000
    try {
      // Un comando pericoloso non confermato non arriva all'app.
      const stop = await onControllo($, tool, input)
      const answer: Awaited<ReturnType<typeof next>> = stop ?? await next(e)
      const ok = answer.deny === undefined && answer.isError !== true
      const path = typeof input.file_path === 'string' ? input.file_path : ''
      const change = ok && path !== '' && (tool === 'Edit' || tool === 'Write') ? changeOf(tool, input, answer.result) : undefined
      await finish($, id, ok, await seconds(), change && { path, ...change }).catch(() => undefined)
      await onControlloFine($, tool, input, ok).catch(() => undefined)
      await onBarraDopo($, bar, tool, ok, answer.result ?? answer.deny, change && { path, added: change.added, removed: change.removed }).catch(() => undefined)
      await onEsito($, key, ok, mine).catch(() => undefined)
      if (agent !== '') await onSottoagenteEsito($, agent, tool, ok).catch(() => undefined)
      if (typeof input.agentId !== 'string') onStrumento(tool, input, ok)
      return answer
    } catch (error) {
      await finish($, id, false, await seconds()).catch(() => undefined)
      await onControlloFine($, tool, input, false).catch(() => undefined)
      await onBarraDopo($, bar, tool, false, String(error)).catch(() => undefined)
      await onEsito($, key, false, mine).catch(() => undefined)
      if (agent !== '') await onSottoagenteEsito($, agent, tool, false).catch(() => undefined)
      throw error
    }
  })

  on('turn.start', async ($, e, next) => {
    if ((e as { agentId?: string }).agentId === undefined) {
      onTurno(e.text)
      mancati.clear()
      await update($, activity, (old): Attivita => ({ ...old, isBusy: true }))
      await onInizio($)
      await onBarraInizio($).catch(() => undefined)
      await onFiloInizio($, e.text).catch(() => undefined)
      await onSospesiInizio($).catch(() => undefined)
    } else {
      await onSottoagenteParte($, e.agentId!).catch(() => undefined)
    }
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      await update($, activity, (old): Attivita => ({ ...old, isBusy: false }))
      await onBarraFine($, e.reason, e.durationMs).catch(() => undefined)
      onFiloFine($)
      onSospesiFine($)
      onDocumentiFine($)
      if (!e.isAborted) await onFine($, e.answer, e.reason)
      onRisposta($, e.isAborted ? '' : e.answer, e.reason, saved => mostra($, saved))
    } else {
      await onSottoagenteFine($, e.agentId, e.reason, e.answer, e.durationMs).catch(() => undefined)
    }
    return next(e)
  })
  on('session.measure', async ($, e, next) => {
    await onMisura($, e.changed).catch(() => undefined)
    await onLimiti($, e.rateLimits).catch(() => undefined)
    await update($, activity, (old): Attivita => ({ ...old, usage: usageOf(e) }))
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if ((await read($, view)) !== 'activity') return next(e)
    const { Box, Text, Button, Code } = $.ui.resolve(e)
    const { testa, pillola, elenco, occhiello, segno } = pezzi($.ui.resolve(e) as Elements['desktop'], e.surface !== 'terminal')
    const now = await read($, activity)
    const running = now.steps.filter(one => one.phase === 'running')
    const past = now.steps.filter(one => one.phase !== 'running').reverse().slice(0, 12)
    const level = (percent: number) => (percent >= 90 ? 'error' : percent >= 75 ? 'warning' : undefined)
    const bar = (name: string, percent: number, note: string) => (
      <Box key={`bar-${name}`} flexDirection="column" gap={0.4}>
        <Box justifyContent="space-between" gap={1} flexWrap="wrap">
          <Text size="footnote" weight="medium">{name}</Text>
          <Text size="caption" tabular color={level(percent)} dimColor={!level(percent)}>{percent}%{note === '' ? '' : ` · ${note}`}</Text>
        </Box>
        <Box width="100%" height={0.3} backgroundColor="promptBorder">
          <Box width={`${Math.min(100, Math.max(0, percent))}%`} height={0.3} backgroundColor={level(percent) ?? '#5b8def'} />
        </Box>
      </Box>
    )

    const file = (one: Modifica) => (
      <Box key={`file-${one.path}`} flexDirection="column">
        <Button
          key={`open-${one.path}`} plain label={`${nameOf(one.path)}: ${one.added} righe aggiunte, ${one.removed} tolte`}
          onPress={() => update($, activity, (old): Attivita => ({ ...old, open: old.open === one.path ? '' : one.path }))}
        >
          <Box key={`card-${one.path}`} width="100%" gap={1} alignItems="center" paddingX={1.5} paddingY={0.5} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
            {segno(now.open === one.path ? 'giu' : 'avanti')}
            <Box flexGrow={1} flexShrink={1}><Text size="footnote" weight="medium" wrap="truncate-end">{nameOf(one.path)}</Text></Box>
            <Text size="footnote" tabular color="success">+{one.added}</Text>
            <Text size="footnote" tabular color="error">−{one.removed}</Text>
          </Box>
        </Button>
        {now.open === one.path && (
          <Box flexDirection="column" gap={0.5} paddingX={1.5} paddingBottom={0.6}>
            <Text dimColor size="caption" wrap="truncate-start">{one.path}</Text>
            <Code source={one.patch} format="diff" path={one.path} />
            {one.isCut && <Text dimColor size="caption">Mostro solo le prime 80 righe.</Text>}
          </Box>
        )}
      </Box>
    )

    return (
      <Box flexDirection="column" gap={1.2}>
        {testa('Attività', () => update($, view, (): View => 'home'), { right: now.isBusy ? pillola('Claude sta lavorando', 'ok', true) : pillola('In attesa') })}
        <Box flexDirection="column" gap={1} {...RIQUADRO}>
          {now.usage === null && <Text dimColor size="footnote">I consumi compaiono dopo la prima risposta.</Text>}
          {now.usage && bar('Contesto della chat', now.usage.context, '')}
          {now.usage?.limits.map(one => bar(one.kind === 'five_hour' ? 'Limite 5 ore' : 'Limite 7 giorni', one.percent, when(one.resetsAt, one.kind)))}
          {now.usage && now.usage.usd > 0 && (
            <Text dimColor size="caption">Valore a listino: circa {now.usage.usd.toFixed(2).replace('.', ',')} $. Con un abbonamento non è un addebito.</Text>
          )}
        </Box>
        {now.files.length > 0 && (
          <Box flexDirection="column" gap={0.6}>
            {occhiello(`File cambiati  ${now.files.length}`)}
            {elenco('files', now.files.map(file))}
          </Box>
        )}
        {await drawSegnalati($, $.ui.resolve(e) as Elements['desktop'], e.surface !== 'terminal')}
        <Box flexDirection="column" gap={0.7}>
          {occhiello('Passi')}
          {now.steps.length === 0 && <Text dimColor size="footnote">Qui compare ogni file letto, comando eseguito e ricerca.</Text>}
          {[...running, ...past].map(one => (
            <Box key={`step-${one.id}`} gap={1} alignItems="center" paddingLeft={one.isHelper ? 2 : 0}>
              <Text size="footnote" color={one.phase === 'ok' ? 'success' : one.phase === 'failed' ? 'error' : one.phase === 'redone' ? undefined : 'warning'} dimColor={one.phase === 'redone'}>
                {one.phase === 'running' ? '●' : one.phase === 'ok' ? '✓' : one.phase === 'redone' ? '↻' : '✗'}
              </Text>
              <Box flexGrow={1} flexShrink={1}><Text size="footnote" weight={one.phase === 'running' ? 'semibold' : undefined} wrap="truncate-end">{one.isHelper ? '↳ ' : ''}{one.text}</Text></Box>
              {one.phase === 'running' && <Text color="warning" size="caption">In corso</Text>}
              {one.phase === 'redone' && <Text dimColor size="caption">Ripetuto, poi riuscito</Text>}
              {one.phase !== 'running' && one.seconds >= 1 && <Text dimColor size="caption" tabular>{Math.round(one.seconds)} s</Text>}
            </Box>
          ))}
        </Box>
      </Box>
    )
  })
}
