// I pezzi comuni dei pannelli: testata, schede, interruttori, elenchi. Tutti i pannelli usano questi.
import type { Elements, RenderElement } from 'claude-code'

type Ui = Elements['desktop']
type Press = () => unknown
export type Tono = 'info' | 'attesa' | 'ok' | 'errore' | 'grigio'

// Le immagini non seguono il colore del testo: questi si leggono su chiaro e su scuro.
export const GRIGIO = '#8a8f98'
export const AZZURRO = '#5b8def'
export const AMBRA = '#d99a2b'
const NIENTE = '#00000000'
export const TONI: Record<Tono, { segno: string; fondo: string; bordo: string; testo?: string }> = {
  info: { segno: AZZURRO, fondo: '#5b8def24', bordo: '#5b8def55', testo: AZZURRO },
  attesa: { segno: AMBRA, fondo: '#e09f3e1f', bordo: '#e09f3e55', testo: 'warning' },
  ok: { segno: '#3fa66a', fondo: '#22c55e1f', bordo: '#22c55e4d', testo: 'success' },
  errore: { segno: '#e5605c', fondo: '#e5484d1f', bordo: '#e5484d4d', testo: 'error' },
  grigio: { segno: GRIGIO, fondo: '#8a8f981f', bordo: '#8a8f983d' },
}

const SEGNI = {
  indietro: ['M10 3.5 5.5 8 10 12.5', '‹'], avanti: ['M6 3.5 10.5 8 6 12.5', '›'], giu: ['M3.5 6 8 10.5 12.5 6', '▾'],
  riprendi: ['M6.5 4 3 7.5 6.5 11M3 7.5h7a3 3 0 0 1 3 3V12', '↩'], usa: ['M9.5 4 13 7.5 9.5 11M13 7.5H6a3 3 0 0 0-3 3V12', '↪'],
  leggi: ['M3 3.5h10v7H7.5L5 13v-2.5H3z', '¶'], cartella: ['M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z', '▤'], via: ['M4.5 4.5l7 7M11.5 4.5l-7 7', '✕'],
  spillo: ['M6 2.5h4M6.8 2.5v4L5 9h6L9.2 6.5v-4M8 9v4.5', '○'], aggiorna: ['M12.5 8a4.5 4.5 0 1 1-1.4-3.2M12.7 2.8v2.7H10', '↻'],
  regola: ['M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6M10 3.5v3M6 9.5v3', '⚙'], archivia: ['M2.5 3.5h11v3h-11zM3.5 6.5v6h9v-6M6.5 9h3', '▣'],
  foglio: ['M4 2.5h5l3 3v8H4zM9 2.5v3h3', '▯'], codice: ['M5.5 5 2.5 8l3 3M10.5 5l3 3-3 3M9 3.5l-2 9', '‹›'], mappa: ['M4 4.5l4 3 4-3.5M8 7.5v4.5M3 4a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 4a1 1 0 1 0 2 0 1 1 0 1 0-2 0M7 12.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0', '◇'],
  schermo: ['M2.5 3.5h11v7h-11zM6 13h4M8 10.5V13', '▭'], fatto: ['M3.5 8.5l3 3 6-7', '✓'],
} as const
export type Segno = keyof typeof SEGNI

const svg = (body: string, width = 16, height = 16) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
const LEVETTA = {
  true: svg(`<rect x=".5" y=".5" width="33" height="19" rx="9.5" fill="${AZZURRO}"/><circle cx="24" cy="10" r="7" fill="#fff"/>`, 34, 20),
  false: svg('<rect x=".5" y=".5" width="33" height="19" rx="9.5" fill="#8a8f98" fill-opacity=".45"/><circle cx="10" cy="10" r="7" fill="#fff"/>', 34, 20),
}

/** Il riquadro di sempre. */
export const RIQUADRO = { borderStyle: 'round', backgroundColor: 'userMessageBackground' } as const
/** Il riquadro senza margini interni: li mettono le righe. */
const FILO = { ...RIQUADRO, paddingX: 0, paddingY: 0 } as const
const RIGA = { paddingX: 1.5, paddingY: 0.5 } as const

/** `hasSvg`: nel terminale i segni sono caratteri. */
export function pezzi(ui: Ui, hasSvg: boolean) {
  const { Box, Text, Button, Svg } = ui

  const segno = (name: Segno, color: string = GRIGIO, side = 16) => hasSvg
    ? <Svg source={svg(`<path d="${SEGNI[name][0]}" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`)} alt="" width={side} height={side} />
    : <Text color={color}>{SEGNI[name][1]}</Text>

  const pillola = (text: string, tone: Tono = 'grigio', dot = false) => (
    <Box borderStyle="round" borderColor={TONI[tone].bordo} backgroundColor={TONI[tone].fondo} paddingX={0.9} paddingY={0} flexShrink={0}>
      <Text size="caption" weight="medium" tabular color={TONI[tone].testo}>{dot ? '● ' : ''}{text}</Text>
    </Box>
  )

  /** Un pulsante fatto del solo segno. Il nome compare alla sua sinistra, sopra il resto della riga. */
  const tasto = (key: string, name: Segno, hint: string, onPress: Press, more: { color?: string; isOn?: boolean } = {}) => (
    <Box key={`tasto-${key}`} position="relative" flexShrink={0} alignItems="center">
      <Button key={key} plain label={hint} onPress={async () => { await onPress() }}>
        <Box key={`fondo-${key}`} paddingX={0.8} paddingY={0.3} backgroundColor={more.isOn ? TONI.info.fondo : undefined} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
          {segno(name, more.color ?? (more.isOn ? AZZURRO : GRIGIO))}
        </Box>
      </Button>
      {hasSvg && (
        <Box position="absolute" right={4} top={0.15} display="none" hover={{ display: 'flex' }} {...RIQUADRO} paddingX={0.8} paddingY={0} flexShrink={0}>
          <Text size="caption" wrap="clip">{hint}</Text>
        </Box>
      )}
    </Box>
  )

  /** Il ritorno alla pagina iniziale e il titolo, su una riga sola. */
  const testa = (title: string, back: Press, more: { count?: number; tone?: Tono; right?: RenderElement | false } = {}) => (
    <Box justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap">
      <Box gap={1} alignItems="center">
        <Button key="back" plain label="Torna a Workbay" onPress={async () => { await back() }}>
          <Box key="back-fondo" {...RIQUADRO} paddingX={0.7} paddingY={0.25} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>{segno('indietro')}</Box>
        </Button>
        <Text weight="semibold" size="heading">{title}</Text>
        {more.count !== undefined && pillola(String(more.count), more.tone)}
      </Box>
      {more.right}
    </Box>
  )

  const linea = (key?: string) => <Box key={key} height={0.05} width="100%" flexShrink={0} backgroundColor="promptBorder" />

  /** Schede: quella scelta ha la riga azzurra sotto. */
  const schede = <T extends string>(prefix: string, items: readonly { id: T; label: string; count?: number }[], now: T, pick: (id: T) => unknown) => (
    <Box flexDirection="column">
      <Box flexWrap="wrap" columnGap={0.5}>
        {items.map(one => (
          <Button key={`${prefix}-${one.id}`} plain label={`${one.label}${one.count === undefined ? '' : ` ${one.count}`}${now === one.id ? ', scelta' : ''}`} onPress={async () => { await pick(one.id) }}>
            <Box key={`${prefix}-${one.id}-fondo`} flexDirection="column" hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
              <Box paddingX={1} paddingY={0.35}>
                <Text size="footnote" weight={now === one.id ? 'semibold' : 'medium'} dimColor={now !== one.id}>{one.label}{one.count === undefined ? '' : `  ${one.count}`}</Text>
              </Box>
              <Box height={0.1} width="100%" backgroundColor={now === one.id ? AZZURRO : NIENTE} />
            </Box>
          </Button>
        ))}
      </Box>
      {linea()}
    </Box>
  )

  /** Una scelta tra poche, tutte in vista. */
  const segmenti = <T extends string | number>(prefix: string, items: readonly (readonly [T, string])[], now: T, pick: (id: T) => unknown) => (
    <Box {...RIQUADRO} paddingX={0.25} paddingY={0.1} columnGap={0.25} flexWrap="wrap" flexShrink={1}>
      {items.map(([id, label]) => (
        <Button key={`${prefix}-${id}`} plain label={`${label}${now === id ? ', scelto' : ''}`} onPress={async () => { await pick(id) }}>
          <Box
            key={`${prefix}-${id}-fondo`} borderStyle="round" paddingX={1} paddingY={0.1}
            borderColor={now === id ? TONI.info.bordo : NIENTE} backgroundColor={now === id ? TONI.info.fondo : NIENTE}
            hover={{ backgroundColor: now === id ? TONI.info.fondo : 'userMessageBackgroundHover' }}
          >
            <Text size="footnote" weight={now === id ? 'semibold' : 'regular'} dimColor={now !== id}>{label}</Text>
          </Box>
        </Button>
      ))}
    </Box>
  )

  /** Nome a sinistra, scelta a destra; se non ci stanno, la scelta va sotto. */
  const scelta = (label: string, body: RenderElement) => (
    <Box justifyContent="space-between" alignItems="center" columnGap={1} rowGap={0.4} flexWrap="wrap">
      <Text size="footnote" weight="medium">{label}</Text>
      {body}
    </Box>
  )

  /** Acceso o spento: si preme tutta la riga. */
  const levetta = (key: string, label: string, isOn: boolean, onPress: Press, isRow = true) => (
    <Button key={key} plain label={`${label}: ${isOn ? 'acceso' : 'spento'}`} onPress={async () => { await onPress() }}>
      <Box key={`${key}-fondo`} width="100%" justifyContent="space-between" alignItems="center" gap={1.5} {...(isRow ? RIGA : {})} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
        <Box flexGrow={1} flexShrink={1}><Text size="footnote">{label}</Text></Box>
        {hasSvg ? <Box flexShrink={0}><Svg source={LEVETTA[isOn ? 'true' : 'false']} alt="" width={34} height={20} /></Box> : <Text>{isOn ? '☑' : '☐'}</Text>}
      </Box>
    </Button>
  )

  /** Un riquadro di righe divise da una linea sottile. */
  const elenco = (key: string, rows: readonly RenderElement[], borderColor?: string) => (
    <Box key={key} flexDirection="column" alignItems="stretch" {...FILO} borderColor={borderColor}>
      {rows.flatMap((row, i) => (i === 0 ? [row] : [linea(`${key}-l${i}`), row]))}
    </Box>
  )

  const occhiello = (text: string, color?: string) => (
    <Box gap={0.7} alignItems="center">
      {color !== undefined && <Text size="caption" color={color}>●</Text>}
      <Text size="caption" weight="semibold" dimColor>{text}</Text>
    </Box>
  )

  /** Un pulsante piccolo e quieto. */
  const piccolo = (key: string, label: string, onPress: Press, tone?: Tono) => (
    <Button key={key} plain label={label} onPress={async () => { await onPress() }}>
      <Box key={`${key}-fondo`} {...RIQUADRO} paddingX={1.2} paddingY={0.2} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
        <Text size="footnote" weight="medium" color={tone && TONI[tone].testo}>{label}</Text>
      </Box>
    </Button>
  )

  /** Un campione rotondo; quello scelto ha un anello. */
  const campione = (key: string, label: string, colors: readonly string[], isPicked: boolean, onPress: Press) => {
    const [first = GRIGIO] = colors
    const fill = colors.length < 2
      ? `<circle cx="14" cy="14" r="8" fill="${first}"/>`
      : colors.map((hex, i) => {
        const at = (n: number) => `${(14 + 8 * Math.sin((2 * Math.PI * n) / colors.length)).toFixed(2)} ${(14 - 8 * Math.cos((2 * Math.PI * n) / colors.length)).toFixed(2)}`
        return `<path d="M14 14L${at(i)}A8 8 0 0 1 ${at(i + 1)}Z" fill="${hex}"/>`
      }).join('')
    return (
      <Button key={key} plain label={`${label}${isPicked ? ', scelto' : ''}`} onPress={async () => { await onPress() }}>
        {hasSvg
          ? <Svg source={svg(`${fill}<circle cx="14" cy="14" r="8" fill="none" stroke="${GRIGIO}" stroke-opacity=".6"/>${isPicked ? `<circle cx="14" cy="14" r="12" fill="none" stroke="${AZZURRO}" stroke-width="2"/>` : ''}`, 28, 28)} alt="" width={28} height={28} />
          : <Text>{isPicked ? '●' : '○'} {label}</Text>}
      </Button>
    )
  }

  /** Cio' che si apre sotto, con la sua freccia. */
  const apri = (key: string, label: string, isOpen: boolean, onPress: Press) => (
    <Button key={key} plain label={label} onPress={async () => { await onPress() }}>
      <Box key={`${key}-fondo`} gap={0.6} alignItems="center" paddingY={0.2} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
        {segno(isOpen ? 'giu' : 'avanti', GRIGIO, 14)}
        <Text size="footnote" weight="medium" dimColor>{label}</Text>
      </Box>
    </Button>
  )

  return { segno, pillola, tasto, testa, linea, schede, segmenti, scelta, levetta, elenco, occhiello, piccolo, campione, apri }
}
