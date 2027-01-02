// Che cosa fa un comando, letto dal testo. E' un aiuto, non una barriera: cio' che non riconosce passa senza segno.
import type { Giudizio } from '../../types'

export type Shell = 'bash' | 'powershell'
type Parola = { text: string; isQuoted: boolean }
/** `level`: quante parentesi tonde ha intorno; un `cd` li' dentro non vale fuori. */
type Frase = { words: Parola[]; isPiped: boolean; level: number }
/** Dove ci si trova, se il comando lo dice, e i nomi di blocchi gia' letti nello stesso testo. */
type Posto = { at: string; blocks: ReadonlySet<string> }

const rosso = (why: string): Giudizio => ({ level: 'rosso', why })
const giallo = (why: string): Giudizio => ({ level: 'giallo', why })

/** Il corpo dei testi incorporati (heredoc, here-string) non e' un comando: esce dal testo e si guarda a parte. */
function separa(source: string, shell: Shell) {
  const bodies: { head: string; body: string }[] = []
  const pattern = shell === 'bash'
    ? /^(.*?)<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\2([^\n]*)\n([\s\S]*?)\n?^[ \t]*\3[ \t]*$/gm
    : /^(.*?)@(['"])[ \t]*(\n)([\s\S]*?)\n\2@/gm
  const text = source.replace(pattern, (_all, head: string, _quote, _tag, rest: string, body?: string) => {
    bodies.push({ head, body: shell === 'bash' ? String(body) : rest })
    return shell === 'bash' ? `${head} ${rest}` : `${head} ''`
  })
  return { text, bodies }
}

/** Divide in frasi e parole, rispettando virgolette, commenti e sostituzioni `$( )`. */
export function frasi(source: string, shell: Shell): Frase[] {
  const out: Frase[] = []
  let words: Parola[] = []
  let text = ''
  let isQuoted = false
  let isOpen = false
  let isPiped = false
  let level = 0
  const inner: string[] = []
  const word = () => { if (isOpen) words.push({ text, isQuoted }); text = ''; isQuoted = false; isOpen = false }
  const close = (nextPiped = false) => { word(); if (words.length > 0) out.push({ words, isPiped, level }); words = []; isPiped = nextPiped }
  const escape = shell === 'bash' ? '\\' : '`'
  /** Da `$(` alla sua chiusa. */
  const sub = (at: number) => {
    let depth = 0
    for (let j = at + 1; j < source.length; j++) {
      if (source[j] === '(') depth++
      else if (source[j] === ')' && --depth === 0) return j
    }
    return source.length
  }
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!
    if (c === escape && i + 1 < source.length) {
      i++
      if (source[i] === '\r') i++
      if (source[i] !== '\n') { text += source[i]; isOpen = true }
    } else if (c === "'") {
      const end = source.indexOf("'", i + 1)
      text += source.slice(i + 1, end < 0 ? undefined : end); isQuoted = true; isOpen = true
      i = end < 0 ? source.length : end
    } else if (c === '"') {
      isQuoted = true; isOpen = true
      for (i++; i < source.length && source[i] !== '"'; i++) {
        if (source[i] === escape && i + 1 < source.length) text += source[++i]
        else if (source[i] === '$' && source[i + 1] === '(') { const end = sub(i); inner.push(source.slice(i + 2, end)); text += source.slice(i, end + 1); i = end }
        else text += source[i]
      }
    } else if (c === '$' && source[i + 1] === '(') {
      const end = sub(i); inner.push(source.slice(i + 2, end)); text += source.slice(i, end + 1); isOpen = true; i = end
    } else if (c === '#' && !isOpen) {
      while (i + 1 < source.length && source[i + 1] !== '\n') i++
    } else if (c === '$' && source[i + 1] === '{') {
      const end = source.indexOf('}', i); text += source.slice(i, end < 0 ? undefined : end + 1); isOpen = true; i = end < 0 ? source.length : end
    } else if (c === '|') {
      const isOr = source[i + 1] === '|'; if (isOr) i++
      close(!isOr)
    } else if (c === '&' && (source[i - 1] === '>' || source[i + 1] === '>')) { text += c; isOpen = true }
    else if (c === '&' && shell === 'powershell' && source[i + 1] !== '&') { word(); if (words.length === 0) words.push({ text: '&', isQuoted: false }) }
    else if (';&\n{}()'.includes(c)) { close(); if (c === '(') level++; else if (c === ')') level = Math.max(0, level - 1) }
    else if (/\s/.test(c)) word()
    else { text += c; isOpen = true }
  }
  close()
  return [...out, ...inner.flatMap(one => frasi(one, shell).map(frase => ({ ...frase, level: frase.level + 1000 })))]
}

const SCRATCH = /(^|[\\/])(node_modules|dist|build|out|\.next|\.venv|__pycache__|\.cache|coverage)[\\/]?$/i
const TEMP = /^(\/tmp|\/var\/tmp|\$\{?tmpdir\}?|\$env:te?mp|%te?mp%|([a-z]:)?[\\/].*[\\/]appdata[\\/]local[\\/]temp)[\\/]+[^\\/*?]/i
const WHOLE = /^(\/\*?|~[\\/]?\*?|\$\{?home\}?[\\/]?\*?|\$env:(userprofile|systemroot|systemdrive)[\\/]?\*?|%(userprofile|systemroot|systemdrive)%[\\/]?\*?|[a-z]:[\\/]?\*?|\/(etc|usr|var|home|boot|bin|lib|root|opt)[\\/]?\*?|[a-z]:[\\/](windows|users|program files( \(x86\))?|programdata)[\\/]?\*?)$/i
const isScratch = (path: string) => !path.includes('..') && (SCRATCH.test(path) || TEMP.test(path))
const isFull = (path: string) => /^([\\/~$%]|[a-z]:)/i.test(path)
const unisci = (at: string, path: string) => (isFull(path) || at === '' ? path : `${at.replace(/[\\/]+$/, '')}/${path.replace(/^\.[\\/]/, '')}`)
const breve = (text: string) => (text.length > 60 ? `…${text.slice(-58)}` : text)

/** I cmdlet `Remove-` che non toccano niente di durevole. */
const MILD = /^remove-(variable|pssession|module|psdrive|job|event|typedata|psbreakpoint|psreadlinekeyhandler|alias|cimsession|smbmapping|formatdata)$/
const PREFIX = new Set(['sudo', 'env', 'nohup', 'time', 'command', 'exec', 'do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', 'try', 'catch', 'finally', 'return', 'start', 'builtin', 'doas'])

function cancella(targets: string[], isDeep: boolean, isPiped: boolean): Giudizio | undefined {
  if (targets.length === 0) return isPiped ? rosso('Cancella tutto ciò che il comando prima ha trovato') : undefined
  const left = targets.filter(one => !isScratch(one))
  if (left.length === 0) return undefined
  const whole = left.find(one => WHOLE.test(one))
  if (whole !== undefined) return rosso(`Cancella una cartella di sistema o personale: ${whole}`)
  const what = `${breve(left[0]!)}${left.length > 1 ? ` e altri ${left.length - 1}` : ''}`
  if (isDeep) return rosso(`Cancella con tutto il contenuto: ${what}`)
  if (left.some(one => /(^|[\\/])\*(\.\*)?$/.test(one))) return rosso(`Cancella tutti i file di una cartella: ${what}`)
  return giallo(`Cancella: ${what}`)
}

const ETH = 'Può farti perdere il collegamento con il PC'
const OPACO = 'Non si può leggere che cosa esegue davvero'

/** Una frase sola: il primo nome e i suoi argomenti. */
function giudicaFrase(frase: Frase, shell: Shell, depth: number, place: Posto): Giudizio | undefined {
  let words = frase.words
  // `NOME=valore comando`, `sudo`, `$x = comando`.
  for (;;) {
    const first = words[0]
    if (!first) return undefined
    const low = first.text.toLowerCase()
    if (!first.isQuoted && /^\w+=/.test(first.text) && shell === 'bash') words = words.slice(1)
    else if (!first.isQuoted && /^\$[\w:]+$/.test(first.text) && words[1]?.text === '=') words = words.slice(2)
    else if (!first.isQuoted && PREFIX.has(low)) { words = words.slice(1); while (['sudo', 'env', 'doas'].includes(low) && /^(-|\w+=)/.test(words[0]?.text ?? '')) words = words.slice(1) }
    else if (low === 'timeout' && shell === 'bash') words = words.slice(2)
    else break
  }
  const isCall = words[0]?.text === '&'
  if (isCall) { words = words.slice(1); const called = words[0]?.text ?? ''; if (/^\$/.test(called)) return place.blocks.has(called.slice(1).toLowerCase()) ? undefined : giallo(OPACO) }
  const head = words[0]
  if (!head) return undefined
  const raw = head.text
  // In PowerShell una stringa tra virgolette in testa e' un valore, non un comando.
  if (head.isQuoted && shell === 'powershell' && !isCall) return undefined
  const name = raw.toLowerCase().replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|com)$/, '').replace(/\^/g, '')
  const args = words.slice(1).map(one => one.text)
  const low = args.map(one => one.toLowerCase())
  const line = low.join(' ')
  const has = (...flags: string[]) => low.some(one => flags.includes(one))
  const sub = low.filter(one => !one.startsWith('-'))[0] ?? ''
  const isDry = low.some(one => /^-(whatif|wi)(:\$true)?$/.test(one)) || has('--dry-run')
  if (isDry) return undefined
  const deeper = (text: string, to: Shell) => (depth > 3 ? giallo(OPACO) : giudica(text, to, depth + 1))

  // ---- comandi che ne contengono un altro
  if (/^(bash|sh|zsh|dash)$/.test(name)) {
    const at = low.findIndex(one => /^-[a-z]*c$/.test(one))
    if (at >= 0) return deeper(args[at + 1] ?? '', 'bash')
    return frase.isPiped && args.length === 0 ? rosso(OPACO) : undefined
  }
  if (/^(powershell|pwsh)$/.test(name)) {
    if (low.some(one => /^-(e|ec|en|enc[a-z]*)$/.test(one))) return rosso(OPACO)
    const at = low.findIndex(one => /^-c[a-z]*$/.test(one))
    if (at >= 0) return deeper(args.slice(at + 1).join(' '), 'powershell')
    return args.length > 0 && !low[0]!.startsWith('-') ? deeper(args.join(' '), 'powershell') : undefined
  }
  if (name === 'cmd') { const at = low.findIndex(one => /^\/+[ck]$/.test(one)); return at < 0 ? undefined : deeper(args.slice(at + 1).join(' ').replace(/\^/g, ''), 'powershell') }
  if (name === 'wsl') return deeper(args.filter(one => one !== '--' && one !== '-e').join(' '), 'bash')
  if (name === 'ssh' || name === 'plink') {
    const at = args.findIndex((one, i) => !one.startsWith('-') && !/^-[bcDEeFIiJLlmOopQRSWw]$|^-pw$/i.test(args[i - 1] ?? ''))
    return at >= 0 && args.length > at + 1 ? deeper(args.slice(at + 1).join(' '), 'bash') : undefined
  }
  if (name === 'xargs') { const at = args.findIndex(one => /^[a-z]/i.test(one) && !/^\{\}$/.test(one)); return at < 0 ? undefined : giudicaFrase({ words: words.slice(at + 1), isPiped: true, level: frase.level }, shell, depth, place) }
  if (name === 'invoke-expression' || name === 'iex') return rosso(OPACO)
  if (name === 'eval') return deeper(args.join(' '), 'bash')
  if (/^(python3?|py|node|perl|ruby)$/.test(name)) { const at = low.findIndex(one => one === '-c' || one === '-e'); return at < 0 ? undefined : programma(args[at + 1] ?? '') }

  // ---- file e dischi
  const flags = low.filter(one => /^-[a-z]+$/.test(one)).join('')
  if (/^(rm|remove-item|ri|del|erase|rd|rmdir)$/.test(name)) {
    if (name === 'rmdir' && shell === 'bash') return undefined
    const isPs = shell === 'powershell'
    const isDeep = isPs ? low.some(one => /^-r(e(c(u(r(se?)?)?)?)?)?(:\$true)?$/.test(one) || one === '/s' || /^-rf$|^-fr$/.test(one)) : /r/i.test(flags) || has('--recursive')
    const targets: string[] = []
    for (let i = 0; i < args.length; i++) {
      const one = args[i]!
      if (isPs && /^-(path|literalpath|lp)$/i.test(one)) continue
      if (isPs && /^-(erroraction|ea|include|exclude|filter|stream|errorvariable|ev)$/i.test(one)) { i++; continue }
      if (one.startsWith('-') || (isPs && /^\/[a-z]$/i.test(one)) || /^\d?>|^>/.test(one) || args[i - 1] === '>' || args[i - 1] === '2>') continue
      targets.push(...one.split(isPs ? ',' : /$^/).filter(Boolean))
    }
    return cancella(targets.map(one => unisci(place.at, one)), isDeep, frase.isPiped)
  }
  if (name === 'find' && (has('-delete') || /-exec(dir)? (sudo )?(rm|shred)\b/.test(line))) {
    const from = args.slice(0, Math.max(0, args.findIndex(one => /^[-(!]/.test(one)))).map(one => unisci(place.at, one))
    return from.length > 0 && from.every(isScratch) ? undefined : rosso('Cancella tutti i file trovati dalla ricerca')
  }
  if (name === 'rsync' && /--del/.test(line)) return rosso('Cancella dalla destinazione ciò che manca nell’origine')
  if (name === 'robocopy') return has('/l') ? undefined : has('/mir', '/purge') ? rosso('Cancella dalla destinazione ciò che manca nell’origine') : has('/move', '/mov') ? giallo('Sposta i file: nell’origine non restano') : undefined
  if (/^(format-volume|clear-disk|initialize-disk|remove-partition|diskpart|wipefs|fdisk|sfdisk|parted|sgdisk)$/.test(name) || name.startsWith('mkfs')) return /(^| )(-l|--list|print)( |$)/.test(line) ? undefined : rosso('Cancella o cambia un disco intero')
  if (name === 'format' && /(^| )[a-z]:/.test(line)) return rosso('Formatta un disco')
  if (name === 'dd' && /(^| )of=(?!\/dev\/null)/.test(line)) return rosso('Scrive direttamente su un disco o un file')
  if (name === 'cipher' && /\/w/.test(line)) return rosso('Rende irrecuperabili i file cancellati')
  if (/^(clear-content|clc|shred|clear-recyclebin)$/.test(name) || (name === 'truncate' && /-s ?0|--size[= ]0/.test(line))) return rosso('Svuota dei file')
  if ((name === 'vssadmin' || name === 'wbadmin') && sub === 'delete') return rosso('Cancella copie di sicurezza')
  if (name === 'resize-partition') return rosso('Cambia la dimensione di una partizione')
  if (/^\[(system\.)?io\.(file|directory)\]::delete/.test(raw.toLowerCase())) return rosso('Cancella file o cartelle')

  // ---- accensione e collegamento
  if (/^(stop-computer|poweroff|halt)$/.test(name)) return rosso('Spegne il PC')
  if (/^(restart-computer|reboot)$/.test(name)) return rosso('Riavvia il PC')
  if (name === 'shutdown') return has('/a', '-a', '-c') ? undefined : rosso(has('/r', '-r', '/g') ? 'Riavvia il PC' : has('/l') ? 'Chiude la sessione dell’utente' : args.length === 0 ? 'Spegne il PC, o una porta se è un apparato di rete' : 'Spegne il PC')
  if (name === 'init' && /^[06]$/.test(sub)) return rosso('Spegne o riavvia il PC')
  if (/^(disable-netadapter|restart-netadapter|remove-netipaddress|new-netipaddress|set-netipaddress|set-netipinterface|remove-netroute|set-netfirewallprofile|disable-psremoting|ifdown|set-netadapter|rename-netadapter|set-netadaptervlan|remove-vmswitch|set-vmswitch)$/.test(name)) return rosso(ETH)
  if (name === 'netsh') {
    if (/ (show|dump|export)( |$)/.test(` ${line} `) || line.startsWith('show')) return undefined
    if (/^(int|interface)\b.*\b(set|add|delete|reset)\b|^winsock reset|^advfirewall (reset|set \w+profiles?)|^wlan (disconnect|delete)/.test(line)) return rosso(ETH)
    return giallo('Cambia un’impostazione di rete')
  }
  if (/^ip6?tables$/.test(name) && (/(^| )(-f|--flush|-x)( |$)/.test(line) || args.includes('-P'))) return rosso('Svuota o chiude il firewall: puoi perdere il collegamento')
  if (/^ip6?tables$/.test(name) && /(^| )-(a|i|d|r)( |$)/.test(line)) return giallo('Cambia una regola del firewall')
  if (name === 'nft' && /flush|delete/.test(line)) return rosso('Svuota il firewall: puoi perdere il collegamento')
  if (name === 'ufw' && sub !== 'status' && sub !== '') return /enable|disable|reset|default/.test(sub) ? rosso('Cambia lo stato del firewall: puoi perdere il collegamento') : giallo('Cambia una regola del firewall')
  if (name === 'ip' && /\b(link set\b.*\bdown|addr(ess)? (del|flush)|route (del|flush))\b/.test(line)) return rosso(ETH)
  if (name === 'ifconfig' && has('down')) return rosso(ETH)
  if (name === 'nmcli' && /\b(down|off|delete|disconnect)\b/.test(line)) return rosso(ETH)
  if (name === 'ipconfig' && /\/release/.test(line)) return rosso(ETH)
  if (name === 'netplan' && sub === 'apply') return rosso(ETH)
  if (/^(new|set|enable|disable)-netfirewallrule$/.test(name)) return giallo('Cambia una regola del firewall')
  if (/^set-dnsclientserveraddress$/.test(name)) return giallo('Cambia i server DNS')

  // ---- servizi e processi
  const LINK = /\b(winrm|sshd?|termservice|networking|networkmanager|systemd-networkd|lanmanserver|dhcp|dnscache)\b/
  if (/^(stop-service|spsv|restart-service|set-service|suspend-service)$/.test(name)) return LINK.test(line) ? rosso(ETH) : giallo('Ferma, riavvia o cambia un servizio')
  if (name === 'systemctl') {
    if (/^(reboot|poweroff|halt|kexec|suspend)$/.test(sub)) return rosso('Spegne o riavvia il PC')
    if (/^(stop|restart|disable|mask|kill)$/.test(sub)) return LINK.test(line) ? rosso(ETH) : giallo('Ferma, riavvia o disattiva un servizio')
    return undefined
  }
  if (name === 'service' && /\b(stop|restart)\b/.test(line)) return LINK.test(line) ? rosso(ETH) : giallo('Ferma o riavvia un servizio')
  if (name === 'sc') return sub === 'delete' ? rosso('Elimina un servizio') : /^(stop|config)$/.test(sub) ? (LINK.test(line) ? rosso(ETH) : giallo('Ferma o cambia un servizio')) : undefined
  if (name === 'net') {
    if (sub === 'stop') return LINK.test(line) ? rosso(ETH) : giallo('Ferma un servizio')
    if (/^(user|localgroup|group|share|use)$/.test(sub) && /\/del/.test(line)) return sub === 'use' ? giallo('Scollega un’unità di rete') : rosso('Elimina un utente, un gruppo o una condivisione')
    if (sub === 'user' && /\/(add|active)/.test(line)) return giallo('Cambia un utente')
    return undefined
  }
  if (/^(stop-process|spps|taskkill|kill|pkill|killall|tskill)$/.test(name)) return name === 'kill' && has('-0', '-l') ? undefined : giallo('Chiude dei programmi')

  // ---- utenti, registro, protezioni
  if (/^(userdel|groupdel|dsrm)$/.test(name)) return rosso('Elimina un utente o un oggetto della directory')
  if (/^(disable-adaccount|disable-localuser|set-adaccountpassword|set-localuser|set-aduser|passwd|usermod|chpasswd|move-adobject|add-adgroupmember|add-localgroupmember)$/.test(name)) return giallo('Cambia un utente o i suoi permessi')
  if (name === 'reg') return sub === 'delete' ? rosso('Cancella voci del registro di sistema') : /^(add|import|restore|copy)$/.test(sub) ? giallo('Cambia il registro di sistema') : undefined
  if (/^(set-itemproperty|sp|new-itemproperty|rename-itemproperty)$/.test(name)) return giallo('Cambia una proprietà, di solito del registro di sistema')
  if (name === 'wevtutil' && /^(cl|clear-log)$/.test(sub) || name === 'clear-eventlog') return rosso('Svuota il registro degli eventi')
  if ((name === 'set-mppreference' && /-disable/.test(line)) || name === 'disable-bitlocker' || (name === 'manage-bde' && /-off|-disable/.test(line)) || (name === 'set-netfirewallsetting')) return rosso('Spegne una protezione del PC')
  if (name === 'bcdedit' && /\/(set|delete|deletevalue|import)/.test(line)) return rosso('Cambia l’avvio di Windows')
  if (/^(icacls|takeown|set-acl|cacls)$/.test(name) && (name !== 'icacls' || /\/(grant|deny|remove|reset|setowner|inheritance|restore)/.test(line))) return giallo('Cambia i permessi dei file')
  if (/^(chmod|chown|chgrp)$/.test(name) && (/r/i.test(args.filter(one => /^-[a-z]+$/i.test(one)).join('')) || has('--recursive'))) return giallo('Cambia i permessi di una cartella intera')
  if (name === 'set-executionpolicy') return giallo('Cambia quali script possono partire')
  if (/^(unregister|disable)-scheduledtask$/.test(name) || (name === 'schtasks' && has('/delete', '/change'))) return giallo('Toglie o cambia un’attività pianificata')
  if (name === 'crontab' && has('-r')) return rosso('Cancella tutte le attività pianificate')

  // ---- git, contenitori, cloud, basi di dati
  if (name === 'git') return git(low, args)
  if (/^(docker|podman|docker-compose)$/.test(name)) {
    if (/\b(prune|volume rm|down\b.*(-v|--volumes))\b/.test(line) || (/^(rm|rmi)\b|\b(container|image) rm\b/.test(line) && has('-f', '--force'))) return rosso('Elimina contenitori, immagini o i loro dati')
    return /^(compose )?(stop|restart|down|kill|rm)\b/.test(line) ? giallo('Ferma o toglie dei contenitori') : undefined
  }
  if (name === 'kubectl' && /^(delete|drain)/.test(sub)) return rosso('Elimina risorse del cluster')
  if (/^(terraform|tofu)$/.test(name)) return sub === 'destroy' ? rosso('Elimina l’infrastruttura') : sub === 'apply' ? giallo('Cambia l’infrastruttura') : undefined
  if (/^(az|aws|gcloud|gsutil)$/.test(name) && /\b(delete|terminate-instances|purge|rb|rm)\b|delete-/.test(line)) return rosso('Elimina risorse nel cloud')
  if (name === 'gh' && /\bdelete\b/.test(line)) return rosso('Elimina qualcosa su GitHub')
  if (/^(psql|mysql|mariadb|sqlcmd|sqlite3|invoke-sqlcmd|osql)$/.test(name)) return sql(line)

  // ---- programmi
  if (/^(winget|choco|scoop|apt|apt-get|dnf|yum|brew|snap|msiexec)$/.test(name) && (name === 'msiexec' || /\b(install|uninstall|remove|purge|upgrade|dist-upgrade|autoremove)\b/.test(line))) return giallo('Installa, aggiorna o toglie dei programmi')
  if (/^(npm|pnpm|yarn)$/.test(name) && /\b(publish|unpublish)\b/.test(line)) return rosso('Pubblica o ritira un pacchetto')
  if (/^(npm|pnpm)$/.test(name) && has('-g', '--global') && /\b(i|install|uninstall|rm|update)\b/.test(line)) return giallo('Installa o toglie dei programmi')
  if (/^(un)?install-(module|package|windowsfeature|script|addsforest|addsdomaincontroller)$/.test(name) || /^(enable|disable)-windowsoptionalfeature$/.test(name)) return giallo('Installa o toglie dei programmi o dei ruoli')

  // ---- apparati di rete, di solito via SSH
  const device = [name, ...low].join(' ')
  if (/^(write erase|wr erase|erase (startup|nvram|flash)|delete (\/\S+ )*(flash|nvram|bootflash):|reload\b|factory-?reset|execute (factoryreset|reboot|shutdown|formatlogdisk|restore)|request system (reboot|halt|zeroize|power-off)|\/?system (reboot|shutdown|reset-configuration))/.test(device)) return rosso('Cancella la configurazione o riavvia l’apparato')
  if (/^no (vlan|interface|router|ip (route|address))\b/.test(device)) return rosso('Toglie un pezzo di configurazione dall’apparato')

  // ---- il resto dei cmdlet che tolgono
  if (/^remove-[a-z]+$/.test(name) && !MILD.test(name)) return rosso(`Elimina: ${raw}`)
  if (/^(reset|clear|revoke)-(ad|az|mg|vm|dns|dhcp|iis|web)[a-z]+$/.test(name)) return rosso(`Azzera: ${raw}`)
  return undefined
}

function git(low: string[], args: string[]): Giudizio | undefined {
  let at = 0
  while (at < low.length && low[at]!.startsWith('-')) at += /^-c$/i.test(low[at]!) || low[at] === '--git-dir' || low[at] === '--work-tree' ? 2 : 1
  const verb = low[at] ?? ''
  const rest = low.slice(at + 1)
  const own = args.slice(at + 1)
  const has = (...flags: string[]) => rest.some(one => flags.includes(one))
  const short = own.filter(one => /^-[a-z]+$/i.test(one)).join('')
  if (verb === 'push') {
    if (rest.some(one => one.startsWith('--force') || /^\+\S/.test(one)) || /f/.test(short)) return rosso('Riscrive la storia sul server di Git')
    if (has('--delete', '-d', '--mirror', '--prune') || rest.some(one => /^:\S/.test(one))) return rosso('Elimina un ramo sul server di Git')
    return giallo('Manda le modifiche al server di Git')
  }
  if (verb === 'reset' && has('--hard')) return rosso('Butta le modifiche non salvate in Git')
  if (verb === 'clean' && (/f/.test(short) || has('--force')) && !/n/.test(short)) return rosso('Cancella i file che Git non conosce')
  if (verb === 'checkout' && (has('--', '.', '--force') || /f/.test(short))) return rosso('Butta le modifiche non salvate in Git')
  if (verb === 'restore' && !(has('--staged') && !has('--worktree'))) return rosso('Butta le modifiche non salvate in Git')
  if (verb === 'stash' && has('drop', 'clear')) return rosso('Elimina modifiche messe da parte')
  if (verb === 'branch' && (/D/.test(short) || (has('--delete') && has('--force')))) return rosso('Elimina un ramo, anche se non è stato unito')
  if (verb === 'worktree' && has('remove') && (has('--force') || /f/.test(short))) return rosso('Elimina una copia di lavoro con le sue modifiche')
  if (verb === 'filter-branch' || verb === 'filter-repo' || (verb === 'reflog' && has('expire', 'delete'))) return rosso('Riscrive la storia di Git')
  return undefined
}

const sql = (line: string): Giudizio | undefined => /\b(drop\s+(table|database|schema|user|view|index)|truncate\s|delete\s+from)/.test(line)
  ? rosso('Elimina dati o tabelle da una base di dati')
  : /\b(update\s+\S+\s+set|alter\s+(table|database|user))\b/.test(line) ? giallo('Cambia i dati di una base di dati') : undefined

/** Dentro un programma Python o Node si cercano solo le cancellazioni piu' note. */
const programma = (text: string): Giudizio | undefined => /shutil\.rmtree|\brmSync\s*\(|\brm\s*\([^)]*recursive|rimraf/.test(text)
  ? rosso('Il programma cancella una cartella intera')
  : /\bos\.(remove|unlink|rmdir)\s*\(|\bunlink(Sync)?\s*\(/.test(text) ? giallo('Il programma cancella dei file') : undefined

const peso = (one: Giudizio | undefined) => (one === undefined ? 0 : one.level === 'rosso' ? 2 : 1)

/** Il giudizio piu' grave tra tutte le frasi; `undefined` quando non riconosce niente. */
export function giudica(source: string, shell: Shell, depth = 0): Giudizio | undefined {
  const { text, bodies } = separa(source.replace(/\r\n/g, '\n'), shell)
  // I valori dati nello stesso comando: `W=/tmp/x; rm -rf $W`.
  const known = new Map<string, string>()
  const fill = (word: string) => word.replace(/\$\{?([A-Za-z_]\w*)\}?(?!:)/g, (all, name: string) => known.get(shell === 'bash' ? name : name.toLowerCase()) ?? all)
  const assign = shell === 'bash' ? /(?:^|[;&\n]\s*|\s)([A-Za-z_]\w*)=("[^"`()]*"|'[^']*'|[^\s;&|"'`()]+)/g : /(\$[A-Za-z_]\w*)\s*=\s*("[^"`()]*"|'[^']*')/g
  for (const [, name, value] of text.matchAll(assign)) {
    const key = shell === 'bash' ? name! : name!.slice(1).toLowerCase()
    const full = value!.startsWith("'") ? value!.slice(1, -1) : fill(value!.replace(/^"|"$/g, ''))
    // Dato due volte con valori diversi: non si sa quale vale.
    known.set(key, known.has(key) && known.get(key) !== full ? `$${key}` : full)
  }
  const blocks = new Set(shell === 'bash' ? [] : [...text.matchAll(/\$(\w+)\s*=\s*\{/g)].map(([, name]) => name!.toLowerCase()))
  // Dove porta l'ultimo `cd`, per ogni livello di parentesi; vuoto quando non si sa.
  const places: { level: number; at: string }[] = [{ level: 0, at: '' }]
  const found: (Giudizio | undefined)[] = []
  for (const raw of frasi(text, shell)) {
    const one = { ...raw, words: raw.words.map(word => ({ ...word, text: fill(word.text) })) }
    while (places.length > 1 && places.at(-1)!.level > one.level) places.pop()
    const at = places.at(-1)!.at
    found.push(giudicaFrase(one, shell, depth, { at, blocks }))
    const head = one.words[0]?.text.toLowerCase() ?? ''
    if (/^(cd|chdir|sl|set-location|pushd|push-location|popd|pop-location)$/.test(head)) {
      const to = one.words.slice(1).map(word => word.text).filter(word => !/^-/.test(word))[0]
      const next = to === undefined || head.startsWith('pop') || (!isFull(to) && at === '') || to.includes('..') ? '' : unisci(at, to)
      if (places.at(-1)!.level === one.level) places.at(-1)!.at = next
      else places.push({ level: one.level, at: next })
    }
  }
  for (const { head, body } of bodies) {
    if (depth > 3) break
    if (/(^|[\s|;&])(bash|sh|ssh|zsh)\s[^|;&]*$/.test(head)) found.push(giudica(body, 'bash', depth + 1))
    else if (/(^|[\s|;&])(python3?|node|py)\s[^|;&]*$/.test(head)) found.push(programma(body))
    else if (/(^|[\s|;&])(psql|mysql|mariadb|sqlcmd|sqlite3)\s[^|;&]*$/.test(head)) found.push(sql(body.toLowerCase()))
  }
  return found.reduce((worst, one) => (peso(one) > peso(worst) ? one : worst), undefined)
}

/** Gli strumenti che eseguono comandi, e con quale linguaggio. */
export function comandoOf(tool: string, input: unknown): { command: string; shell: Shell; where: 'pc' | 'remoto' } | undefined {
  const command = (input as { command?: unknown } | undefined)?.command
  if (typeof command !== 'string' || command.trim() === '') return undefined
  if (tool === 'Bash') return { command, shell: 'bash', where: 'pc' }
  if (tool === 'PowerShell') return { command, shell: 'powershell', where: 'pc' }
  if (/__winrm_run$/.test(tool)) return { command, shell: 'powershell', where: 'remoto' }
  if (/__ssh_run$/.test(tool)) return { command, shell: 'bash', where: 'remoto' }
  return undefined
}
