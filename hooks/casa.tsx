// La pagina iniziale del pannello: gli strumenti in griglia, il contesto, i valori di questo PC.
import type { Elements, RenderElement } from 'claude-code'

import type { Pc, View } from '../types'

export type Strumento = { view: View; icon: string; title: string; short: string; status: string; badge?: string; color?: 'success' | 'warning' }

const COLUMNS = 3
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

/** Tre per riga: l'icona, il nome corto e, se c'e' qualcosa da dire, un segno colorato. */
export function drawGriglia(elements: Elements['desktop'], hasSvg: boolean, tools: readonly Strumento[], open: (view: View) => Promise<void>): RenderElement {
  const { Box, Text, Button, Svg } = elements
  const rows = Array.from({ length: Math.ceil(tools.length / COLUMNS) }, (_, i) => tools.slice(i * COLUMNS, (i + 1) * COLUMNS))
  return (
    <Box flexDirection="column" gap={0.6}>
      {rows.map((row, i) => (
        <Box key={`grid-${i}`} width="100%" gap={0.6}>
          {row.map(tool => (
            <Box key={`cell-${tool.view}`} width="32%" flexGrow={1} flexShrink={1} flexDirection="column" alignItems="stretch">
              <Button key={tool.view} label={`${tool.title}: ${tool.status}`} plain onPress={() => open(tool.view)}>
                <Box
                  key={`card-${tool.view}`} width="100%" flexDirection="column" alignItems="center" gap={0.3}
                  borderStyle="round" backgroundColor="userMessageBackground" hover={{ backgroundColor: 'userMessageBackgroundHover' }}
                >
                  {hasSvg && <Svg source={tool.icon} alt="" width={20} height={20} />}
                  <Text size="caption" weight="medium" wrap="truncate-end">
                    {tool.short}{tool.color ? <Text color={tool.color}> {tool.badge ?? '●'}</Text> : ''}
                  </Text>
                </Box>
              </Button>
            </Box>
          ))}
          {row.length < COLUMNS && Array.from({ length: COLUMNS - row.length }, (_, k) => <Box key={`empty-${k}`} width="32%" flexGrow={1} flexShrink={1} />)}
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
      <Text size="footnote" weight="semibold">Questo PC</Text>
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
