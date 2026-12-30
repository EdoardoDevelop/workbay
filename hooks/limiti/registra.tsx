// I limiti di utilizzo del piano. L'ultima lettura si conserva: una sessione nuova la mostra prima della sua prima risposta.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, SessionRateLimit } from 'claude-code'

import type { Limiti } from '../../types'
import { leggi, righe } from './dati'

const STORE = 'limits'
const ALL = 'https://claude.ai/settings/usage'
const BLUE = '#5b8def'
const LEVEL = { ok: BLUE, warning: '#e09f3e', error: '#e5484d' }
const limits = atom({ plugin: 'workbay', key: 'limits' } as const, null as Limiti | null, { shape: 'limits-1' })
const limitsOn = atom({ plugin: 'workbay', key: 'limitsOn' } as const, true)

export async function startLimiti($: EngineInterface) {
  const stored = await $.store.get('limitsOn')
  await update($, limitsOn, () => stored !== false)
}

export async function accendiLimiti($: EngineInterface, value: boolean) {
  await update($, limitsOn, () => value)
  await $.store.set('limitsOn', value)
}

/** Dopo ogni risposta. */
export async function onLimiti($: EngineInterface, from: readonly SessionRateLimit[]) {
  if (from.length === 0) return
  const now = leggi(from, await $.clock.now())
  await update($, limits, () => now)
  await $.store.set(STORE, now)
}

/** All'apertura: vale la lettura piu' recente, anche se l'ha fatta un'altra sessione. */
export async function aggiornaLimiti($: EngineInterface) {
  const stored = (await $.store.get(STORE)) as Limiti | undefined
  if (stored && Array.isArray(stored.windows)) {
    await update($, limits, old => (old && old.at >= stored.at ? old : stored))
    return
  }
  await onLimiti($, (await $.session.usage()).rateLimits)
}

export async function drawLimiti($: EngineInterface, elements: Elements['desktop']) {
  if (!(await read($, limitsOn))) return false
  const { Box, Text, Link } = elements
  const now = await read($, limits)
  const rows = now ? righe(now, await $.clock.now()) : []
  return (
    <Box flexDirection="column" gap={0.7} borderStyle="round" backgroundColor="userMessageBackground">
      <Box justifyContent="space-between" alignItems="center" gap={1}>
        <Text size="footnote" weight="semibold">Limiti del piano</Text>
        <Text size="caption"><Link href={ALL} label="Vedi tutti →" /></Text>
      </Box>
      {rows.length === 0 && <Text size="caption" dimColor>Compaiono dopo la prossima risposta di Claude.</Text>}
      {rows.map(row => {
        const level = row.percent >= 90 ? 'error' : row.percent >= 75 ? 'warning' : 'ok'
        return (
          <Box key={`limit-${row.kind}`} flexDirection="column" gap={0.3}>
            <Box justifyContent="space-between" columnGap={1} flexWrap="wrap">
              <Text size="caption">{row.name}</Text>
              <Text size="caption" tabular>
                <Text dimColor>{row.note}{row.note ? '  ' : ''}</Text>
                <Text color={level === 'ok' ? undefined : level}>{row.percent}%</Text>
              </Text>
            </Box>
            <Box width="100%" height={0.3} backgroundColor="promptBorder">
              <Box width={`${Math.min(100, Math.max(0, row.percent))}%`} height={0.3} backgroundColor={LEVEL[level]} />
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}
