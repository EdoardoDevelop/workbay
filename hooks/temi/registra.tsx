import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement } from 'claude-code'

import { onDomanda } from '../aiuti/registra'
import { LUCE, conLuce, drawAlone, isAloneOn, overLuce, rileggiAlone, sfondoVuoto, vuotoOf } from '../alone/registra'
import { drawCopertine, rileggiCopertine, scenaOf, sfondoOf, startCopertine } from '../copertine/registra'
import { onMessaggio } from '../impara/impara'
import type { Tema, View } from '../../types'
import { pezzi, RIQUADRO, TONI } from '../quieta'
import { LOOKS } from './colori'
import type { Look } from './colori'
import { DISCORD, DOTS } from './claudecord'
import { overShader } from './interactive'
import { ITALIANO } from './italiano'
import { sceneSvg } from './pioggia/scene'
import { THEMES, sceneOf } from './themes'
import type { Theme } from './themes'

const PANE = 'workbay'
const KEY = 'tema'
const view = atom({ plugin: 'workbay', key: 'view' } as const, 'home' as View, { shape: 'view-1' })
const tema = atom({ plugin: 'workbay', key: 'tema' } as const, { id: '', window: 'dark', error: '' } as Tema, { shape: 'tema-1' })
/** La scheda aperta nella pagina Temi. */
const temaTab = atom({ plugin: 'workbay', key: 'temaTab' } as const, 'colori' as 'colori' | 'disegno' | 'luce')

const themeOf = (id: string) => THEMES.find(theme => theme.id === id)
const lookOf = (id: string) => LOOKS.find(look => look.id === id)
const isKnown = (id: string) => themeOf(id) !== undefined || lookOf(id) !== undefined
const hasBackdrop = (id: string) => themeOf(id) !== undefined || lookOf(id)?.set.backdrop !== undefined
/** La luce sul campo si aggiunge a una scena ferma o a nessuna: l'app suona un solo effetto alla volta. */
function whyNoGlow(id: string): string {
  if (themeOf(id)?.shader !== undefined) return 'ha già una sua animazione e l’app ne ammette una sola'
  const own = lookOf(id)?.set.backdrop
  return own !== undefined && !('scene' in own) ? 'ha già un suo sfondo sfumato' : ''
}
/** Cambia i colori, ma ha anche una scena che si muove: sta tra gli sfondi animati. */
const isAnimated = (look: Look) => look.set.backdrop !== undefined && 'scene' in look.set.backdrop
const isDiscord = (id: string) => id.startsWith('claudecord-')
export const nameOf = (id: string): string => {
  const look = lookOf(id)
  if (look) return look.title
  const own = ITALIANO[id] ?? ITALIANO[id.replace(/-night$/, '')]
  return own ? own[0] : (themeOf(id)?.title ?? '')
}
const blurbOf = (id: string) => (ITALIANO[id] ?? ITALIANO[id.replace(/-night$/, '')])?.[1] ?? ''

const swatches = new Map<string, string[]>()
/** Tre colori della scena, i piu' vivi e lontani tra loro: un'anteprima che non pesa. */
export function colorsOf(theme: Theme): string[] {
  const ready = swatches.get(theme.id)
  if (ready) return ready
  const rgb = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number]
  const vivid = (hex: string) => { const c = rgb(hex); return Math.max(...c) - Math.min(...c) }
  const apart = (a: string, b: string) => { const [x, y] = [rgb(a), rgb(b)]; return x.reduce((sum, one, i) => sum + Math.abs(one - y[i]!), 0) }
  const all = [...new Set(sceneOf(theme).match(/#[0-9a-f]{6}\b/gi) ?? [])]
  const picked = [theme.glass.tint ?? all[0] ?? '#888888']
  while (picked.length < 3) {
    const best = all
      .filter(one => !picked.includes(one))
      .map(one => ({ one, score: vivid(one) + Math.min(...picked.map(other => apart(one, other))) }))
      .sort((a, b) => b.score - a.score)[0]
    if (!best) break
    picked.push(best.one)
  }
  swatches.set(theme.id, picked)
  return picked
}

/** Il colore piu' riconoscibile del tema, per la luce «Dal tema». */
function accentOf(id: string): string {
  const look = lookOf(id)
  const theme = themeOf(id)
  return look?.set.colors?.inputs[look.window]?.['role-accent-400'] ?? (theme && colorsOf(theme)[1]) ?? '#4a90cf'
}
const pageOf = (id: string) => { const look = lookOf(id); return look?.set.colors?.inputs[look.window]?.[look.window === 'dark' ? 'gray-900' : 'gray-20'] ?? '' }

/** Applica un tema; '' lo toglie. */
async function draw($: EngineInterface, id: string) {
  const look = lookOf(id)
  // Il disegno della conversazione va solo dove il tema non ha gia' uno sfondo.
  const drawing = !hasBackdrop(id) ? await sfondoOf($, look?.swatch ?? []) : undefined
  const isLit = whyNoGlow(id) === '' && await isAloneOn($)
  const cover = drawing ? conLuce(drawing, isLit) : isLit && !hasBackdrop(id) ? sfondoVuoto(pageOf(id)) : undefined
  if (look) {
    await $.theme.set({
      ...look.set,
      ...(look.set.backdrop && { backdrop: conLuce(look.set.backdrop, isLit) }),
      ...(cover && { backdrop: cover }),
      ...(isDiscord(id) && { style: DISCORD }),
    })
    return
  }
  const theme = themeOf(id)
  if (!theme) {
    await (cover ? $.theme.set({ backdrop: cover }) : $.theme.clear())
    return
  }
  await $.theme.set({
    backdrop: conLuce({ scene: id, glass: theme.glass }, isLit),
    overrideColorScheme: theme.window,
    ...(theme.sound && { sound: theme.sound }),
  })
}

/** Mostra il tema e lo tiene per tutte le sessioni; '' lo toglie. */
async function choose($: EngineInterface, id: string) {
  try {
    await draw($, id)
    await (id === '' ? $.store.delete(KEY) : $.store.set(KEY, id))
    await update($, tema, (old): Tema => ({ ...old, id, error: '' }))
  } catch {
    await update($, tema, (old): Tema => ({ ...old, error: 'Questa finestra non accetta il tema.' }))
  }
}

/** Un'altra sessione puo' averlo cambiato: si allinea senza mai costare il messaggio a chi scrive. */
async function follow($: EngineInterface, isStart: boolean) {
  try {
    const stored = await $.store.get(KEY)
    const id = typeof stored === 'string' && isKnown(stored) ? stored : ''
    const now = (await read($, tema)).id
    const isLightChanged = (await rileggiAlone($)) && whyNoGlow(id) === ''
    const isRedrawn = ((await rileggiCopertine($)) && !hasBackdrop(id)) || isLightChanged
    const hasCover = (!hasBackdrop(id) && (await sfondoOf($, [])) !== undefined) || (await isAloneOn($))
    // Senza un tema nostro non si tocca niente: potrebbe essercene uno di un'altra mod.
    if (id === now && !isRedrawn && !(isStart && (id !== '' || hasCover))) return
    await draw($, id)
    await update($, tema, (old): Tema => ({ ...old, id, window: (themeOf(id) ?? lookOf(id))?.window ?? old.window }))
  } catch {
    // Resta il tema che c'era.
  }
}

export async function openTemi($: EngineInterface) {
  await update($, view, (): View => 'themes')
}

/** All'avvio della sessione: il motore ammette un solo aggancio, quello di register.tsx. */
export async function startTemi($: EngineInterface) {
  try { await startCopertine($) } catch { /* Senza archivio restano spenti. */ }
  await follow($, true)
}

export function registerTemi(on: Parameters<Register>[0]) {
  on('prompt.submit', async ($, e, next) => {
    await follow($, false)
    onDomanda(e.text)
    onMessaggio(e.text, e.origin.kind, e.isMeta === true, e.turnId !== undefined)
    return next(e)
  })

  // L'app puo' agganciarsi dopo l'avvio della sessione: allora il tema si rimette.
  on('session.attach', async ($, e, next) => {
    if (e.surface === 'desktop' || e.surface === 'mobile') await follow($, true)
    return next(e)
  })

  // Con i temi Claudecord l'attesa diventa «sta scrivendo», coi tre puntini.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !isDiscord((await read($, tema)).id)) return next(e)
    const { Box, Text, Svg } = $.ui.resolve(e)
    const step = (e.props.message ?? e.props.word).replace(/(…|\.\.\.)\s*$/, '').trim()
    const doing = e.props.mode === 'tool-use' && step !== '' ? `· ${step}…` : e.props.mode === 'thinking' ? 'sta pensando…' : 'sta scrivendo…'

    return (
      <Box alignItems="center" gap={1}>
        <Svg source={DOTS} alt="" width={30} height={12} />
        <Text><Text weight="bold">Claude</Text><Text dimColor> {doing}</Text></Text>
      </Box>
    )
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.props.plugin !== PANE || e.surface !== 'desktop') return next(e)
    const props = e.props as { scene?: unknown; id?: unknown }
    const full = typeof props.scene === 'string' ? props.scene : typeof props.id === 'string' ? props.id : ''
    const isLit = full.endsWith(LUCE)
    const name = isLit ? full.slice(0, -LUCE.length) : full
    const { Svg, Shader } = $.ui.resolve(e)
    const lit = async (still: RenderElement) => (isLit ? overLuce($, Shader, still, accentOf((await read($, tema)).id)) : still)
    const plain = vuotoOf(name)
    if (plain) return lit(<Svg alt="Sfondo semplice" source={plain} />)
    const cover = scenaOf(name)
    if (cover) return lit(<Svg isInteractive alt={cover.alt} source={cover.source} />)
    if (name === 'pioggia') return lit(<Svg alt="Clawd scrive al computer mentre fuori piove" source={sceneSvg()} />)
    const theme = themeOf(name)
    if (!theme) return next(e)
    if (isLit) return lit(<Svg isInteractive alt={nameOf(theme.id)} source={sceneOf(theme)} />)

    return overShader(Shader, theme.shader, <Svg isInteractive alt={nameOf(theme.id)} source={sceneOf(theme)} />)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if ((await read($, view)) !== 'themes') return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const now = await read($, tema)
    const { testa, schede, segmenti, segno, occhiello, piccolo } = pezzi($.ui.resolve(e) as Elements['desktop'], e.surface !== 'terminal')

    const card = (id: string, title: string, blurb: string, colors: readonly string[]) => (
      <Box key={`cell-${id}`} width="46%" minWidth={24} flexGrow={1} flexShrink={1} flexDirection="column" alignItems="stretch">
        <Button key={`theme-${id}`} label={`${title}${now.id === id ? ', in uso' : ''}`} plain onPress={() => choose($, id)}>
          <Box
            key={`card-${id}`} width="100%" gap={1} alignItems="center" {...RIQUADRO} paddingX={1.1} paddingY={0.45}
            borderColor={now.id === id ? TONI.info.segno : undefined}
            backgroundColor={now.id === id ? TONI.info.fondo : 'userMessageBackground'} hover={{ backgroundColor: 'userMessageBackgroundHover' }}
          >
            <Box flexShrink={0}>
              {colors.map((color, i) => <Box key={`color-${i}`} width={3.6 / colors.length} height={1.3} backgroundColor={color} />)}
            </Box>
            <Box flexDirection="column" flexGrow={1} flexShrink={1} alignItems="flex-start">
              <Text size="footnote" weight="semibold">{title}</Text>
              <Text dimColor size="caption" maxLines={2}>{blurb}</Text>
            </Box>
            {now.id === id && segno('fatto', TONI.info.segno)}
          </Box>
        </Button>
      </Box>
    )

    const look = lookOf(now.id)
    const covers = e.surface === 'desktop'
      ? await drawCopertine($, $.ui.resolve(e), { name: nameOf(now.id), swatch: look?.swatch ?? [], hasBackdrop: hasBackdrop(now.id) }, async () => draw($, (await read($, tema)).id))
      : undefined
    const glow = e.surface === 'desktop'
      ? await drawAlone($, $.ui.resolve(e), { name: nameOf(now.id), accent: accentOf(now.id), whyNot: whyNoGlow(now.id) }, async () => draw($, (await read($, tema)).id))
      : undefined

    const tab = e.surface === 'desktop' ? await read($, temaTab) : 'colori'
    const plain = LOOKS.filter(look => look.window === now.window && !isAnimated(look))
    const moving = LOOKS.filter(look => look.window === now.window && isAnimated(look))
    return (
      <Box flexDirection="column" gap={1.2}>
        {testa('Temi', () => update($, view, (): View => 'home'))}
        {e.surface === 'desktop' && schede('tema-tab', [{ id: 'colori', label: 'Colori dell’app' }, { id: 'disegno', label: 'Disegno di sfondo' }, { id: 'luce', label: 'Luce' }] as const, tab, id => update($, temaTab, () => id))}
        {now.error !== '' && <Text color="error" size="footnote">{now.error}</Text>}
        {tab === 'disegno' && covers}
        {tab === 'luce' && glow}
        {tab === 'colori' && (
          <Box flexDirection="column" gap={1}>
            <Text dimColor size="footnote">Clicca un tema per vederlo subito. Vale per tutte le sessioni.</Text>
            <Box justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap">
              {segmenti('window', [['dark', 'Scuri'], ['light', 'Chiari']] as const, now.window, window => update($, tema, (old): Tema => ({ ...old, window })))}
              {now.id !== '' && piccolo('none', 'Togli il tema', () => choose($, ''))}
            </Box>
            {occhiello('Colori di tutta l’app')}
            <Box gap={0.8} flexWrap="wrap">{plain.map(look => card(look.id, look.title, look.blurb, look.swatch))}</Box>
            {occhiello('Sfondi animati')}
            <Box gap={0.8} flexWrap="wrap">
              {moving.map(look => card(look.id, look.title, look.blurb, look.swatch))}
              {THEMES.filter(theme => theme.window === now.window).map(theme => card(theme.id, nameOf(theme.id), blurbOf(theme.id), colorsOf(theme)))}
            </Box>
          </Box>
        )}
      </Box>
    )
  })
}
