import { expect, mock, test } from 'claude-code/testing'

import { curve } from './ricche/chart'
import { avvisoOf, campiOf, cellsOf, dividi, fileOf, numberOf, percentsOf, colonneOf, programmaOf, riempi, statoOf, tsvOf } from './risposte/forma'

const RISPOSTA = [
  '## Stato', 'Ecco la rete.', '', '> Attenzione: fai prima una copia.', '> Poi procedi.', '',
  '| Nome | Indirizzo | Stato | Spazio |', '|---|---|---|---:|', '| Server A | `192.0.2.10` | OK | 120 GB |', '| NAS | `192.0.2.20` | Errore | 480 GB |', '| Switch \\| 2 | `192.0.2.30` | In attesa | 60 GB |', '',
  '- [ ] Scollega il cavo', '- [x] Salva la **configurazione**', '- [ ] Riaccendi', '',
  '```powershell', 'ping {{IP|192.0.2.1}}', 'Test-NetConnection {{IP}} -Port {{Porta}}', '```', '',
  '```bash', 'echo uno', 'echo due', '```', '', '```scelte', '- Procedi pure', '- Prima mostrami i rischi', '```',
].join('\n')

test('risposte: riconosce i pezzi e lascia stare il resto', async () => {
  expect(dividi(RISPOSTA).map(one => one.kind).join()).toBe('md,avviso,tabella,procedura,codice,codice,scelte')
  // Non finito, dentro un elenco, coi rimandi, o citazione normale: resta testo.
  for (const text of [
    '```powershell\nGet-Service', '```scelte\nUna', '1. Passo\n   ```bash\n   ls\n   ```', '> Nota bene che non serve', '| a | b |\n|---|---|', '| solo | testo |', '- [ ] uno solo', 'Vedi [qui][1]\n\n> Nota: x\n\n[1]: https://example.com',
  ]) expect(dividi(text)).toEqual([{ kind: 'md', text }])
  // Niente si perde: i pezzi rimessi insieme sono la risposta.
  expect(dividi(RISPOSTA).map(one => (one.kind === 'md' ? one.text : one.raw)).join('\n').replace(/\n+/g, '\n')).toBe(RISPOSTA.replace(/\n+/g, '\n'))
  // Ogni punto in cui la risposta puo' essere a meta' si divide senza errori.
  for (let i = 0; i < RISPOSTA.length; i++) dividi(RISPOSTA.slice(0, i))
  expect(avvisoOf(['[!CAUTION]', 'cancella tutto'])).toEqual({ type: 'danger', text: 'cancella tutto' })
  expect(avvisoOf(['**Nota:** leggi'])).toEqual({ type: 'info', text: 'Leggi' })
  expect(cellsOf('| a | `b|c` | d\\|e |')).toEqual(['a', '`b|c`', 'd|e'])
})

test('risposte: numeri, stati, campi e file', async () => {
  expect([numberOf('1.234,5'), numberOf('12 %'), numberOf('€ 45'), numberOf('192.0.2.1'), numberOf('v2')]).toEqual([1234.5, 12, 45, null, null])
  expect([statoOf('✅ OK')?.type, statoOf('Errore')?.type, statoOf('In attesa')?.type, statoOf('Sì'), statoOf('Server')]).toEqual(['ok', 'bad', 'warn', null, null])
  const columns = colonneOf([['Nome', 'Porta', 'Peso'], ['a', '80', '10'], ['b', '443', '20'], ['c', '22', '5']], ['', '', ''])
  expect(columns[1]?.bars).toBeNull()
  expect(columns[2]?.bars).toEqual([50, 100, 25])
  expect(colonneOf([['N', 'Spazio'], ['a', '0,0 GB'], ['b', '412 GB'], ['c', '0,1 GB']], ['', ''])[1]?.bars).toEqual([null, 100, 2])
  expect(percentsOf(columns).reduce((a, b) => a + b, 0)).toBe(100)
  expect(campiOf('a {{IP|1}} {{ip}} {{Porta}}')).toEqual([{ name: 'IP', example: '1' }, { name: 'Porta', example: '' }])
  expect(riempi('x {{IP}} {{Porta}}', { ip: '$&' })).toEqual({ code: 'x $& {{Porta}}', missing: 1 })
  expect(tsvOf([['a', '**b**'], ['`c`', 'd<br>e']])).toBe('a\tb\nc\td e')
  expect(fileOf('à\nb', 'powershell')).toEqual({ extension: 'ps1', text: '\ufeffà\r\nb\r\n' })
  expect(fileOf('a', '')).toEqual({ extension: 'txt', text: 'a\n' })
  expect(['powershell', 'PS1', 'cmd', 'bash', 'python', 'js', 'json', 'yaml', ''].map(programmaOf)).toEqual(['powershell', 'powershell', 'cmd', 'bash', 'python', 'node', undefined, undefined, undefined])
  // La curva passa dai punti e non inventa massimi: fra due valori uguali resta piatta.
  expect(curve([[0, 10], [30, 10], [60, 40]])).toBe('M0 10C10 10 20 10 30 10C40 10 50 30 60 40')
})

test('risposte: si usano nella chat', async ($, on) => {
  mock.clock(on)
  const kept = new Map<string, unknown>()
  on('store.get', (_$, e) => ({ value: kept.get(e.key) }) as never)
  on('store.set', (_$, e) => { kept.set(e.key, e.value); return { value: undefined } as never })
  const filled: string[] = []
  const copied: string[] = []
  const ran: { text: string | undefined; script: string }[] = []
  const written: string[] = []
  on('session.info', () => ({ value: { platform: 'windows', scratchpadDir: 'C:/prova' } }) as never)
  on('fs.write', (_$, e) => { written.push(JSON.stringify(e)); return { value: undefined } as never })
  on('process.run', (_$, e) => {
    ran.push({ text: (e as { init?: { env?: Record<string, string> } }).init?.env?.WORKBAY_TESTO, script: JSON.stringify(e) })
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  on('prompt.fill', (_$, e) => { filled.push(e.text); return { isFilled: true } as never })
  on('ui.copy', (_$, e) => { copied.push(e.text); return { value: { isCopied: true } } as never })
  const mount = async (text: string) => await $.ui.mount({ plugin: 'workbay', component: 'AssistantMessage', surface: 'desktop', props: { text, isFirstOfReply: true } } as never) as unknown as {
    drawn: () => Promise<unknown>; unmount: () => Promise<void>
    press: (t: { key: string }) => Promise<unknown>; input: (t: { key: string; text: string }) => Promise<unknown>
  }
  const ui = await mount(RISPOSTA)
  const seen = async () => JSON.stringify(await ui.drawn())
  const first = await seen()
  for (const word of ['Attenzione', '● Errore', 'Copia tabella', '1 di 3 fatti', 'Manca un valore', 'Procedi pure']) expect(first).toContain(word)
  let page = first
  const keyOf = (name: string) => new RegExp(`"key":"([^"]*:${name})"`).exec(page)?.[1] ?? ''
  await ui.press({ key: keyOf('spunta-0') })
  expect(await seen()).toContain('2 di 3 fatti')
  expect(Object.values(kept.get('spunte') as object)).toEqual(['110'])
  await ui.press({ key: keyOf('scelta-1') })
  expect(filled).toEqual(['Prima mostrami i rischi'])
  await ui.input({ key: keyOf('campo-IP'), text: '192.0.2.77' })
  await ui.input({ key: keyOf('campo-Porta'), text: '443' })
  void ui.press({ key: keyOf('copia') })
  for (let i = 0; i < 20 && copied.length === 0; i++) await ui.drawn()
  expect(copied[0]).toBe('ping 192.0.2.77\nTest-NetConnection 192.0.2.77 -Port 443')
  page = await seen()
  // Piu' righe: il primo clic chiede, solo il secondo esegue. Il testo passa dall'ambiente.
  void ui.press({ key: keyOf('esegui') })
  for (let i = 0; i < 20 && !(await seen()).includes('Conferma: esegui 2 righe'); i++);
  expect(ran).toEqual([])
  void ui.press({ key: keyOf('esegui') })
  for (let i = 0; i < 40 && ran.length === 0; i++) await ui.drawn()
  expect(ran[0]?.text).toBe('ping 192.0.2.77\nTest-NetConnection 192.0.2.77 -Port 443')
  expect(ran[0]?.script).toContain('powershell')
  expect(written).toEqual([])
  // I valori scritti possono essere riservati: mai nell'archivio.
  expect(JSON.stringify([...kept])).not.toContain('192.0.2.77')
  await ui.unmount()
})
