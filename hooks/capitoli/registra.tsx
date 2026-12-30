// Le risposte lunghe a capitoli, da aprire e chiudere. Il contenuto di ognuno lo disegna chi viene dopo,
// cosi' tabelle, avvisi, codice e grafici restano come sono. Il messaggio salvato non cambia.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Capitoli } from '../../types'

import { freccia } from '../freccia'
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
      parts.push(
        <Box key={`cap-${name}-${i}`} flexDirection="column" gap={0.75}>
          <Box height={0.05} width="100%" backgroundColor="promptBorder" />
          <Button key={`cap-apri-${name}-${i}`} plain label={`${isOpen ? 'Chiudi' : 'Apri'}: ${one.title}`} onPress={() => segna($, { [`${name}:${i}`]: !isOpen })}>
            <Box key={`cap-riga-${name}-${i}`} gap={1} alignItems="center" hover={{ backgroundColor: 'userMessageBackgroundHover' }}>
              <Svg source={freccia(isOpen, '#5b8def')} alt="" width={16} height={16} />
              <Text weight="semibold">{one.title}</Text>
              {!isOpen && <Box flexGrow={1} flexShrink={1}><Text dimColor size="footnote" wrap="truncate-end">{one.hint}</Text></Box>}
            </Box>
          </Button>
          {inside}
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
        {parts}
        <Box key={`cap-fine-${name}`} height={0.05} width="100%" backgroundColor="promptBorder" />
        {tail}
      </Box>
    )
  })
}
