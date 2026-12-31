import { expect, test } from 'claude-code/testing'

import { STILI, copertina } from './copertine/disegna'
import { SOGGETTI } from './copertine/soggetti'
import { LOOKS } from './temi/colori'

const PANE = { plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: true } } as never

test('ogni disegno sta nei limiti dell’app, è sempre uguale e cambia col numero', () => {
  expect(new Set(SOGGETTI.map(one => one.id)).size).toBe(24)
  for (let i = 0; i < SOGGETTI.length * 3; i++) {
    for (const { id } of STILI) {
      const one = copertina({ soggetto: SOGGETTI[i % 24]!.id, n: i, stile: id, hex: '#4a78c2' })
      expect(one.length).toBeLessThan(105000)
      expect(/NaN|undefined|url\((?!#)|href|<image/.test(one)).toBe(false)
    }
  }
  expect(copertina({ soggetto: 'mare', n: 0, stile: 'carta', hex: '#4a78c2' })).not.toBe(copertina({ soggetto: 'mare', n: 12, stile: 'carta', hex: '#4a78c2' }))
})

test('nel pannello Temi: si accende, si aggiunge ai temi di soli colori, si blocca con gli altri', async ($, on) => {
  const kept = new Map<string, unknown>()
  type Set = { colors?: unknown; backdrop?: { scene?: string; glass?: { opacity?: number } } }
  const sent: (Set | 'clear')[] = []
  on('store.get', (_$, e) => ({ value: kept.get((e as { key: string }).key) }) as never)
  on('store.set', (_$, e) => { const { key, value } = e as { key: string; value: unknown }; kept.set(key, value); return { value: undefined } as never })
  on('store.delete', (_$, e) => { kept.delete((e as { key: string }).key); return { value: undefined } as never })
  on('session.id', () => ({ value: 'prova-1' }) as never)
  on('theme.set', (_$, e) => { sent.push(e as never); return { value: { isDrawn: true } } as never })
  on('theme.clear', () => { sent.push('clear'); return { value: { isDrawn: true } } as never })
  on('process.open', () => ({ value: { token: 'x' } }) as never)
  on('process.read', async () => { await new Promise<void>(() => {}); return undefined as never })
  const ui = await $.ui.mount(PANE)
  const last = () => sent.at(-1) as Set
  const text = async () => JSON.stringify(await ui.drawn())
  await ui.press({ key: 'themes' })
  expect(await ui.find({ key: 'stile-carta' })).toBeUndefined()
  // Senza un tema: solo il disegno, i colori restano quelli dell'app.
  await ui.press({ key: 'tema-tab-disegno' })
  await ui.press({ key: 'covers-on' })
  expect(last().backdrop?.scene).toContain('_sfumato_8a857c')
  expect(last().colors).toBeUndefined()
  await ui.press({ key: 'stile-carta' })
  await ui.press({ key: 'forza-forte' })
  await ui.press({ key: 'cover-list' })
  await ui.press({ key: 'cover-treno' })
  const train = last().backdrop?.scene ?? ''
  expect(train).toContain('copertina_treno_')
  expect(train).toContain('_carta_')
  expect(last().backdrop?.glass?.opacity).toBe(0.56)
  await ui.press({ key: 'cover-next' })
  expect(last().backdrop?.scene).not.toBe(train)
  const back = await $.ui.mount({ plugin: 'workbay', component: 'Backdrop', surface: 'desktop', props: { plugin: 'workbay', scene: train } } as never) as unknown as { drawn: () => Promise<unknown>; unmount: () => Promise<void> }
  expect(JSON.stringify(await back.drawn())).toContain('Disegno di sfondo: Treno')
  await back.unmount()

  // Un tema di soli colori resta intero, col disegno in piu'.
  await ui.press({ key: 'tema-tab-colori' })
  await ui.press({ key: 'theme-houston' })
  expect(last().colors).toEqual(LOOKS.find(one => one.id === 'houston')?.set.colors)
  expect(last().backdrop?.scene).toContain('copertina_')
  // Animati, Aurore e Finestre con la pioggia: tengono il loro sfondo e la casella non si preme.
  for (const id of ['koi-pond-night', 'pioggia-notte']) {
    await ui.press({ key: `theme-${id}` })
    expect(JSON.stringify(last().backdrop)).not.toContain('copertina')
    await ui.press({ key: 'tema-tab-disegno' })
    expect(await ui.find({ key: 'covers-on' })).toBeUndefined()
    expect(await text()).toContain('Non disponibile')
    await ui.press({ key: 'tema-tab-colori' })
  }
  // Le Finestre con la pioggia si muovono: stanno sotto «Sfondi animati», una volta sola.
  for (const [window, id] of [['light', 'pioggia-giorno'], ['dark', 'pioggia-notte']]) {
    await ui.press({ key: `window-${window}` })
    const shown = await text()
    expect(shown.indexOf(`"theme-${id}"`)).toBeGreaterThan(shown.indexOf('Sfondi animati'))
    expect(shown.split(`"theme-${id}"`).length).toBe(2)
  }
  // Tolto il tema il disegno torna; tolto il disegno torna l'app com'era.
  await ui.press({ key: 'none' })
  expect(last().backdrop?.scene).toContain('copertina_')
  await ui.press({ key: 'tema-tab-disegno' })
  await ui.press({ key: 'covers-on' })
  expect(sent.at(-1)).toBe('clear')
  expect(kept.get('copertine')).toEqual({ isOn: false, stile: 'carta', tinta: 'tema', forza: 'forte' })
  await ui.unmount()
})
