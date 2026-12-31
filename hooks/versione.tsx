// Dice quando su GitHub c'e' una versione nuova e la installa con un clic. Chiede solo il numero di versione: non manda nulla.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface } from 'claude-code'

import type { Versione } from '../types'

const LATEST = 'https://raw.githubusercontent.com/EdoardoDevelop/workbay/main/.claude-plugin/plugin.json'
const CHANGES = 'https://github.com/EdoardoDevelop/workbay/blob/main/CHANGELOG.md'
const EVERY = 6 * 3_600_000
// Testi fissi: nel comando non entra nulla di quello che arriva dalla rete.
const COMMANDS = ['claude plugin marketplace update workbay', 'claude plugin update workbay@workbay']

const release = atom({ plugin: 'workbay', key: 'release' } as const, { current: '', latest: '', phase: 'idle' } as Versione, { shape: 'release-1' })
const updatesOn = atom({ plugin: 'workbay', key: 'updatesOn' } as const, true)

const numbers = (text: string) => (/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(text) ? text.split('.').map(Number) : undefined)
/** Vero se `latest` e' piu' nuova. Un numero scritto male non e' mai piu' nuovo. */
export function isNuova(latest: string, current: string): boolean {
  const a = numbers(latest)
  const b = numbers(current)
  if (!a || !b) return false
  const at = a.findIndex((value, i) => value !== b[i])
  return at >= 0 && a[at]! > b[at]!
}

const versionOf = (text: string): string => {
  const found = (JSON.parse(text) as { version?: unknown }).version
  return typeof found === 'string' && numbers(found) ? found : ''
}

/** Al massimo ogni sei ore, fra tutte le sessioni. Senza rete non succede nulla. */
export async function cercaVersione($: EngineInterface, isAsked = false) {
  try {
    const current = versionOf(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))
    const kept = (await $.store.get('release')) as { at?: number; latest?: string } | undefined
    let latest = typeof kept?.latest === 'string' ? kept.latest : ''
    await update($, release, (): Versione => ({ current, latest, phase: 'idle' }))
    if (!(await read($, updatesOn))) return
    const now = await $.clock.now()
    if (!isAsked && now - (kept?.at ?? 0) < EVERY) return
    const { ok, text } = await $.http.fetch(LATEST, { timeoutMs: 10_000 })
    if (ok) latest = versionOf(text) || latest
    await $.store.set('release', { at: now, latest })
    await update($, release, (): Versione => ({ current, latest, phase: 'idle' }))
  } catch {
    // Si riprova alla prossima sessione.
  }
}

export async function startVersione($: EngineInterface) {
  const stored = await $.store.get('updatesOn')
  await update($, updatesOn, () => stored !== false)
  void cercaVersione($)
}

export async function accendiVersione($: EngineInterface, value: boolean) {
  await update($, updatesOn, () => value)
  await $.store.set('updatesOn', value)
  if (value) await cercaVersione($, true)
}

async function install($: EngineInterface) {
  if ((await read($, release)).phase === 'running') return
  await update($, release, (old): Versione => ({ ...old, phase: 'running' }))
  let phase: Versione['phase'] = 'done'
  try {
    const { platform } = await $.session.info()
    for (const command of COMMANDS) {
      const argv = platform === 'windows' ? ['cmd.exe', '/d', '/c', command] : command.split(' ')
      const { exitCode } = await $.process.run(argv, { timeoutMs: 120_000 })
      if (exitCode !== 0) { phase = 'failed'; break }
    }
  } catch {
    phase = 'failed'
  }
  await update($, release, (old): Versione => ({ ...old, phase }))
}

/** In cima alla pagina iniziale, solo quando c'e' una versione nuova. */
export async function drawVersione($: EngineInterface, elements: Elements['desktop']) {
  const { Box, Text, Button, Link } = elements
  const now = await read($, release)
  if (!(await read($, updatesOn)) || !isNuova(now.latest, now.current)) return false
  return (
    <Box flexDirection="column" gap={0.6} borderStyle="round" backgroundColor="userMessageBackground">
      <Box justifyContent="space-between" alignItems="center" gap={1}>
        <Box flexDirection="column" flexShrink={1}>
          <Text size="footnote" weight="semibold">È uscita la versione {now.latest}</Text>
          <Text size="caption" dimColor>Ora hai la {now.current}</Text>
        </Box>
        <Box gap={1.2} alignItems="center" flexShrink={0}>
          <Text size="footnote"><Link href={CHANGES} label="Novità →" /></Text>
          {now.phase !== 'done' && <Button key="release-install" variant="primary" label={now.phase === 'running' ? 'Attendi…' : 'Aggiorna'} onPress={() => install($)} />}
        </Box>
      </Box>
      {now.phase === 'done' && <Text size="caption">Scaricata. Per usarla scrivi /reload-plugins o apri una nuova sessione.</Text>}
      {now.phase === 'failed' && (
        <Text size="caption" color="warning">Non riuscito. In un terminale: {COMMANDS.join('  poi  ')}</Text>
      )}
    </Box>
  )
}
