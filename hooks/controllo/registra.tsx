// Il controllo dei comandi pericolosi: legge il testo, non esegue niente di suo e puo' solo chiedere una conferma in piu'.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement } from 'claude-code'

import type { Giudizio, Livello, Modo, Segnalato } from '../../types'
import { AMBRA, pezzi } from '../quieta'
import { comandoOf, giudica } from './regole'

const isOn = atom({ plugin: 'workbay', key: 'checkOn' } as const, true)
const mode = atom({ plugin: 'workbay', key: 'checkMode' } as const, 'rossi' as Modo)
const seen = atom({ plugin: 'workbay', key: 'checkSeen' } as const, [] as Segnalato[], { shape: 'check-1' })
const draft = atom({ plugin: 'workbay', key: 'checkDraft' } as const, '')

const MODI: readonly (readonly [Modo, string])[] = [['segnala', 'Segnala e basta'], ['rossi', 'Chiedi per i pericolosi'], ['tutti', 'Chiedi sempre']]
const SI = 'Esegui'
const NO = 'Non eseguire'
const ROSSO = '#e5605c'
const NOME: Record<Livello, string> = { rosso: 'Pericoloso', giallo: 'Da tenere d’occhio' }
const FINE: Record<Segnalato['outcome'], string> = { attesa: 'aspetta la tua risposta', partito: 'in corso', riuscito: 'eseguito', errore: 'eseguito, con errore', fermato: 'non eseguito' }
const disegno = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">${body}</svg>`
/** Un triangolo per i pericolosi, un cerchio per gli altri: si distinguono anche senza il colore. */
const SEGNO: Record<Livello, string> = {
  rosso: disegno(`<path d="M8 2.2 14.2 13H1.8Z" fill="${ROSSO}33" stroke="${ROSSO}" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 6.3v3.2M8 11.2v.1" stroke="${ROSSO}" stroke-width="1.5" stroke-linecap="round"/>`),
  giallo: disegno(`<circle cx="8" cy="8" r="5.6" fill="${AMBRA}2b" stroke="${AMBRA}" stroke-width="1.4"/><path d="M8 5.2v3.3M8 10.7v.1" stroke="${AMBRA}" stroke-width="1.5" stroke-linecap="round"/>`),
}

const chiede = (now: Modo, level: Livello) => now === 'tutti' || (now === 'rossi' && level === 'rosso')
const corto = (text: string) => { const one = text.replace(/\s+/g, ' ').trim(); return one.length > 160 ? `${one.slice(0, 159)}…` : one }
const lungo = (text: string) => (text.length > 900 ? `${text.slice(0, 900)}\n… (continua: in tutto ${text.length} caratteri)` : text)

/** Una lettura che si rompe vale come «non so»: meglio una conferma in piu'. */
function guarda(tool: string, input: unknown): { found?: Giudizio; command: string; where: 'pc' | 'remoto' } | undefined {
  const call = comandoOf(tool, input)
  if (!call) return undefined
  try {
    return { found: giudica(call.command, call.shell), command: call.command, where: call.where }
  } catch {
    return { found: { level: 'rosso', why: 'Non riesco a leggere questo comando' }, command: call.command, where: call.where }
  }
}

export async function startControllo($: EngineInterface) {
  const [on, stored] = [await $.store.get('checkOn'), await $.store.get('checkMode')]
  await update($, isOn, () => on !== false)
  if (MODI.some(([id]) => id === stored)) await update($, mode, () => stored as Modo)
  // Dopo una ripartenza nessuno aspetta piu' una risposta.
  await update($, seen, old => old.map(one => (one.outcome === 'attesa' || one.outcome === 'partito' ? { ...one, outcome: 'fermato' as const } : one)))
}

/** Acceso finche' non si sa che e' spento: un errore di lettura non toglie la domanda. */
async function attivo($: EngineInterface): Promise<boolean> {
  return read($, isOn).catch(() => true)
}

/**
 * Prima di un comando. Torna un rifiuto, o niente quando puo' andare avanti.
 * La domanda la fa la mod, prima del giro dei permessi dell'app, che resta com'e': li' un altro programma puo' trattenerla.
 * Per il PC collegato la domanda la fa `runRemote`, che sa a quale PC vale.
 */
export async function onControllo($: EngineInterface, tool: string, input: Record<string, unknown>): Promise<{ deny: string } | undefined> {
  const look = guarda(tool, input)
  if (!look?.found || !(await attivo($))) return undefined
  const id = String(input.tool_use_id ?? '')
  const { level, why } = look.found
  const wants = chiede(await read($, mode).catch(() => 'rossi' as Modo), level)
  const one: Segnalato = { id, level, why, command: corto(look.command), where: look.where, isAsked: wants || look.where === 'remoto', outcome: 'attesa' }
  await update($, seen, old => [...old.filter(other => other.id !== id), one].slice(-40)).catch(() => undefined)
  if (!wants || look.where === 'remoto') return undefined
  const answer = await $.ui.ask(`${why}. Eseguire questo comando?\n\n${lungo(look.command)}`, { options: [SI, NO], header: 'Conferma' }).catch(() => '')
  if (answer === SI) return undefined
  return {
    deny: answer === NO || answer === ''
      ? 'The user did not approve this command. Do not retry it or reach the same effect another way; ask what they prefer.'
      : `The user did not approve this command and wrote: ${answer}`,
  }
}

/** Per il PC collegato: che cosa dire nella domanda, e se va fatta anche dopo un «esegui tutti». */
export async function pericoloRemoto($: EngineInterface, command: string, isSsh: boolean): Promise<string> {
  const found = guarda(isSsh ? 'mcp__workbay__ssh_run' : 'mcp__workbay__winrm_run', { command })?.found
  if (!found || !(await attivo($))) return ''
  return chiede(await read($, mode).catch(() => 'rossi' as Modo), found.level) ? found.why : ''
}

export async function onControlloPartito($: EngineInterface, id: unknown) {
  if (typeof id === 'string') await update($, seen, old => old.map(one => (one.id === id ? { ...one, outcome: 'partito' as const } : one)))
}

/** Com'e' finita. Chi non e' mai partito resta «non eseguito». */
export async function onControlloFine($: EngineInterface, tool: string, input: Record<string, unknown>, ok: boolean) {
  if (!comandoOf(tool, input)) return
  await update($, seen, old => old.map(one => (one.id !== input.tool_use_id ? one : { ...one, outcome: one.outcome !== 'partito' ? 'fermato' as const : ok ? 'riuscito' as const : 'errore' as const })))
}

/** Il giudizio per le righe della chat; niente quando il controllo e' spento. */
export async function segniOf($: EngineInterface): Promise<(tool: string, input: unknown) => Giudizio | undefined> {
  return (await read($, isOn)) ? (tool, input) => guarda(tool, input)?.found : () => undefined
}

/** Il segno accanto al comando nella chat: il motivo senza il percorso, che si legge aprendo la riga. */
export function segnoComando(ui: Elements['desktop'], found: Giudizio, isFull = false): RenderElement {
  const { Box, Svg, Text } = ui
  return (
    <Box gap={0.5} alignItems="center" flexShrink={isFull ? 1 : 0}>
      <Box flexShrink={0}><Svg source={SEGNO[found.level]} alt={NOME[found.level]} width={16} height={16} /></Box>
      <Box flexShrink={1}><Text size="footnote" color={found.level === 'rosso' ? 'error' : 'warning'} wrap={isFull ? undefined : 'truncate-end'}>{isFull ? found.why : found.why.replace(/:.*$/s, '')}</Text></Box>
    </Box>
  )
}

/** Quanti pericolosi ci sono in un gruppo chiuso. */
export function segnoGruppo(ui: Elements['desktop'], count: number): RenderElement {
  return segnoComando(ui, { level: 'rosso', why: count === 1 ? '1 pericoloso' : `${count} pericolosi` })
}

/** Il segno e il motivo, nei pannelli. */
function riga(ui: Elements['desktop'], key: string, found: Giudizio, hasSvg: boolean, isQuiet = false): RenderElement {
  const { Box, Svg, Text } = ui
  return (
    <Box key={key} gap={0.8} alignItems="center">
      {hasSvg ? <Box flexShrink={0}><Svg source={SEGNO[found.level]} alt={NOME[found.level]} width={16} height={16} /></Box> : <Text color={found.level === 'rosso' ? 'error' : 'warning'}>{found.level === 'rosso' ? '▲' : '●'}</Text>}
      <Box flexGrow={1} flexShrink={1}><Text size={isQuiet ? 'caption' : 'footnote'} weight={isQuiet ? 'regular' : 'medium'} dimColor={isQuiet} wrap={isQuiet ? undefined : 'truncate-end'}>{found.why}</Text></Box>
    </Box>
  )
}

/** In Attivita': i comandi segnalati in questa sessione. */
export async function drawSegnalati($: EngineInterface, ui: Elements['desktop'], hasSvg: boolean) {
  const all = [...(await read($, seen))].reverse()
  if (all.length === 0 || !(await read($, isOn))) return false
  const { Box, Button, Text } = ui
  const { elenco, occhiello } = pezzi(ui, hasSvg)
  return (
    <Box key="segnalati-tutti" flexDirection="column" gap={0.6}>
      <Box justifyContent="space-between" alignItems="center">
        {occhiello(`Comandi segnalati  ${all.length}`)}
        <Button key="segnalati-svuota" plain dimColor label="Svuota" onPress={() => update($, seen, old => old.filter(one => one.outcome === 'attesa' || one.outcome === 'partito'))} />
      </Box>
      {elenco('segnalati', all.slice(0, 6).map(one => (
        <Box key={`segnalato-${one.id}`} flexDirection="column" gap={0.3} paddingX={1.2} paddingY={0.6}>
          {riga(ui, `segnalato-${one.id}-segno`, one, hasSvg)}
          <Text size="caption" dimColor wrap="truncate-end">{one.command}</Text>
          <Text size="caption" dimColor>{`${one.where === 'remoto' ? 'PC remoto · ' : one.isAsked ? 'chiesta conferma · ' : ''}${FINE[one.outcome]}`}</Text>
        </Box>
      )))}
    </Box>
  )
}

/** In Aspetto: l'interruttore, quando chiedere e una prova che non esegue niente. */
export async function drawControllo($: EngineInterface, ui: Elements['desktop'], hasSvg: boolean) {
  const { Box, Input, Text } = ui
  const { elenco, levetta, occhiello, segmenti } = pezzi(ui, hasSvg)
  const [active, now, typed] = [await read($, isOn), await read($, mode), await read($, draft)]
  const text = typed.trim()
  const both = text === '' ? [] : ['PowerShell', 'Bash'].map(tool => guarda(tool, { command: text })?.found)
  const found = both.find(one => one?.level === 'rosso') ?? both.find(one => one !== undefined)
  const scrivi = (value: string) => { void update($, draft, () => value) }
  return (
    <Box key="gruppo-controllo" flexDirection="column" gap={0.5}>
      {occhiello('Comandi pericolosi')}
      {elenco('controllo', [
        levetta('check-on', 'Riconosci i comandi pericolosi', active, async () => { await update($, isOn, () => !active); await $.store.set('checkOn', !active) }),
        ...(active ? [
          <Box key="controllo-scelte" flexDirection="column" gap={0.7} paddingX={1.2} paddingY={0.8}>
            {segmenti('check-mode', MODI, now, async id => { await update($, mode, (): Modo => id); await $.store.set('checkMode', id) })}
            {riga(ui, 'legenda-rosso', { level: 'rosso', why: 'Pericolosi: cancellano, spengono o possono scollegare un PC' }, hasSvg, true)}
            {riga(ui, 'legenda-giallo', { level: 'giallo', why: 'Da tenere d’occhio: cambiano qualcosa, o cancellano singoli file' }, hasSvg, true)}
            <Input key="check-prova" placeholder="prova un comando: viene solo letto" value={typed} onInput={scrivi} onSubmit={scrivi} />
            {text !== '' && (found ? riga(ui, 'prova-esito', found, hasSvg) : <Text size="footnote" weight="medium">Non riconosco niente di pericoloso</Text>)}
            {text !== '' && <Text size="caption" dimColor>{`${!found ? 'Partirebbe senza segno.' : chiede(now, found.level) ? 'Prima di partire ti chiederebbe conferma.' : 'Partirebbe, con il segno accanto.'} Non è stato eseguito.`}</Text>}
            <Text size="caption" dimColor>È un aiuto, non una garanzia: senza segno non vuol dire innocuo, soprattutto per gli script già pronti.</Text>
          </Box>,
        ] : []),
      ])}
    </Box>
  )
}

export function registerControllo(on: Parameters<Register>[0]) {
  // Il comando e' stato permesso e sta per partire. Quelli remoti lo dicono da soli, dopo la loro domanda.
  on('tool.run', async ($, e, next) => {
    if (comandoOf(e.tool, e)?.where === 'pc') await onControlloPartito($, e.tool_use_id).catch(() => undefined)
    return next(e)
  })
}
