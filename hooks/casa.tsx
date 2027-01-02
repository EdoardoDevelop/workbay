// La pagina iniziale del pannello: gli strumenti in griglia, il contesto, i valori di questo PC.
import type { Elements, RenderElement } from 'claude-code'

import type { Pc, View } from '../types'
import { ICON } from './logo-forme'
import { pezzi, TONI } from './quieta'

export type Strumento = { view: View; icon: string; title: string; short: string; status: string; badge?: string; /** In alto, piu' grande delle altre: cio' che si muove o aspetta. */ tone?: 'ok' | 'attesa' }

const GREY = '#8b8d98'
const BLUE = '#5b8def'
const LEVEL = { ok: BLUE, warning: '#e09f3e', error: '#e5484d' }
type Level = keyof typeof LEVEL

const decimal = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value))).replace('.', ',').replace(',0', '')
export const size = (bytes: number) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000
    unit++
  }
  return `${unit === 0 ? Math.round(value) : decimal(value)} ${units[unit]}`
}
const loadLevel = (percent: number): Level => (percent >= 90 ? 'error' : percent >= 75 ? 'warning' : 'ok')
const diskLevel = (free: number, total: number): Level =>
  free < 10e9 || free < total * 0.05 ? 'error' : free < total * 0.15 ? 'warning' : 'ok'

// Le due linee hanno la stessa scala; sotto i 10 KB/s il grafico resta basso.
const graph = (net: { down: number; up: number }[]) => {
  const top = Math.max(10_000, ...net.map(one => Math.max(one.down, one.up)))
  const points = (name: 'down' | 'up') =>
    net.map((one, i) => `${((30 - net.length + i) * 600) / 29},${(17 - (one[name] / top) * 15).toFixed(1)}`)
  const down = points('down')
  const start = down[0]?.split(',')[0] ?? '600'
  const line = 'fill="none" stroke-width="1.3" vector-effect="non-scaling-stroke" stroke-linejoin="round"'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="18" viewBox="0 0 600 18" preserveAspectRatio="none"><path d="M0 17.5H600" stroke="${GREY}" stroke-opacity=".3" vector-effect="non-scaling-stroke"/><polygon points="${start},17 ${down.join(' ')} 600,17" fill="${BLUE}" fill-opacity=".18"/><polyline points="${down.join(' ')}" stroke="${BLUE}" ${line}/><polyline points="${points('up').join(' ')}" stroke="${GREY}" ${line}/></svg>`
}

/** Il logo e il nome, in cima alla pagina iniziale: la scheda dell'app non accetta un'icona nostra. */
export function drawInsegna(elements: Elements['desktop'], hasSvg: boolean): RenderElement {
  const { Box, Svg, Text } = elements
  return (
    <Box key="insegna" gap={1} alignItems="center">
      {hasSvg && <Svg source={ICON} alt="" width={22} height={22} />}
      <Text weight="semibold" size="heading">Workbay</Text>
    </Box>
  )
}

/** In alto l'attivita'; sotto gli strumenti in tessere uguali, sempre allo stesso posto. Si colora solo chi aspetta. */
export function drawGriglia(elements: Elements['desktop'], hasSvg: boolean, tools: readonly Strumento[], open: (view: View) => Promise<void>): RenderElement {
  const { Box, Text, Button, Svg } = elements
  const { segno } = pezzi(elements, hasSvg)
  const [first, ...rest] = tools
  // Otto stanno in due righe da quattro; con meno strumenti accesi si passa a tre.
  const columns = rest.length > 6 ? 4 : 3
  const rows = Array.from({ length: Math.ceil(rest.length / columns) }, (_, i) => rest.slice(i * columns, (i + 1) * columns))
  const tint = (tool: Strumento) => (tool.tone ? { borderColor: TONI[tool.tone].bordo, backgroundColor: TONI[tool.tone].fondo } : { backgroundColor: 'userMessageBackground' as const })
  const button = (tool: Strumento, body: RenderElement) => (
    <Button key={tool.view} label={`${tool.title}: ${tool.status}`} plain onPress={() => open(tool.view)}>{body}</Button>
  )
  const width = columns === 4 ? '24%' : '32%'
  const tile = (tool: Strumento) => (
    <Box key={`cell-${tool.view}`} width={width} flexGrow={1} flexShrink={1} flexDirection="column" alignItems="stretch">
      {button(tool, (
        <Box key={`card-${tool.view}`} width="100%" flexDirection="column" alignItems="center" gap={0.5} borderStyle="round" paddingX={0.4} paddingY={0.75} {...tint(tool)} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
          <Box gap={0.6} alignItems="center" justifyContent="center">
            {hasSvg && <Svg source={tool.icon} alt="" width={22} height={22} />}
            {tool.tone && <Text size="footnote" weight="semibold" tabular color={TONI[tool.tone].testo}>{tool.badge ?? '●'}</Text>}
          </Box>
          <Text size="footnote" weight="medium" wrap="truncate-end">{tool.short}</Text>
        </Box>
      ))}
    </Box>
  )
  return (
    <Box flexDirection="column" gap={0.7}>
      {first && button(first, (
        <Box key={`card-${first.view}`} width="100%" alignItems="center" gap={1.2} borderStyle="round" {...tint(first)} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
          {hasSvg && <Svg source={first.icon} alt="" width={18} height={18} />}
          <Box flexGrow={1} flexShrink={1} flexDirection="column">
            <Text weight="semibold">{first.title}</Text>
            <Text size="caption" color={first.tone && TONI[first.tone].testo} dimColor={first.tone === undefined}>{first.status}</Text>
          </Box>
          {segno('avanti')}
        </Box>
      ))}
      {rows.map((row, i) => (
        <Box key={`grid-${i}`} width="100%" gap={0.7}>
          {row.map(tile)}
          {Array.from({ length: columns - row.length }, (_, k) => <Box key={`empty-${k}`} width={width} flexGrow={1} flexShrink={1} />)}
        </Box>
      ))}
    </Box>
  )
}

/** Un riquadro solo, a due colonne: CPU e RAM, i dischi, la rete. */
export function drawPc(elements: Elements['desktop'], hasSvg: boolean, now: Pc): RenderElement {
  const { Box, Text, Svg } = elements
  const last = now?.net.at(-1)
  const cell = (key: string, name: string, value: string, used: number, level: Level) => (
    <Box key={key} width="47%" flexGrow={1} flexDirection="column" gap={0.2}>
      <Box justifyContent="space-between" gap={1}>
        <Text size="caption" dimColor>{name}</Text>
        <Text size="caption" tabular color={level === 'ok' ? undefined : level}>{value}</Text>
      </Box>
      <Box width="100%" height={0.2} backgroundColor="promptBorder">
        <Box width={`${Math.min(100, Math.max(0, used))}%`} height={0.2} backgroundColor={LEVEL[level]} />
      </Box>
    </Box>
  )

  return (
    <Box flexDirection="column" gap={0.6} borderStyle="round" backgroundColor="userMessageBackground">
      <Text weight="semibold">Questo PC</Text>
      {now === null || last === undefined ? <Text size="caption" dimColor>Leggo i valori…</Text> : (
        <Box flexDirection="column" gap={0.6}>
          <Box columnGap={1.5} rowGap={0.4} flexWrap="wrap">
            {cell('cpu', 'CPU', `${now.cpu}%`, now.cpu, loadLevel(now.cpu))}
            {cell('ram', 'RAM', `${now.ram}%`, now.ram, loadLevel(now.ram))}
            {now.disks.map(disk => cell(`disk-${disk.name}`, disk.name, `${size(disk.free)} liberi`, Math.round(100 * (1 - disk.free / disk.total)), diskLevel(disk.free, disk.total)))}
          </Box>
          <Box justifyContent="space-between" gap={1}>
            <Text size="caption" dimColor>Rete</Text>
            <Box gap={1.5}>
              <Text size="caption" tabular color={BLUE}>↓ {size(last.down)}/s</Text>
              <Text size="caption" tabular dimColor>↑ {size(last.up)}/s</Text>
            </Box>
          </Box>
          {hasSvg && <Svg source={graph(now.net)} alt="Traffico di rete nell’ultimo minuto" width={600} height={18} />}
        </Box>
      )}
    </Box>
  )
}
