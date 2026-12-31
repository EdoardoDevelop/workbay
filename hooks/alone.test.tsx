import { expect, test } from 'claude-code/testing'

const PANE = { plugin: 'workbay', component: 'Pane', requestId: 'workbay', surface: 'desktop', props: { title: 'Workbay', isFocused: true } } as never

test('la luce sul campo: si sceglie in Temi, sta sopra ogni sfondo fermo, si blocca dove l’app ha già un’animazione', async ($, on) => {
  const kept = new Map<string, unknown>()
  type Set = { colors?: unknown; backdrop?: { scene?: string } }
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
  const drawn = async () => {
    const back = await $.ui.mount({ plugin: 'workbay', component: 'Backdrop', surface: 'desktop', props: { plugin: 'workbay', scene: last().backdrop?.scene } } as never) as unknown as { drawn: () => Promise<unknown>; unmount: () => Promise<void> }
    const text = JSON.stringify(await back.drawn())
    await back.unmount()
    return text
  }
  await ui.press({ key: 'themes' })
  await ui.press({ key: 'tema-tab-luce' })
  await ui.press({ key: 'glow-on' })
  // Senza tema ne' disegno: una pagina vuota, con le scelte di partenza.
  expect(last().backdrop?.scene).toBe('vuoto_app_luce')
  expect(await drawn()).toContain('"ampiezza":-1')
  expect(await drawn()).toContain('"multi":1')
  expect(await drawn()).toContain('"moto":2')
  expect(kept.get('alone')).toEqual({ isOn: true, misura: 'filo', colore: 'multicolore', moto: 'giro', forza: 'leggera' })
  // Con un tema di soli colori, da solo e col disegno.
  await ui.press({ key: 'tema-tab-colori' })
  await ui.press({ key: 'theme-ardesia-notte' })
  await ui.press({ key: 'tema-tab-luce' })
  expect(last().backdrop?.scene).toMatch(/^vuoto_[0-9a-f]{6}_luce$/)
  await ui.press({ key: 'tema-tab-disegno' })
  await ui.press({ key: 'covers-on' })
  expect(last().backdrop?.scene).toMatch(/^copertina_.*_luce$/)
  await ui.press({ key: 'tema-tab-luce' })
  await ui.press({ key: 'glow-colore-tema' })
  await ui.press({ key: 'glow-misura-grande' })
  expect(await drawn()).toContain('Disegno di sfondo')
  expect(await drawn()).toContain('"ampiezza":1')
  expect(await drawn()).toContain('"multi":0')
  // Sopra una scena disegnata.
  await ui.press({ key: 'tema-tab-colori' })
  await ui.press({ key: 'theme-pioggia-notte' })
  expect(last().backdrop?.scene).toBe('pioggia_luce')
  expect(await drawn()).toContain('Shader')
  // Dove c'e' gia' un'animazione dell'app, o una sfumatura, non si puo'.
  for (const id of ['koi-pond-night']) {
    await ui.press({ key: `theme-${id}` })
    expect(JSON.stringify(last().backdrop)).not.toContain('_luce')
    await ui.press({ key: 'tema-tab-luce' })
    expect(await ui.find({ key: 'glow-on' })).toBeUndefined()
    await ui.press({ key: 'tema-tab-colori' })
  }
  await ui.press({ key: 'none' })
  await ui.press({ key: 'tema-tab-luce' })
  await ui.press({ key: 'glow-on' })
  expect(last().backdrop?.scene).not.toContain('_luce')
  await ui.press({ key: 'tema-tab-disegno' })
  await ui.press({ key: 'covers-on' })
  expect(sent.at(-1)).toBe('clear')
  await ui.unmount()
})
