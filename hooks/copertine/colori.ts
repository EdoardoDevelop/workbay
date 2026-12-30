// I colori delle copertine: una tinta sola, dalla quale nascono tutti i toni, per finestre scure e chiare.
export type Tono = 'k0' | 'k1' | 'k2' | 'k3' | 'k4' | 'k5' | 'hi' | 'ac'
export const TONI: readonly Tono[] = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'hi', 'ac']

export const TINTE = [
  { id: 'tema', title: 'Dal tema', hex: '' },
  { id: 'grafite', title: 'Grafite', hex: '#85888f' },
  { id: 'notte', title: 'Blu notte', hex: '#4a78c2' },
  { id: 'acqua', title: 'Acqua', hex: '#3a9a9e' },
  { id: 'bosco', title: 'Bosco', hex: '#5a9468' },
  { id: 'sabbia', title: 'Sabbia', hex: '#b8955a' },
  { id: 'terracotta', title: 'Terracotta', hex: '#c0735a' },
  { id: 'malva', title: 'Malva', hex: '#8f74b8' },
] as const
export type Tinta = (typeof TINTE)[number]['id']
/** Senza un tema scelto si usa un grigio caldo, vicino a quello dell'app. */
export const NEUTRO = '#8a857c'

/** Il colore dei tratti: chiaro sullo scuro, inchiostro sul chiaro. */
export const trattoOf = (hex: string, isDark: boolean) => {
  if (isDark) return toniOf(hex, true).hi
  const [hue, raw] = hslOf(hex)
  return hexOf(hue, Math.min(raw, 45), 46)
}

const rgb = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number]

export function hslOf(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const gap = max - min
  const light = (max + min) / 2
  if (gap === 0) return [0, 0, light * 100]
  const hue = max === r ? ((g - b) / gap + 6) % 6 : max === g ? (b - r) / gap + 2 : (r - g) / gap + 4
  return [hue * 60, (gap / (1 - Math.abs(2 * light - 1))) * 100, light * 100]
}

export function hexOf(hue: number, sat: number, light: number): string {
  const l = light / 100
  const a = (sat / 100) * Math.min(l, 1 - l)
  const part = (n: number) => {
    const k = (n + ((hue % 360) + 360) % 360 / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0')
  }
  return `#${part(0)}${part(8)}${part(4)}`
}

/** Il piu' vivo tra i colori d'anteprima di un tema: e' il suo carattere. */
export function vivo(colors: readonly string[]): string {
  const score = (hex: string) => { const [r, g, b] = rgb(hex); return Math.max(r, g, b) - Math.min(r, g, b) }
  const best = [...colors].sort((a, b) => score(b) - score(a))[0]
  return best !== undefined && score(best) > 0.08 ? best : NEUTRO
}

/** Da una tinta gli otto toni: due di cielo, quattro piani dal lontano al vicino, la luce e un accento. */
export function toniOf(hex: string, isDark: boolean): Record<Tono, string> {
  const [hue, raw] = hslOf(hex)
  const sat = Math.min(raw, 58)
  const at = (turn: number, s: number, l: number) => hexOf(hue + turn, sat * s, l)
  // L'accento e' sempre caldo (lava, finestre accese, lanterne): oro sulle tinte rosse, corallo su quelle sabbia, ambra sulle altre.
  const warm = raw < 14 ? 30 : hue < 25 || hue > 330 ? 43 : hue < 65 ? 12 : 28
  const accent = hexOf(warm, 58, isDark ? 67 : 57)
  return isDark
    ? { k0: at(8, 0.75, 9), k1: at(-6, 0.8, 23), k2: at(-4, 0.7, 31), k3: at(0, 0.72, 23), k4: at(4, 0.75, 16), k5: at(8, 0.75, 10), hi: at(-8, 0.7, 80), ac: accent }
    : { k0: at(8, 0.9, 88), k1: at(-6, 0.9, 96), k2: at(-4, 0.75, 86), k3: at(0, 0.7, 78), k4: at(4, 0.65, 69), k5: at(8, 0.6, 59), hi: at(-8, 1, 99), ac: accent }
}
