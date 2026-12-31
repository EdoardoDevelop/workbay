// Una luce attorno al campo di testo, che ne segue l'altezza. Sta nello sfondo, sopra al disegno o alla scena del tema.
import { atom, read, update } from 'claude-code'
import type { ElementConstructor, Elements, EngineInterface, RenderElement, ShaderProps, ThemeSetArgs } from 'claude-code'

import type { AloneScelte } from '../../types'
import { pezzi, RIQUADRO } from '../quieta'

const KEY = 'alone'
/** In coda al nome della scena: accendere o spegnere cambia il nome, e l'app ridisegna. */
export const LUCE = '_luce'
const START: AloneScelte = { isOn: true, misura: 'filo', colore: 'multicolore', moto: 'giro', forza: 'leggera' }
const glow = atom({ plugin: 'workbay', key: 'glow' } as const, { ...START, isOn: false }, { shape: 'glow-1' })

const MISURE = [
  { id: 'filo', title: 'Filo', ampiezza: -1 },
  { id: 'minimo', title: 'Minimo', ampiezza: 0 },
  { id: 'piccolo', title: 'Piccolo', ampiezza: 0.3 },
  { id: 'medio', title: 'Medio', ampiezza: 0.6 },
  { id: 'grande', title: 'Grande', ampiezza: 1 },
] as const
const MOTI = [
  { id: 'fermo', title: 'Fermo', moto: 0 },
  { id: 'respira', title: 'Respira', moto: 1 },
  { id: 'giro', title: 'Gira attorno', moto: 2 },
] as const
const FORZE = [
  { id: 'leggera', title: 'Leggera', forza: 0.45 },
  { id: 'media', title: 'Media', forza: 0.75 },
  { id: 'forte', title: 'Forte', forza: 1 },
] as const
const ARCO = ['#ff5a6a', '#f2b705', '#3ecf6b', '#3d9bff', '#b06bff']
const COLORI = [
  { id: 'multicolore', title: 'Multicolore', hex: '' },
  { id: 'tema', title: 'Dal tema', hex: '' },
  { id: 'azzurro', title: 'Azzurro', hex: '#3d9bff' },
  { id: 'acqua', title: 'Acqua', hex: '#1fd1c1' },
  { id: 'verde', title: 'Verde', hex: '#3ecf6b' },
  { id: 'oro', title: 'Oro', hex: '#f2b705' },
  { id: 'arancio', title: 'Arancio', hex: '#ff7a2f' },
  { id: 'rosso', title: 'Rosso', hex: '#f0413c' },
  { id: 'rosa', title: 'Rosa', hex: '#ff5fa8' },
  { id: 'viola', title: 'Viola', hex: '#9a6bff' },
  { id: 'bianco', title: 'Bianco', hex: '#e8ecf2' },
] as const

const pick = <T extends string>(all: readonly { id: T }[], value: unknown, or: T): T => all.find(one => one.id === value)?.id ?? or

/** Rilegge le scelte, che un'altra conversazione puo' aver cambiato; dice se sono diverse. */
export async function rileggiAlone($: EngineInterface): Promise<boolean> {
  const stored = await $.store.get(KEY)
  const held = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>
  const next: AloneScelte = {
    isOn: typeof held.isOn === 'boolean' ? held.isOn : START.isOn,
    misura: pick(MISURE, held.misura, START.misura),
    colore: pick(COLORI, held.colore, START.colore),
    moto: pick(MOTI, held.moto, START.moto),
    forza: pick(FORZE, held.forza, START.forza),
  }
  const old = await read($, glow)
  if (JSON.stringify([old.isOn, old.misura, old.colore, old.moto, old.forza]) === JSON.stringify(Object.values(next))) return false
  await update($, glow, () => next)
  return true
}

export async function isAloneOn($: EngineInterface): Promise<boolean> {
  return (await read($, glow)).isOn
}

type Backdrop = NonNullable<ThemeSetArgs['backdrop']>

/** La stessa scena, col nome che chiede la luce. */
export function conLuce(backdrop: Backdrop, isLit: boolean): Backdrop {
  return isLit && 'scene' in backdrop && typeof backdrop.scene === 'string' ? { ...backdrop, scene: `${backdrop.scene}${LUCE}` } : backdrop
}

/** Per i temi senza sfondo: la pagina del tema, com'era, con la luce sopra. */
export function sfondoVuoto(page: string): Backdrop {
  return { scene: `vuoto_${page.slice(1) || 'app'}${LUCE}`, glass: { blur: 0, opacity: 0.5 } }
}

/** Il disegno di una pagina vuota, o niente se la scena non e' quella. Senza un tema prende il chiaro o lo scuro dell'app. */
export function vuotoOf(name: string): string | undefined {
  const page = /^vuoto_([0-9a-f]{6}|app)$/i.exec(name)?.[1]
  if (page === undefined) return undefined
  const style = page === 'app' ? '<style>rect{fill:#f9f9f7}@media (prefers-color-scheme: dark){rect{fill:#111111}}</style>' : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9" preserveAspectRatio="xMidYMid slice">${style}<rect width="16" height="9"${page === 'app' ? '' : ` fill="#${page}"`}/></svg>`
}

/** Mette la luce sopra una scena ferma. */
export async function overLuce($: EngineInterface, Shader: ElementConstructor<ShaderProps> | undefined, still: RenderElement, accent: string): Promise<RenderElement> {
  const now = await read($, glow)
  if (Shader === undefined || !now.isOn) return still
  const hex = COLORI.find(one => one.id === now.colore)?.hex || accent
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number]
  return (
    <Shader
      module="./luce.ts"
      values={{
        r, g, b,
        forza: FORZE.find(one => one.id === now.forza)?.forza ?? 0.45,
        ampiezza: MISURE.find(one => one.id === now.misura)?.ampiezza ?? -1,
        moto: MOTI.find(one => one.id === now.moto)?.moto ?? 0,
        multi: now.colore === 'multicolore' ? 1 : 0,
      }}
    >
      {still}
    </Shader>
  )
}

/** La parte del pannello Temi. `redraw` rimette il tema con le scelte nuove. */
export async function drawAlone($: EngineInterface, elements: Elements['desktop'], theme: { name: string; accent: string; whyNot: string }, redraw: () => Promise<void>) {
  const { Box, Text } = elements
  const { levetta, linea, scelta, segmenti, campione } = pezzi(elements, true)
  const now = await read($, glow)
  if (theme.whyNot !== '') {
    return (
      <Box flexDirection="column" gap={0.5} {...RIQUADRO}>
        <Text weight="medium">Luce attorno al campo di testo</Text>
        <Text dimColor size="footnote">Non disponibile: «{theme.name}» {theme.whyNot}.</Text>
      </Box>
    )
  }
  const set = async (change: Partial<AloneScelte>) => {
    const next: AloneScelte = { ...(await read($, glow)), ...change }
    await update($, glow, () => next)
    await $.store.set(KEY, next)
    await redraw()
  }
  const chosen = COLORI.find(one => one.id === now.colore)

  return (
    <Box flexDirection="column" gap={1} {...RIQUADRO}>
      {levetta('glow-on', 'Luce attorno al campo di testo', now.isOn, () => set({ isOn: !now.isOn }), false)}
      {!now.isOn && <Text dimColor size="caption">Una luce che segue l’altezza del campo.</Text>}
      {now.isOn && linea('glow-line')}
      {now.isOn && scelta('Dimensione', segmenti('glow-misura', MISURE.map(one => [one.id, one.title] as const), now.misura, misura => set({ misura })))}
      {now.isOn && scelta('Movimento', segmenti('glow-moto', MOTI.map(one => [one.id, one.title] as const), now.moto, moto => set({ moto })))}
      {now.isOn && (
        <Box flexDirection="column" gap={0.4}>
          <Box justifyContent="space-between" gap={1}>
            <Text size="footnote" weight="medium">Colore</Text>
            <Text size="caption" dimColor>{chosen?.title}</Text>
          </Box>
          <Box gap={0.5} flexWrap="wrap">
            {COLORI.map(one => campione(`glow-colore-${one.id}`, one.title, one.id === 'multicolore' ? ARCO : [one.hex || theme.accent], now.colore === one.id, () => set({ colore: one.id })))}
          </Box>
        </Box>
      )}
      {now.isOn && scelta('Intensità', segmenti('glow-forza', FORZE.map(one => [one.id, one.title] as const), now.forza, forza => set({ forza })))}
    </Box>
  )
}
