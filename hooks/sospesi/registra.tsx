// In sospeso: cio' che nella conversazione aspetta l'utente. Le voci si riconoscono dal testo, senza chiamate al modello,
// e restano nella conversazione: cancellata lei, spariscono.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement } from 'claude-code'

import type { Sospesi, SospesiVista, View, Attesa } from '../../types'
import { AZZURRO, pezzi } from '../quieta'
import { conSpunte, segnaInChat } from '../risposte/spunte'
import { dividiVoci, nomeOf, turniOf, unisci, type Messaggio } from './regole'

const VUOTO: Sospesi = { voci: [], replies: [] }
const VISTA: SospesiVista = { more: '', draft: '', reading: null }
const pending = atom({ plugin: 'workbay', key: 'pending' } as const, VUOTO, { shape: 'pending-1' })
const pendingView = atom({ plugin: 'workbay', key: 'pendingView' } as const, VISTA, { shape: 'pendingView-2' })
const pendingOn = atom({ plugin: 'workbay', key: 'pendingOn' } as const, true)

const PANE = 'workbay'
const view = atom({ plugin: 'workbay', key: 'view' } as const, 'home' as View, { shape: 'view-1' })
const MAX_LETTURA = 12_000
let isRunning = false

const GRUPPI: { kind: Attesa['kind']; title: string; color: string }[] = [
  { kind: 'domanda', title: 'Da rispondere', color: '#5b8def' },
  { kind: 'via', title: 'Aspetta il tuo via', color: '#d99a2b' },
  { kind: 'passo', title: 'Passaggi da fare', color: '#3fa66a' },
  { kind: 'controllo', title: 'Da controllare', color: '#a07be0' },
  { kind: 'mia', title: 'Aggiunte da te', color: '#8a8f98' },
]
const casella = (isDone: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="3" fill="${isDone ? '#3fa66a' : 'none'}" stroke="${isDone ? '#3fa66a' : '#8a8f98'}" stroke-width="1.4"/>${isDone ? '<path d="M5 8.2l2.1 2.1L11 6" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' : ''}</svg>`

export async function startSospesi($: EngineInterface) {
  const stored = await $.store.get('pendingOn')
  await update($, pendingOn, () => stored !== false)
  await $.command.register({ name: 'sospesi', description: 'Le cose che in questa conversazione aspettano te', immediate: true })
  // Dopo un ricaricamento il pannello puo' essere gia' aperto su voci scritte dalla versione di prima.
  void dopo($).catch(() => undefined)
}
export async function accendiSospesi($: EngineInterface, value: boolean) {
  await update($, pendingOn, () => value)
  await $.store.set('pendingOn', value)
  if (value) await aggiornaSospesi($)
}
export async function aggiornaSospesi($: EngineInterface) {
  if (!(await read($, pendingOn))) return
  const list = await $.session.messages({ last: 4096 })
  const { turni, isAnswered } = turniOf(Array.isArray(list) ? (list as Messaggio[]) : [], isRunning)
  const [before, now] = [await read($, pending), await $.clock.now()]
  const next = unisci(before, turni, isAnswered, now)
  if (JSON.stringify(before) !== JSON.stringify(next)) await update($, pending, () => next, { lasts: 'transcript' })
}
export async function onSospesiInizio($: EngineInterface) {
  isRunning = true
  await aggiornaSospesi($)
}
/** La risposta entra tra i messaggi salvati un attimo dopo la fine del turno. */
export function onSospesiFine($: EngineInterface) {
  isRunning = false
  void dopo($).catch(() => undefined)
}
async function dopo($: EngineInterface) {
  await $.clock.sleep(600)
  await aggiornaSospesi($)
}

async function segna($: EngineInterface, ids: readonly string[], isDone: boolean) {
  const { voci } = await read($, pending)
  await segnaInChat($, voci.filter(one => ids.includes(one.id)), voci, isDone)
  await update($, pending, (old): Sospesi => ({
    ...old,
    voci: old.voci.map((one): Attesa => {
      if (!ids.includes(one.id)) return one
      const { isDone: _, ...rest } = one
      return isDone ? { ...rest, isDone: true } : rest
    }),
  }), { lasts: 'transcript' })
}
async function aggiungi($: EngineInterface, raw: string) {
  const text = raw.replace(/\s+/g, ' ').trim().slice(0, 200)
  if (text === '') return
  const now = await $.clock.now()
  await update($, pending, (old): Sospesi => ({ ...old, voci: [...old.voci, { id: `m-${now}-${nomeOf(text)}`, reply: '', kind: 'mia', text, at: now }] }), { lasts: 'transcript' })
  await update($, pendingView, (old): SospesiVista => ({ ...old, draft: '' }))
}
/** L'app non lascia spostare la chat a una mod: la risposta si legge qui, sotto la voce. */
async function leggi($: EngineInterface, one: Attesa) {
  const list = await $.session.messages({ last: 4096 })
  const found = Array.isArray(list) ? (list as Messaggio[]).find(row => row.role === 'assistant' && row.uuid === one.reply) : undefined
  const text = found ? found.text.trim() : ''
  await update($, pendingView, (old): SospesiVista => ({ ...old, reading: { id: one.id, text: text.length > MAX_LETTURA ? `${text.slice(0, MAX_LETTURA)}…` : text } }))
}

/** Quante voci attuali: per la scheda nella pagina iniziale. */
export async function quantiSospesi($: EngineInterface) { return dividiVoci(await conSpunte($, await read($, pending))).ora.length }

export async function drawSospesi($: EngineInterface, ui: Elements['desktop']): Promise<RenderElement> {
  const { Box, Button, Input, Markdown, Svg, Text } = ui
  const { testa, tasto, elenco, occhiello, apri } = pezzi(ui, true)
  const back = () => update($, view, (): View => 'home')
  if (!(await read($, pendingOn))) return <Box flexDirection="column" gap={1.2}>{testa('In sospeso', back)}<Text dimColor>L’elenco delle cose in sospeso è spento.</Text></Box>
  const [{ ora, vecchie, fatte }, now] = [dividiVoci(await conSpunte($, await read($, pending))), await read($, pendingView)]
  const riga = (one: Attesa) => {
    const isOpen = now.reading?.id === one.id
    return (
      <Box key={`voce-${one.id}`} flexDirection="column" gap={0.5} paddingX={1.5} paddingY={0.4}>
        <Box gap={1} alignItems="center">
          <Box flexGrow={1} flexShrink={1}><Button key={`fatta-${one.id}`} plain label={`${one.isDone ? 'Rimetti in sospeso' : 'Segna fatta'}: ${one.text}`} onPress={() => segna($, [one.id], !one.isDone)}>
            <Box key={`fondo-${one.id}`} width="100%" gap={1} alignItems="center">
              <Box flexShrink={0}><Svg source={casella(one.isDone === true)} alt="" width={16} height={16} /></Box>
              <Box flexGrow={1} flexShrink={1}><Text weight={one.kind === 'domanda' || one.kind === 'via' ? 'medium' : undefined} dimColor={one.isDone === true}>{one.text}</Text></Box>
            </Box>
          </Button></Box>
          {!one.isDone && tasto(`riprendi-${one.id}`, 'riprendi', 'Riprendi in chat', () => $.prompt.fill({ text: `A proposito di «${one.text}»: ` }), { color: AZZURRO })}
          {one.reply !== '' && tasto(`leggi-${one.id}`, 'leggi', isOpen ? 'Chiudi la risposta' : 'Leggi la risposta', () => (isOpen ? update($, pendingView, (old): SospesiVista => ({ ...old, reading: null })) : leggi($, one)), { isOn: isOpen })}
        </Box>
        {isOpen && (
          <Box flexDirection="column" paddingLeft={2} gap={0.5}>
            <Box height={0.05} width="100%" backgroundColor="promptBorder" />
            {now.reading?.text ? <Markdown text={now.reading.text} /> : <Text dimColor size="footnote">Quella risposta non è più tra i messaggi della sessione: un riassunto l’ha tolta. Nella chat, più su, c’è ancora.</Text>}
            <Box height={0.05} width="100%" backgroundColor="promptBorder" />
          </Box>
        )}
      </Box>
    )
  }
  const altre = (kind: 'vecchie' | 'fatte', label: string, list: Attesa[]) => list.length > 0 && (
    <Box key={`blocco-${kind}`} flexDirection="column" gap={0.5}>
      <Box position="relative" gap={1}>
        {apri(`mostra-${kind}`, `${now.more === kind ? 'Nascondi' : 'Mostra'} ${label} (${list.length})`, now.more === kind, () => update($, pendingView, (old): SospesiVista => ({ ...old, more: old.more === kind ? '' : kind })))}
        {kind === 'vecchie' && now.more === kind && <Button key="chiudi-vecchie" plain dimColor label="Segnale tutte fatte" onPress={() => segna($, list.map(one => one.id), true)} />}
      </Box>
      {now.more === kind && elenco(`elenco-${kind}`, list.slice(0, 60).map(riga))}
      {now.more === kind && list.length > 60 && <Text dimColor size="footnote">{`… e altre ${list.length - 60}`}</Text>}
    </Box>
  )
  return (
    <Box flexDirection="column" gap={1.2}>
      {testa('In sospeso', back, { count: ora.length, tone: ora.length > 0 ? 'attesa' : 'grigio' })}
      {ora.length === 0 && <Text dimColor>Niente aspetta te in questa conversazione.</Text>}
      {GRUPPI.map(({ kind, title, color }) => {
        const list = ora.filter(one => one.kind === kind).reverse()
        const rows = kind === 'passo' || kind === 'mia' ? list.reverse() : list
        return rows.length > 0 && (
          <Box key={`gruppo-${kind}`} flexDirection="column" gap={0.5}>
            {occhiello(title, color)}
            {elenco(`elenco-${kind}`, rows.map(riga))}
          </Box>
        )
      })}
      <Input
        key="sospesi-nuova" placeholder="aggiungi una voce" value={now.draft}
        onInput={value => { void update($, pendingView, (old): SospesiVista => ({ ...old, draft: value })) }}
        onSubmit={value => { void aggiungi($, value) }}
      />
      {altre('vecchie', 'le più vecchie', vecchie)}
      {altre('fatte', 'le fatte', fatte)}
      <Text dimColor size="caption">Le voci sono riconosciute dal testo delle risposte: qualcuna può mancare o essere di troppo.</Text>
    </Box>
  )
}

export function registerSospesi(on: Parameters<Register>[0]) {
  on('command.run', { command: 'sospesi' }, async $ => {
    await update($, view, (): View => 'pending')
    await aggiornaSospesi($).catch(() => undefined)
    await $.ui.open({ id: PANE, title: 'Workbay', focus: true })
    return { text: 'Elenco aperto.' }
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if ((await read($, view)) !== 'pending') return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const back = <Box><Button key="back" label="‹ Workbay" onPress={() => update($, view, (): View => 'home')} /></Box>
    if (e.surface !== 'desktop') return <Box flexDirection="column" gap={1}>{back}<Text dimColor>L’elenco si usa nell’app Claude Desktop.</Text></Box>
    return drawSospesi($, $.ui.resolve(e))
  })
}
