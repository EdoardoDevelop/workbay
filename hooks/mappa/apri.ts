// «Apri la mappa»: scrive la pagina con la memoria in una cartella temporanea, la apre in una
// finestra pulita del browser installato e la cancella quando la finestra si chiude.
import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { ColorMode, Memo } from '../../types'
import { textOf } from '../memoria'
import { BROWSERS } from '../ricche/host'
import { grafoDi, paginaGrande } from './grande'

const mode = atom({ plugin: 'workbay', key: 'drawMode' } as const, 'auto' as ColorMode)

// Il percorso arriva dall'ambiente, mai dentro lo script. Il primo processo di Edge puo' finire
// subito passando la mano a un altro: si guarda se ne resta uno che usa quella cartella.
const CLOSE =
  `$d = $env:WORKBAY_CARTELLA; Start-Sleep 10; ` +
  `while (Get-CimInstance Win32_Process -Filter 'Name = ''msedge.exe'' or Name = ''chrome.exe''' | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($d) }) { Start-Sleep 5 }; ` +
  `for ($i = 0; $i -lt 10 -and (Test-Path -LiteralPath $d); $i++) { Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue; Start-Sleep 1 }`
const OPEN =
  `$ErrorActionPreference = 'Stop'; $d = $env:WORKBAY_CARTELLA; $q = [string][char]34; ` +
  // Le aperture rimaste da un PC spento di colpo.
  `Get-ChildItem -LiteralPath (Split-Path $d) -Directory | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-1) } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue; ` +
  `$u = ([Uri](Join-Path $d 'mappa.html')).AbsoluteUri; ` +
  `Start-Process $env:WORKBAY_BROWSER -ArgumentList ('--app=' + $q + $u + $q), ('--user-data-dir=' + $q + (Join-Path $d 'profilo') + $q), '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions', '--disable-background-mode', '--disable-background-networking', '--window-size=1500,950'; ` +
  `Start-Process powershell.exe -WindowStyle Hidden -ArgumentList '-NoProfile', '-NonInteractive', '-Command', ($q + $env:WORKBAY_CHIUDI + $q)`

/** Risponde con il motivo se non si e' aperta. */
export async function apriGrande($: EngineInterface, memo: Memo): Promise<string> {
  const info = await $.session.info()
  if (info.platform !== 'windows') return 'La mappa si apre solo su Windows.'
  let browser = ''
  for (const path of BROWSERS.windows ?? []) {
    if (await $.fs.stat(path).catch(() => undefined)) { browser = path; break }
  }
  if (!browser) return 'Non trovo né Edge né Chrome.'
  const texts = await Promise.all(memo.pages.map(page => textOf($, [page], page.title).catch(() => '')))
  const template = await $.fs.read(`${$.plugin.root}/pagine/mappa-grande.html`)
  const base = (info.scratchpadDir ?? `${info.configRoot ?? $.plugin.root}/workbay`).replace(/\\/g, '/')
  const folder = `${base}/mappa-grande/${await $.clock.now()}`
  await $.fs.write(`${folder}/mappa.html`, paginaGrande(template, grafoDi(memo, texts), await read($, mode)))
  const { exitCode, stderr } = await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', OPEN], {
    timeoutMs: 20_000,
    env: { WORKBAY_CARTELLA: folder.replace(/\//g, '\\'), WORKBAY_BROWSER: browser.replace(/\//g, '\\'), WORKBAY_CHIUDI: CLOSE },
  })
  if (exitCode === 0) return ''
  $.ui.log(`mappa grande: non aperta (${exitCode}): ${stderr.slice(-300)}`)
  return 'La finestra non si è aperta.'
}
