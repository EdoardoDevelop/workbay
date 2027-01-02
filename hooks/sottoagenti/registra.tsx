// I sottoagenti dal vivo nella pagina iniziale. Guarda soltanto: ogni chiamata passa com'e' e torna com'e'.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register } from 'claude-code'

import type { Sottoagente, SottoagentiVista, StatoSottoagente } from '../../types'
import { AZZURRO, pezzi } from '../quieta'
import { chiude, dettagli, durata, esito, isAttivo, parte, passo, quota, tempo, unisci } from './conto'
import { clawd, posaOf } from './figura'

const crew = atom({ plugin: 'workbay', key: 'agents' } as const, [] as Sottoagente[], { shape: 'agents-1' })
const now = atom({ plugin: 'workbay', key: 'agentsNow' } as const, 0)
const look = atom({ plugin: 'workbay', key: 'agentsView' } as const, { open: '', all: false } as SottoagentiVista, { shape: 'agents-view-1' })
const isOn = atom({ plugin: 'workbay', key: 'agentsOn' } as const, true)

/** Quanti conclusi si vedono senza chiedere. */
const LAST = 3
let isTicking = false
let isAsked = false

/** Legge dall'app chi c'e' e a che punto e'. */
async function guarda($: EngineInterface) {
  const list = await $.agent.list()
  const at = await $.clock.now()
  await update($, crew, old => unisci(old, list, at))
  await update($, now, () => at)
}

/** Un battito al secondo, solo finche' qualcuno lavora. */
async function batti($: EngineInterface) {
  if (isTicking) return
  isTicking = true
  try {
    for (let beat = 1; ; beat++) {
      await $.clock.sleep(1000)
      isAsked = false
      const following = await read($, isOn)
      const busy = (await read($, crew)).some(isAttivo)
      const isIdle = !(following && busy)
      // Qualcuno e' partito mentre si leggeva: il battito continua.
      if (isIdle && !isAsked) return
      if (following && busy && beat % 3 === 0) await guarda($).catch(() => undefined)
      else { const at = await $.clock.now(); await update($, now, () => at) }
    }
  } finally {
    isTicking = false
  }
}
function avvia($: EngineInterface) {
  isAsked = true
  void batti($).catch(() => undefined)
}

export async function onSottoagenteParte($: EngineInterface, id: string, from?: Pick<Sottoagente, 'text' | 'type' | 'model' | 'parent'>) {
  if (!(await read($, isOn))) return
  const at = await $.clock.now()
  await update($, crew, old => parte(old, id, at, from))
  await update($, now, () => at)
  avvia($)
}
export async function onSottoagentePasso($: EngineInterface, id: string, tool: string, input: Record<string, unknown>) {
  if (await read($, isOn)) await update($, crew, old => passo(old, id, tool, input))
}
export async function onSottoagenteEsito($: EngineInterface, id: string, tool: string, ok: boolean) {
  if (await read($, isOn)) await update($, crew, old => esito(old, id, tool, ok))
}
export async function onSottoagenteFine($: EngineInterface, id: string, reason: string, answer: string, ms: number) {
  if (!(await read($, isOn))) return
  // Prima la chiusura: l'elenco dell'app potrebbe averla gia' segnata e il tempo conterebbe doppio.
  await update($, crew, old => chiude(old, id, reason, answer, ms))
  await guarda($)
}

export async function accendiSottoagenti($: EngineInterface, value: boolean) {
  await update($, isOn, () => value)
  await $.store.set('agentsOn', value)
  // Da spento non si sa quando finiscono: chi lavora esce, e riaccendendo rientra solo se e' ancora al lavoro.
  if (value) { await guarda($).catch(() => undefined); avvia($) } else await update($, crew, old => old.filter(one => !isAttivo(one)))
}

const SEGNO: Record<StatoSottoagente, { glyph: string; name: string }> = {
  lavora: { glyph: '●', name: 'al lavoro' }, attende: { glyph: '◷', name: 'in attesa' }, finito: { glyph: '✓', name: 'finito' },
  errore: { glyph: '✗', name: 'errore' }, fermato: { glyph: '■', name: 'fermato' },
}

export async function startSottoagenti($: EngineInterface) {
  const stored = await $.store.get('agentsOn')
  await update($, isOn, () => stored !== false)
  if (stored === false) return
  // Chi lavorava prima di una ripartenza e non c'e' piu' non resta «al lavoro».
  await update($, crew, old => old.map(one => ({ ...one, isListed: true })))
  await guarda($).catch(() => undefined)
  if ((await read($, crew)).some(isAttivo)) avvia($)
}

/** Il riquadro; `false` quando e' spento o non c'e' nessuno. */
export async function drawSottoagenti($: EngineInterface, ui: Elements['desktop'], hasSvg: boolean) {
  const all = await read($, crew)
  if (all.length === 0 || !(await read($, isOn))) return false
  const { Box, Button, Markdown, Svg, Text } = ui
  const { apri, elenco, occhiello, pillola } = pezzi(ui, hasSvg)
  const at = await read($, now)
  const { open: shown, all: isAll } = await read($, look)
  const busy = all.filter(isAttivo).reverse()
  const over = all.filter(one => !isAttivo(one)).reverse()

  const figura = (one: Sottoagente) => hasSvg
    ? <Box flexShrink={0}><Svg source={clawd(posaOf(one))} alt={SEGNO[one.state].name} width={48} height={33} /></Box>
    : <Text>{SEGNO[one.state].glyph}</Text>
  const cima = (one: Sottoagente) => {
    const time = tempo(one, at)
    return (
      <Box gap={1} alignItems="center" width="100%">
        <Box flexGrow={1} flexShrink={1}><Text weight="medium" size="footnote" wrap="truncate-end">{one.text}</Text></Box>
        {(one.state === 'errore' || one.state === 'fermato' || one.state === 'attende') && pillola(SEGNO[one.state].name, one.state === 'errore' ? 'errore' : 'grigio')}
        {time > 0 && <Box flexShrink={0}><Text dimColor size="caption" tabular>{durata(time)}</Text></Box>}
      </Box>
    )
  }
  const alLavoro = (one: Sottoagente) => {
    const full = quota(one)
    return (
      <Box key={`a-${one.id}`} gap={1.2} paddingX={1.2} paddingY={0.7} width="100%">
        {figura(one)}
        <Box flexDirection="column" gap={0.3} flexGrow={1} flexShrink={1}>
          {cima(one)}
          <Text size="footnote" wrap="truncate-end" color={one.state === 'lavora' ? AZZURRO : undefined} dimColor={one.state !== 'lavora'}>{one.doing || (one.state === 'attende' ? 'Aspetta un altro sottoagente o un messaggio' : 'Pensa a come procedere')}</Text>
          <Text dimColor size="caption">{dettagli(one, all)}</Text>
          {one.max > 0 && one.tokens > 0 && (
            <Box gap={1} alignItems="center">
              <Box flexGrow={1} height={0.2} backgroundColor="promptBorder"><Box width={`${Math.max(1, full)}%`} height={0.2} backgroundColor={full >= 80 ? 'warning' : AZZURRO} /></Box>
              <Text dimColor size="caption" tabular>{`contesto ${full}%`}</Text>
            </Box>
          )}
        </Box>
      </Box>
    )
  }
  const concluso = (one: Sottoagente) => {
    const isShown = shown === one.id
    return (
      <Box key={`a-${one.id}`} gap={1.2} paddingX={1.2} paddingY={0.6} width="100%">
        {figura(one)}
        <Box flexDirection="column" gap={0.3} flexGrow={1} flexShrink={1}>
          {cima(one)}
          <Text dimColor size="caption">{dettagli(one, all)}</Text>
          {one.answer !== '' && apri(`risposta-${one.id}`, isShown ? 'Nascondi la risposta' : 'Che cosa ha risposto', isShown, () => update($, look, old => ({ ...old, open: isShown ? '' : one.id })))}
          {isShown && one.answer !== '' && <Markdown text={one.answer} />}
        </Box>
      </Box>
    )
  }

  return (
    <Box key="sottoagenti" flexDirection="column" gap={0.6}>
      <Box gap={1} alignItems="center">
        <Text weight="semibold">Sottoagenti</Text>
        {busy.length > 0 && pillola(`${busy.length} al lavoro`, 'info')}
      </Box>
      {busy.length > 0 && elenco('agenti-attivi', busy.map(alLavoro))}
      {over.length > 0 && (
        <Box key="agenti-conclusi" flexDirection="column" gap={0.4}>
          <Box justifyContent="space-between" alignItems="center">
            {occhiello(`Conclusi  ${over.length}`)}
            <Button key="agenti-svuota" plain dimColor label="Svuota" onPress={() => update($, crew, old => old.filter(isAttivo))} />
          </Box>
          {elenco('agenti-elenco', (isAll ? over : over.slice(0, LAST)).map(concluso))}
          {over.length > LAST && apri('agenti-tutti', isAll ? 'Solo gli ultimi' : `Altri ${over.length - LAST}`, isAll, () => update($, look, old => ({ ...old, all: !old.all })))}
        </Box>
      )}
    </Box>
  )
}

export function registerSottoagenti(on: Parameters<Register>[0]) {
  on('agent.spawn', async ($, e, next) => {
    const answer = await next(e)
    if (answer.deny === undefined && answer.agentId !== undefined) {
      await onSottoagenteParte($, answer.agentId, { text: e.description, type: e.subagentType, model: answer.model, parent: e.parentAgentId ?? '' }).catch(() => undefined)
    }
    return answer
  })
}
