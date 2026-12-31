// Quanto e' pieno il contesto della conversazione e che cosa lo riempie, nella pagina iniziale del pannello.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement } from 'claude-code'

import type { Contesto, ContestoVista } from '../../types'
import { pezzi } from '../quieta'
import { daQuanto, migliaia, riduci } from './dati'

const PANE = 'workbay'
const ctx = atom({ plugin: 'workbay', key: 'ctx' } as const, null as Contesto | null, { shape: 'ctx-1' })
const ctxView = atom({ plugin: 'workbay', key: 'ctxView' } as const, { open: '', isBusy: false, note: '', compactedAt: 0 } as ContestoVista, { shape: 'ctxview-1' })

const YES = 'Comprimi'
const NO = 'Annulla'

/** Rilegge il contesto. La stima si fa sul PC; il conto preciso manda una richiesta per strumento, e parte solo dal pulsante. */
export async function aggiornaContesto($: EngineInterface, isExact = false) {
  try {
    const { context } = await $.session.usage({ breakdown: isExact ? 'full' : 'summary' })
    const found = context.breakdown
    if (found) await update($, ctx, () => riduci(found, isExact))
  } catch {
    // Restano i valori di prima.
  }
}

async function busy($: EngineInterface, work: () => Promise<string>) {
  if ((await read($, ctxView)).isBusy) return
  await update($, ctxView, (old): ContestoVista => ({ ...old, isBusy: true, note: '' }))
  let note = ''
  try { note = await work() } catch { note = 'Non riuscito: riprova quando Claude ha finito di rispondere.' }
  await update($, ctxView, (old): ContestoVista => ({ ...old, isBusy: false, note }))
}

async function compress($: EngineInterface) {
  const answer = await $.ui
    .ask('Comprimere questa conversazione?\n\nClaude riassume i messaggi meno recenti e continua dal riassunto: qualche dettaglio può andare perso.', { options: [YES, NO], header: 'Contesto' })
    .catch(() => NO)
  if (answer !== YES) return
  await busy($, async () => {
    const done = await $.session.compact()
    if (done.messages === undefined) return `Non compressa: ${done.skip}`
    await aggiornaContesto($)
    return ''
  })
}

/** All'avvio: un ricaricamento puo' aver interrotto un'attesa. */
export async function startContesto($: EngineInterface) {
  await update($, ctxView, (old): ContestoVista => ({ ...old, isBusy: false, note: '' }))
  if ((await $.ui.panes()).some(pane => pane.id === PANE)) await aggiornaContesto($)
}

/** Dopo ogni risposta, se il pannello e' aperto. Il motore ammette un solo aggancio alla misura: lo tiene Attivita'. */
export async function onMisura($: EngineInterface, changed: readonly string[]) {
  if (changed.includes('context') && (await $.ui.panes()).some(pane => pane.id === PANE)) await aggiornaContesto($)
}

export function registerContesto(on: Parameters<Register>[0]) {
  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    if (e.trigger !== 'precompute' && e.agentId === undefined && done.messages !== undefined) {
      // Segnare l'ora non deve mai fermare la compattazione.
      try {
        const at = await $.clock.now()
        await update($, ctxView, (old): ContestoVista => ({ ...old, compactedAt: at }))
      } catch {
        // Manca solo «compattato N minuti fa».
      }
    }
    return done
  })
}

/** Il riquadro della pagina iniziale. */
export async function drawContesto($: EngineInterface, elements: Elements['desktop']) {
  const { Box, Text, Button } = elements
  const { apri, piccolo } = pezzi(elements, true)
  const now = await read($, ctx)
  const { open, isBusy, note, compactedAt } = await read($, ctxView)
  if (!now) {
    return (
      <Box justifyContent="space-between" alignItems="center" borderStyle="round" backgroundColor="userMessageBackground">
        <Text weight="semibold">Contesto</Text>
        <Button key="ctx-read" label="Leggi" onPress={() => aggiornaContesto($)} />
      </Box>
    )
  }
  const share = (tokens: number) => (100 * tokens) / Math.max(1, now.max)
  const part = (tokens: number) => `${share(tokens).toFixed(1).replace('.', ',')}%`
  const left = now.limit > 0 ? Math.max(0, now.limit - now.total) : 0
  const isTight = now.limit > 0 && left < now.max * 0.1
  const used = now.rows.filter(row => row.kind === 'used')
  const rest = now.rows.filter(row => row.kind === 'free' || row.kind === 'buffer')
  const later = now.rows.filter(row => row.kind === 'deferred')
  const line = (row: { name: string; tokens: number }, key: string, hex?: string, isOutside = false) => (
    <Box key={key} gap={1} alignItems="center">
      {hex && <Box width={0.8} height={0.5} flexShrink={0} backgroundColor={hex} />}
      <Box flexGrow={1} flexShrink={1}><Text size="caption" wrap="truncate-end">{row.name}</Text></Box>
      <Text size="caption" tabular dimColor>{migliaia(row.tokens)}{isOutside ? '' : ` · ${part(row.tokens)}`}</Text>
    </Box>
  )
  const toggle = (id: ContestoVista['open'], label: string) => (
    <Button
      key={`ctx-${id}`} label={label} plain
      onPress={() => update($, ctxView, (old): ContestoVista => ({ ...old, open: old.open === id ? 'all' : id }))}
    >
      <Text size="caption" weight="medium">{open === id ? '▾' : '▸'} {label}</Text>
    </Button>
  )
  const group = (id: 'talk' | 'servers' | 'skills' | 'later', label: string, body: RenderElement[]) =>
    body.length > 0 && (
      <Box key={`group-${id}`} flexDirection="column" gap={0.3}>
        <Box>{toggle(id, label)}</Box>
        {open === id && <Box flexDirection="column" gap={0.3} paddingLeft={1}>{body}</Box>}
      </Box>
    )

  const isOpen = open !== ''
  return (
    <Box flexDirection="column" gap={0.7} borderStyle="round" backgroundColor="userMessageBackground">
      <Box justifyContent="space-between" alignItems="center" gap={1}>
        <Text weight="semibold">Contesto <Text size="footnote" color={isTight ? 'warning' : '#5b8def'}>{now.percent}%</Text></Text>
        <Text size="caption" tabular dimColor>{now.isExact ? '' : '≈ '}{migliaia(now.total)} / {migliaia(now.max)}</Text>
      </Box>
      <Box width="100%" height={0.3} backgroundColor="promptBorder">
        {used.map(row => <Box key={`bar-${row.id}`} width={`${Math.max(0, Math.round(share(row.tokens)))}%`} height={0.3} backgroundColor={row.hex} />)}
      </Box>
      <Text size="caption" color={isTight ? 'warning' : undefined} dimColor={!isTight}>
        {now.limit > 0 ? `${migliaia(left)} prima della compattazione automatica` : 'Compattazione automatica spenta'}
        {compactedAt > 0 ? ` · compattato ${daQuanto((await $.clock.now()) - compactedAt)}` : ''}
      </Text>
      {note !== '' && <Text size="caption" color="warning">{note}</Text>}
      <Box justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap">
        {apri('ctx-more', 'Dettagli', isOpen, () => update($, ctxView, (old): ContestoVista => ({ ...old, open: old.open === '' ? 'all' : '' })))}
        {piccolo('ctx-compact', isBusy ? 'Attendi…' : 'Comprimi…', () => compress($))}
      </Box>
      {isOpen && (
        <Box flexDirection="column" gap={0.3}>
          {used.map(row => line(row, `row-${row.id}`, row.hex))}
          {rest.map(row => line(row, `row-${row.id}`, row.hex))}
        </Box>
      )}
      {isOpen && (
        <Box flexDirection="column" gap={0.3}>
          {group('talk', 'Che cosa riempie i messaggi', [
            ...now.talk.map(row => line(row, `talk-${row.name}`)),
            ...(now.tools.length > 0 ? [<Text key="tools-title" size="caption" dimColor weight="medium">Per strumento</Text>] : []),
            ...now.tools.map(row => line(row, `tool-${row.name}`)),
          ])}
          {group('servers', 'Strumenti MCP caricati', now.servers.map(row => line({ ...row, name: `${row.name} (${row.count})` }, `server-${row.name}`)))}
          {group('skills', 'Skill', now.skills.map(row => line(row, `skill-${row.name}`)))}
          {group('later', 'A richiesta, fuori dal conto', later.map(row => line(row, `later-${row.id}`, undefined, true)))}
        </Box>
      )}
      {isOpen && <Box>{piccolo('ctx-exact', 'Conta con precisione', () => busy($, async () => { await aggiornaContesto($, true); return '' }))}</Box>}
    </Box>
  )
}
