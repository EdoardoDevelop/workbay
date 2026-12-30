import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface } from 'claude-code'

import { accendiCapitoli } from '../capitoli/registra'
import { accendiDocumenti } from '../documenti/registra'
import { accendiAvvio } from '../avvio'
import { accendiFilo } from '../filo/registra'
import { accendiLimiti } from '../limiti/registra'
import { accendiVersione } from '../versione'
import { accendiSospesi } from '../sospesi/registra'
import type { ColorMode, View } from '../../types'
import { type Contesto, drawPezzo } from '../risposte/disegna'
import { startSpunte } from '../risposte/spunte'
import { type Campo, campiOf, dividi, fileOf, type Pezzo, programmaOf } from '../risposte/forma'
import { FORMA_ITEMS, ITEMS } from './esempi'
import { keyOf, type Kind, type Segment, splitReply, svgSize, TEXT_PX } from './lib'
import { draw, RENDERERS } from './registry'
import { BROWSERS, darkModeArgv, downloadsArgv, openArgv, type Platform, revealArgv, runArgv, vuoleFile, screenshotArgv, win } from './host'
import { ICON_PX, type Icon, iconSvg } from './icons'
import { makeViz, type Viz } from './vendor/viz.js'
import { SHOT_PAD, shotHtml, viewerHtml } from './viewer'

const PANE = 'workbay'
const MODES: readonly ColorMode[] = ['auto', 'light', 'dark']
const stepsOn = atom({ plugin: 'workbay', key: 'stepsOn' } as const, true)
const helpsOn = atom({ plugin: 'workbay', key: 'helpsOn' } as const, true)
const openOn = atom({ plugin: 'workbay', key: 'openOn' } as const, true)
const limitsOn = atom({ plugin: 'workbay', key: 'limitsOn' } as const, true)
const updatesOn = atom({ plugin: 'workbay', key: 'updatesOn' } as const, true)
const threadOn = atom({ plugin: 'workbay', key: 'threadOn' } as const, true)
const docsOn = atom({ plugin: 'workbay', key: 'docsOn' } as const, true)
const pendingOn = atom({ plugin: 'workbay', key: 'pendingOn' } as const, true)
const chaptersOn = atom({ plugin: 'workbay', key: 'chaptersOn' } as const, true)
const barOn = atom({ plugin: 'workbay', key: 'barOn' } as const, true)
const view = atom({ plugin: 'workbay', key: 'view' } as const, 'home' as View, { shape: 'view-1' })
const isOn = atom({ plugin: 'workbay', key: 'drawOn' } as const, true as boolean)
const hasForm = atom({ plugin: 'workbay', key: 'formOn' } as const, true as boolean)
const mode = atom({ plugin: 'workbay', key: 'drawMode' } as const, 'auto' as ColorMode)
const size = atom({ plugin: 'workbay', key: 'drawSize' } as const, 0 as number)
// What the last press on each drawing's controls did, by drawing key, as
// "<action>:<busy|ok|fail>". The button says it in its own label (toasts did
// not show on the desktop, and a note beside the buttons ran long).
const notes = atom({ plugin: 'workbay', key: 'drawNotes' } as const, {} as Record<string, string>, { shape: 'notes-1' })
type Action = 'open' | 'save' | 'copy'
const LABELS: Record<Action, Record<'idle' | 'busy' | 'ok' | 'fail', string>> = {
  open: { idle: 'Apri', busy: 'Apro…', ok: 'Aperto', fail: 'Non aperto' },
  save: { idle: 'Salva PNG', busy: 'Salvo…', ok: 'Salvato', fail: 'Non salvato' },
  copy: { idle: 'Copia sorgente', busy: 'Copio…', ok: 'Copiato', fail: 'Non copiato' },
}
const stateOf = (action: Action, status: string | undefined) => {
  const [was, state] = (status ?? '').split(':')
  return was === action && (state === 'busy' || state === 'ok' || state === 'fail') ? state : 'idle'
}
const labelOf = (action: Action, status: string | undefined) => LABELS[action][stateOf(action, status)]
const iconOf = (action: Action, status: string | undefined): Icon => {
  const state = stateOf(action, status)
  return state === 'idle' ? action : state
}

const TITLES: Record<Kind, string> = { math: 'Formula', dot: 'Schema', mermaid: 'Schema', chart: 'Grafico', plot: 'Funzione', svg: 'Disegno' }

const fileStem = (noun: string, key: string) => `${noun.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${key}`
const PROMPT = {
  id: 'workbay:disegni',
  scope: 'session',
  text: [
    '# Rich replies',
    'This client draws some blocks of your replies as pictures. Use them when a picture explains more than words; keep everything else plain Markdown.',
    '- Display math: TeX between `$$` lines (or `\\[` … `\\]`), alone on its lines, typeset with MathJax (AMS, physics, mhchem and the other standard packages).',
    '- Inline math is NOT rendered: in running text write maths as plain text or Unicode (x², α, ≤), never `$…$`.',
    '- Diagrams: a ```dot fence holding a Graphviz graph. Nodes default to themed rounded boxes and edges to a muted line; set shapes freely, but leave colours and fonts at their defaults unless colour carries meaning.',
    '- Software diagrams: a ```mermaid fence, in Mermaid syntax: flowchart/graph (flows, architecture and network diagrams: use subgraphs for zones, [(db)] cylinders, {{service}} hexagons), classDiagram (UML classes, members, generics, <<interface>>, all relation arrows and multiplicities), erDiagram (database schemas: entities with typed attributes and PK/FK/UK keys, crow\'s-foot relations), stateDiagram-v2 (states, [*], composite states, <<choice>>/<<fork>>/<<join>>) and sequenceDiagram (participants, actors, all arrow kinds, activations, notes, autonumber, loop/alt/opt/par/critical/break), pie and xychart-beta (bar and line series; drawn as a chart). Leave out classDef, style and click lines: the client themes the drawing. Other Mermaid diagram types are not drawn.',
    '- Data charts: a ```chart fence holding JSON, drawn with exact geometry in the reader\'s theme. Prefer it to hand-drawn SVG for any chart. Fields: `type` (column, bar, stacked-column, stacked-bar, line, area, scatter, pie, donut, histogram, box, heatmap, spark), optional `title`, `unit`, `xLabel`, `yLabel`, `width` (240–640), `height` (140–480), and the data as ONE of: `"data": [["label", value], …]` for one series; `"labels": [ … ], "series": [{"name": …, "values": [ … ]}, …]` for several (one value per label); or `"series": [{"name": …, "points": [[x, y], …]}, …]` for a numeric x axis (scatter, line, area). Other shapes: histogram takes raw `"values": [ … ]` and optional `bins`; box takes `"series": [{"name": …, "values": [raw samples]}]`; heatmap takes `"x": [ … ], "y": [ … ], "values": [[a row per y]]` (null for no value); spark (a tiny inline trend, about 160×32) takes `"values": [ … ]`. In a column chart a series with `"type": "line"` is drawn as a line over the columns. Optional `min`/`max` fix the value axis. At most 8 series; pie and donut take one series and fold slices past 7 into Other. Plot only real numbers: never invent data to fill a chart.',
    '- Function plots: a ```plot fence, one expression per line (`y = x^2`, `n*log2(n)`, `sin(x)/x`), optional `x: 0..2*pi` (default -10..10), `y: -1..1`, `title: …`, `xlabel: …`, `ylabel: …`. Functions: sin cos tan asin acos atan sinh cosh tanh sqrt cbrt abs exp ln log (base 10) log2 floor ceil round sign min max pow; constants pi, e, tau; `^` for powers.',
    '- Other drawings: a ```svg fence holding one standalone <svg> whose viewBox equals its width and height (1 unit = 1 px), at most 640 wide, under 100 KB. The client styles it to match the reader\'s theme and text: do not set font-family, font-size or colours on text, and use these classes instead of colours: `s1`…`s8` fill a mark with categorical colours in that order (one per series, never cycled), `l1`…`l8` stroke a line series in the same colours, `axis` and `grid` for axis and grid lines, `muted` for secondary text, `small` for tick labels, `title` for a bold label. Leave a 2 px gap between adjacent bars, keep gridlines light and few, label series directly where there are four or fewer, and add a legend for two or more. No scripts, external images or fonts.',
  ].join('\n'),
} as const

const FORM = {
  id: 'workbay:forma',
  scope: 'session',
  text: [
    '# Reply layout',
    'This client also draws these parts of a reply as cards. Use them where they help; a short question gets a short plain answer, with none of them.',
    '- Notices: a quote whose first line starts with `> Nota:`, `> Suggerimento:`, `> Importante:`, `> Attenzione:` (a risk, something to check first) or `> Pericolo:` (cannot be undone, such as deleting data).',
    '- Tables for data to compare or copy (addresses, hosts, ports, prices, dates): states as single words (OK, Errore, Attivo, In attesa), amounts as plain numbers with their unit, and a value to copy alone in its cell in backticks.',
    '- Steps the user will carry out one by one: a task list (`- [ ] step`), drawn with boxes to tick.',
    '- Commands and scripts: a fenced block with its language. A value only the user knows is `{{Name}}` or `{{Name|example}}`, never made up: fields to fill in are drawn above the code. PowerShell, cmd, bash, Python and JavaScript blocks get a Run button that starts them on this Windows PC in a window of their own (bash is Git Bash): when code is meant for another machine, say so in the text.',
    '- When you end by asking the user to pick a way to go on: a ```scelte fence placed last, 2 to 6 options, one per line, each short and worded as the user\'s own answer; drawn as buttons.',
  ].join('\n'),
} as const

// Deciso una volta: cambiarlo a sessione aperta farebbe rileggere tutto il prompt.
let taught: (typeof PROMPT | typeof FORM)[] | undefined

// ---- Engine helpers -------------------------------------------------------------
// Everything that uses $ is in this file, so what the mod can reach reads here.

// Graphviz compiles once per load, on the first diagram.
let vizP: Promise<Viz> | null = null
function vizOf($: EngineInterface): Promise<Viz> {
  vizP ??= $.wasm.compile('./vendor/graphviz.wasm').then(makeViz).catch((err: unknown) => {
    vizP = null
    throw err
  })
  return vizP
}

let downloads: string | undefined

// The Downloads folder, asked once per load; undefined when the OS says nothing.
async function downloadsDir($: EngineInterface, platform: Platform): Promise<string | undefined> {
  if (downloads) return downloads
  const { exitCode, stdout } = await $.process.run(downloadsArgv(platform), { timeoutMs: 10_000 })
  const dir = stdout.trim().replace(/\\/g, '/')
  if (exitCode === 0 && dir) downloads = dir
  return downloads
}

// Both ignore exit codes: explorer.exe exits 1 when it worked.
async function openFile($: EngineInterface, platform: Platform, file: string): Promise<void> {
  await $.process.run(openArgv(platform, file), { timeoutMs: 10_000 })
}
async function revealFile($: EngineInterface, platform: Platform, file: string): Promise<void> {
  const env = { RICH_REPLIES_FILE: platform === 'windows' ? win(file) : file }
  await $.process.run(revealArgv(platform, file), { timeoutMs: 10_000, env })
}

let browser: string | null | undefined

// A headless-capable browser on this machine, looked for once per load.
async function findBrowser($: EngineInterface, platform: Platform): Promise<string | undefined> {
  if (browser !== undefined) return browser ?? undefined
  browser = null
  for (const path of BROWSERS[platform] ?? []) {
    try {
      await $.fs.stat(path)
      browser = path
      break
    } catch {}
  }
  return browser ?? undefined
}

// Whether the OS is in dark mode; light where it cannot say.
async function isOsDark($: EngineInterface, platform: Platform): Promise<boolean> {
  const argv = darkModeArgv(platform)
  if (!argv) return false
  try {
    const { exitCode, stdout } = await $.process.run(argv, { timeoutMs: 10_000 })
    return exitCode === 0 && (platform === 'windows' ? /\b0x0\b/ : /dark/i).test(stdout)
  } catch {
    return false
  }
}

/** Le istruzioni sui disegni per il prompt di sistema; nessuna dove non si disegna. */
export async function drawingSections($: EngineInterface, surfaces: readonly string[]) {
  if (!surfaces.some(s => s !== 'terminal')) return []
  taught ??= [
    ...((await $.store.get('drawOn')) !== false ? [PROMPT] : []),
    ...((await $.store.get('formOn')) !== false ? [FORM] : []),
  ]
  return taught
}

/** All'avvio della sessione: il motore ammette un solo aggancio, quello di register.tsx. */
export async function startRicche($: EngineInterface) {
  const [storedOn, storedMode, storedSize] = [await $.store.get('drawOn'), await $.store.get('drawMode'), Number(await $.store.get('drawSize'))]
  await update($, isOn, () => storedOn !== false)
  const storedForm = await $.store.get('formOn')
  await update($, hasForm, () => storedForm !== false)
  await startSpunte($)
  if (MODES.includes(storedMode as ColorMode)) await update($, mode, () => storedMode as ColorMode)
  if (storedSize >= 9 && storedSize <= 32) await update($, size, () => storedSize)
}

/** Salva un blocco di codice in Download e lo mostra nella cartella. */
async function saveCode($: EngineInterface, code: string, lang: string): Promise<boolean> {
  try {
    const { platform = 'unknown' } = await $.session.info()
    const dir = await downloadsDir($, platform)
    if (!dir) return false
    const { extension, text } = fileOf(code, lang)
    const file = `${dir}/codice-${keyOf(code)}.${extension}`
    await $.fs.write(file, text)
    await revealFile($, platform, file)
    return true
  } catch (err) {
    $.ui.log(`risposte: codice non salvato: ${err instanceof Error ? err.message : String(err)}`)
    return false
  }
}

/** Esegue un blocco di codice in una finestra sua, nella cartella della sessione, che resta aperta. */
async function runCode($: EngineInterface, code: string, lang: string): Promise<boolean> {
  try {
    const program = programmaOf(lang)
    const info = await $.session.info()
    if (!program || info.platform !== 'windows') return false
    const env: Record<string, string> = {}
    if (vuoleFile(program)) {
      const { extension, text } = fileOf(code, lang)
      const dir = (info.scratchpadDir ?? `${info.configRoot ?? $.plugin.root}/workbay`).replace(/\\/g, '/')
      const file = `${dir}/codici/${keyOf(code)}.${extension}`
      await $.fs.write(file, program === 'cmd' ? `@chcp 65001>nul\r\n${text}` : text)
      env.WORKBAY_CODICE = file.replace(/\//g, '\\')
    } else env.WORKBAY_TESTO = code
    const { exitCode, stderr } = await $.process.run(runArgv(program), { timeoutMs: 15_000, env })
    if (exitCode !== 0) $.ui.log(`risposte: codice non eseguito (${exitCode}): ${stderr.slice(-300)}`)
    return exitCode === 0
  } catch (err) {
    $.ui.log(`risposte: codice non eseguito: ${err instanceof Error ? err.message : String(err)}`)
    return false
  }
}

export function registerRicche(on: Parameters<Register>[0]) {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if ((await read($, view)) !== 'drawings') return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const [active, form, now, px] = [await read($, isOn), await read($, hasForm), await read($, mode), await read($, size)]
    const hasDocs = await read($, docsOn)
    const opens = await read($, openOn)
    const hasLimits = await read($, limitsOn)
    const tellsNew = await read($, updatesOn)
    const [hasChapters, hasPending] = [await read($, chaptersOn), await read($, pendingOn)]
    const [steps, tips, bar, hasThread] = [await read($, stepsOn), await read($, helpsOn), await read($, barOn), await read($, threadOn)]
    const setSize = async (value: number) => {
      await update($, size, () => value)
      await $.store.set('drawSize', value)
    }
    return (
      <Box flexDirection="column" gap={1}>
        <Box><Button key="back" label="‹ Workbay" onPress={() => update($, view, (): View => 'home')} /></Box>
        <Text weight="semibold" size="heading">Aspetto delle risposte</Text>
        <Text dimColor>Le risposte diventano più facili da leggere e da usare: avvisi colorati, tabelle da copiare, passi da spuntare, schemi e grafici.</Text>
        <Box flexDirection="column" gap={1} borderStyle="round" backgroundColor="userMessageBackground">
          <Box><Button
            key="open-on" label={`${opens ? '☑' : '☐'} Pannello aperto all’inizio di ogni sessione`}
            onPress={() => accendiAvvio($, !opens)}
          /></Box>
          <Box><Button
            key="limits-on" label={`${hasLimits ? '☑' : '☐'} Limiti del piano nella pagina iniziale`}
            onPress={() => accendiLimiti($, !hasLimits)}
          /></Box>
          <Box><Button
            key="updates-on" label={`${tellsNew ? '☑' : '☐'} Avviso quando esce una versione nuova`}
            onPress={() => accendiVersione($, !tellsNew)}
          /></Box>
          <Box><Button
            key="form-on" label={`${form ? '☑' : '☐'} Avvisi, tabelle, scelte e procedure`}
            onPress={async () => { await update($, hasForm, () => !form); await $.store.set('formOn', !form) }}
          /></Box>
          <Box><Button
            key="draw-on" label={`${active ? '☑' : '☐'} Schemi, grafici e formule`}
            onPress={async () => { await update($, isOn, () => !active); await $.store.set('drawOn', !active) }}
          /></Box>
          <Box><Button
            key="steps-on" label={`${steps ? '☑' : '☐'} Passaggi di lavoro in parole semplici`}
            onPress={async () => { await update($, stepsOn, () => !steps); await $.store.set('stepsOn', !steps) }}
          /></Box>
          <Box><Button
            key="helps-on" label={`${tips ? '☑' : '☐'} Suggerimenti, «Chiedi su questo» e «Bentornato»`}
            onPress={async () => { await update($, helpsOn, () => !tips); await $.store.set('helpsOn', !tips) }}
          /></Box>
          <Box><Button
            key="bar-on" label={`${bar ? '☑' : '☐'} Barra del lavoro in corso e riepilogo finale`}
            onPress={async () => { await update($, barOn, () => !bar); await $.store.set('barOn', !bar) }}
          /></Box>
          <Box><Button
            key="thread-on" label={`${hasThread ? '☑' : '☐'} Filo della conversazione e «Salva nel filo»`}
            onPress={() => accendiFilo($, !hasThread)}
          /></Box>
          <Box><Button
            key="pending-on" label={`${hasPending ? '☑' : '☐'} Elenco delle cose in sospeso`}
            onPress={() => accendiSospesi($, !hasPending)}
          /></Box>
          <Box><Button
            key="docs-on" label={`${hasDocs ? '☑' : '☐'} Elenco dei documenti della conversazione`}
            onPress={() => accendiDocumenti($, !hasDocs)}
          /></Box>
          <Box><Button
            key="chapters-on" label={`${hasChapters ? '☑' : '☐'} Risposte lunghe a capitoli`}
            onPress={() => accendiCapitoli($, !hasChapters)}
          /></Box>
          <Box gap={1} alignItems="center" flexWrap="wrap">
            <Text dimColor>Colori</Text>
            {([['auto', 'Automatici'], ['light', 'Chiari'], ['dark', 'Scuri']] as const).map(([value, label]) => (
              <Button
                key={`mode-${value}`} label={label} variant={now === value ? 'primary' : 'secondary'}
                onPress={async () => { await update($, mode, (): ColorMode => value); await $.store.set('drawMode', value) }}
              />
            ))}
          </Box>
          <Box gap={1} alignItems="center" flexWrap="wrap">
            <Text dimColor>Testo</Text>
            {([[0, 'Normale'], [19, 'Grande'], [23, 'Molto grande']] as const).map(([value, label]) => (
              <Button key={`size-${value}`} label={label} variant={px === value ? 'primary' : 'secondary'} onPress={() => setSize(value)} />
            ))}
          </Box>
        </Box>
        <Text dimColor size="footnote">Automatici segue Windows. Se la chat ha un tema diverso e le scritte si leggono male, scegli Chiari o Scuri.</Text>
        <Text dimColor weight="medium" size="footnote">Prova: il testo va nella casella, poi lo modifichi e lo invii</Text>
        {[...FORMA_ITEMS, ...ITEMS].map(([label, text]) => (
          <Box key={`row-${label}`}><Button key={`try-${label}`} label={label} onPress={async () => { await $.prompt.fill({ text }) }} /></Box>
        ))}
        <Text dimColor size="footnote">Se ne spegni uno, le risposte tornano normali subito; Claude smette di usarlo dalla prossima sessione.</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const [draws, forms] = [await read($, isOn), await read($, hasForm)]
    // Una risposta enorme non sta in un disegno solo: la mostra l'app.
    if (e.surface === 'terminal' || e.props.isSummary || !(draws || forms) || e.props.text.length > 60_000) return next(e)
    const segments: (Segment | Pezzo)[] = (draws ? splitReply(e.props.text) : [{ kind: 'md' as const, text: e.props.text }])
      .flatMap((one): (Segment | Pezzo)[] => (one.kind === 'md' && forms ? dividi(one.text) : [one]))
    if (!segments.some(s => s.kind !== 'md')) return next(e)

    const colorMode = await read($, mode)
    const setPx = Number(await read($, size))
    const textPx = setPx >= 9 && setPx <= 32 ? setPx : (TEXT_PX[e.surface] ?? 14)
    const { Box, Button, Markdown, Svg, Text } = $.ui.resolve(e)
    const noted = await read($, notes)
    const ctx: Contesto = { ui: $.ui.resolve(e), mode: colorMode, reply: keyOf(e.props.text), save: (code, lang) => saveCode($, code, lang), run: (code, lang) => runCode($, code, lang) }
    const seen = new Set<string>()
    const shown = segments.map((one): Campo[] => (one.kind !== 'codice' ? [] : campiOf(one.code).filter(({ name }) => {
      const isNew = !seen.has(name.toLowerCase())
      seen.add(name.toLowerCase())
      return isNew
    })))
    const parts = await Promise.all(
      segments.map(async (seg, i) => {
        if (seg.kind === 'md') return <Markdown text={seg.text} />
        if (seg.kind === 'avviso' || seg.kind === 'tabella' || seg.kind === 'codice' || seg.kind === 'scelte' || seg.kind === 'procedura') {
          try {
            return await drawPezzo($, ctx, seg, i, shown[i] ?? [])
          } catch (err) {
            $.ui.log(`risposte: ${seg.kind} non disegnato: ${err instanceof Error ? err.message : String(err)}`)
            return <Markdown text={seg.raw} />
          }
        }
        const drawn = await draw(() => vizOf($), seg.kind, seg.src, { px: textPx, mode: colorMode })
        if ('error' in drawn) {
          return (
            <Box flexDirection="column">
              <Markdown text={seg.kind === 'math' ? '```latex\n' + seg.src + '\n```' : seg.raw} />
              <Text dimColor>
                Disegno non riuscito: {drawn.error}
              </Text>
            </Box>
          )
        }
        const alt = seg.kind === 'math' ? seg.src : seg.raw
        const key = `${keyOf(seg.raw)}-${i}`
        const noun = RENDERERS[seg.kind].noun
        // A spinner while the action runs; its own icon again once it is done,
        // either way (a failure goes to the log).
        const mark = (action: Action, state: 'busy' | 'ok' | 'fail') =>
          update($, notes, all => {
            const rest = Object.fromEntries(Object.entries(all).filter(([k]) => k !== key).slice(-30))
            return state === 'busy' ? { ...rest, [key]: `${action}:busy` } : rest
          })
        const name = fileStem(noun, keyOf(seg.src))
        // Renders the drawing to `<dir>/<name>.png` in a headless browser at 2x,
        // in the theme it showed in; undefined where no browser could.
        const savePng = async (dir: string, scratch: string, platform: Platform) => {
          const exe = await findBrowser($, platform)
          const size = drawn.width && drawn.height ? { width: drawn.width, height: drawn.height } : svgSize(drawn.svg)
          if (!exe || !size) return undefined
          const dark = colorMode === 'dark' || (colorMode === 'auto' && (await isOsDark($, platform)))
          const page = `${scratch}/${name}.shot.html`
          const png = `${dir}/${name}.png`
          await $.fs.write(page, shotHtml(drawn.svg, colorMode))
          // One shot into `file`: its size, or 0 if none came. Edge's launcher exits
          // before the screenshot lands (0.5.0 saved an SVG beside it): wait up to
          // 10 s for a new PNG that has stopped growing.
          const shoot = async (file: string, profile: string): Promise<number> => {
            const argv = screenshotArgv(exe, {
              page,
              png: file,
              width: size.width + 2 * SHOT_PAD,
              height: size.height + 2 * SHOT_PAD,
              dark,
              profile: `${scratch}/${profile}`,
            })
            let before = -1
            try {
              before = (await $.fs.stat(file)).mtimeMs
            } catch {}
            const run = await $.process.run(argv, { timeoutMs: 30_000 })
            let last = -1
            for (let tries = 0; tries < 40; tries++) {
              try {
                const now = await $.fs.stat(file)
                if (now.mtimeMs !== before && now.size > 0) {
                  if (now.size === last) return last
                  last = now.size
                }
              } catch {}
              await $.clock.sleep(250)
            }
            $.ui.log(`disegni: PNG not written (exit ${run.exitCode}): ${run.stderr.slice(-300)}`)
            return 0
          }
          // About one headless shot in 200 comes out with its bottom unpainted, and
          // good ones are identical: take two at once, and again until they agree.
          for (let round = 0; round < 3; round++) {
            const [kept, check] = await Promise.all([shoot(png, 'browser-profile'), shoot(`${scratch}/${name}.check.png`, 'browser-profile-2')])
            if (!kept) return undefined
            if (!check || kept === check) return png
          }
          $.ui.log('disegni: the PNG may be incomplete: no two shots agreed')
          return png
        }
        const send = async (action: 'open' | 'save') => {
          const verb = action === 'open' ? 'Open' : 'Save'
          try {
            await mark(action, 'busy')
            const info = await $.session.info()
            const platform = info.platform ?? 'unknown'
            if (action === 'open') {
              const dir = `${(info.scratchpadDir ?? `${info.configRoot ?? $.plugin.root}/workbay`).replace(/\\/g, '/')}/drawings`
              const file = `${dir}/${name}.html`
              await $.fs.write(file, viewerHtml(drawn.svg, noun, colorMode))
              await openFile($, platform, file)
              await mark('open', 'ok')
            } else {
              const downloads = await downloadsDir($, platform)
              const dir = downloads ?? `${(info.scratchpadDir ?? $.plugin.root).replace(/\\/g, '/')}/drawings`
              const scratch = `${(info.scratchpadDir ?? `${info.configRoot ?? $.plugin.root}/workbay`).replace(/\\/g, '/')}/drawings`
              const file = (await savePng(dir, scratch, platform)) ?? `${dir}/${name}.svg`
              if (file.endsWith('.svg')) await $.fs.write(file, drawn.svg)
              await revealFile($, platform, file)
              await mark('save', 'ok')
            }
          } catch (err) {
            $.ui.log(`disegni: ${verb} failed: ${err instanceof Error ? err.message : String(err)}`)
            await mark(action, 'fail')
          }
        }
        const isBare = seg.kind === 'math' || (seg.kind === 'chart' && /"type"\s*:\s*"spark"/.test(seg.src))
        if (isBare) return <Box key={`${key}:frame`} justifyContent="center"><Svg source={drawn.svg} alt={alt.slice(0, 2000)} width={drawn.width} height={drawn.height} /></Box>
        return (
          <Box key={`${key}:frame`} flexDirection="column" gap={1} borderStyle="round" backgroundColor="userMessageBackground">
            <Box key={`${key}:testata`} alignItems="center" justifyContent="space-between" position="relative">
              <Text dimColor size="footnote" weight="medium">{TITLES[seg.kind]}</Text>
              {/* Aprire e salvare passano da Windows: qui dentro spostavano la chat. */}
              <Box flexDirection="row" gap={0}>
                {([
                  ['open', () => send('open')],
                  ['save', () => send('save')],
                  ['copy', async (press: { surface: RenderSurface }) => {
                    await mark('copy', 'busy')
                    const copied = await $.ui.copy({ text: seg.raw, surface: press.surface })
                    if (!copied.isCopied) $.ui.log(`disegni: copy failed: ${copied.reason}`)
                    await mark('copy', copied.isCopied ? 'ok' : 'fail')
                  }],
                ] as const).map(([action, onPress]) => (
                  <Button key={`${key}:${action}`} label={labelOf(action, noted[key])} plain onPress={onPress}>
                    <Svg source={iconSvg(iconOf(action, noted[key]), colorMode)} alt={labelOf(action, noted[key])} width={ICON_PX} height={ICON_PX} />
                  </Button>
                ))}
              </Box>
            </Box>
            <Box justifyContent="center"><Svg source={drawn.svg} alt={alt.slice(0, 2000)} width={drawn.width} height={drawn.height} /></Box>
          </Box>
        )
      }),
    )

    return (
      <Box flexDirection="column" gap={1}>
        {parts}
      </Box>
    )
  })
}
