// Un disegno di sfondo per ogni conversazione. Compare solo coi temi che non ne hanno gia' uno.
import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, ThemeSetArgs } from 'claude-code'

import type { CopertineScelte, Disegno } from '../../types'
import { NEUTRO, TINTE, vivo } from './colori'
import { STILI, copertina } from './disegna'
import type { Stile } from './disegna'
import { SOGGETTI, soggettoOf, turnoOf } from './soggetti'

const KEY = 'copertine'
const COUNT = 'copertine-numero'
const SESSIONS = 'copertine-sessioni'
const KEPT = 300
const START: CopertineScelte = { isOn: false, tinta: 'tema', stile: 'sfumato', forza: 'media' }
const covers = atom({ plugin: 'workbay', key: 'covers' } as const, START, { shape: 'covers-1' })
const cover = atom({ plugin: 'workbay', key: 'cover' } as const, { soggetto: 'montagne', n: 0 } as Disegno, { shape: 'cover-1' })
const coverList = atom({ plugin: 'workbay', key: 'coverList' } as const, false)

const FORZE = [
  { id: 'leggera', title: 'Leggera', opacity: 0.86 },
  { id: 'media', title: 'Media', opacity: 0.74 },
  { id: 'forte', title: 'Forte', opacity: 0.56 },
] as const

/** Quello che serve sapere del tema scelto. */
export type TemaVisto = { name: string; swatch: readonly string[]; hasBackdrop: boolean }

const asRecord = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? value as Record<string, unknown> : {})
const pick = <T extends string>(all: readonly { id: T }[], value: unknown, or: T): T => all.find(one => one.id === value)?.id ?? or

async function nextNumber($: EngineInterface): Promise<number> {
  const held = await $.store.get(COUNT)
  const n = typeof held === 'number' && Number.isInteger(held) ? held + 1 : Math.floor(Math.random() * SOGGETTI.length)
  await $.store.set(COUNT, n)
  return n
}

/** Senza un soggetto scelto tocca al successivo. */
async function keep($: EngineInterface, chosen?: string) {
  const n = await nextNumber($)
  const mine: Disegno = { soggetto: chosen ?? turnoOf(n).id, n }
  const id = await $.session.id()
  const held = Object.entries(asRecord(await $.store.get(SESSIONS))).filter(([key]) => key !== id)
  await $.store.set(SESSIONS, Object.fromEntries([...held, [id, mine]].slice(-KEPT)))
  await update($, cover, () => mine)
}

/** Rilegge le scelte, che un'altra conversazione puo' aver cambiato; dice se sono diverse. */
export async function rileggiCopertine($: EngineInterface): Promise<boolean> {
  const held = asRecord(await $.store.get(KEY))
  const next: CopertineScelte = {
    isOn: held.isOn === true,
    tinta: pick(TINTE, held.tinta, START.tinta),
    stile: pick(STILI, held.stile, START.stile),
    forza: pick(FORZE, held.forza, START.forza),
  }
  const old = await read($, covers)
  if (old.isOn === next.isOn && old.tinta === next.tinta && old.stile === next.stile && old.forza === next.forza) return false
  await update($, covers, () => next)
  return true
}

/** All'avvio la conversazione ritrova il suo disegno, o ne riceve uno diverso dalle ultime. */
export async function startCopertine($: EngineInterface) {
  await rileggiCopertine($)
  const { soggetto, n } = asRecord(asRecord(await $.store.get(SESSIONS))[await $.session.id()])
  if (typeof soggetto === 'string' && soggettoOf(soggetto) && typeof n === 'number') await update($, cover, () => ({ soggetto, n }))
  else await keep($)
}

/** Il nome della scena dice tutto: se cambia una scelta cambia lui, e l'app ridisegna. */
export async function sfondoOf($: EngineInterface, swatch: readonly string[]): Promise<ThemeSetArgs['backdrop'] | undefined> {
  const now = await read($, covers)
  if (!now.isOn) return undefined
  const hex = TINTE.find(one => one.id === now.tinta)?.hex || (swatch.length > 0 ? vivo(swatch) : NEUTRO)
  const opacity = FORZE.find(one => one.id === now.forza)?.opacity ?? 0.74
  const { soggetto, n } = await read($, cover)
  return { scene: `copertina_${soggetto}_${n}_${now.stile}_${hex.slice(1)}`, glass: { blur: 3, opacity } }
}

/** Il disegno di una scena, o niente se la scena non e' nostra. */
export function scenaOf(name: string): { source: string; alt: string } | undefined {
  const [, soggetto, n, stile, hex] = /^copertina_([a-z]+)_(\d+)_([a-z]+)_([0-9a-f]{6})$/i.exec(name) ?? []
  const known = soggettoOf(soggetto ?? '')
  if (!known || !STILI.some(one => one.id === stile)) return undefined
  return { source: copertina({ soggetto: known.id, n: Number(n), stile: stile as Stile, hex: `#${hex}` }), alt: `Disegno di sfondo: ${known.title}` }
}

/** La parte del pannello Temi. `redraw` rimette il tema con le scelte nuove. */
export async function drawCopertine($: EngineInterface, elements: Elements['desktop'], theme: TemaVisto, redraw: () => Promise<void>) {
  const { Box, Text, Button } = elements
  const now = await read($, covers)
  const mine = await read($, cover)
  const hasList = await read($, coverList)
  const set = async (change: Partial<CopertineScelte>) => {
    await update($, covers, (old): CopertineScelte => ({ ...old, ...change }))
    await $.store.set(KEY, { ...now, ...change })
    await redraw()
  }
  const another = async (chosen?: string) => {
    await keep($, chosen)
    await redraw()
  }
  const label = 'Un disegno diverso per ogni conversazione'
  if (theme.hasBackdrop) {
    return (
      <Box flexDirection="column" gap={0.5}>
        <Text weight="medium">Disegni di sfondo</Text>
        <Text dimColor>☐ {label}</Text>
        <Text dimColor size="footnote">Non disponibile: «{theme.name}» ha già un suo sfondo. Scegli un tema di soli colori, o togli il tema.</Text>
      </Box>
    )
  }
  const choice = (key: string, title: string, isPicked: boolean, change: Partial<CopertineScelte>) => (
    <Button key={key} label={title} variant={isPicked ? 'primary' : 'secondary'} onPress={() => set(change)} />
  )

  return (
    <Box flexDirection="column" gap={1}>
      <Text weight="medium">Disegni di sfondo</Text>
      <Box><Button key="covers-on" label={`${now.isOn ? '☑' : '☐'} ${label}`} onPress={() => set({ isOn: !now.isOn })} /></Box>
      {!now.isOn && <Text dimColor size="footnote">Il tema resta com’è: si aggiunge solo un disegno dietro la conversazione.</Text>}
      {now.isOn && (
        <Box flexDirection="column" gap={1}>
          <Box justifyContent="space-between" alignItems="center" gap={1}>
            <Text>In questa conversazione: <Text weight="semibold">{soggettoOf(mine.soggetto)?.title}</Text></Text>
            <Box gap={1}>
              <Button key="cover-next" label="Cambia disegno" onPress={() => another()} />
              <Button key="cover-list" label={hasList ? 'Chiudi l’elenco' : 'Scegli…'} onPress={() => update($, coverList, (old): boolean => !old)} />
            </Box>
          </Box>
          {hasList && (
            <Box flexDirection="column" gap={0.5}>
              <Box gap={1} flexWrap="wrap">
                {SOGGETTI.map(one => <Button key={`cover-${one.id}`} label={one.title} variant={mine.soggetto === one.id ? 'primary' : 'secondary'} onPress={() => another(one.id)} />)}
              </Box>
              <Text dimColor size="footnote">Premi di nuovo lo stesso nome per averlo composto in un altro modo.</Text>
            </Box>
          )}
          <Text dimColor size="footnote">Stile</Text>
          <Box gap={1} flexWrap="wrap">{STILI.map(one => choice(`stile-${one.id}`, one.title, now.stile === one.id, { stile: one.id }))}</Box>
          <Text dimColor size="footnote">Colore</Text>
          <Box gap={1} flexWrap="wrap">
            {TINTE.map(one => (
              <Box key={`t-${one.id}`} gap={0.5} alignItems="center">
                <Box width={1.5} height={1.5} backgroundColor={one.hex || (theme.swatch.length > 0 ? vivo(theme.swatch) : NEUTRO)} />
                {choice(`tinta-${one.id}`, one.title, now.tinta === one.id, { tinta: one.id })}
              </Box>
            ))}
          </Box>
          <Text dimColor size="footnote">Quanto si vede</Text>
          <Box gap={1} flexWrap="wrap">{FORZE.map(one => choice(`forza-${one.id}`, one.title, now.forza === one.id, { forza: one.id }))}</Box>
          <Text dimColor size="footnote">Stile, colore e intensità valgono per tutte le conversazioni; il disegno solo per questa.</Text>
        </Box>
      )}
    </Box>
  )
}
