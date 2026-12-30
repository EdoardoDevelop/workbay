// Il filo della conversazione: le domande in ordine, le risposte da rileggere e i punti salvati con la stella.
// Resta tutto nella conversazione: cancellata lei, sparisce. Nessuna chiamata al modello.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement } from 'claude-code'

import type { Filo, Riga, Stella, View } from '../../types'
import { conStella, domandeOf, oraDi, rispostaDi, stessa, type Messaggio, type Vista } from './regole'

const rows = atom({ plugin: 'workbay', key: 'rows' } as const, [] as Riga[], { shape: 'rows-1' })
const stars = atom({ plugin: 'workbay', key: 'stars' } as const, [] as Stella[], { shape: 'stars-1' })
const CHIUSO: Filo = { tab: 'domande', query: '', reading: null, isAll: false }
const thread = atom({ plugin: 'workbay', key: 'thread' } as const, CHIUSO, { shape: 'thread-2' })

/** Spento dal pannello «Aspetto delle risposte»: non raccoglie, non salva e non aggiunge voci al menu. */
const threadOn = atom({ plugin: 'workbay', key: 'threadOn' } as const, true)

/** Le righe che la chat ha disegnato da quando la mod e' accesa. */
const seen = new Map<string, Vista>()
const replies = new Map<string, string>()
let sent: { text: string; at: number } | undefined
let isWaiting = false
const PAGE = 40
const MAX_LETTURA = 12_000
const PANE = 'workbay'
const view = atom({ plugin: 'workbay', key: 'view' } as const, 'home' as View, { shape: 'view-1' })

export async function startFilo($: EngineInterface) {
  const stored = await $.store.get('threadOn')
  await update($, threadOn, () => stored !== false)
  await $.command.register({ name: 'filo', description: 'Le tue domande in ordine e i punti salvati con la stella', immediate: true })
}
export async function accendiFilo($: EngineInterface, value: boolean) {
  await update($, threadOn, () => value)
  await $.store.set('threadOn', value)
  if (value) await aggiornaFilo($)
}

export async function aggiornaFilo($: EngineInterface) {
  if (!(await read($, threadOn))) return
  const read0 = await $.session.messages({ last: 4096 })
  const messages = Array.isArray(read0) ? (read0 as Messaggio[]) : []
  const before = await read($, rows)
  const next = domandeOf(messages, [...seen.values()], before, sent)
  if (!stessa(before, next)) await update($, rows, () => next, { lasts: 'transcript' })
}

export async function openFilo($: EngineInterface) {
  await update($, view, (): View => 'thread')
  await update($, thread, () => CHIUSO)
  await aggiornaFilo($).catch(() => undefined)
}

/** La chat disegna molte righe insieme: le raccoglie e aggiorna una volta sola. */
async function piuTardi($: EngineInterface) {
  if (isWaiting) return
  isWaiting = true
  try {
    await $.clock.sleep(600)
  } finally {
    isWaiting = false
  }
  await aggiornaFilo($)
}

export async function onFiloInizio($: EngineInterface, text: string) {
  if (text.trim() !== '') sent = { text, at: await $.clock.now() }
  void piuTardi($).catch(() => undefined)
}
export function onFiloFine($: EngineInterface) { void piuTardi($).catch(() => undefined) }

/** L'app non lascia spostare la chat a una mod: la risposta si legge qui, sotto la domanda. */
async function leggi($: EngineInterface, row: Riga) {
  const list = await $.session.messages({ last: 4096 })
  const text = rispostaDi(Array.isArray(list) ? (list as Messaggio[]) : [], row)
  await update($, thread, (old): Filo => ({ ...old, reading: { id: row.id, text: text.length > MAX_LETTURA ? `${text.slice(0, MAX_LETTURA)}…` : text } }))
}

async function salva($: EngineInterface, star: Omit<Stella, 'at'>) {
  const at = await $.clock.now()
  await update($, stars, old => conStella(old, { ...star, at }), { lasts: 'transcript' })
}
async function togli($: EngineInterface, star: Stella) {
  await update($, stars, old => old.filter(one => !(one.id === star.id && one.text === star.text)), { lasts: 'transcript' })
}

export async function drawFilo($: EngineInterface, ui: Elements['desktop']): Promise<RenderElement> {
  const { Box, Button, Input, Markdown, Text } = ui
  if (!(await read($, threadOn))) return <Text dimColor>Il filo della conversazione è spento.</Text>
  const [all, kept, now, clock] = [await read($, rows), await read($, stars), await read($, thread), await $.clock.now()]
  const set = (change: Partial<Filo>) => () => update($, thread, (old): Filo => ({ ...old, ...change }))
  const words = now.query.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (text: string) => words.every(word => text.toLowerCase().includes(word))
  const isStarred = (row: Riga) => kept.some(one => one.kind === 'domanda' && one.id === row.id)
  // La piu' recente in alto, col suo numero nella conversazione.
  const found = all.map((row, i) => ({ row, n: i + 1 })).filter(({ row }) => matches(`${row.text} ${row.answer}`)).reverse()
  const shown = now.isAll ? found : found.slice(0, PAGE)
  const starsShown = kept.filter(one => matches(one.text)).reverse()
  const tab = (id: Filo['tab'], label: string) => (
    <Button key={`tab-${id}`} label={label} variant={now.tab === id ? 'primary' : 'secondary'} onPress={set({ tab: id })} />
  )

  return (
    <Box flexDirection="column" gap={1}>
      <Text weight="semibold" size="heading">Filo della conversazione</Text>
      <Box position="relative" gap={1} flexWrap="wrap">
        {tab('domande', `Domande ${all.length}`)}
        {tab('stelle', `★ Salvati ${kept.length}`)}
      </Box>
      <Input key="filo-cerca" placeholder="cerca" value={now.query} onInput={value => { void set({ query: value })() }} onSubmit={value => { void set({ query: value })() }} />

      {now.tab === 'domande' && all.length === 0 && <Text dimColor>Qui compaiono le tue domande, dalla più recente.</Text>}
      {now.tab === 'domande' && all.length > 0 && found.length === 0 && <Text dimColor>Nessuna domanda con queste parole.</Text>}
      {now.tab === 'domande' && (
        <Box flexDirection="column">
          {shown.map(({ row, n }, i) => (
            <Box key={`riga-${row.id}`} gap={1}>
              <Box flexDirection="column" alignItems="center" width={3}>
                <Text color={isStarred(row) ? 'warning' : i === 0 ? '#5b8def' : undefined} dimColor={!isStarred(row) && i !== 0}>{isStarred(row) ? '★' : '●'}</Text>
                {i < shown.length - 1 && <Box flexGrow={1} width={0.25} backgroundColor="promptBorder" />}
              </Box>
              <Box flexGrow={1} flexShrink={1} flexDirection="column" paddingBottom={1}>
                <Button key={`leggi-${row.id}`} plain label={`${now.reading?.id === row.id ? 'Chiudi' : 'Leggi'}: ${row.text}`} onPress={() => (now.reading?.id === row.id ? set({ reading: null })() : leggi($, row))}>
                  <Box key={`testo-${row.id}`} flexDirection="column" gap={0.25} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
                    <Text weight={i === 0 ? 'medium' : undefined}>{row.text}</Text>
                    {row.answer !== '' && now.reading?.id !== row.id && <Text dimColor size="footnote" wrap="truncate-end">{row.answer}</Text>}
                  </Box>
                </Button>
                {now.reading?.id === row.id && (
                  <Box flexDirection="column" paddingY={0.5}>
                    {now.reading.text !== '' ? <Markdown text={now.reading.text} /> : <Text dimColor size="footnote">Quella risposta non è tra i messaggi della sessione: o non è ancora finita, o un riassunto l’ha tolta. Nella chat, più su, c’è ancora.</Text>}
                  </Box>
                )}
              </Box>
              <Box flexDirection="column" alignItems="flex-end">
                <Button
                  key={`stella-${row.id}`} plain dimColor={!isStarred(row)} label={isStarred(row) ? '★' : '☆'}
                  onPress={async () => {
                    const old = kept.find(one => one.kind === 'domanda' && one.id === row.id)
                    await (old ? togli($, old) : salva($, { id: row.id, kind: 'domanda', text: row.text }))
                  }}
                />
                <Text dimColor size="footnote" tabular>{oraDi(row.at, clock) || String(n)}</Text>
              </Box>
            </Box>
          ))}
          {found.length > shown.length && <Box><Button key="filo-tutte" label={`Mostra le altre ${found.length - shown.length}`} onPress={set({ isAll: true })} /></Box>}
        </Box>
      )}

      {now.tab === 'stelle' && kept.length === 0 && (
        <Text dimColor>Seleziona un testo nella chat, o vai su un blocco di codice, premi il tasto destro e scegli «Salva nel filo». Per una domanda premi ☆ nell’elenco.</Text>
      )}
      {now.tab === 'stelle' && kept.length > 0 && starsShown.length === 0 && <Text dimColor>Nessun punto salvato con queste parole.</Text>}
      {now.tab === 'stelle' && starsShown.map((star, i) => (
        <Box key={`punto-${star.id}-${star.at}-${i}`} flexDirection="column" gap={0.5} borderStyle="round" backgroundColor="userMessageBackground">
          <Box justifyContent="space-between" gap={1}>
            <Text color="warning" size="footnote">{star.kind === 'codice' ? '★ Comando o codice' : star.kind === 'domanda' ? '★ Domanda' : '★ Testo'}</Text>
            <Text dimColor size="footnote" tabular>{oraDi(star.at, clock)}</Text>
          </Box>
          {star.kind === 'codice' ? <ui.Code source={star.text.length > 600 ? `${star.text.slice(0, 600)}\n…` : star.text} /> : <Text>{star.text.length > 300 ? `${star.text.slice(0, 299)}…` : star.text}</Text>}
          <Box position="relative" gap={1} flexWrap="wrap">
            <Button key={`usa-${i}`} label="Metti nella casella" onPress={async () => { await $.prompt.fill({ text: star.text, mode: 'insert' }) }} />
            <Button key={`via-${i}`} label="Togli" dimColor onPress={async () => { await togli($, star) }} />
          </Box>
        </Box>
      ))}
    </Box>
  )
}

/** Le voci del tasto destro, o undefined quando sotto non c'e' nulla da salvare. */
export async function vociFilo($: EngineInterface, ui: Elements['desktop'], props: { row?: { requestId: string }; selection?: { text: string; requestId?: string }; code?: { text: string; isBlock: boolean } }): Promise<RenderElement | undefined> {
  if (!(await read($, threadOn))) return undefined
  const { Button } = ui
  const id = props.selection?.requestId ?? props.row?.requestId ?? ''
  const picked = props.selection?.text.trim() ?? ''
  const code = props.code?.isBlock === true ? props.code.text.trim() : ''
  const text = picked !== '' ? picked : code !== '' ? code : (replies.get(id) ?? seen.get(id)?.text ?? '').trim()
  if (text === '') return undefined
  const kind: Stella['kind'] = picked === '' && code !== '' ? 'codice' : picked === '' && seen.has(id) ? 'domanda' : 'testo'
  return (
    <Button key="salva-filo" onPress={async () => {
      await salva($, { id, kind, text })
      $.ui.toast('Salvato nel filo')
    }}>★ Salva nel filo</Button>
  )
}

/** Guarda passare le righe della chat, senza cambiarle. */
export function registerFilo(on: Parameters<Register>[0]) {
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (!(await read($, threadOn))) return next(e)
    const old = seen.get(e.requestId)
    if (!old || old.text !== e.props.text) {
      const kind = e.props.origin.kind
      seen.set(e.requestId, { id: e.requestId, text: e.props.text, isPersona: e.props.from === undefined && e.props.task === undefined && ['composer', 'bridge', 'sdk', 'unclassified'].includes(kind) })
      void piuTardi($).catch(() => undefined)
    }
    return next(e)
  })
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (await read($, threadOn)) onFiloRisposta(e.requestId, e.props.text)
    return next(e)
  })
  on('command.run', { command: 'filo' }, async $ => {
    await openFilo($)
    await $.ui.open({ id: PANE, title: 'Workbay', focus: true })
    return { text: 'Filo aperto.' }
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if ((await read($, view)) !== 'thread') return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const back = <Box><Button key="back" label="‹ Workbay" onPress={() => update($, view, (): View => 'home')} /></Box>
    if (e.surface !== 'desktop') return <Box flexDirection="column" gap={1}>{back}<Text dimColor>Il filo si usa nell’app Claude Desktop.</Text></Box>
    const body = await drawFilo($, $.ui.resolve(e))
    return <Box flexDirection="column" gap={1}>{back}{body}</Box>
  })
}

/** Il testo delle risposte, per salvarne una intera col tasto destro. Solo le ultime 200. */
function onFiloRisposta(id: string, text: string) {
  replies.delete(id)
  replies.set(id, text)
  if (replies.size > 200) replies.delete(replies.keys().next().value as string)
}
