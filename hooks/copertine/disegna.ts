// Dalle forme al disegno: lo stesso soggetto in quattro stili.
import { TONI, toniOf, trattoOf } from './colori'
import type { Tono } from './colori'
import { H, SOGGETTI, W, caso, soggettoOf } from './soggetti'
import type { Forma } from './soggetti'

export const STILI = [
  { id: 'sfumato', title: 'Sfumato' },
  { id: 'carta', title: 'Carta' },
  { id: 'linee', title: 'Linee' },
  { id: 'retino', title: 'Retino' },
] as const
export type Stile = (typeof STILI)[number]['id']

/** Le regole dei colori, per finestra scura e chiara; `only` ne tiene una sola (le anteprime). */
function css(hex: string, only?: 'dark' | 'light'): string {
  const rules = (isDark: boolean) => {
    const tones = toniOf(hex, isDark)
    return TONI.map(t => `.${t}{fill:${tones[t]}}.s${t}{stroke:${tones[t]}}.g${t}{stop-color:${tones[t]}}`).join('') + `.shi{stroke:${trattoOf(hex, isDark)}}.fondo{fill:${tones[isDark ? 'k0' : 'k1']}}`
  }
  const colors = only ? rules(only === 'dark') : `${rules(true)}@media (prefers-color-scheme: light){${rules(false)}}`
  return `${colors}.n{fill:none}.d1{animation:va 46s ease-in-out infinite alternate}.d2{animation:va 64s ease-in-out infinite alternate-reverse}@keyframes va{from{transform:translateX(-18px)}to{transform:translateX(18px)}}@media (prefers-reduced-motion: reduce){.d1,.d2{animation:none}}`
}

const PIANI: readonly Tono[] = ['k2', 'k3', 'k4', 'k5']
const dietro: Partial<Record<Tono, Tono>> = { k2: 'k1', k3: 'k2', k4: 'k3', k5: 'k4' }

function defs(stile: Stile): string {
  const sky = '<linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="gk0"/><stop offset=".8" class="gk1"/></linearGradient>'
  // In basso ogni piano si schiarisce verso quello dietro: e' la foschia che da' profondita'.
  if (stile === 'sfumato') return sky + PIANI.map(t => `<linearGradient id="p${t}" gradientUnits="userSpaceOnUse" x1="0" y1="250" x2="0" y2="1000"><stop offset=".2" class="g${dietro[t]}"/><stop offset=".75" class="g${t}"/></linearGradient>`).join('')
  if (stile === 'retino') return sky + PIANI.map((t, i) => `<pattern id="p${t}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(${20 + i * 17})"><circle cx="8" cy="8" r="${[4.6, 3.8, 3, 2.2][i]}" class="hi" fill-opacity="${[0.17, 0.17, 0.19, 0.2][i]}"/></pattern>`).join('')
  return sky
}

function forma(one: Forma, stile: Stile): string {
  const move = one.drift ? ` class="d${one.drift}"` : ''
  const fade = one.o === undefined ? '' : ` opacity="${one.o}"`
  const wrap = (inner: string) => (move || fade ? `<g${move}${fade}>${inner}</g>` : inner)
  const isLight = one.t === 'hi' || one.t === 'ac'
  if (one.line !== undefined) return wrap(`<path class="n s${one.t}" stroke-width="${one.line}" stroke-linecap="round" d="${one.d}"/>`)
  if (stile === 'linee') {
    // Il tratto sul colore del cielo: chi sta davanti copre chi sta dietro. I veli senza corpo spariscono.
    if (!isLight && (one.o ?? 1) < 0.4) return ''
    const strength = { k0: 0.3, k1: 0.3, k2: 0.38, k3: 0.52, k4: 0.68, k5: 0.85, hi: 0.95, ac: 0.95 }[one.t]
    return `<g${move}><path class="${isLight ? 'n' : 'fondo'} s${isLight ? one.t : 'hi'}" stroke-width="2.4" stroke-linejoin="round" stroke-opacity="${strength}" d="${one.d}"/></g>`
  }
  if (stile === 'carta') {
    return wrap(`<path d="${one.d}" fill="#000" fill-opacity=".09" transform="translate(5 -9)"/><path d="${one.d}" fill="#000" fill-opacity=".13" transform="translate(2 -4)"/><path class="${one.t}" d="${one.d}"/>`)
  }
  if (isLight) return wrap(`<path class="${one.t}" d="${one.d}"/>`)
  if (stile === 'retino') return wrap(`<path class="${one.t}" d="${one.d}"/><path fill="url(#p${one.t})" d="${one.d}"/>`)
  return wrap(`<path fill="url(#p${one.t})" d="${one.d}"/>`)
}

export type Copertina = { soggetto: string; n: number; stile: Stile; hex: string }

const ready = new Map<string, string>()
/** Il disegno di una copertina: lo stesso ogni volta, e fatto una volta sola. */
export function copertina({ soggetto, n, stile, hex }: Copertina, only?: 'dark' | 'light'): string {
  const key = `${soggetto}.${n}.${stile}.${hex}.${only ?? ''}`
  const held = ready.get(key)
  if (held !== undefined) return held
  const all = (soggettoOf(soggetto) ?? SOGGETTI[0]!).draw(caso(n + 1))
  // La luce ha un alone morbido, dove lo stile lo regge.
  const sun = stile === 'sfumato' ? all.find(one => one.t === 'hi' && one.line === undefined && (one.o ?? 1) > 0.8 && one.d.length < 90) : undefined
  const at = sun && /^M([\d.-]+) ([\d.-]+)a([\d.]+)/.exec(sun.d)
  const halo = at ? `<radialGradient id="alone"><stop offset=".3" class="ghi" stop-opacity=".2"/><stop offset=".6" class="ghi" stop-opacity=".06"/><stop offset="1" class="ghi" stop-opacity="0"/></radialGradient>` : ''
  const glow = at ? `<circle cx="${Number(at[1]) + Number(at[3])}" cy="${at[2]}" r="${Number(at[3]) * 3}" fill="url(#alone)"/>` : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><style>${css(hex, only)}</style><defs>${defs(stile)}${halo}</defs><rect width="${W}" height="${H}" fill="url(#cielo)"/>${glow}${all.map(one => forma(one, stile)).join('')}</svg>`
  if (ready.size > 24) ready.clear()
  ready.set(key, svg)
  return svg
}
