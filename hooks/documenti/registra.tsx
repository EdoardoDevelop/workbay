// I documenti della conversazione, con quelli importanti fissati in alto. L'elenco resta nella conversazione;
// i file non si toccano: si aprono, si mostrano nella cartella, si citano nella casella.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement } from 'claude-code'

import type { Documento, DocumentiVista, View } from '../../types'
import { cartellaOf, chiaveOf, dividi, isPagina, nomeOf, normale, siApre, trova, type Messaggio } from './regole'

const VISTA: DocumentiVista = { query: '', draft: '', isRead: false, missing: [], error: '' }
const docs = atom({ plugin: 'workbay', key: 'docs' } as const, [] as Documento[], { shape: 'docs-1' })
const docsView = atom({ plugin: 'workbay', key: 'docsView' } as const, VISTA, { shape: 'docsView-1' })
const docsOn = atom({ plugin: 'workbay', key: 'docsOn' } as const, true)
const PANE = 'workbay'
const view = atom({ plugin: 'workbay', key: 'view' } as const, 'home' as View, { shape: 'view-1' })
const SHOWN = 60
let cwd = ''

const ORIGINE: Record<Documento['kind'], string> = {
  consegnato: 'Consegnato da Claude', creato: 'Creato da Claude', allegato: 'Allegato da te', letto: 'Letto da Claude', aggiunto: 'Aggiunto da te',
}
const spillo = (isPinned: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><path d="M5.5 2.2h5M6.3 2.2v4L4.2 8.8h7.6L9.7 6.2v-4M8 8.8v5" fill="${isPinned ? '#5b8def' : 'none'}" stroke="${isPinned ? '#5b8def' : '#8a8f98'}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`

export async function startDocumenti($: EngineInterface, folder: string) {
  cwd = folder
  const stored = await $.store.get('docsOn')
  await update($, docsOn, () => stored !== false)
  await $.command.register({ name: 'documenti', description: 'I documenti di questa conversazione, con quelli fissati in alto', immediate: true })
}
export async function accendiDocumenti($: EngineInterface, value: boolean) {
  await update($, docsOn, () => value)
  await $.store.set('docsOn', value)
  if (value) await aggiornaDocumenti($)
}
export async function aggiornaDocumenti($: EngineInterface) {
  if (!(await read($, docsOn))) return
  const list = await $.session.messages({ last: 4096 })
  const before = await read($, docs)
  const next = trova(before, Array.isArray(list) ? (list as Messaggio[]) : [], cwd)
  if (JSON.stringify(before) !== JSON.stringify(next)) await update($, docs, () => next, { lasts: 'transcript' })
}
/** All'apertura del pannello: quali file non ci sono piu'. Una cartella di rete non si interroga. */
export async function openDocumenti($: EngineInterface) {
  await update($, docsView, () => VISTA)
  await aggiornaDocumenti($).catch(() => undefined)
  const { fissati, altri, letti } = dividi(await read($, docs), '')
  const local = [...fissati, ...altri.slice(0, SHOWN), ...letti.slice(0, SHOWN)].filter(one => /^[A-Za-z]:/.test(one.path))
  const there = await Promise.all(local.map(one => $.fs.exists(one.path).catch(() => true)))
  const missing = local.filter((_, i) => !there[i]).map(one => chiaveOf(one.path))
  await update($, docsView, (old): DocumentiVista => ({ ...old, missing }))
}
export function onDocumentiFine($: EngineInterface) { void dopo($).catch(() => undefined) }
async function dopo($: EngineInterface) {
  await $.clock.sleep(700)
  await aggiornaDocumenti($)
}

async function cambia($: EngineInterface, one: Documento, change: (old: Documento) => Documento) {
  const key = chiaveOf(one.path)
  await update($, docs, old => old.map(row => (chiaveOf(row.path) === key ? change(row) : row)), { lasts: 'transcript' })
}
const fissa = (old: Documento): Documento => {
  const { isPinned, ...rest } = old
  return isPinned ? rest : { ...rest, isPinned: true }
}
async function aggiungi($: EngineInterface, raw: string) {
  const path = normale(raw, '')
  if (path === '') {
    await update($, docsView, (old): DocumentiVista => ({ ...old, error: 'Scrivi il percorso intero, per esempio C:\\Documenti\\preventivo.pdf' }))
    return
  }
  const key = chiaveOf(path)
  await update($, docs, (old): Documento[] => [...old.filter(one => chiaveOf(one.path) !== key), { path, kind: 'aggiunto', isPinned: true }], { lasts: 'transcript' })
  await update($, docsView, (old): DocumentiVista => ({ ...old, draft: '', error: '' }))
}

/** Il percorso passa da una variabile d'ambiente: PowerShell non lo legge mai come comando. */
const APRI = 'Invoke-Item -LiteralPath $env:WORKBAY_FILE -ErrorAction Stop'
const MOSTRA = `Start-Process explorer.exe -ArgumentList ('/select,' + [char]34 + $env:WORKBAY_FILE + [char]34)`
async function lancia($: EngineInterface, one: Documento, how: 'apri' | 'mostra') {
  const argv = isPagina(one.path) ? ['explorer.exe', one.path] : ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', how === 'apri' && siApre(one.path) ? APRI : MOSTRA]
  const done = await $.process.run(argv, { timeoutMs: 15_000, env: { WORKBAY_FILE: one.path } }).catch(() => undefined)
  // explorer.exe finisce con 1 anche quando ha aperto.
  const isBad = done === undefined || (!isPagina(one.path) && done.exitCode !== 0)
  await update($, docsView, (old): DocumentiVista => ({ ...old, error: isBad ? `Non riesco ad aprire ${nomeOf(one.path)}.` : '' }))
}

export async function drawDocumenti($: EngineInterface, ui: Elements['desktop']): Promise<RenderElement> {
  const { Box, Button, Input, Svg, Text } = ui
  if (!(await read($, docsOn))) return <Text dimColor>L’elenco dei documenti è spento.</Text>
  const [all, now] = [await read($, docs), await read($, docsView)]
  const { fissati, altri, letti } = dividi(all, now.query)
  const set = (change: Partial<DocumentiVista>) => update($, docsView, (old): DocumentiVista => ({ ...old, ...change }))
  const riga = (one: Documento) => {
    const key = chiaveOf(one.path)
    const isGone = now.missing.includes(key)
    const place = cartellaOf(one.path)
    return (
      <Box key={`doc-${key}`} flexDirection="column" paddingY={0.25}>
        <Box gap={1} alignItems="center">
          <Button key={`fissa-${key}`} plain label={`${one.isPinned ? 'Togli dall’alto' : 'Fissa in alto'}: ${nomeOf(one.path)}`} onPress={() => cambia($, one, fissa)}>
            <Svg source={spillo(one.isPinned === true)} alt="" width={16} height={16} />
          </Button>
          <Box flexGrow={1} flexShrink={1} flexDirection="column">
            <Text weight={one.isPinned ? 'medium' : undefined} dimColor={isGone} wrap="truncate-middle">{nomeOf(one.path)}</Text>
            <Text dimColor size="footnote" wrap="truncate-end">{[isGone ? 'Non c’è più' : ORIGINE[one.kind], place].filter(Boolean).join(' · ')}</Text>
          </Box>
          {!isGone && siApre(one.path) && <Button key={`apri-${key}`} plain label="Apri" onPress={() => lancia($, one, 'apri')} />}
          {!isGone && !isPagina(one.path) && <Button key={`mostra-${key}`} plain dimColor label="Cartella" onPress={() => lancia($, one, 'mostra')} />}
          {!isGone && <Button key={`usa-${key}`} plain dimColor label="Usa" onPress={async () => { await $.prompt.fill({ text: `«${one.path}» `, mode: 'insert' }) }} />}
          <Button key={`via-${key}`} plain dimColor label="✕" onPress={() => cambia($, one, (old): Documento => { const { isPinned: _, ...rest } = old; return { ...rest, isHidden: true } })} />
        </Box>
      </Box>
    )
  }
  const count = all.filter(one => !one.isHidden).length
  return (
    <Box flexDirection="column" gap={1}>
      <Box gap={1} alignItems="center">
        <Text weight="semibold" size="heading">Documenti</Text>
        <Text dimColor tabular>{String(count)}</Text>
      </Box>
      {count > 8 && <Input key="docs-cerca" placeholder="cerca" value={now.query} onInput={query => { void set({ query }) }} onSubmit={query => { void set({ query }) }} />}
      {now.error !== '' && <Text color="warning" size="footnote">{now.error}</Text>}
      {fissati.length > 0 && (
        <Box key="docs-fissati" flexDirection="column" borderStyle="round" borderColor="#5b8def" backgroundColor="userMessageBackground">
          <Text color="#5b8def" weight="medium" size="footnote">Fissati in alto</Text>
          {fissati.map(riga)}
        </Box>
      )}
      {count === 0 && <Text dimColor>Qui compaiono i file consegnati o creati da Claude e quelli che alleghi tu.</Text>}
      {count > 0 && now.query !== '' && fissati.length + altri.length + letti.length === 0 && <Text dimColor>Nessun documento con queste parole.</Text>}
      {altri.length > 0 && <Box key="docs-altri" flexDirection="column">{altri.slice(0, SHOWN).map(riga)}</Box>}
      {altri.length > SHOWN && <Text dimColor size="footnote">{`… e altri ${altri.length - SHOWN}: cercali per nome`}</Text>}
      {letti.length > 0 && (
        <Box><Button key="docs-letti" plain dimColor label={`${now.isRead ? 'Nascondi' : 'Mostra'} quelli solo letti da Claude (${letti.length})`} onPress={() => set({ isRead: !now.isRead })} /></Box>
      )}
      {now.isRead && letti.length > 0 && <Box key="docs-solo-letti" flexDirection="column">{letti.slice(0, SHOWN).map(riga)}</Box>}
      <Input key="docs-nuovo" placeholder="aggiungi un percorso" value={now.draft} onInput={draft => { void set({ draft }) }} onSubmit={value => { void aggiungi($, value) }} />
      <Text dimColor size="footnote">La ✕ toglie la voce dall’elenco, non cancella il file.</Text>
    </Box>
  )
}
/** Quanti documenti, e quanti fissati: per la scheda nella pagina iniziale. */
export async function quantiDocumenti($: EngineInterface) {
  const shown = (await read($, docs)).filter(one => !one.isHidden && (one.kind !== 'letto' || one.isPinned))
  return { all: shown.length, pinned: shown.filter(one => one.isPinned).length }
}

export function registerDocumenti(on: Parameters<Register>[0]) {
  on('command.run', { command: 'documenti' }, async $ => {
    await update($, view, (): View => 'documents')
    await openDocumenti($)
    await $.ui.open({ id: PANE, title: 'Workbay', focus: true })
    return { text: 'Documenti aperti.' }
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if ((await read($, view)) !== 'documents') return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const back = <Box><Button key="back" label="‹ Workbay" onPress={() => update($, view, (): View => 'home')} /></Box>
    if (e.surface !== 'desktop') return <Box flexDirection="column" gap={1}>{back}<Text dimColor>I documenti si usano nell’app Claude Desktop.</Text></Box>
    const body = await drawDocumenti($, $.ui.resolve(e))
    return <Box flexDirection="column" gap={1}>{back}{body}</Box>
  })
}
