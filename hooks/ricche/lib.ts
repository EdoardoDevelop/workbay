// Pure helpers: split a reply into Markdown and drawable parts, and tidy the
// SVG each renderer gives so it reads in a light or a dark editor.

import type { ColorMode } from '../../types'

export type Kind = 'math' | 'dot' | 'svg' | 'chart' | 'mermaid' | 'plot'
export type Segment = { kind: 'md'; text: string } | { kind: Kind; src: string; raw: string }

// The Svg element takes at most this many characters of markup.
export const SVG_MAX = 131072

const FENCE_KINDS: Record<string, Kind> = {
  math: 'math',
  latex: 'math',
  tex: 'math',
  dot: 'dot',
  graphviz: 'dot',
  svg: 'svg',
  chart: 'chart',
  mermaid: 'mermaid',
  plot: 'plot',
}

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/

// The reply's blocks in order: runs of Markdown, and between them display
// math ($$…$$, \[…\], ```math), ```dot and ```svg fences. Anything not closed
// stays Markdown, as does math inside another fence.
export function splitReply(text: string): Segment[] {
  const lines = text.split('\n')
  const out: Segment[] = []
  let md: string[] = []
  const flush = () => {
    if (md.length) out.push({ kind: 'md', text: md.join('\n') })
    md = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const fence = FENCE_OPEN.exec(line)
    if (fence) {
      const marker = fence[1] ?? '```'
      const close = new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`)
      let end = i + 1
      while (end < lines.length && !close.test(lines[end] ?? '')) end++
      const body = lines.slice(i + 1, end)
      const kind = FENCE_KINDS[(fence[2] ?? '').toLowerCase()]
      if (kind && end < lines.length) {
        flush()
        out.push({ kind, src: body.join('\n'), raw: lines.slice(i, end + 1).join('\n') })
      } else {
        md.push(...lines.slice(i, Math.min(end + 1, lines.length)))
      }
      i = end
      continue
    }

    const math = displayMathAt(lines, i)
    if (math) {
      flush()
      out.push({ kind: 'math', src: math.src, raw: lines.slice(i, math.end + 1).join('\n') })
      i = math.end
      continue
    }

    md.push(line)
  }
  flush()

  return out.filter(s => s.kind !== 'md' || s.text.trim() !== '')
}

// Display math opening on line i: `$$ … $$` (one line or several) or
// `\[ … \]`, alone on its lines.
function displayMathAt(lines: string[], i: number): { src: string; end: number } | null {
  const first = (lines[i] ?? '').trim()
  const pairs: [string, string][] = [['$$', '$$'], ['\\[', '\\]']]
  for (const [open, close] of pairs) {
    if (!first.startsWith(open)) continue
    const rest = first.slice(open.length)
    if (rest.trim().endsWith(close) && rest.trim().length >= close.length) {
      const src = rest.trim().slice(0, -close.length).trim()
      if (src) return { src, end: i }
      continue
    }
    if (rest.includes(close)) continue // text after the close: not a display block
    const body = [rest]
    for (let j = i + 1; j < lines.length; j++) {
      const t = (lines[j] ?? '').trim()
      if (t.endsWith(close)) {
        body.push(t.slice(0, -close.length))
        const src = body.join('\n').trim()
        return src ? { src, end: j } : null
      }
      if (t.startsWith('```') || t.startsWith('~~~')) return null
      body.push(lines[j] ?? '')
    }
    return null
  }
  return null
}

// ---- Theme -----------------------------------------------------------------
// Roles as CSS custom properties, light and dark, from the dataviz reference
// palette (its categorical order is validated for colour-blind separation in
// both modes). Every drawing gets the same block, so math, diagrams and
// charts share one look.

type Roles = Record<string, string>

const SERIES = { s1: '#3b7dbd', s2: '#c27a12', s3: '#2b8f6e', s4: '#8463c9', s5: '#b84a72', s6: '#2f8ea3', s7: '#6b7688', s8: '#a4552f' }
const LIGHT: Roles = {
  fg: '#1f2226', muted: '#5f646c', grid: '#e6e8ec', line: '#7b818a',
  accent: '#3b7dbd', node: '#e6f1fb', 'node-line': '#5b93c4', cluster: '#f5f6f8', 'cluster-line': '#c9ced6', ...SERIES,
}
const DARK: Roles = {
  fg: '#e4e5e8', muted: '#9ea3ac', grid: '#30343b', line: '#8f939b',
  accent: '#3b7dbd', node: '#1d2a3a', 'node-line': '#4b7ba6', cluster: '#1b1e24', 'cluster-line': '#3a3f49', ...SERIES,
}

// The roles by shade, for checks that need the colours themselves.
export const THEME: Record<'light' | 'dark', Roles & { fg: string; muted: string }> = { light: LIGHT as Roles & { fg: string; muted: string }, dark: DARK as Roles & { fg: string; muted: string } }

const vars = (roles: Roles) => Object.entries(roles).map(([k, v]) => `--${k}:${v}`).join(';')

export const FONT = `'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,Roboto,Helvetica,Arial,sans-serif`

// The roles, the reader's text size and font, and the chart classes Claude
// is told about: .s1–.s8 fill a mark, .l1–.l8 stroke a line, .axis, .grid,
// .muted, .small, .title.
export function themeCss(mode: ColorMode, textPx: number): string {
  const light = `svg{${vars(LIGHT)}}`
  const dark = `svg{${vars(DARK)}}`
  const roles =
    mode === 'light' ? light : mode === 'dark' ? dark : `${light}@media (prefers-color-scheme: dark){${dark}}`
  const series = [1, 2, 3, 4, 5, 6, 7, 8]
    .map(n => `.s${n}{fill:var(--s${n})}.l${n}{fill:none;stroke:var(--s${n});stroke-width:2px;stroke-linecap:round;stroke-linejoin:round}`)
    .join('')
  return (
    roles +
    `svg{color:var(--fg);fill:var(--fg);font-family:${FONT};font-size:${textPx}px}` +
    `.axis{stroke:var(--line);stroke-width:1px;fill:none}.grid{stroke:var(--grid);stroke-width:1px;fill:none}` +
    `.muted{fill:var(--muted)}.small{font-size:${Math.round(textPx * 0.85)}px}.title{font-weight:600}` +
    series
  )
}

// The markup from its `<svg` on (no XML prolog, doctype or comments ahead),
// with the SVG namespace on the root: drawn as an image, an <svg> without it
// shows nothing.
export function fromSvgTag(markup: string): string {
  const at = markup.search(/<svg[\s>]/i)
  if (at < 0) throw new Error('no <svg> element')
  const end = markup.lastIndexOf('</svg>')
  if (end < at) throw new Error('no closing </svg>')
  const svg = markup.slice(at, end + '</svg>'.length)
  const open = svg.slice(0, svg.indexOf('>') + 1)
  return /\sxmlns=/.test(open) ? svg : svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')
}

// A <style> placed first inside the root <svg>.
export function withStyle(svg: string, css: string): string {
  const open = svg.indexOf('>', svg.search(/<svg[\s>]/i))
  if (open < 0) throw new Error('bad <svg> tag')
  return `${svg.slice(0, open + 1)}<style>${css}</style>${svg.slice(open + 1)}`
}

// ---- Graphviz --------------------------------------------------------------
// Defaults a graph can override. Colours are sentinels that DOT_CSS maps to
// theme roles, so a colour the graph names itself is kept as written.
export const SENTINEL = {
  nodeLine: '#010101', nodeFill: '#020202', edge: '#030303', edgeText: '#040404', clusterLine: '#050505',
} as const

export function dotAttrs(textPx: number) {
  const pt = +(textPx * 0.75).toFixed(2) // Graphviz sizes in points; 1pt = 4/3 px
  return {
    graphAttributes: {
      bgcolor: 'transparent', fontname: 'Arial', fontsize: pt, pad: 0.12, nodesep: 0.4, ranksep: 0.55,
      color: SENTINEL.clusterLine, style: 'rounded',
    },
    nodeAttributes: {
      fontname: 'Arial', fontsize: pt, shape: 'box', style: 'rounded,filled', penwidth: 1.2,
      color: SENTINEL.nodeLine, fillcolor: SENTINEL.nodeFill, margin: '0.2,0.1', height: 0.44,
    },
    edgeAttributes: {
      fontname: 'Arial', fontsize: +(pt * 0.85).toFixed(2), color: SENTINEL.edge, fontcolor: SENTINEL.edgeText,
      arrowsize: 0.65, penwidth: 1.1,
    },
  }
}

export const DOT_CSS =
  `[stroke="${SENTINEL.nodeLine}"]{stroke:var(--node-line)}[fill="${SENTINEL.nodeLine}"]{fill:var(--node-line)}[fill="${SENTINEL.nodeFill}"]{fill:var(--node)}` +
  `[stroke="${SENTINEL.edge}"]{stroke:var(--line)}[fill="${SENTINEL.edge}"]{fill:var(--line)}` +
  `[fill="${SENTINEL.edgeText}"]{fill:var(--muted)}[stroke="${SENTINEL.clusterLine}"]{stroke:var(--cluster-line)}g.cluster>path,g.cluster>polygon{fill:var(--cluster)}` +
  `[stroke="black"]{stroke:var(--fg)}[fill="black"]{fill:var(--fg)}text:not([fill]){fill:var(--fg)}` +
  // Graphviz misura con Arial; Segoe UI e' un poco piu' stretto, quindi sta nelle caselle.
  `text{font-family:'Segoe UI Variable Text','Segoe UI',Arial,sans-serif}g.cluster>text{font-weight:600;fill:var(--muted)}g.graph>polygon:first-of-type{fill:none;stroke:none}`

// ---- MathJax ---------------------------------------------------------------
// MathJax sizes its SVG in ex, at an x-height of 0.442em. Scale so its em is
// the reader's text size, a touch larger as display math usually is.
export const MATH_SCALE = 1.08

export function exToPx(svg: string, textPx: number): { svg: string; width?: number; height?: number } {
  const exPx = textPx * 0.442 * MATH_SCALE
  const tag = svg.slice(0, svg.indexOf('>') + 1)
  const w = /\swidth="([\d.]+)ex"/.exec(tag)
  const h = /\sheight="([\d.]+)ex"/.exec(tag)
  if (!w || !h) return { svg }
  const width = Math.ceil(Number(w[1]) * exPx)
  const height = Math.ceil(Number(h[1]) * exPx)
  const fixed = tag
    .replace(w[0], ` width="${width}px"`)
    .replace(h[0], ` height="${height}px"`)
    .replace(/\sstyle="[^"]*"/, '')
  return { svg: fixed + svg.slice(tag.length), width, height }
}

// The body text size each surface draws replies at, in CSS px, when the
// person has not set one with /rich-replies size.
export const TEXT_PX: Record<string, number> = { desktop: 16, vscode: 13, mobile: 16 }

export function shortError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err)
  return (text.split('\n')[0] ?? '').slice(0, 200)
}

// A short stable key for a block of source.
export function keyOf(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

// A drawing's own size in CSS px, from its root's width and height (px, pt
// as Graphviz writes them, or unitless), else its viewBox.
export function svgSize(svg: string): { width: number; height: number } | undefined {
  const tag = svg.slice(0, svg.indexOf('>') + 1)
  const len = (name: string) => {
    const m = new RegExp(`\\s${name}="([\\d.]+)(px|pt)?"`).exec(tag)
    return m ? Number(m[1]) * (m[2] === 'pt' ? 4 / 3 : 1) : undefined
  }
  const w = len('width')
  const h = len('height')
  if (w && h) return { width: w, height: h }
  const vb = /\sviewBox="[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/.exec(tag)
  return vb ? { width: Number(vb[1]), height: Number(vb[2]) } : undefined
}
