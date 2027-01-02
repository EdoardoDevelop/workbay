// Le righe degli strumenti nella chat: frasi brevi in prima persona, il dettaglio con un clic,
// gli errori sempre in vista. Solo nell'app; cio' che non conosciamo resta come lo disegna l'app.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement } from 'claude-code'

import type { Giudizio } from '../../types'
import { freccia } from '../freccia'
import { changeOf } from '../attivita'
import { segniOf, segnoComando, segnoGruppo } from '../controllo/registra'
import { accorcia, azioneOf, clean, erroreOf, isNostro, riassunto, testoOf, type Chiamata } from './passi'

const stepsOn = atom({ plugin: 'workbay', key: 'stepsOn' } as const, true)
const opened = atom({ plugin: 'workbay', key: 'opened' } as const, {} as Record<string, boolean>, { shape: 'opened-1' })
/** Le chiamate non riuscite che, ripetute uguali, sono poi riuscite. */
const redone = atom({ plugin: 'workbay', key: 'redone' } as const, [] as string[], { shape: 'redone-1' })

export async function segnaRipetuti($: EngineInterface, ids: readonly string[]) {
  if (ids.length > 0) await update($, redone, (old): string[] => [...old, ...ids].slice(-300))
}

export async function startPassaggi($: EngineInterface) {
  const stored = await $.store.get('stepsOn')
  await update($, stepsOn, () => stored !== false)
}

async function flip($: EngineInterface, key: string) {
  await update($, opened, (old): Record<string, boolean> => {
    const rest = Object.entries(old).filter(([one]) => one !== key).slice(-60)
    return Object.fromEntries(old[key] ? rest : [...rest, [key, true]])
  })
}

/** Una riga, e sotto il comando e la risposta per intero quando e' aperta. */
function drawPasso($: EngineInterface, ui: Elements['desktop'], call: Chiamata, key: string, isOpen: boolean, isRedone: boolean, danger?: Giudizio): RenderElement {
  const { Box, Button, Code, Svg, Text } = ui
  const action = azioneOf(call.tool, call.input)!
  const input = (call.input ?? {}) as Record<string, unknown>
  const isAgain = isRedone && call.isErrored
  const isBad = call.isErrored && !call.isInterrupted && !isAgain
  const change = !call.isRunning && !call.isErrored && (call.tool === 'Edit' || call.tool === 'Write') ? changeOf(call.tool, input, call.output) : undefined
  const verb = call.isRunning ? action.now : isAgain ? 'Ripetuto, poi riuscito' : call.isInterrupted ? 'Interrotto' : isBad ? 'Non riuscito' : action.done
  const answer = change || !isOpen ? { text: '', left: 0 } : accorcia(testoOf(call.tool, call.output))
  const full = accorcia(clean(action.full))

  return (
    <Box key={`passo-${key}`} flexDirection="column" gap={0.5}>
      <Button key={`apri-${key}`} plain label={`${verb}: ${action.what}`} onPress={() => flip($, key)}>
        <Box key={`riga-${key}`} gap={1} alignItems="center">
          <Text color={isAgain ? undefined : isBad ? 'error' : call.isRunning || call.isInterrupted ? 'warning' : 'success'} dimColor={isAgain}>{call.isRunning ? '●' : isAgain ? '↻' : isBad ? '✗' : call.isInterrupted ? '–' : '✓'}</Text>
          <Box flexShrink={0}><Text weight="medium" color={isBad ? 'error' : undefined} dimColor={isAgain}>{verb}</Text></Box>
          <Box flexShrink={1}><Text dimColor wrap="truncate-end">{`${action.what}${call.isRunning ? '…' : ''}`}</Text></Box>
          {danger && !isOpen && segnoComando(ui, danger)}
          {change && <Text size="footnote" tabular color="success">{`+${change.added}`}</Text>}
          {change && <Text size="footnote" tabular color="error">{`−${change.removed}`}</Text>}
          <Svg source={freccia(isOpen)} alt="" width={14} height={14} />
        </Box>
      </Button>
      {isBad && !isOpen && <Box paddingLeft={2}><Text color="error" size="footnote">{erroreOf(call.tool, call.output) || 'L’app non dice perché.'}</Text></Box>}
      {isOpen && (
        <Box flexDirection="column" gap={0.5} paddingLeft={2}>
          {danger && segnoComando(ui, danger, true)}
          {full.text !== '' && <Code source={full.text} language={action.lang} />}
          {full.left > 0 && <Text dimColor size="footnote">{`… altre ${full.left} righe`}</Text>}
          {change && <Code source={change.patch} format="diff" path={String(input.file_path ?? '')} />}
          {change?.isCut && <Text dimColor size="footnote">Mostro solo le prime 80 righe.</Text>}
          {answer.text !== '' && <Text dimColor size="footnote">{isBad || isAgain ? 'Errore' : 'Risposta'}</Text>}
          {answer.text !== '' && <Code source={answer.text} />}
          {answer.left > 0 && <Text dimColor size="footnote">{`… altre ${answer.left} righe`}</Text>}
          {!change && !call.isRunning && call.output !== undefined && answer.text === '' && <Text dimColor size="footnote">Nessun testo in risposta.</Text>}
        </Box>
      )}
    </Box>
  )
}

export function registerPassaggi(on: Parameters<Register>[0]) {
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const call = e.props
    if (e.surface !== 'desktop' || call.isExpanded === true || !isNostro(call.tool, call.input, call.output) || !(await read($, stepsOn))) return next(e)
    const ui = $.ui.resolve(e)
    const isOpen = (await read($, opened))[call.tool_use_id] === true
    const row = drawPasso($, ui, call, call.tool_use_id, isOpen, (await read($, redone)).includes(call.tool_use_id), (await segniOf($))(call.tool, call.input))
    // Senza la risposta non la inventiamo: sotto resta la riga dell'app.
    if (!isOpen || call.isRunning || call.output !== undefined) return row
    return <ui.Box flexDirection="column" gap={0.5}>{row}<ui.Box paddingLeft={2}>{await next(e)}</ui.Box></ui.Box>
  })

  // La risposta sta dentro la riga aperta. Un errore resta anche come lo mostra l'app.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const { tool, output, isErrored, isExpanded } = e.props
    if (e.surface !== 'desktop' || isErrored || output === undefined || isExpanded === true || !isNostro(tool, {}, output) || !(await read($, stepsOn))) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const { calls, isActive, isCallsOnly, isExpanded } = e.props
    const isOurs = calls.length > 0 && isCallsOnly !== false && calls.every(call => isNostro(call.tool, call.input, call.output))
    if (e.surface !== 'desktop' || isExpanded || !isOurs || !(await read($, stepsOn))) return next(e)
    const ui = $.ui.resolve(e)
    const { Box, Button, Svg, Text } = ui
    const open = await read($, opened)
    const again = await read($, redone)
    const danger = await segniOf($)
    const isAgain = (i: number) => again.includes(keyOf(i))
    const keyOf = (i: number) => calls[i]?.tool_use_id ?? `${e.requestId}-${i}`
    if (calls.length === 1) return drawPasso($, ui, calls[0]!, keyOf(0), open[keyOf(0)] === true, isAgain(0), danger(calls[0]!.tool, calls[0]!.input))

    const key = `gruppo-${keyOf(0)}`
    const isOpen = open[key] === true
    const live = isActive ? [...calls].reverse().find(call => call.isRunning) : undefined
    const doing = live && azioneOf(live.tool, live.input)
    const bad = calls.filter((call, i) => call.isErrored && !call.isInterrupted && !isAgain(i)).length
    const red = calls.filter(call => danger(call.tool, call.input)?.level === 'rosso').length
    const title = doing ? `${doing.now} ${doing.what}…` : riassunto(calls)
    const shown = calls.map((call, i) => ({ call, i })).filter(({ call, i }) => isOpen || (call.isErrored && !call.isInterrupted && !isAgain(i)))

    return (
      <Box flexDirection="column" gap={0.5}>
        <Button key={`apri-${key}`} plain label={title} onPress={() => flip($, key)}>
          <Box key={`riga-${key}`} gap={1} alignItems="center">
            <Text color={doing ? 'warning' : bad > 0 ? 'error' : 'success'}>{doing ? '●' : bad > 0 ? '✗' : '✓'}</Text>
            <Box flexShrink={1}><Text wrap="truncate-end">{title}</Text></Box>
            <Text dimColor size="footnote">{doing ? `passaggio ${calls.length}` : `${calls.length} passaggi`}</Text>
            {red > 0 && !isOpen && segnoGruppo(ui, red)}
            {bad > 0 && <Text color="error" size="footnote">{bad === 1 ? '1 non riuscito' : `${bad} non riusciti`}</Text>}
            <Svg source={freccia(isOpen)} alt="" width={14} height={14} />
          </Box>
        </Button>
        {shown.length > 0 && (
          <Box flexDirection="column" gap={0.5} paddingLeft={2}>
            {shown.map(({ call, i }) => drawPasso($, ui, call, keyOf(i), open[keyOf(i)] === true, isAgain(i), danger(call.tool, call.input)))}
          </Box>
        )}
        {/* L'app non ha detto se nel gruppo c'e' altro, o non ha dato una risposta: aperto, resta anche la sua riga. */}
        {isOpen && (isCallsOnly === undefined || calls.some(call => !call.isRunning && call.output === undefined)) && <Box paddingLeft={2}>{await next(e)}</Box>}
      </Box>
    )
  })
}
