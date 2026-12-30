import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderSurface } from 'claude-code'

import type { ColorMode } from '../../types'
import { keyOf } from '../ricche/lib'
import { type AvvisoKind, type Campo, campiOf, type Colonna, colonneOf, percentsOf, type Pezzo, plain, programmaOf, riempi, type Stato, statoOf, tsvOf } from './forma'
import { salvaSpunte } from './spunte'

/** Le spunte delle procedure: le scrive spunte.ts. */
const checks = atom({ plugin: 'workbay', key: 'checks' } as const, {} as Record<string, string>, { shape: 'checks-1' })
/** I valori scritti nei campi. Solo per questa sessione: possono essere riservati e non si salvano. */
const fields = atom({ plugin: 'workbay', key: 'fields' } as const, {} as Record<string, string>, { shape: 'fields-1' })
/** L'ultimo pulsante premuto e com'e' andata: "<chiave>:ok" o "<chiave>:fail". */
const pressed = atom({ plugin: 'workbay', key: 'pressed' } as const, '' as string)

async function flash($: EngineInterface, key: string, isOk: boolean) {
  const mark = `${key}:${isOk ? 'ok' : 'fail'}`
  await update($, pressed, () => mark)
  await $.clock.sleep(1600)
  await update($, pressed, old => (old === mark ? '' : old))
}

/** Un blocco di piu' righe chiede un secondo clic, entro pochi secondi, prima di partire. */
async function askTwice($: EngineInterface, key: string) {
  const mark = `${key}:ask`
  await update($, pressed, () => mark)
  await $.clock.sleep(6000)
  await update($, pressed, old => (old === mark ? '' : old))
}

async function copy($: EngineInterface, key: string, text: string, surface: RenderSurface) {
  const done = await $.ui.copy({ text, surface })
  await flash($, key, done.isCopied)
}

const AVVISI: Record<AvvisoKind, { title: string; color: string; tint: string; light: string; dark: string; path: string }> = {
  info: { title: 'Nota', color: 'suggestion', tint: '#38bdf81a', light: '#0284c7', dark: '#38bdf8', path: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 11v5.5M12 7.6v.1' },
  tip: { title: 'Suggerimento', color: 'success', tint: '#22c55e1a', light: '#16a34a', dark: '#4ade80', path: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z' },
  important: { title: 'Importante', color: 'merged', tint: '#a78bfa1f', light: '#7c3aed', dark: '#a78bfa', path: 'M5 4h14v12H9l-4 4zM12 7.5v4M12 13.8v.1' },
  warn: { title: 'Attenzione', color: 'warning', tint: '#f5a5241f', light: '#d97706', dark: '#f5a524', path: 'M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.1' },
  danger: { title: 'Pericolo', color: 'error', tint: '#f4505e1f', light: '#e11d48', dark: '#f4505e', path: 'M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3zM12 7.5v5M12 15.8v.1' },
}
const PILLS: Record<Stato, { color: string | undefined; tint: string }> = {
  ok: { color: 'success', tint: '#22c55e24' },
  bad: { color: 'error', tint: '#f4505e24' },
  warn: { color: 'warning', tint: '#f5a52424' },
  off: { color: undefined, tint: '#8a8f9824' },
}

const avvisoIcon = (type: AvvisoKind, mode: ColorMode): string => {
  const { light, dark, path } = AVVISI[type]
  const css = mode === 'light' ? `path{stroke:${light}}` : mode === 'dark' ? `path{stroke:${dark}}` : `path{stroke:${light}}@media (prefers-color-scheme: dark){path{stroke:${dark}}}`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18"><style>${css}</style><path fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="${path}"/></svg>`
}

export type Contesto = {
  // La tavola degli elementi della superficie: quella di $.ui.resolve(e).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ui: any
  mode: ColorMode
  /** Chiave della risposta: distingue campi e pulsanti di risposte diverse. */
  reply: string
  save: (code: string, lang: string) => Promise<boolean>
  run: (code: string, lang: string) => Promise<boolean>
}

/** Disegna un pezzo. `shown` dice quali campi mostra: ognuno compare una volta sola nella risposta. */
export async function drawPezzo($: EngineInterface, ctx: Contesto, piece: Pezzo, index: number, shown: readonly Campo[]) {
  const { Box, Button, Code, Markdown, Svg, Text } = ctx.ui
  const key = `${ctx.reply}-${index}`
  const last = await read($, pressed)
  const said = (id: string, idle: string, ok: string) => (last === `${id}:ok` ? `✓ ${ok}` : last === `${id}:fail` ? 'Non riuscito' : idle)

  if (piece.kind === 'md') return <Markdown text={piece.text} />

  if (piece.kind === 'avviso') {
    const look = AVVISI[piece.type]
    return (
      <Box key={key} flexDirection="column" borderStyle="round" borderColor={look.color} backgroundColor={look.tint}>
        <Box gap={1} alignItems="center">
          <Svg source={avvisoIcon(piece.type, ctx.mode)} alt="" width={18} height={18} />
          <Text weight="semibold" color={look.color}>{look.title}</Text>
        </Box>
        <Markdown text={piece.text} />
      </Box>
    )
  }

  if (piece.kind === 'scelte') {
    return (
      <Box key={key} flexDirection="column" gap={1}>
        <Box gap={1} flexWrap="wrap" position="relative">
          {piece.options.map((option, i) => (
            <Button key={`${key}:scelta-${i}`} label={plain(option)} onPress={async () => { await $.prompt.fill({ text: plain(option) }) }} />
          ))}
        </Box>
        <Text dimColor size="footnote">La scelta va nella casella: la invii tu.</Text>
      </Box>
    )
  }

  if (piece.kind === 'procedura') {
    const id = keyOf(piece.tasks.map(task => task.text).join('\n'))
    const kept = (await read($, checks))[id]
    const marks = piece.tasks.map((task, i) => (kept?.length === piece.tasks.length ? kept.charAt(i) === '1' : task.isDone))
    const done = marks.filter(Boolean).length
    const isAll = done === marks.length
    return (
      <Box key={key} flexDirection="column" gap={1} borderStyle="round" backgroundColor="userMessageBackground">
        <Box gap={2} alignItems="center">
          <Text weight="semibold" tabular color={isAll ? 'success' : undefined}>{`${done} di ${marks.length} fatti`}</Text>
          <Box flexGrow={1} height={0.3} backgroundColor="promptBorder">
            <Box width={`${Math.round((done / marks.length) * 100)}%`} height={0.3} backgroundColor="success" />
          </Box>
        </Box>
        <Box flexDirection="column" gap={0.5}>
          {piece.tasks.map((task, i) => (
            <Box key={`${key}:passo-${i}`} gap={1} alignItems="flex-start" position="relative">
              <Box flexShrink={0}>
                <Button
                  key={`${key}:spunta-${i}`} label={`${marks[i] ? 'Fatto' : 'Da fare'}: ${plain(task.text).slice(0, 80)}`} plain
                  onPress={() => salvaSpunte($, () => ({ [id]: marks.map((mark, j) => ((j === i ? !mark : mark) ? '1' : '0')).join('') }))}
                >
                  <Text color={marks[i] ? 'success' : undefined} size="heading">{marks[i] ? '☑' : '☐'}</Text>
                </Button>
              </Box>
              <Box flexGrow={1} flexShrink={1}><Markdown text={task.text} dimColor={marks[i]} /></Box>
              <Box position="absolute" top={0} right={0} display="none" hover={{ display: 'flex' }}>
                <Button
                  key={`${key}:chiedi-${i}`} label="Chiedi"
                  onPress={async () => { await $.prompt.fill({ text: `Sul passo «${plain(task.text).split('\n')[0]}»: ` }) }}
                />
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    )
  }

  if (piece.kind === 'codice') {
    const all = campiOf(piece.code)
    const values = await read($, fields)
    const idOf = (name: string) => `${ctx.reply}:${name.toLowerCase()}`
    const given = Object.fromEntries(all.map(one => [one.name.toLowerCase(), values[idOf(one.name)] ?? one.example]))
    const { code, missing } = riempi(piece.code, given)
    const canSave = piece.lang !== '' && piece.code.includes('\n')
    const saveButton = canSave && (
      <Button key={`${key}:salva`} label={said(`${key}:salva`, 'Salva', 'Salvato in Download')} onPress={async () => { await flash($, `${key}:salva`, await ctx.save(code, piece.lang)) }} />
    )
    const canRun = programmaOf(piece.lang) !== undefined
    // Dati e testo senza campi restano nel blocco dell'app, coi suoi pulsanti.
    if (all.length === 0 && !canRun) {
      if (!saveButton) return <Markdown text={piece.raw} />
      return (
        <Box key={key} flexDirection="column" gap={0.5}>
          <Markdown text={piece.raw} />
          <Box position="relative" gap={1}>{saveButton}</Box>
        </Box>
      )
    }
    const { Input } = ctx.ui
    const mine = Input ? shown : []
    const lines = code.split('\n').filter(line => line.trim()).length
    const runId = `${key}:esegui`
    const isAsked = last === `${runId}:ask`
    const start = async () => {
      if (lines > 1 && !isAsked) return askTwice($, runId)
      await flash($, runId, await ctx.run(code, piece.lang))
    }
    return (
      <Box key={key} flexDirection="column" gap={1} borderStyle="round" backgroundColor="userMessageBackground">
        {mine.length > 0 && (
          <Box gap={2} flexWrap="wrap">
            {mine.map(one => {
              const write = (value: string) => update($, fields, old => ({ ...old, [idOf(one.name)]: value }))
              return (
                <Box key={`${key}:riga-${one.name}`} flexDirection="column">
                  <Text dimColor size="footnote">{one.name}</Text>
                  <Input
                    key={`${key}:campo-${one.name}`} placeholder={one.example || one.name} value={given[one.name.toLowerCase()] ?? ''} submitLabel="ok"
                    onInput={(value: string) => { void write(value) }} onSubmit={(value: string) => { void write(value) }}
                  />
                </Box>
              )
            })}
          </Box>
        )}
        <Code source={code} language={piece.lang || undefined} />
        <Box gap={1} alignItems="center" flexWrap="wrap" position="relative">
          {canRun && missing === 0 && (
            <Button key={runId} variant="primary" label={isAsked ? `Conferma: esegui ${lines} righe` : said(runId, '▶ Esegui', 'Avviato')} onPress={start} />
          )}
          <Button
            key={`${key}:copia`} label={said(`${key}:copia`, 'Copia', 'Copiato')}
            onPress={(press: { surface: RenderSurface }) => copy($, `${key}:copia`, code, press.surface)}
          />
          {saveButton}
          {missing > 0 && <Text dimColor size="footnote">{missing === 1 ? 'Manca un valore per eseguirlo' : `Mancano ${missing} valori per eseguirlo`}</Text>}
        </Box>
      </Box>
    )
  }

  // Tabella. Oltre un certo numero di righe resta quella dell'app, con la copia.
  const copyButton = (
    <Box position="relative">
      <Button
        key={`${key}:tabella`} label={said(`${key}:tabella`, 'Copia tabella', 'Copiata')}
        onPress={(press: { surface: RenderSurface }) => copy($, `${key}:tabella`, tsvOf(piece.rows), press.surface)}
      />
    </Box>
  )
  const [head = [], ...body] = piece.rows
  if (body.length > 60 || head.length > 10) return <Box key={key} flexDirection="column" gap={0.5}><Markdown text={piece.raw} />{copyButton}</Box>

  const columns = colonneOf(piece.rows, piece.aligns)
  const isWide = columns.reduce((sum, one) => sum + one.chars + 2, 0) > 110
  const percents = percentsOf(columns)
  const widthOf = (c: number) => (isWide ? (columns[c]?.chars ?? 10) + 2 : `${percents[c] ?? 10}%`)
  const justify = (column: Colonna | undefined) => (column?.align === 'right' ? 'flex-end' : column?.align === 'center' ? 'center' : 'flex-start')

  const inline = (text: string, isStrong: boolean) => {
    if (/\]\(|<\w|https?:|~~|\$/.test(text)) return <Markdown text={text.replace(/<br\s*\/?>/gi, ' ')} />
    const runs = text.replace(/<br\s*\/?>/gi, ' ').split(/(\*\*.+?\*\*|`[^`]+`)/).filter(Boolean)
    return (
      <Text weight={isStrong ? 'semibold' : undefined} tabular>
        {runs.map(run => run.startsWith('**') && run.length > 4
          ? <Text weight="semibold">{plain(run)}</Text>
          : run.startsWith('`') && run.length > 2 ? <Text mono>{run.slice(1, -1)}</Text> : run)}
      </Text>
    )
  }
  const cell = (text: string, r: number, c: number) => {
    const state = c > 0 ? statoOf(text) : null
    if (state) {
      const look = PILLS[state.type]
      return (
        <Box backgroundColor={look.tint} paddingX={1}>
          <Text color={look.color} dimColor={!look.color} weight="medium" size="footnote">{`● ${state.text}`}</Text>
        </Box>
      )
    }
    const code = /^`([^`]+)`$/.exec(text)?.[1]
    if (code) {
      const id = `${key}:cella-${r}-${c}`
      return (
        <Button key={id} label={`Copia ${code}`} plain onPress={(press: { surface: RenderSurface }) => copy($, id, code, press.surface)}>
          <Text mono>{last === `${id}:ok` ? '✓ copiato' : code}</Text>
        </Button>
      )
    }
    const share = columns[c]?.bars?.[r]
    if (share === undefined || share === null) return inline(text, false)
    return (
      <Box flexDirection="column" flexGrow={1} alignItems="flex-end">
        {inline(text, share === 100)}
        <Box width="100%" height={0.2} justifyContent="flex-end"><Box width={`${share}%`} height={0.2} backgroundColor="suggestion" /></Box>
      </Box>
    )
  }
  return (
    <Box key={key} flexDirection="column" gap={0.5}>
      <Box flexDirection="column" borderStyle="round" overflowX={isWide ? 'scroll' : undefined}>
        <Box>
          {head.map((title, c) => (
            <Box width={widthOf(c)} flexShrink={0} paddingRight={2} justifyContent={justify(columns[c])}><Text weight="semibold" dimColor size="footnote">{plain(title)}</Text></Box>
          ))}
        </Box>
        {body.map((row, r) => (
          <Box flexDirection="column">
            <Box height={0.05} backgroundColor="promptBorder" />
            <Box key={`${key}:riga-${r}`} alignItems="center" paddingY={0.3} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
              {row.map((text, c) => (
                <Box width={widthOf(c)} flexShrink={0} paddingRight={2} justifyContent={justify(columns[c])}>{cell(text, r, c)}</Box>
              ))}
            </Box>
          </Box>
        ))}
      </Box>
      {copyButton}
    </Box>
  )
}
