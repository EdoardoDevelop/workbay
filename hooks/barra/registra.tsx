// La barra viva sopra la casella: che cosa fa Claude, da quanto, a che punto e'; alla fine il riepilogo.
// Compare solo se la risposta usa almeno uno strumento. Nessuna chiamata al modello.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement } from 'claude-code'

import type { Barra, FileCambiato, Voce } from '../../types'
import { freccia } from '../freccia'
import { erroreOf } from '../passaggi/passi'
import { conti, durata, finale, fine, inizio, isServizio, pianoOf, ripetuti, tacche, tappa, titolo, VUOTA } from './conto'

const bar = atom({ plugin: 'workbay', key: 'bar' } as const, VUOTA, { shape: 'bar-2' })
const barOn = atom({ plugin: 'workbay', key: 'barOn' } as const, true)

let began = 0
let nextId = 1
let turn = 0

const STILL = '@media (prefers-reduced-motion: reduce) { * { animation: none !important } }'
/** Un punto che respira, con un'onda che si allarga. */
const PUNTO = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><style>
circle { fill: #5b8def; transform-origin: 9px 9px }
.o { animation: onda 1.8s ease-out infinite } .p { animation: punto 1.8s ease-in-out infinite }
@keyframes onda { 0% { transform: scale(.45); opacity: .55 } 80%, 100% { transform: scale(1); opacity: 0 } }
@keyframes punto { 50% { transform: scale(.8) } }
${STILL}</style><circle class="o" cx="9" cy="9" r="8.5" opacity=".25"/><circle class="p" cx="9" cy="9" r="4"/></svg>`
/** La tacca in corso: una luce che la attraversa. */
const LUCE = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="5" viewBox="0 0 100 5" preserveAspectRatio="none"><style>
.l { animation: va 1.6s ease-in-out infinite } @keyframes va { from { transform: translateX(-60px) } to { transform: translateX(110px) } }
${STILL}</style><defs><linearGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<rect width="100" height="5" fill="#5b8def"/><rect class="l" width="50" height="5" fill="url(#g)"/></svg>`

const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path

export async function startBarra($: EngineInterface) {
  const stored = await $.store.get('barOn')
  await update($, barOn, () => stored !== false)
  // Una sessione ripresa non sta lavorando: la barra rimasta a meta' sparisce.
  await update($, bar, (old): Barra => (old.phase === 'work' ? VUOTA : old))
}

/** I secondi, uno alla volta, finche' dura questa risposta. */
async function tick($: EngineInterface, mine: number) {
  for (;;) {
    await $.clock.sleep(1000)
    if (mine !== turn) return
    const seconds = Math.floor(((await $.clock.now()) - began) / 1000)
    if (mine !== turn) return
    // Senza passaggi non si vede nulla: niente da ridisegnare.
    if ((await read($, bar)).steps.length > 0) await update($, bar, (old): Barra => (old.phase === 'work' ? { ...old, seconds } : old))
  }
}

export async function onBarraInizio($: EngineInterface) {
  const mine = ++turn
  began = await $.clock.now()
  await update($, bar, (): Barra => ({ ...VUOTA, phase: 'work' }))
  void tick($, mine).catch(() => undefined)
}

/** Prima di uno strumento della conversazione principale; torna il numero da ridare alla fine, 0 se non si conta. */
export async function onBarraPrima($: EngineInterface, tool: string, input: Record<string, unknown>): Promise<number> {
  if (isServizio(tool)) {
    await update($, bar, (old): Barra => ({ ...old, plan: pianoOf(old.plan, tool, input) }))
    return 0
  }
  const id = nextId++
  await update($, bar, (old): Barra => (old.phase === 'work' ? inizio(old, id, tool, input) : old))
  return id
}

export async function onBarraDopo($: EngineInterface, id: number, tool: string, ok: boolean, output: unknown, change?: FileCambiato) {
  if (id === 0) return
  const error = ok ? '' : erroreOf(tool, output)
  await update($, bar, (old): Barra => fine(old, id, ok, error, change))
}

export async function onBarraRipetuti($: EngineInterface, ids: readonly number[]) {
  await update($, bar, (old): Barra => ripetuti(old, ids))
}

export async function onBarraFine($: EngineInterface, end: Barra['end'], ms: number) {
  turn++
  await update($, bar, (old): Barra => (old.steps.length === 0 ? VUOTA : {
    ...old, phase: 'done', end, seconds: ms / 1000,
    // Cio' che gira ancora (in sottofondo o interrotto) non e' ne' riuscito ne' fallito.
    steps: old.steps.filter(one => one.phase !== 'run'),
  }))
}

type Ui = Elements['desktop']
const COLOR: Record<Voce['phase'], string> = { ok: 'success', bad: 'warning', redo: '#8a8f98', run: '#5b8def', todo: 'promptBorder' }

function drawTacche(ui: Ui, now: Barra): RenderElement {
  const { Box, Svg } = ui
  return (
    <Box key="tacche" gap={0.5} width="100%">
      {tacche(now).map((phase, i, all) => (
        <Box key={`tacca-${i}`} width={`${Math.floor(100 / all.length)}%`} flexGrow={1} flexShrink={1} height={0.3} overflow="hidden" backgroundColor={COLOR[phase]}>
          {phase === 'run' && now.phase === 'work' && <Svg source={LUCE} alt="" height={5} />}
        </Box>
      ))}
    </Box>
  )
}

/** Il riquadro, o undefined quando non c'e' nulla da mostrare. */
export async function drawBarra($: EngineInterface, ui: Ui): Promise<RenderElement | undefined> {
  const now = await read($, bar)
  if (now.phase === 'off' || now.steps.length === 0 || !(await read($, barOn))) return undefined
  const { Box, Button, Svg, Text } = ui

  if (now.phase === 'work') {
    const stage = tappa(now)
    return (
      <Box key="barra" flexDirection="column" gap={0.5} width="100%">
        <Box gap={1} alignItems="center">
          <Svg source={PUNTO} alt="Al lavoro" width={18} height={18} />
          <Box flexGrow={1} flexShrink={1}><Text weight="medium" wrap="truncate-end">{titolo(now)}</Text></Box>
          <Text dimColor size="footnote" tabular>{durata(now.seconds)}</Text>
        </Box>
        {drawTacche(ui, now)}
        {stage !== '' && <Text dimColor size="footnote" wrap="truncate-end">{stage}</Text>}
      </Box>
    )
  }

  const count = conti(now)
  // Senza bordo: quello dell'app si porta dietro un margine suo e fa crescere la riga.
  const chip = (key: string, text: string, tint: string, color?: string) => (
    <Box key={key} paddingX={1} backgroundColor={tint}><Text size="footnote" weight="medium" tabular color={color}>{text}</Text></Box>
  )
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const hasMore = count.files > 0 || now.errors.length > 0
  return (
    <Box key="barra" flexDirection="column" gap={0.5} width="100%">
      <Box position="relative" gap={1} alignItems="center">
        <Box flexGrow={1} flexShrink={1} gap={1} alignItems="center" flexWrap="wrap">
        <Text color={now.end === 'answer' ? 'success' : 'warning'}>{now.end === 'answer' ? '✓' : '■'}</Text>
        <Text weight="medium">{finale(now)}</Text>
        {count.files > 0 && chip('c-file', plural(count.files, 'file cambiato', 'file cambiati'), '#5b8def2e')}
        {count.commands > 0 && chip('c-comandi', plural(count.commands, 'comando riuscito', 'comandi riusciti'), '#22c55e24', 'success')}
        {count.others > 0 && chip('c-altri', plural(count.others, 'altro passaggio', 'altri passaggi'), '#8a8f9824')}
        {count.bad > 0 && chip('c-errori', plural(count.bad, 'non riuscito', 'non riusciti'), '#f5a52424', 'warning')}
        {count.redo > 0 && chip('c-ripetuti', plural(count.redo, 'ripetuto', 'ripetuti'), '#8a8f9824')}
        </Box>
        {hasMore && <Button key="barra-apri" plain dimColor label={now.isOpen ? 'Nascondi' : 'Dettagli'} onPress={() => update($, bar, (old): Barra => ({ ...old, isOpen: !old.isOpen }))}>
          <Box key="barra-apri-riga" gap={0.5} alignItems="center"><Text dimColor size="footnote">{now.isOpen ? 'Nascondi' : 'Dettagli'}</Text><Svg source={freccia(now.isOpen)} alt="" width={14} height={14} /></Box>
        </Button>}
        <Button key="barra-chiudi" plain dimColor label="✕" onPress={() => update($, bar, () => VUOTA)} />
      </Box>
      {drawTacche(ui, now)}
      {now.isOpen && now.files.slice(0, 8).map(file => (
        <Box key={`bf-${file.path}`} gap={1}>
          <Box flexShrink={1}><Text size="footnote" wrap="truncate-end">{nameOf(file.path)}</Text></Box>
          <Text size="footnote" tabular color="success">{`+${file.added}`}</Text>
          <Text size="footnote" tabular color="error">{`−${file.removed}`}</Text>
        </Box>
      ))}
      {now.isOpen && now.files.length > 8 && <Text dimColor size="footnote">{`… e altri ${now.files.length - 8} file`}</Text>}
      {now.isOpen && now.errors.map(one => <Text key={`be-${one.id}`} size="footnote" color="warning">{one.text}</Text>)}
    </Box>
  )
}

export function registerBarra(on: Parameters<Register>[0]) {
  // L'app incornicia gia' cio' che sta sopra la casella: qui nessun riquadro. Sotto restano i suggerimenti.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.hasSurvey || e.props.view.agentId !== undefined) return next(e)
    const ui = $.ui.resolve(e)
    const mine = await drawBarra($, ui)
    if (!mine) return next(e)
    const { Box } = ui
    return <Box flexDirection="column" gap={1}>{mine}{await next(e)}</Box>
  })
}
