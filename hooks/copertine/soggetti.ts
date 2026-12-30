// Che cosa c'e' nel disegno: solo forme, senza colori ne' stile. Stesso numero, stesso disegno.
import type { Tono } from './colori'

export const W = 1600
export const H = 1000

/** `line`: un tratto, non una superficie. `drift`: si muove appena, di lato. */
export type Forma = { d: string; t: Tono; line?: number; o?: number; drift?: 1 | 2 }
type Caso = () => number

const r = (n: number) => Math.round(n * 10) / 10

/** Numeri a caso ripetibili. */
export function caso(seed: number): Caso {
  let a = (seed * 2654435761) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const tra = (c: Caso, from: number, to: number) => from + c() * (to - from)
const intero = (c: Caso, from: number, to: number) => Math.floor(tra(c, from, to + 1))
const uno = <T>(c: Caso, all: readonly T[]): T => all[Math.floor(c() * all.length)]!

const cerchio = (x: number, y: number, q: number) => `M${r(x - q)} ${r(y)}a${r(q)} ${r(q)} 0 1 0 ${r(q * 2)} 0a${r(q)} ${r(q)} 0 1 0 ${r(-q * 2)} 0Z`
const riga = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y)}h${r(w)}v${r(h)}h${r(-w)}Z`
const chiudi = (points: readonly (readonly [number, number])[]) => `M${points.map(([x, y]) => `${r(x)} ${r(y)}`).join('L')}L${W + 20} ${H + 20}L-20 ${H + 20}Z`
/** Una linea morbida per i punti dati. */
function morbida(points: readonly (readonly [number, number])[]) {
  let d = `M${r(points[0]![0])} ${r(points[0]![1])}`
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!
    const [x1, y1] = points[i]!
    const m = (x0 + x1) / 2
    d += `C${r(m)} ${r(y0)} ${r(m)} ${r(y1)} ${r(x1)} ${r(y1)}`
  }
  return d
}
const colle = (points: readonly (readonly [number, number])[]) => `${morbida(points)}L${W + 20} ${H + 20}L-20 ${H + 20}Z`
/** Punti lungo la larghezza, con passo irregolare. */
function profilo(c: Caso, y: number, amp: number, step: number): [number, number][] {
  const out: [number, number][] = []
  let isUp = c() > 0.5
  for (let x = -40; x < W + 60 + step; x += step * tra(c, 0.7, 1.3)) {
    out.push([x, y + (isUp ? -1 : 1) * amp * tra(c, 0.35, 1)])
    isUp = !isUp
  }
  return out
}
/** Una cresta spezzata: fra due punti altri piu' piccoli. */
function cresta(c: Caso, y: number, amp: number, step: number): [number, number][] {
  let points = profilo(c, y, amp, step)
  for (const share of [0.2, 0.09]) {
    points = points.flatMap((p, i) => {
      const n = points[i + 1]
      return n ? [p, [(p[0] + n[0]) / 2 + tra(c, -9, 9), (p[1] + n[1]) / 2 + amp * share * tra(c, -1, 1)] as [number, number]] : [p]
    })
  }
  return points
}
const altezza = (points: readonly (readonly [number, number])[], x: number) => {
  const i = Math.max(1, points.findIndex(p => p[0] >= x))
  const [a, b] = [points[i - 1]!, points[i] ?? points[i - 1]!]
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / Math.max(1, b[0] - a[0])
}
function stelle(c: Caso, count: number, bottom: number): Forma[] {
  const [far, near] = ['', '']
  let small = far
  let big = near
  for (let i = 0; i < count; i++) {
    if (i % 6 === 0) big += cerchio(c() * W, c() * bottom, tra(c, 2, 3.2))
    else small += cerchio(c() * W, c() * bottom, tra(c, 0.8, 1.6))
  }
  return [{ d: small, t: 'hi', o: 0.5 }, { d: big, t: 'hi', o: 0.8 }]
}
/** Una nuvola a strisce tonde, una sull'altra. */
function nuvola(c: Caso, x: number, y: number, w: number): string {
  const h = Math.min(30, w * 0.075)
  const pill = (px: number, py: number, pw: number) => `M${r(px + h / 2)} ${r(py)}h${r(pw - h)}a${r(h / 2)} ${r(h / 2)} 0 0 1 0 ${r(h)}h${r(h - pw)}a${r(h / 2)} ${r(h / 2)} 0 0 1 0 ${r(-h)}Z`
  return pill(x, y, w) + pill(x + w * tra(c, 0.18, 0.4), y - h + 0.5, w * tra(c, 0.35, 0.55)) + pill(x + w * tra(c, -0.12, 0.3), y + h - 0.5, w * tra(c, 0.45, 0.75))
}
const pino = (x: number, y: number, h: number) => {
  let d = `M${r(x)} ${r(y - h)}`
  const w = h * 0.24
  for (let i = 1; i <= 4; i++) d += `L${r(x + (w * i) / 4)} ${r(y - h + (h * i) / 4)}L${r(x + (w * i) / 4 - w * 0.13)} ${r(y - h + (h * i) / 4)}`
  for (let i = 4; i >= 1; i--) d += `L${r(x - (w * i) / 4 + w * 0.13)} ${r(y - h + (h * i) / 4)}L${r(x - (w * i) / 4)} ${r(y - h + (h * i) / 4)}`
  return `${d}Z`
}
/** Una foglia dalla base alla punta. */
function foglia(x: number, y: number, angle: number, len: number, fat: number): { d: string; rib: string } {
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const p = (u: number, v: number) => `${r(x + u * len * c - v * len * s)} ${r(y + u * len * s + v * len * c)}`
  let rib = `M${p(0, 0)}L${p(0.94, 0)}`
  for (let i = 1; i < 7; i++) {
    const u = i / 8
    const v = fat * 0.72 * Math.sin(Math.PI * Math.min(1, u + 0.1))
    rib += `M${p(u, 0)}L${p(u + 0.12, v)}M${p(u, 0)}L${p(u + 0.12, -v)}`
  }
  return { d: `M${p(0, 0)}C${p(0.18, fat)} ${p(0.62, fat * 1.05)} ${p(1, 0)}C${p(0.62, -fat * 1.05)} ${p(0.18, -fat)} ${p(0, 0)}Z`, rib }
}
/** La luce sta di lato: in mezzo ci sono le parole. */
const lato = (c: Caso) => (c() > 0.5 ? tra(c, 1130, 1420) : tra(c, 200, 470))

type Soggetto = { id: string; title: string; draw: (c: Caso) => Forma[] }

const montagne: Soggetto['draw'] = c => {
  const x = lato(c)
  const far = cresta(c, 470, 130, 300)
  const mid = cresta(c, 640, 130, 250)
  const near = cresta(c, 800, 80, 260)
  const front = profilo(c, 920, 26, 300)
  let trees = ''
  for (let at = -10; at < W + 20; at += tra(c, 18, 70)) {
    if (at > 520 && at < 1080 && c() > 0.35) continue
    trees += pino(at, altezza(front, at) + 26, tra(c, 60, 165))
  }
  return [
    ...stelle(c, 60, 420), { d: cerchio(x, tra(c, 170, 270), tra(c, 48, 88)), t: 'hi' },
    { d: chiudi(far), t: 'k2' }, { d: nuvola(c, tra(c, 100, 900), 560, 420), t: 'k1', o: 0.55, drift: 1 },
    { d: chiudi(mid), t: 'k3' }, { d: chiudi(near), t: 'k4' }, { d: `${colle(front)}${trees}`, t: 'k5' },
  ]
}

const mare: Soggetto['draw'] = c => {
  const x = lato(c)
  const horizon = tra(c, 520, 610)
  const q = tra(c, 90, 150)
  const isRight = x < W / 2
  const side = (at: number) => (isRight ? W - at : at)
  let glints = ''
  for (let i = 0; i < 13; i++) {
    const w = q * 2 * (1 - i * 0.045) * tra(c, 0.45, 1)
    glints += riga(x - w / 2 + tra(c, -12, 12), horizon + 16 + i * i * 2.1 + i * 9, w, 3 + i * 0.4)
  }
  const top = horizon - tra(c, 110, 170)
  const lx = side(170)
  const cliff = `M${side(-20)} ${r(top - 20)}C${side(140)} ${r(top - 30)} ${side(230)} ${r(top)} ${side(300)} ${r(top + 60)}C${side(350)} ${r(horizon - 10)} ${side(390)} ${r(horizon + 80)} ${side(430)} ${r(horizon + 130)}L${side(560)} ${H + 20}H${side(-20)}Z`
  const boats = Array.from({ length: intero(c, 1, 3) }, () => {
    const bx = tra(c, 560, 1040)
    const by = horizon + tra(c, 14, 70)
    const s = 0.6 + (by - horizon) / 60
    return `M${r(bx - 26 * s)} ${r(by)}h${r(52 * s)}l${r(-9 * s)} ${r(11 * s)}h${r(-34 * s)}ZM${r(bx)} ${r(by - 4)}v${r(-58 * s)}l${r(25 * s)} ${r(54 * s)}ZM${r(bx - 4 * s)} ${r(by - 4)}v${r(-44 * s)}l${r(-17 * s)} ${r(42 * s)}Z`
  }).join('')
  return [
    ...stelle(c, 50, 330),
    { d: nuvola(c, tra(c, 520, 1000), horizon - 210, 300), t: 'k2', o: 0.6, drift: 1 }, { d: nuvola(c, tra(c, 80, 1200), horizon - 330, 220), t: 'k2', o: 0.45, drift: 2 },
    { d: cerchio(x, horizon - q * 0.25, q), t: 'hi' }, { d: riga(-20, horizon, W + 40, 520), t: 'k3' }, { d: glints, t: 'hi', o: 0.55 }, { d: boats, t: 'k5' },
    { d: cliff, t: 'k5' }, { d: `M${lx - 17} ${r(top)}L${lx - 11} ${r(top - 150)}h22L${lx + 17} ${r(top)}Z${riga(lx - 17, top - 158, 34, 8)}M${lx - 13} ${r(top - 184)}h26L${lx} ${r(top - 204)}Z`, t: 'k5' },
    { d: riga(lx - 9, top - 183, 18, 24), t: 'ac' }, { d: colle(profilo(c, 830, 14, 180)), t: 'k4', drift: 1 }, { d: colle(profilo(c, 920, 16, 220)), t: 'k5', drift: 2 },
  ]
}

const citta: Soggetto['draw'] = c => {
  let lights = ''
  const row = (base: number, min: number, max: number, w0: number, w1: number, lit: number) => {
    let d = ''
    for (let x = -20; x < W + 20;) {
      const w = tra(c, w0, w1)
      const edge = Math.abs(x + w / 2 - W / 2) / (W / 2)
      const h = tra(c, min, max) * (0.62 + edge * 0.6)
      const y = base - h
      const roof = c()
      if (roof < 0.18) d += `M${r(x)} ${r(H + 20)}V${r(y)}L${r(x + w)} ${r(y - w * 0.35)}V${H + 20}Z`
      else if (roof < 0.32) d += `M${r(x)} ${H + 20}V${r(y)}h${r(w * 0.25)}v${r(-w * 0.3)}h${r(w * 0.22)}v${r(-w * 0.6)}h4v${r(w * 0.6)}h${r(w * 0.24)}v${r(w * 0.3)}H${r(x + w)}V${H + 20}Z`
      else if (roof < 0.42) d += `M${r(x)} ${H + 20}V${r(y + w / 2)}a${r(w / 2)} ${r(w / 2)} 0 0 1 ${r(w)} 0V${H + 20}Z`
      else d += `M${r(x)} ${H + 20}V${r(y)}H${r(x + w)}V${H + 20}Z`
      if (lit > 0) {
        for (let wy = y + w * 0.6; wy < Math.min(H, y + 330); wy += 26) {
          for (let wx = x + 12; wx < x + w - 14; wx += 19) if (c() < lit) lights += riga(wx, wy, 7, 11)
        }
      }
      x += w + (c() < 0.2 ? tra(c, 4, 26) : 0)
    }
    return d
  }
  const far = row(820, 220, 470, 60, 130, 0)
  const mid = row(900, 200, 440, 70, 150, 0.1)
  const middle = lights
  lights = ''
  const near = row(1000, 90, 290, 90, 190, 0.2)
  return [
    ...stelle(c, 70, 460), { d: cerchio(lato(c), tra(c, 180, 300), tra(c, 50, 105)), t: 'hi' },
    { d: far, t: 'k2' }, { d: mid, t: 'k3' }, { d: middle, t: 'hi', o: 0.4 }, { d: near, t: 'k5' }, { d: lights, t: 'ac', o: 0.85 },
  ]
}

const dune: Soggetto['draw'] = c => {
  const out: Forma[] = [...stelle(c, 40, 300), { d: cerchio(lato(c), tra(c, 260, 400), tra(c, 100, 170)), t: 'hi' }]
  const tones: Tono[] = ['k2', 'k3', 'k4', 'k5']
  tones.forEach((t, i) => {
    const y = 560 + i * 118
    const px = tra(c, 250, 1350)
    const top = y - tra(c, 70, 130)
    const l = y + tra(c, 10, 60)
    const right = y + tra(c, 10, 70)
    const sweep = tra(c, -120, 120)
    out.push({ d: `M-20 ${r(l)}C${r(px * 0.4)} ${r(l + 10)} ${r(px * 0.75)} ${r(top)} ${r(px)} ${r(top)}C${r(px + 170)} ${r(top + 8)} ${r(px + 330)} ${r(right + 20)} ${W + 20} ${r(right)}V${H + 20}H-20Z`, t })
    // Il versante in ombra.
    if (i < 3) out.push({ d: `M${r(px)} ${r(top)}C${r(px + 170)} ${r(top + 8)} ${r(px + 330)} ${r(right + 20)} ${W + 20} ${r(right)}V${H + 20}H${r(px + 300 + sweep)}C${r(px + 260)} ${r(y + 170)} ${r(px - 90)} ${r(y + 90)} ${r(px)} ${r(top)}Z`, t: tones[i + 1]!, o: 0.5 })
  })
  return out
}

const bosco: Soggetto['draw'] = c => {
  const out: Forma[] = [...stelle(c, 40, 300), { d: cerchio(lato(c), tra(c, 170, 280), tra(c, 70, 120)), t: 'hi' }]
  const rows: [Tono, number, number, number, number][] = [['k2', 760, 190, 330, 46], ['k3', 860, 240, 430, 66], ['k4', 960, 300, 560, 92]]
  rows.forEach(([t, base, h0, h1, step]) => {
    let d = colle(profilo(c, base, 16, 240))
    for (let x = -30; x < W + 40; x += step * tra(c, 0.5, 1.4)) {
      const edge = Math.abs(x - W / 2) / (W / 2)
      d += pino(x, base + 30, tra(c, h0, h1) * (0.55 + edge * 0.55))
    }
    out.push({ d, t })
    if (t !== 'k4') out.push({ d: nuvola(c, tra(c, -100, 900), base + 10, 620), t: 'k1', o: 0.28, drift: t === 'k2' ? 1 : 2 })
  })
  let near = ''
  for (const x of [tra(c, -30, 40), tra(c, 110, 210), tra(c, 1400, 1490), tra(c, 1560, 1640)]) near += pino(x, H + 40, tra(c, 620, 900))
  return [...out, { d: near, t: 'k5' }]
}

const pianeti: Soggetto['draw'] = c => {
  const isRight = c() > 0.5
  const [x, y, q] = [isRight ? tra(c, 1230, 1420) : tra(c, 180, 370), tra(c, 280, 440), tra(c, 190, 270)]
  const tilt = tra(c, -0.4, 0.4)
  const point = (a: number, rx: number, ry: number) => {
    const [u, v] = [Math.cos(a) * rx, Math.sin(a) * ry]
    return `${r(x + u * Math.cos(tilt) - v * Math.sin(tilt))} ${r(y + u * Math.sin(tilt) + v * Math.cos(tilt))}`
  }
  const arc = (rx: number, ry: number, from: number, to: number) => Array.from({ length: 33 }, (_, i) => point(from + ((to - from) * i) / 32, rx, ry)).join('L')
  const ring = (from: number, to: number) => `M${arc(q * 1.75, q * 0.42, from, to)}L${arc(q * 1.35, q * 0.29, to, from)}Z`
  // Le fasce: strisce curve dentro il disco.
  const bands = [-0.55, -0.1, 0.38].map((at, i) => {
    const h = [0.2, 0.26, 0.16][i]!
    const edge = (v: number) => {
      const w = Math.sqrt(Math.max(0, 1 - v * v))
      return { a: `${r(x - q * w)} ${r(y + q * v)}`, b: `${r(x + q * w)} ${r(y + q * v)}` }
    }
    const [one, two] = [edge(at), edge(at + h)]
    return `M${one.a}A${r(q * 2.2)} ${r(q * 2.2)} 0 0 0 ${one.b}A${r(q)} ${r(q)} 0 0 1 ${two.b}A${r(q * 2.2)} ${r(q * 2.2)} 0 0 1 ${two.a}A${r(q)} ${r(q)} 0 0 1 ${one.a}Z`
  }).join('')
  const hasRing = c() > 0.3
  const ox = isRight ? tra(c, 160, 380) : tra(c, 1220, 1440)
  const oq = tra(c, 46, 84)
  const ground = cresta(c, 910, 40, 220)
  return [
    ...stelle(c, 170, 900),
    ...[1.9, 2.7, 3.6].map((n): Forma => ({ d: cerchio(x, y, q * n), t: 'k2', line: 1.5, o: 0.5 })),
    ...(hasRing ? [{ d: ring(Math.PI, Math.PI * 2), t: 'k2' } as Forma] : []),
    { d: cerchio(x, y, q), t: 'k3' }, { d: bands, t: 'k2', o: 0.75 },
    { d: `M${r(x)} ${r(y - q)}A${r(q)} ${r(q)} 0 0 1 ${r(x)} ${r(y + q)}A${r(q * 1.5)} ${r(q * 1.5)} 0 0 0 ${r(x)} ${r(y - q)}Z`, t: 'k5', o: 0.45 },
    ...(hasRing ? [{ d: ring(0, Math.PI), t: 'hi', o: 0.6 } as Forma] : []),
    { d: cerchio(ox, tra(c, 560, 700), oq), t: 'ac', o: 0.8 }, { d: cerchio(tra(c, 640, 960), tra(c, 120, 230), 22), t: 'hi', o: 0.7 },
    { d: chiudi(ground), t: 'k4' }, { d: colle(profilo(c, 965, 16, 260)), t: 'k5' },
  ]
}

const foglie: Soggetto['draw'] = c => {
  const out: Forma[] = [{ d: cerchio(lato(c), tra(c, 330, 520), tra(c, 150, 220)), t: 'k2' }]
  const corners: [number, number, number][] = [[-20, H + 20, -0.95], [W + 20, H + 20, -2.2], [W + 20, -20, 2.35], [-20, -20, 0.8]]
  const tones: Tono[] = ['k3', 'k4', 'k5']
  tones.forEach((t, layer) => {
    corners.forEach(([x, y, aim], corner) => {
      const count = corner < 2 ? 4 : 2
      for (let i = 0; i < count; i++) {
        const angle = aim + (i - (count - 1) / 2) * tra(c, 0.32, 0.5) + tra(c, -0.12, 0.12)
        const len = (corner < 2 ? tra(c, 430, 640) : tra(c, 260, 400)) * (1 - layer * 0.17)
        const leaf = foglia(x, y, angle, len, tra(c, 0.13, 0.24))
        out.push({ d: leaf.d, t }, { d: leaf.rib, t: layer === 2 ? 'k3' : 'k2', line: 1.6, o: 0.55 })
      }
    })
  })
  let berries = ''
  for (let i = 0; i < 9; i++) berries += cerchio(c() > 0.5 ? tra(c, 60, 430) : tra(c, 1170, 1540), tra(c, 640, 930), tra(c, 7, 14))
  return [...out, { d: berries, t: 'ac', o: 0.85 }]
}

const geometrie: Soggetto['draw'] = c => {
  const S = 200
  const paths = new Map<Tono, string>()
  const add = (t: Tono, d: string) => paths.set(t, (paths.get(t) ?? '') + d)
  const tones: Tono[] = ['k2', 'k3', 'k3', 'k4', 'k4', 'k5']
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 8; col++) {
      const [x, y] = [col * S, row * S]
      const [a, b] = [uno(c, tones), uno(c, tones)]
      const kind = c()
      const accent: Tono = c() < 0.07 ? 'ac' : c() < 0.08 ? 'hi' : b
      if (kind < 0.2) { add('k3', riga(x, y, S, S)); add(accent, cerchio(x + S / 2, y + S / 2, S * 0.36)) }
      else if (kind < 0.55) {
        const turn = intero(c, 0, 3)
        const corner = [`M${x} ${y}h${S}A${S} ${S} 0 0 1 ${x} ${y + S}Z`, `M${x + S} ${y}v${S}A${S} ${S} 0 0 1 ${x} ${y}Z`, `M${x + S} ${y + S}h${-S}A${S} ${S} 0 0 1 ${x + S} ${y}Z`, `M${x} ${y + S}v${-S}A${S} ${S} 0 0 1 ${x + S} ${y + S}Z`]
        add(accent, corner[turn]!)
      } else if (kind < 0.7) add(a, `M${x} ${y + S}a${S / 2} ${S / 2} 0 0 1 ${S} 0ZM${x} ${y + S / 2}a${S / 2} ${S / 2} 0 0 1 ${S} 0Z`)
      else if (kind < 0.82) for (let i = 0; i < 4; i++) add(a, riga(x, y + i * 50, S, 22))
      else if (kind < 0.92) add(a, c() > 0.5 ? `M${x} ${y}L${x + S} ${y + S}H${x}Z` : `M${x + S} ${y}V${y + S}H${x}Z`)
    }
  }
  return (['k2', 'k3', 'k4', 'k5', 'hi', 'ac'] as const).flatMap((t): Forma[] => (paths.has(t) ? [{ d: paths.get(t)!, t, ...(t === 'hi' || t === 'ac' ? { o: 0.75 } : {}) }] : []))
}

const onde: Soggetto['draw'] = c => {
  const out: Forma[] = [...stelle(c, 40, 260), { d: cerchio(lato(c), tra(c, 190, 300), tra(c, 80, 130)), t: 'hi' }]
  const tones: Tono[] = ['k2', 'k3', 'k2', 'k4', 'k3', 'k5']
  tones.forEach((t, i) => {
    const y = 430 + i * 104
    const step = tra(c, 230, 330)
    const amp = tra(c, 36, 62)
    const line = profilo(c, y, amp, step)
    out.push({ d: colle(line), t, drift: i % 2 === 0 ? 1 : 2 })
    for (const down of [16, 34]) out.push({ d: morbida(line.map(([x, at]): [number, number] => [x, at + down])), t: 'hi', line: 2.2, o: down === 16 ? 0.32 : 0.16, drift: i % 2 === 0 ? 1 : 2 })
  })
  return out
}

const mongolfiere: Soggetto['draw'] = c => {
  const out: Forma[] = [{ d: cerchio(lato(c), tra(c, 180, 300), tra(c, 70, 120)), t: 'hi', o: 0.85 }]
  const cloud = (y: number, t: Tono, o: number, drift: 1 | 2) => out.push({ d: nuvola(c, tra(c, -60, 260), y, tra(c, 260, 430)) + nuvola(c, tra(c, 1000, 1240), y + tra(c, -70, 70), tra(c, 260, 430)), t, o, drift })
  cloud(330, 'k2', 0.6, 1)
  const balloon = (x: number, y: number, q: number, t: Tono, mark: Tono) => {
    out.push(
      { d: `M${r(x - q)} ${r(y)}A${r(q)} ${r(q)} 0 0 1 ${r(x + q)} ${r(y)}C${r(x + q)} ${r(y + q * 0.6)} ${r(x + q * 0.35)} ${r(y + q * 1.05)} ${r(x + q * 0.22)} ${r(y + q * 1.35)}H${r(x - q * 0.22)}C${r(x - q * 0.35)} ${r(y + q * 1.05)} ${r(x - q)} ${r(y + q * 0.6)} ${r(x - q)} ${r(y)}Z`, t },
      { d: `M${r(x)} ${r(y - q)}C${r(x + q * 0.62)} ${r(y - q * 0.7)} ${r(x + q * 0.5)} ${r(y + q * 0.7)} ${r(x + q * 0.09)} ${r(y + q * 1.35)}H${r(x - q * 0.09)}C${r(x - q * 0.5)} ${r(y + q * 0.7)} ${r(x - q * 0.62)} ${r(y - q * 0.7)} ${r(x)} ${r(y - q)}Z`, t: mark, o: 0.8 },
      { d: `M${r(x - q * 0.2)} ${r(y + q * 1.35)}L${r(x - q * 0.13)} ${r(y + q * 1.68)}M${r(x + q * 0.2)} ${r(y + q * 1.35)}L${r(x + q * 0.13)} ${r(y + q * 1.68)}`, t: 'k5', line: 2 },
      { d: riga(x - q * 0.16, y + q * 1.66, q * 0.32, q * 0.24), t: 'k5' },
    )
  }
  balloon(tra(c, 560, 1040), tra(c, 130, 210), tra(c, 26, 40), 'k3', 'k2')
  balloon(tra(c, 1180, 1420), tra(c, 270, 430), tra(c, 90, 135), 'k3', 'ac')
  balloon(tra(c, 160, 380), tra(c, 240, 420), tra(c, 70, 110), 'k4', 'hi')
  cloud(620, 'k2', 0.7, 2)
  out.push({ d: colle(profilo(c, 790, 40, 330)), t: 'k3' }, { d: colle(profilo(c, 870, 34, 300)), t: 'k4' }, { d: colle(profilo(c, 945, 20, 280)), t: 'k5' })
  return out
}

const archi: Soggetto['draw'] = c => {
  const out: Forma[] = [...stelle(c, 30, 300), { d: cerchio(lato(c), tra(c, 180, 300), tra(c, 70, 120)), t: 'hi' }]
  const wall = (top: number, base: number, w: number, gap: number, t: Tono, shift: number) => {
    let d = `M-20 ${r(top)}H${W + 20}V${H + 20}H-20Z`
    // I vani girano al contrario del muro: restano vuoti.
    for (let x = shift - w; x < W + w; x += w + gap) d += `M${r(x)} ${r(base)}H${r(x + w)}V${r(top + 60 + w / 2)}A${r(w / 2)} ${r(w / 2)} 0 0 0 ${r(x)} ${r(top + 60 + w / 2)}Z`
    out.push({ d, t })
  }
  wall(tra(c, 430, 500), 860, tra(c, 90, 130), 42, 'k2', tra(c, 0, 90))
  wall(tra(c, 560, 640), 930, tra(c, 160, 220), 64, 'k3', tra(c, 0, 160))
  const base = 900
  const isRight = c() > 0.5
  const at = (x: number) => (isRight ? W - x : x)
  const steps = intero(c, 7, 10)
  let stairs = `M${at(-20)} ${H + 20}V${base - steps * 44}`
  for (let i = 0; i < steps; i++) stairs += `H${at(150 + i * 46)}V${base - (steps - 1 - i) * 44}`
  out.push({ d: `${stairs}H${at(W + 20)}V${H + 20}Z`, t: 'k4' }, { d: riga(-20, 958, W + 40, 80), t: 'k5' })
  const px = at(tra(c, 1290, 1420))
  out.push({ d: `M${px - 34} 958l-9 -66h86l-9 66Z`, t: 'ac', o: 0.9 })
  for (const a of [-2.3, -1.9, -1.57, -1.2, -0.85]) out.push({ d: foglia(px, 896, a, tra(c, 110, 170), 0.17).d, t: 'k5' })
  return out
}

const meduse: Soggetto['draw'] = c => {
  const out: Forma[] = []
  const rays = [0, 1, 2].map(i => { const x = 200 + i * 520 + tra(c, -120, 120); return `M${r(x)} -20h${r(tra(c, 90, 170))}L${r(x + tra(c, 20, 240))} ${H}h-330Z` }).join('')
  out.push({ d: rays, t: 'k2', o: 0.3 })
  let bubbles = ''
  for (let i = 0; i < 46; i++) bubbles += cerchio(c() * W, c() * H, tra(c, 2, 7))
  out.push({ d: bubbles, t: 'hi', o: 0.28, drift: 1 })
  const jelly = (x: number, y: number, q: number, t: Tono, o: number, drift: 1 | 2) => {
    let arms = ''
    for (let i = -4; i <= 4; i++) {
      const [sx, len] = [x + (i * q) / 5, q * tra(c, 1.6, 3)]
      const s = q * tra(c, 0.12, 0.26) * (i % 2 === 0 ? 1 : -1)
      arms += `M${r(sx)} ${r(y + q * 0.18)}c${r(s)} ${r(len * 0.25)} ${r(-s)} ${r(len * 0.45)} ${r(s * 0.6)} ${r(len * 0.7)}s${r(-s)} ${r(len * 0.2)} ${r(-s * 0.4)} ${r(len * 0.3)}`
    }
    const frill = Array.from({ length: 6 }, () => `q${r(-q / 6)} ${r(q * 0.2)} ${r(-q / 3)} 0`).join('')
    out.push(
      { d: arms, t: 'hi', line: Math.max(1.6, q / 48), o: o * 0.5, drift },
      { d: `M${r(x - q)} ${r(y + q * 0.1)}C${r(x - q)} ${r(y - q * 1.15)} ${r(x + q)} ${r(y - q * 1.15)} ${r(x + q)} ${r(y + q * 0.1)}${frill}Z`, t, o, drift },
      { d: `M${r(x - q * 0.62)} ${r(y - q * 0.02)}C${r(x - q * 0.62)} ${r(y - q * 0.8)} ${r(x + q * 0.62)} ${r(y - q * 0.8)} ${r(x + q * 0.62)} ${r(y - q * 0.02)}Z`, t: 'hi', o: o * 0.28, drift },
    )
  }
  const isRight = c() > 0.5
  const at = (x: number) => (isRight ? x : W - x)
  jelly(at(tra(c, 620, 900)), tra(c, 180, 260), tra(c, 34, 50), 'k2', 0.8, 2)
  jelly(at(tra(c, 200, 380)), tra(c, 380, 560), tra(c, 75, 115), 'k3', 0.9, 1)
  jelly(at(tra(c, 1220, 1400)), tra(c, 260, 370), tra(c, 130, 175), 'k2', 0.95, 2)
  out.push({ d: chiudi(cresta(c, 920, 44, 200)), t: 'k4' })
  let weed = ''
  for (let i = 0; i < 15; i++) {
    const x = i < 8 ? tra(c, 0, 400) : tra(c, 1200, 1600)
    const h = tra(c, 90, 260)
    weed += `M${r(x)} ${H + 10}c-34 ${r(-h * 0.35)} 34 ${r(-h * 0.6)} 0 ${r(-h)}c46 ${r(h * 0.4)} -16 ${r(h * 0.65)} 18 ${r(h)}Z`
  }
  return [...out, { d: weed, t: 'k5' }, { d: colle(profilo(c, 972, 14, 240)), t: 'k5' }]
}

const vulcano: Soggetto['draw'] = c => {
  const isRight = c() > 0.5
  const x = isRight ? tra(c, 1080, 1260) : tra(c, 340, 520)
  const top = tra(c, 330, 400)
  const m = tra(c, 62, 86)
  let smoke = ''
  let [sx, sy, q] = [x, top - 24, 40]
  const lean = tra(c, 14, 40) * (isRight ? -1 : 1)
  for (let i = 0; i < 9; i++) {
    smoke += cerchio(sx, sy, q)
    sx += lean + tra(c, -16, 26)
    sy -= q * 0.72
    q *= 1.13
  }
  const flank = (side: number) => `${r(x + side * m * 1.5)} ${r(top + 150)} ${r(x + side * 250)} ${r(top + 330)} ${r(x + side * 760)} ${H + 20}`
  const lava = (from: number, len: number, way: number) => `M${r(x + from - 9)} ${r(top + 8)}C${r(x + from - 20)} ${r(top + len * 0.35)} ${r(x + from + way)} ${r(top + len * 0.5)} ${r(x + from + way * 0.8)} ${r(top + len)}C${r(x + from + way + 22)} ${r(top + len * 0.55)} ${r(x + from + 12)} ${r(top + len * 0.35)} ${r(x + from + 11)} ${r(top + 8)}Z`
  return [
    ...stelle(c, 60, 480), { d: cerchio(isRight ? tra(c, 220, 460) : tra(c, 1140, 1380), tra(c, 180, 280), tra(c, 48, 76)), t: 'hi' },
    { d: chiudi(cresta(c, 700, 70, 260)), t: 'k2' }, { d: smoke, t: 'k2', o: 0.75 },
    { d: `M${r(x - m)} ${r(top)}C${flank(-1)}H${r(x + 760)}C${r(x + 250)} ${r(top + 330)} ${r(x + m * 1.5)} ${r(top + 150)} ${r(x + m)} ${r(top)}Q${r(x)} ${r(top + 26)} ${r(x - m)} ${r(top)}Z`, t: 'k4' },
    { d: lava(-26, tra(c, 200, 300), -52) + lava(16, tra(c, 280, 380), 34) + lava(40, tra(c, 120, 190), 60), t: 'ac', o: 0.85 },
    { d: colle(profilo(c, 850, 34, 300)), t: 'k3' }, { d: colle(profilo(c, 930, 26, 260)), t: 'k5' },
  ]
}

const circuito: Soggetto['draw'] = c => {
  const S = 40
  const taken = new Set<string>()
  const traces: Record<'k2' | 'hi' | 'ac', string> = { k2: '', hi: '', ac: '' }
  let pads = ''
  let lit = ''
  const chips: [number, number, number, number][] = [[intero(c, 28, 31), intero(c, 4, 7), 7, 7], [intero(c, 3, 6), intero(c, 13, 16), 8, 5], [intero(c, 17, 20), intero(c, 19, 20), 5, 3], [intero(c, 4, 8), intero(c, 2, 4), 5, 4]]
  let [bodies, cores, pins] = ['', '', '']
  const free = (x: number, y: number) => !taken.has(`${x}.${y}`)
  for (const [x, y, w, h] of chips) {
    bodies += riga(x * S, y * S, w * S, h * S)
    cores += riga((x + 1) * S, (y + 1) * S, (w - 2) * S, (h - 2) * S)
    for (let i = -1; i <= w; i++) for (let j = -1; j <= h; j++) taken.add(`${x + i}.${y + j}`)
    for (let i = 0; i < w; i++) pins += riga((x + i) * S + 15, y * S - 14, 10, 14) + riga((x + i) * S + 15, (y + h) * S, 10, 14)
    for (let i = 0; i < h; i++) pins += riga(x * S - 14, (y + i) * S + 15, 14, 10) + riga((x + w) * S, (y + i) * S + 15, 14, 10)
  }
  const ways = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const
  for (let i = 0; i < 95; i++) {
    let [x, y] = [intero(c, 0, 39), intero(c, 0, 24)]
    if (!free(x, y)) continue
    let way = intero(c, 0, 3) * 2
    let d = `M${x * S + 20} ${y * S + 20}`
    let steps = 0
    const start = [x, y]
    for (let part = 0; part < 4; part++) {
      const len = intero(c, 2, 6)
      for (let k = 0; k < len; k++) {
        const [nx, ny] = [x + ways[way]![0], y + ways[way]![1]]
        if (nx < 0 || nx > 39 || ny < 0 || ny > 24 || !free(nx, ny)) break
        taken.add(`${nx}.${ny}`)
        ;[x, y] = [nx, ny]
        steps++
      }
      d += `L${x * S + 20} ${y * S + 20}`
      way = (way + (c() > 0.5 ? 1 : 7)) % 8
    }
    if (steps < 4) continue
    taken.add(start.join('.'))
    const tone = c()
    const kind = tone < 0.07 ? 'ac' : tone < 0.3 ? 'hi' : 'k2'
    traces[kind] += d
    const ends = cerchio(start[0]! * S + 20, start[1]! * S + 20, 8) + cerchio(x * S + 20, y * S + 20, 8)
    if (kind === 'ac') lit += ends
    else pads += ends
  }
  return [
    { d: traces.k2, t: 'k2', line: 4 }, { d: traces.hi, t: 'hi', line: 3, o: 0.3 }, { d: traces.ac, t: 'ac', line: 4, o: 0.8 },
    { d: pads, t: 'k3' }, { d: lit, t: 'ac' }, { d: pins, t: 'hi', o: 0.45 }, { d: bodies, t: 'k4' }, { d: cores, t: 'k5' },
  ]
}

const baita: Soggetto['draw'] = c => {
  const isRight = c() > 0.5
  const x = isRight ? tra(c, 1130, 1230) : tra(c, 330, 430)
  const y = 800
  const s = tra(c, 0.95, 1.2)
  const p = (dx: number, dy: number) => `${r(x + dx * s)} ${r(y + dy * s)}`
  const box = (dx: number, dy: number, w: number, h: number) => riga(x + dx * s, y + dy * s, w * s, h * s)
  let smoke = `M${p(74, -236)}`
  for (let i = 0; i < 4; i++) smoke += `c${i % 2 ? -46 : 46} -26 ${i % 2 ? -46 : 46} -52 0 -78`
  let snow = ''
  for (let i = 0; i < 150; i++) snow += cerchio(c() * W, c() * 920, tra(c, 1.5, 4.5))
  let trees = ''
  for (let i = 0; i < 26; i++) {
    const at = c() * W
    if (Math.abs(at - x) > 190 && (at < 560 || at > 1040 || c() < 0.25)) trees += pino(at, 850 + tra(c, -30, 20), tra(c, 130, 300))
  }
  return [
    { d: cerchio(isRight ? tra(c, 220, 460) : tra(c, 1140, 1380), tra(c, 170, 260), tra(c, 50, 80)), t: 'hi' },
    { d: chiudi(cresta(c, 520, 120, 300)), t: 'k2' }, { d: chiudi(cresta(c, 680, 70, 240)), t: 'k3' }, { d: trees, t: 'k4' },
    { d: colle(profilo(c, 850, 18, 340)), t: 'k2' },
    { d: smoke, t: 'hi', line: 9, o: 0.3 }, { d: box(58, -232, 34, 90), t: 'k5' },
    { d: `M${p(-120, 40)}V${r(y - 90 * s)}L${p(0, -190)}L${p(120, -90)}V${r(y + 40 * s)}Z`, t: 'k4' },
    { d: `M${p(-156, -72)}L${p(0, -214)}L${p(156, -72)}L${p(134, -56)}L${p(0, -178)}L${p(-134, -56)}Z`, t: 'hi', o: 0.85 },
    { d: box(-78, -68, 52, 52) + box(26, -68, 52, 52) + `M${p(-16, -120)}h${r(32 * s)}v${r(26 * s)}h${r(-32 * s)}Z`, t: 'ac' },
    { d: box(-54, -68, 4, 52) + box(50, -68, 4, 52) + box(-78, -44, 52, 4) + box(26, -44, 52, 4) + box(-16, -46, 32, 86), t: 'k5' },
    { d: colle(profilo(c, 925, 16, 300)), t: 'k3' }, { d: snow, t: 'hi', o: 0.5, drift: 1 },
  ]
}

const costellazioni: Soggetto['draw'] = c => {
  const out: Forma[] = stelle(c, 260, 1000)
  let grid = ''
  const [gx, gy] = [lato(c), tra(c, 350, 650)]
  for (let i = 1; i <= 6; i++) grid += cerchio(gx, gy, i * 170)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    grid += `M${r(gx + 170 * Math.cos(a))} ${r(gy + 170 * Math.sin(a))}L${r(gx + 1020 * Math.cos(a))} ${r(gy + 1020 * Math.sin(a))}`
  }
  out.push({ d: grid, t: 'k2', line: 1.6, o: 0.7 })
  let [lines, dots, rings] = ['', '', '']
  for (const [cx, cy] of [[230, 260], [260, 720], [800, 190], [800, 830], [1340, 270], [1330, 740]] as const) {
    const count = intero(c, 5, 8)
    const turn = c() * 6
    const points = Array.from({ length: count }, (_, i): [number, number] => {
      const a = turn + (i / count) * Math.PI * 1.7
      const q = tra(c, 70, 190)
      return [cx + Math.cos(a) * q * 1.15, cy + Math.sin(a) * q * 0.8]
    })
    lines += `M${points.map(([x, y]) => `${r(x)} ${r(y)}`).join('L')}`
    if (c() > 0.35) lines += `M${points[1]!.map(r).join(' ')}L${points[count - 2]!.map(r).join(' ')}`
    points.forEach(([x, y], i) => {
      dots += cerchio(x, y, i % 3 === 0 ? 7 : 4.5)
      if (i % 3 === 0) rings += cerchio(x, y, 15)
    })
  }
  const [mx, my] = [gx, gy]
  return [...out, { d: lines, t: 'hi', line: 2, o: 0.45 }, { d: rings, t: 'ac', line: 1.8, o: 0.7 }, { d: dots, t: 'hi' }, { d: cerchio(mx, my, 74), t: 'k3' }, { d: `M${r(mx)} ${r(my - 74)}A74 74 0 0 1 ${r(mx)} ${r(my + 74)}A104 104 0 0 0 ${r(mx)} ${r(my - 74)}Z`, t: 'hi', o: 0.75 }]
}

const ponte: Soggetto['draw'] = c => {
  const deck = tra(c, 640, 690)
  const top = tra(c, 230, 300)
  const [a, b] = [tra(c, 330, 400), tra(c, 1200, 1270)]
  const sag = deck - 46
  const mid = (a + b) / 2
  const cable = (x0: number, y0: number, x1: number, y1: number, low: number) => (x: number) => {
    const u = (x - x0) / (x1 - x0)
    return y0 + (y1 - y0) * u + low * 4 * u * (1 - u)
  }
  const main = cable(a, top + 10, b, top + 10, sag - top - 10)
  const left = cable(a - (b - a) / 2 - 80, sag, a, top + 10, (sag - top) * 0.24)
  const right = cable(b, top + 10, b + (b - a) / 2 + 80, sag, (sag - top) * 0.24)
  const yOf = (x: number) => (x < a ? left(x) : x > b ? right(x) : main(x))
  let [ropes, wires, lamps] = ['M-20 ' + r(yOf(-20)), '', '']
  for (let x = 0; x <= W + 20; x += 20) {
    ropes += `L${x} ${r(yOf(x))}`
    if (x % 40 === 0) wires += `M${x} ${r(yOf(x))}V${r(deck)}`
    if (x % 120 === 0) lamps += cerchio(x, deck - 20, 5)
  }
  const tower = (x: number) => riga(x - 34, top - 24, 20, H - top) + riga(x + 14, top - 24, 20, H - top) + [0, 0.32, 0.66].map(at => riga(x - 34, top - 6 + (deck - top) * at, 68, 20)).join('')
  let far = ''
  for (let x = -20; x < W; x += tra(c, 40, 90)) far += riga(x, 700 - tra(c, 50, 230), tra(c, 34, 80), 400)
  let glints = ''
  for (let i = 0; i < 34; i++) glints += riga(c() * W, tra(c, 780, 980), tra(c, 30, 130), 3)
  return [
    ...stelle(c, 60, 420), { d: cerchio(mid + tra(c, -230, 230), tra(c, 190, 260), tra(c, 60, 100)), t: 'hi' },
    { d: far, t: 'k2' }, { d: riga(-20, 740, W + 40, 300), t: 'k3' }, { d: glints, t: 'hi', o: 0.25, drift: 1 },
    { d: wires, t: 'k5', line: 2.5 }, { d: ropes, t: 'k5', line: 8 }, { d: tower(a) + tower(b), t: 'k5' }, { d: riga(-20, deck, W + 40, 24), t: 'k5' }, { d: lamps, t: 'ac' },
    { d: colle(profilo(c, 950, 12, 200)), t: 'k4', drift: 2 },
  ]
}

const mappa: Soggetto['draw'] = c => {
  const out: Forma[] = []
  const tops = [[tra(c, 200, 420), tra(c, 220, 420)], [tra(c, 1180, 1400), tra(c, 560, 780)], [tra(c, 660, 940), tra(c, 760, 960)], [tra(c, 1000, 1300), tra(c, 60, 200)]] as const
  const waves = Array.from({ length: 5 }, (_, i) => ({ k: i + 2, a: tra(c, 0.03, 0.13) / (1 + i * 0.35), p: c() * 6.3 }))
  const ring = (x: number, y: number, q: number, shift: number) => {
    const points: [number, number][] = []
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      const push = 1 + waves.reduce((sum, w) => sum + w.a * Math.sin(w.k * a + w.p + shift + q * 0.0016), 0)
      points.push([x + Math.cos(a) * q * push * 1.25, y + Math.sin(a) * q * push])
    }
    // Curve dolci per i punti di mezzo.
    const half = (i: number) => { const [p, n] = [points[i % 48]!, points[(i + 1) % 48]!]; return `${r((p[0] + n[0]) / 2)} ${r((p[1] + n[1]) / 2)}` }
    return `M${half(0)}${Array.from({ length: 48 }, (_, i) => `Q${r(points[(i + 1) % 48]![0])} ${r(points[(i + 1) % 48]![1])} ${half(i + 1)}`).join('')}Z`
  }
  const tones: Tono[] = ['k4', 'k3', 'k2']
  tones.forEach((t, step) => out.push({ d: tops.map(([x, y], i) => ring(x, y, [430, 270, 120][step]! * (i === 3 ? 0.7 : 1), i)).join(''), t }))
  for (let q = 40; q <= 260; q += 32) out.push({ d: tops.map(([x, y], i) => ring(x, y, q * (i === 3 ? 0.7 : 1), i)).join(''), t: 'hi', line: q % 96 === 40 ? 2.6 : 1.4, o: q % 96 === 40 ? 0.36 : 0.2 })
  const [from, to] = [tops[0], tops[1]]
  const path = `M${r(from[0])} ${r(from[1])}C${r(from[0] + 340)} ${r(from[1] + 40)} ${r(to[0] - 520)} ${r(to[1] - 60)} ${r(to[0])} ${r(to[1])}`
  const pin = (x: number, y: number) => `M${r(x)} ${r(y)}c-10 -26 -26 -36 -26 -58a26 26 0 0 1 52 0c0 22 -16 32 -26 58Z`
  return [...out, { d: path, t: 'ac', line: 4, o: 0.75 }, { d: cerchio(from[0], from[1], 11), t: 'ac' }, { d: pin(to[0], to[1]), t: 'ac' }, { d: cerchio(to[0], to[1] - 58, 10), t: 'k5' }]
}

const isole: Soggetto['draw'] = c => {
  const out: Forma[] = [...stelle(c, 80, 700), { d: cerchio(lato(c), tra(c, 170, 260), tra(c, 60, 100)), t: 'hi' }, { d: nuvola(c, tra(c, 100, 500), 480, 380) + nuvola(c, tra(c, 900, 1200), 640, 420), t: 'k2', o: 0.6, drift: 1 }]
  const island = (x: number, y: number, w: number, tone: Tono, drift: 1 | 2, isMain: boolean) => {
    let under = `M${r(x - w)} ${r(y)}`
    const steps = 7
    for (let i = 1; i < steps; i++) {
      const u = i / steps
      const depth = Math.sin(Math.PI * u) * w * tra(c, 0.75, 1.15)
      under += `L${r(x - w + 2 * w * (u - 0.07))} ${r(y + depth * 0.62)}L${r(x - w + 2 * w * u)} ${r(y + depth)}`
    }
    out.push({ d: `${under}L${r(x + w)} ${r(y)}Z`, t: tone, drift })
    let grown = `M${r(x - w * 1.04)} ${r(y + 8)}Q${r(x - w)} ${r(y - 20)} ${r(x - w * 0.6)} ${r(y - 22)}H${r(x + w * 0.6)}Q${r(x + w)} ${r(y - 20)} ${r(x + w * 1.04)} ${r(y + 8)}Q${r(x)} ${r(y + 34)} ${r(x - w * 1.04)} ${r(y + 8)}Z`
    for (let i = 0; i < Math.round(w / 24); i++) grown += pino(x + tra(c, -0.8, 0.8) * w, y - 14, tra(c, 0.35, 0.85) * Math.min(w, 170))
    out.push({ d: grown, t: 'k5', drift })
    if (isMain) {
      out.push({ d: riga(x - w * 0.24, y - 74, 60, 56) + `M${r(x - w * 0.24 - 14)} ${r(y - 72)}l44 -42l44 42Z`, t: 'k3', drift }, { d: riga(x - w * 0.24 + 22, y - 56, 16, 18), t: 'ac', drift })
    }
  }
  const isRight = c() > 0.5
  const at = (x: number) => (isRight ? x : W - x)
  island(at(tra(c, 680, 900)), tra(c, 220, 300), tra(c, 80, 110), 'k3', 1, false)
  island(at(tra(c, 230, 360)), tra(c, 560, 680), tra(c, 165, 205), 'k3', 2, false)
  island(at(tra(c, 1210, 1330)), tra(c, 400, 500), tra(c, 250, 290), 'k4', 1, true)
  out.push({ d: nuvola(c, tra(c, -60, 200), 900, 560) + nuvola(c, tra(c, 800, 1040), 940, 620), t: 'k2', o: 0.75, drift: 2 })
  return out
}

const ingranaggi: Soggetto['draw'] = c => {
  const gear = (x: number, y: number, q: number, turn: number) => {
    const teeth = Math.max(8, Math.round(q / 9))
    const each = (Math.PI * 2) / teeth
    const p = (a: number, d: number) => `${r(x + Math.cos(a) * d)} ${r(y + Math.sin(a) * d)}`
    let d = ''
    for (let i = 0; i < teeth; i++) {
      const a = turn + i * each
      d += `${i === 0 ? 'M' : 'L'}${p(a, q)}L${p(a + each * 0.14, q + 17)}L${p(a + each * 0.4, q + 17)}L${p(a + each * 0.54, q)}`
    }
    d += 'Z'
    // I vani: giro contrario, restano vuoti.
    const hole = (hx: number, hy: number, hq: number) => `M${r(hx - hq)} ${r(hy)}a${r(hq)} ${r(hq)} 0 1 1 ${r(hq * 2)} 0a${r(hq)} ${r(hq)} 0 1 1 ${r(-hq * 2)} 0Z`
    d = d.replace('Z', 'Z')
    const holes = q > 90 ? Array.from({ length: 6 }, (_, i) => cerchio(x + Math.cos(turn + (i * Math.PI) / 3) * q * 0.6, y + Math.sin(turn + (i * Math.PI) / 3) * q * 0.6, q * 0.19)).join('') : ''
    return d + holes + (holes ? '' : hole(x, y, 0.1))
  }
  const out: Forma[] = []
  const layers: [Tono, Tono, number][] = [['k3', 'k2', 0], ['k4', 'k3', 1], ['k5', 'k4', 2]]
  for (const [t, core, layer] of layers) {
    const spots = [[tra(c, 60, 380), tra(c, 80, 400)], [tra(c, 1220, 1540), tra(c, 600, 940)], [tra(c, 1240, 1560), tra(c, 60, 360)], [tra(c, 40, 360), tra(c, 640, 960)], [tra(c, 640, 960), layer === 1 ? 960 : 40]] as const
    let [body, cores, lit] = ['', '', '']
    spots.forEach(([x, y], i) => {
      const q = tra(c, 80, 220) * (1 - layer * 0.18)
      body += gear(x, y, q, c() * 6)
      cores += cerchio(x, y, q * 0.3)
      if (layer === 2 && i === 1) lit += cerchio(x, y, q * 0.14)
      else cores += ''
    })
    out.push({ d: body, t }, { d: cores, t: core })
    if (lit) out.push({ d: lit, t: 'ac' })
  }
  return out
}

const treno: Soggetto['draw'] = c => {
  const y = tra(c, 590, 640)
  let arches = `M-20 ${r(y)}H${W + 20}V${H + 20}H-20Z`
  const step = tra(c, 150, 180)
  const w = step - 34
  for (let x = -step + tra(c, 0, 90); x < W + 20; x += step) arches += `M${r(x)} ${H + 20}H${r(x + w)}V${r(y + 50 + w / 2)}A${r(w / 2)} ${r(w / 2)} 0 0 0 ${r(x)} ${r(y + 50 + w / 2)}Z`
  const isLeft = c() > 0.5
  const head = isLeft ? tra(c, 150, 330) : tra(c, 1270, 1450)
  const way = isLeft ? 1 : -1
  const px = (x: number, wide: number) => (way > 0 ? head + x : head - x - wide)
  let [cars, windows, wheels] = ['', '', '']
  const cy = y - 70
  cars += riga(px(0, 128), cy + 14, 128, 42) + riga(px(80, 50), cy - 16, 50, 50) + riga(px(16, 18), cy - 14, 18, 30) + riga(px(12, 26), cy - 20, 26, 8)
  windows += riga(px(92, 26), cy - 4, 26, 20)
  for (let i = 0; i < 4; i++) wheels += cerchio(px(16 + i * 30, 0), y - 10, 10)
  const coaches = intero(c, 4, 6)
  for (let i = 0; i < coaches; i++) {
    const at = 142 + i * 172
    cars += `${riga(px(at, 158), cy, 158, 54)}${riga(px(at - 14, 14), cy + 40, 14, 6)}`
    for (let k = 0; k < 5; k++) windows += riga(px(at + 14 + k * 28, 18), cy + 12, 18, 18)
    for (const k of [24, 48, 110, 134]) wheels += cerchio(px(at + k, 0), y - 9, 9)
  }
  let steam = ''
  let [sx, sy, q] = [px(25, 0), cy - 44, 15]
  for (let i = 0; i < 9; i++) {
    steam += cerchio(sx, sy, q)
    sx += way * q * 1.35
    sy -= 13 + tra(c, -5, 7)
    q *= 1.16
  }
  return [
    ...stelle(c, 60, 400), { d: cerchio(isLeft ? tra(c, 1130, 1400) : tra(c, 200, 470), tra(c, 170, 260), tra(c, 60, 100)), t: 'hi' },
    { d: chiudi(cresta(c, 520, 110, 290)), t: 'k2' }, { d: colle(profilo(c, 740, 40, 280)), t: 'k3' },
    { d: steam, t: 'hi', o: 0.3 }, { d: arches, t: 'k4' }, { d: riga(-20, y - 4, W + 40, 14), t: 'k5' }, { d: cars + wheels, t: 'k5' }, { d: windows, t: 'ac' },
    { d: colle(profilo(c, 930, 24, 260)), t: 'k5' },
  ]
}

const libreria: Soggetto['draw'] = c => {
  const paths = new Map<Tono, string>()
  const add = (t: Tono, d: string) => paths.set(t, (paths.get(t) ?? '') + d)
  let [marks, boards, pots, leaves] = ['', '', '', '']
  const shelf = 196
  for (let row = 0; row < 5; row++) {
    const base = 178 + row * shelf
    boards += riga(-20, base, W + 40, 16)
    for (let x = tra(c, -30, 0); x < W;) {
      const kind = c()
      if (kind < 0.07) { x += tra(c, 50, 130); continue }
      if (kind < 0.12) {
        const px = x + 44
        pots += `M${r(px - 26)} ${r(base - 50)}h52l-9 50h-34Z`
        for (const a of [-2.25, -1.85, -1.5, -1.15, -0.8]) leaves += foglia(px, base - 48, a, tra(c, 60, 92), 0.2).d
        x += 104
        continue
      }
      if (kind < 0.17) {
        // Una pila distesa.
        for (let i = 0; i < 3; i++) add(uno(c, ['k3', 'k4', 'k2'] as const), riga(x + tra(c, 0, 14), base - 24 * (i + 1), 118 - i * 10, 23))
        x += 142
        continue
      }
      const count = intero(c, 3, 8)
      for (let i = 0; i < count && x < W + 20; i++) {
        const [w, h] = [tra(c, 18, 44), tra(c, 98, 158)]
        const tone = c()
        const t: Tono = tone < 0.045 ? 'ac' : tone < 0.08 ? 'hi' : uno(c, ['k2', 'k3', 'k3', 'k4', 'k5'] as const)
        add(t, riga(x, base - h, w, h))
        if (w > 24 && t !== 'hi') marks += riga(x + 6, base - h + 16, w - 12, 4) + riga(x + 6, base - 26, w - 12, 4)
        x += w + 2
      }
      if (c() < 0.3) {
        const h = tra(c, 110, 145)
        add('k3', `M${r(x + 6)} ${base}h28L${r(x + 34 + 40)} ${r(base - h)}h-28Z`)
        x += 80
      }
    }
  }
  return [
    ...(['k2', 'k3', 'k4', 'k5', 'hi', 'ac'] as const).flatMap((t): Forma[] => (paths.has(t) ? [{ d: paths.get(t)!, t, ...(t === 'hi' || t === 'ac' ? { o: 0.7 } : {}) }] : [])),
    { d: marks, t: 'hi', o: 0.22 }, { d: leaves, t: 'k3' }, { d: pots, t: 'ac', o: 0.75 }, { d: boards, t: 'k5' },
  ]
}

const balena: Soggetto['draw'] = c => {
  const way = c() > 0.5 ? 1 : -1
  const s = tra(c, 1.05, 1.3)
  const x = way > 0 ? tra(c, 1130, 1220) : tra(c, 380, 470)
  const y = tra(c, 380, 460)
  const p = (dx: number, dy: number) => `${r(x + way * dx * s)} ${r(y + dy * s)}`
  const body = `M${p(250, -8)}C${p(240, -92)} ${p(110, -122)} ${p(-10, -104)}C${p(-120, -88)} ${p(-190, -40)} ${p(-262, -62)}C${p(-300, -76)} ${p(-318, -112)} ${p(-372, -118)}C${p(-352, -84)} ${p(-336, -62)} ${p(-322, -48)}C${p(-352, -44)} ${p(-376, -26)} ${p(-388, 4)}C${p(-340, 4)} ${p(-300, -10)} ${p(-262, -18)}C${p(-190, 14)} ${p(-120, 84)} ${p(10, 96)}C${p(140, 104)} ${p(240, 70)} ${p(250, -8)}Z`
  const belly = `M${p(248, 6)}C${p(170, 24)} ${p(70, 28)} ${p(-60, 66)}C${p(-20, 88)} ${p(10, 94)} ${p(40, 95)}C${p(150, 98)} ${p(236, 66)} ${p(248, 6)}Z`
  let folds = ''
  for (let i = 0; i < 5; i++) folds += `M${p(232 - i * 6, 24 + i * 13)}C${p(150, 40 + i * 13)} ${p(80, 44 + i * 12)} ${p(-10 + i * 12, 68 + i * 6)}`
  const fin = `M${p(70, 60)}C${p(60, 120)} ${p(10, 170)} ${p(-50, 186)}C${p(-40, 140)} ${p(-20, 90)} ${p(6, 66)}Z`
  let small = ''
  for (let i = 0; i < 9; i++) {
    const [bx, by, q] = [x - way * tra(c, 480, 1020), y + tra(c, -190, 200), tra(c, 14, 26)]
    small += `M${r(bx - q)} ${r(by - q * 0.3)}Q${r(bx - q * 0.4)} ${r(by - q * 0.7)} ${r(bx)} ${r(by)}Q${r(bx + q * 0.4)} ${r(by - q * 0.7)} ${r(bx + q)} ${r(by - q * 0.3)}`
  }
  return [
    ...stelle(c, 150, 760), { d: cerchio(way > 0 ? tra(c, 240, 420) : tra(c, 1180, 1360), tra(c, 180, 260), tra(c, 60, 95)), t: 'hi' },
    { d: small, t: 'hi', line: 3, o: 0.5 }, { d: nuvola(c, x - 420, y + 190, 420), t: 'k2', o: 0.7, drift: 1 },
    { d: body, t: 'k3', drift: 2 }, { d: belly, t: 'k2', drift: 2 }, { d: folds, t: 'k4', line: 2.5, o: 0.8, drift: 2 }, { d: fin, t: 'k4', drift: 2 }, { d: cerchio(x + way * 176 * s, y - 14 * s, 7), t: 'hi', drift: 2 },
    { d: nuvola(c, x - 60, y + 260, 380) + nuvola(c, W - x - 200, 640, 460), t: 'k2', o: 0.75, drift: 1 },
    { d: colle(profilo(c, 850, 36, 300)), t: 'k4' }, { d: colle(profilo(c, 935, 24, 260)), t: 'k5' },
  ]
}

const lanterne: Soggetto['draw'] = c => {
  const out: Forma[] = [...stelle(c, 70, 620)]
  const lamp = (x: number, y: number, q: number, t: Tono, o: number, drift: 1 | 2) => {
    const d = `M${r(x - q * 0.5)} ${r(y - q)}H${r(x + q * 0.5)}C${r(x + q * 0.95)} ${r(y - q * 0.7)} ${r(x + q)} ${r(y + q * 0.2)} ${r(x + q * 0.62)} ${r(y + q)}H${r(x - q * 0.62)}C${r(x - q)} ${r(y + q * 0.2)} ${r(x - q * 0.95)} ${r(y - q * 0.7)} ${r(x - q * 0.5)} ${r(y - q)}Z`
    out.push({ d, t, o, drift })
    if (q > 26) out.push({ d: `M${r(x)} ${r(y - q)}C${r(x + q * 0.2)} ${r(y - q * 0.4)} ${r(x + q * 0.2)} ${r(y + q * 0.4)} ${r(x)} ${r(y + q)}M${r(x - q * 0.5)} ${r(y - q)}C${r(x - q * 0.7)} ${r(y - q * 0.4)} ${r(x - q * 0.6)} ${r(y + q * 0.4)} ${r(x - q * 0.36)} ${r(y + q)}M${r(x + q * 0.5)} ${r(y - q)}C${r(x + q * 0.7)} ${r(y - q * 0.4)} ${r(x + q * 0.6)} ${r(y + q * 0.4)} ${r(x + q * 0.36)} ${r(y + q)}`, t: 'k5', line: 1.6, o: 0.35, drift }, { d: riga(x - q * 0.62, y + q * 0.94, q * 1.24, q * 0.12), t: 'k5', o: 0.6, drift })
  }
  for (let i = 0; i < 22; i++) lamp(c() * W, tra(c, 60, 560), tra(c, 7, 14), 'ac', tra(c, 0.35, 0.6), 1)
  for (let i = 0; i < 8; i++) lamp(i % 2 ? tra(c, 60, 520) : tra(c, 1080, 1540), tra(c, 90, 600), tra(c, 20, 32), 'ac', 0.7, 2)
  lamp(tra(c, 160, 420), tra(c, 220, 420), tra(c, 54, 78), 'ac', 0.85, 1)
  lamp(tra(c, 1180, 1440), tra(c, 180, 360), tra(c, 66, 96), 'ac', 0.9, 2)
  let glints = ''
  for (let i = 0; i < 40; i++) glints += riga(c() * W, tra(c, 760, 900), tra(c, 16, 70), 3)
  return [...out, { d: chiudi(cresta(c, 640, 50, 240)), t: 'k2' }, { d: colle(profilo(c, 700, 16, 260)), t: 'k3' }, { d: riga(-20, 740, W + 40, 300), t: 'k4' }, { d: glints, t: 'ac', o: 0.4, drift: 1 }, { d: colle(profilo(c, 945, 18, 240)), t: 'k5' }]
}

/** L'ordine alterna luoghi e altro: due conversazioni vicine non si somigliano. */
export const SOGGETTI: readonly Soggetto[] = [
  { id: 'montagne', title: 'Montagne', draw: montagne },
  { id: 'pianeti', title: 'Pianeti', draw: pianeti },
  { id: 'citta', title: 'Città', draw: citta },
  { id: 'foglie', title: 'Foglie', draw: foglie },
  { id: 'mare', title: 'Mare', draw: mare },
  { id: 'geometrie', title: 'Geometrie', draw: geometrie },
  { id: 'dune', title: 'Dune', draw: dune },
  { id: 'meduse', title: 'Meduse', draw: meduse },
  { id: 'bosco', title: 'Bosco', draw: bosco },
  { id: 'mongolfiere', title: 'Mongolfiere', draw: mongolfiere },
  { id: 'archi', title: 'Archi', draw: archi },
  { id: 'onde', title: 'Onde', draw: onde },
  { id: 'vulcano', title: 'Vulcano', draw: vulcano },
  { id: 'circuito', title: 'Circuito', draw: circuito },
  { id: 'baita', title: 'Baita', draw: baita },
  { id: 'costellazioni', title: 'Costellazioni', draw: costellazioni },
  { id: 'ponte', title: 'Ponte', draw: ponte },
  { id: 'mappa', title: 'Mappa', draw: mappa },
  { id: 'isole', title: 'Isole volanti', draw: isole },
  { id: 'ingranaggi', title: 'Ingranaggi', draw: ingranaggi },
  { id: 'treno', title: 'Treno', draw: treno },
  { id: 'libreria', title: 'Libreria', draw: libreria },
  { id: 'balena', title: 'Balena', draw: balena },
  { id: 'lanterne', title: 'Lanterne', draw: lanterne },
]
/** Il turno di un numero: serve solo a scegliere il primo disegno, poi la conversazione si tiene il nome del soggetto. */
export const turnoOf = (n: number) => SOGGETTI[n % SOGGETTI.length]!
export const soggettoOf = (id: string) => SOGGETTI.find(one => one.id === id)
