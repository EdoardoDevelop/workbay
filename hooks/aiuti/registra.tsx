// Aiuti intorno alla casella: richieste pronte, «Chiedi su questo» e «Bentornato».
// Un clic scrive nella casella, non invia mai. Nessuna chiamata al modello.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Aiuti, Ripresa } from '../../types'
import { vociFilo } from '../filo/registra'
import { citazione, consigliOf, DOPO, fermaDa, ripresaOf } from './regole'

const NONE: Aiuti = { tips: [], back: 0 }
const helpsOn = atom({ plugin: 'workbay', key: 'helpsOn' } as const, true)
const helps = atom({ plugin: 'workbay', key: 'helps' } as const, NONE, { shape: 'helps-1' })
/** Viaggia con la conversazione, non in un archivio a parte: cancellata lei, sparisce. */
const last = atom({ plugin: 'workbay', key: 'last' } as const, null as Ripresa | null, { shape: 'last-1' })

let question = ''
let files: string[] = []
let isAsking = false
let waits = 0

/** Fa comparire «Bentornato» quando e' passato abbastanza dall'ultima risposta. */
async function watch($: EngineInterface, at: number) {
  const mine = ++waits
  const left = at + DOPO - (await $.clock.now())
  if (left > 0) await $.clock.sleep(left)
  // Poi ogni ora, finche' nessuno scrive o lo chiude: il tempo mostrato resta vero.
  while (mine === waits) {
    const now = await $.clock.now()
    await update($, helps, (): Aiuti => ({ tips: [], back: now - at }))
    await $.clock.sleep(3600_000)
  }
}
function watchLater($: EngineInterface, at: number) { void watch($, at).catch(() => undefined) }

export async function startAiuti($: EngineInterface) {
  const stored = await $.store.get('helpsOn')
  await update($, helpsOn, () => stored !== false)
  await update($, helps, () => NONE)
  const before = await read($, last)
  if (before) watchLater($, before.at)
}

// Il motore ammette un solo aggancio per questi eventi: li chiamano temi/registra.tsx e attivita.tsx.
export const onDomanda = (text: string) => { question = text }

export async function onInizio($: EngineInterface) {
  waits++
  files = []
  isAsking = false
  await update($, helps, () => NONE)
}

export function onStrumento(tool: string, input: Record<string, unknown>, ok: boolean) {
  const path = input.file_path
  if (ok && (tool === 'Edit' || tool === 'Write') && typeof path === 'string' && !files.includes(path)) files = [...files, path]
  // L'app mostra gia' una sua domanda coi pulsanti: i nostri sarebbero un doppione.
  if (tool === 'mcp__ccd_turn__wrap_up' && typeof input.ask === 'string') isAsking = true
}

export async function onFine($: EngineInterface, answer: string, reason: string) {
  const at = await $.clock.now()
  const tips = isAsking ? [] : consigliOf({ answer, files, reason })
  await update($, helps, (): Aiuti => ({ tips: tips.map(([label, text]) => ({ label, text })), back: 0 }))
  const mine = ripresaOf(at, question, answer, files)
  await update($, last, () => mine, { lasts: 'transcript' })
  watchLater($, at)
}

export function registerAiuti(on: Parameters<Register>[0]) {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, helps)
    const before = await read($, last)
    const isBack = now.back > 0 && before !== null
    if (e.surface !== 'desktop' || e.props.hasSurvey || e.props.isWorking || e.props.view.agentId !== undefined || (now.tips.length === 0 && !isBack) || !(await read($, helpsOn))) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const close = <Button key="aiuti-chiudi" plain dimColor label="✕" onPress={async () => {
      if (isBack) waits++
      await update($, helps, () => NONE)
    }} />
    const fill = (text: string) => async () => { await $.prompt.fill({ text, mode: 'insert' }) }

    if (isBack) {
      const line = (name: string, text: string) => text !== '' && (
        <Box gap={1}>
          <Box width={13} flexShrink={0}><Text size="footnote" dimColor>{name}</Text></Box>
          <Box flexGrow={1} flexShrink={1}><Text size="footnote" color={name === 'Ancora aperto' ? 'warning' : undefined} wrap="truncate-end">{text}</Text></Box>
        </Box>
      )
      return (
        <Box flexDirection="column" gap={0.5} borderStyle="round" backgroundColor="userMessageBackground">
          <Box position="relative" justifyContent="space-between" alignItems="center" gap={1}>
            <Text weight="semibold">{`Bentornato: questa conversazione è ferma ${fermaDa(now.back)}`}</Text>
            {close}
          </Box>
          {line('Avevi chiesto', before.question)}
          {line('Claude', before.answer)}
          {line('File cambiati', before.files.join(', '))}
          {line('Ancora aperto', before.open)}
          <Box position="relative"><Button key="aiuti-riassumi" label="Fammi il punto" onPress={fill('Fammi il punto: che cosa abbiamo fatto, che cosa manca e qual è il prossimo passo.')} /></Box>
        </Box>
      )
    }
    return (
      <Box position="relative" gap={1} alignItems="center" flexWrap="wrap">
        {now.tips.map((tip, i) => <Button key={`aiuto-${i}`} label={tip.label} onPress={fill(tip.text)} />)}
        {close}
      </Box>
    )
  })

  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const picked = e.props.selection?.text.trim() ?? ''
    if (e.surface !== 'desktop') return next(e)
    const star = await vociFilo($, $.ui.resolve(e), e.props)
    const hasTips = picked !== '' && (await read($, helpsOn))
    if (!star && !hasTips) return next(e)
    const { Box, Button } = $.ui.resolve(e)
    if (!hasTips) return <Box flexDirection="column">{star}</Box>
    return (
      <Box flexDirection="column">
        <Button key="chiedi" onPress={async () => { await $.prompt.fill({ text: citazione(picked), mode: 'insert' }) }}>Chiedi su questo</Button>
        <Button key="spiega" onPress={async () => { await $.prompt.fill({ text: `${citazione(picked)}Spiegami questo pezzo in parole semplici.`, mode: 'insert' }) }}>Spiega in parole semplici</Button>
        {star}
      </Box>
    )
  })
}
