// Le risposte lunghe a capitoli, da aprire e chiudere. Il contenuto di ognuno lo disegna chi viene dopo,
// cosi' tabelle, avvisi, codice e grafici restano come sono. Il messaggio salvato non cambia.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Capitoli } from '../../types'

import { freccia } from '../freccia'
import { AZZURRO } from '../quieta'
import { capitoliOf, nomeOf } from './regole'

const chaptersOn = atom({ plugin: 'workbay', key: 'chaptersOn' } as const, true)
const chapters = atom({ plugin: 'workbay', key: 'chapters' } as const, {} as Capitoli, { shape: 'chapters-1' })

export async function startCapitoli($: EngineInterface) {
  const stored = await $.store.get('chaptersOn')
  await update($, chaptersOn, () => stored !== false)
}
export async function accendiCapitoli($: EngineInterface, value: boolean) {
  await update($, chaptersOn, () => value)
  await $.store.set('chaptersOn', value)
}

/** Il numero del capitolo: pieno se aperto, solo contorno se chiuso. */
const bollo = (n: number, isOpen: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="12" fill="${AZZURRO}" fill-opacity="${isOpen ? 1 : 0.12}" stroke="${AZZURRO}" stroke-width="1.2"/><text x="13" y="17.4" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="12.5" font-weight="600" fill="${isOpen ? '#fff' : AZZURRO}">${n}</text></svg>`

async function segna($: EngineInterface, change: Record<string, boolean>) {
  await update($, chapters, (old): Capitoli => {
    const rest = Object.entries(old).filter(([key]) => !(key in change)).slice(-200)
    return Object.fromEntries([...rest, ...Object.entries(change)])
  })
}

export function registerCapitoli(on: Parameters<Register>[0]) {
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.isSummary || e.props.text.length > 60_000 || !(await read($, chaptersOn))) return next(e)
    const split = capitoliOf(e.props.text)
    if (!split) return next(e)
    const { Box, Button, Markdown, Svg, Text } = $.ui.resolve(e)
    const name = nomeOf(e.props.text)
    const touched = await read($, chapters)
    const open = split.chapters.map((_, i) => touched[`${name}:${i}`] ?? true)
    const isAll = open.every(Boolean)
    // Per il testo semplice l'app risponde un rimando al suo disegno del messaggio: dentro un capitolo resta vuoto.
    const draw = async (text: string) => {
      const drawn = await next({ ...e, props: { ...e.props, text } })
      return drawn.type === 'engine' ? <Markdown text={text} /> : drawn
    }
    const intro = split.intro === '' ? undefined : await draw(split.intro)
    const parts = []
    for (const [i, one] of split.chapters.entries()) {
      const isOpen = open[i]!
      const inside = isOpen ? [await draw(one.body)] : one.notices.length > 0 ? [await draw(one.notices.join('\n\n'))] : []
      const isLast = i === split.chapters.length - 1
      parts.push(
        <Box key={`cap-${name}-${i}`} gap={1.5}>
          <Box flexDirection="column" alignItems="center" flexShrink={0} gap={0.3}>
            <Svg source={bollo(i + 1, isOpen)} alt="" width={26} height={26} />
            {(!isLast || inside.length > 0) && <Box width={0.2} flexGrow={1} backgroundColor={`${AZZURRO}${isLast ? '22' : '55'}`} />}
          </Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} gap={0.6} paddingBottom={isLast ? 0.4 : 1.4}>
            <Button key={`cap-apri-${name}-${i}`} plain label={`${isOpen ? 'Chiudi' : 'Apri'}: ${one.title}`} onPress={() => segna($, { [`${name}:${i}`]: !isOpen })}>
              <Box key={`cap-riga-${name}-${i}`} width="100%" gap={1} alignItems="center" paddingY={0.15} hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
                <Box flexGrow={1} flexShrink={1} flexDirection="column">
                  <Text weight="semibold" size="heading">{one.title}</Text>
                  {!isOpen && <Text dimColor size="footnote" wrap="truncate-end">{one.hint}</Text>}
                </Box>
                <Box flexShrink={0}><Svg source={freccia(isOpen)} alt="" width={16} height={16} /></Box>
              </Box>
            </Button>
            {inside}
          </Box>
        </Box>,
      )
    }
    const tail = split.tail === '' ? undefined : await draw(split.tail)
    return (
      <Box flexDirection="column" gap={1}>
        {intro}
        <Box key={`cap-testa-${name}`} position="relative" justifyContent="space-between" alignItems="center" gap={1}>
          <Text dimColor size="footnote">{`${split.chapters.length} capitoli`}</Text>
          <Button key={`cap-tutti-${name}`} plain dimColor label={isAll ? 'Chiudi tutti' : 'Apri tutti'} onPress={() => segna($, Object.fromEntries(open.map((_, i) => [`${name}:${i}`, !isAll])))} />
        </Box>
        <Box key={`cap-tutto-${name}`} flexDirection="column" gap={0.3}>{parts}</Box>
        {tail}
      </Box>
    )
  })
}
