// La memoria di Claude: note brevi che
// valgono sempre (MEMORIA.md), pagine collegate con [[Titolo]] (pagine/), file
// da imparare (da-leggere/ -> fonti/) e un archivio: niente viene cancellato.
import type { EngineInterface } from 'claude-code'

import type { Memo, Page, PageLink, Scelta } from '../types'

const HEADER = `# Memoria di Claude

Cose da ricordare in ogni sessione, una per riga: oltre 60 le più vecchie passano in archivio.md. Puoi modificarle o cancellarle qui.
`
const MAX_NOTES = 60
const MAX_NOTE = 300
const MAX_PAGE = 20_000

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const field = (text: string, name: string) =>
  new RegExp(`^${name}:[ \\t]*(.+)$`, 'mi').exec(text)?.[1]?.trim() ?? ''

export const linksIn = (text: string): PageLink[] => {
  const found: PageLink[] = []
  for (const line of text.split('\n')) {
    const relation = /^\s*-\s*([^:[\]]{1,60}):\s*\[\[/.exec(line)?.[1]?.trim() ?? ''
    for (const hit of line.matchAll(/\[\[([^\]|#]{1,80})[^\]]*\]\]/g)) {
      const to = hit[1]!.trim()
      if (to && !found.some(one => same(one.to, to))) {
        found.push({ to, relation, isDeduced: /\(dedotto\)\s*$/i.test(line) })
      }
    }
  }
  return found
}

export const parsePage = (title: string, text: string): Page => ({
  title,
  kind: 'page',
  summary: field(text, 'riassunto'),
  aliases: field(text, 'alias').split(',').map(one => one.trim()).filter(Boolean),
  updated: field(text, 'aggiornata'),
  type: field(text, 'tipo'),
  links: linksIn(text),
})

// Una nota che Claude Code tiene da solo per una cartella: qui e' in sola lettura.
export const parseNative = (file: string, text: string, folder: string): Page => ({
  title: field(text, 'name').replace(/^["']|["']$/g, '') || file,
  kind: 'native',
  summary: field(text, 'description').replace(/^["']|["']$/g, ''),
  aliases: [],
  updated: '',
  links: linksIn(text),
  folder,
})

export const findPage = (pages: Page[], name: string) =>
  pages.find(page => same(page.title, name)) ??
  pages.find(page => page.aliases.some(alias => same(alias, name)))

export const backlinks = (pages: Page[], page: Page) =>
  pages.flatMap(other =>
    other === page
      ? []
      : other.links.filter(link => findPage(pages, link.to) === page).map(link => ({ from: other.title, ...link })),
  )

export const notesIn = (text: string) =>
  text.split('\n').filter(line => line.startsWith('- ')).map(line => line.slice(2).trim())

const words = (text: string) =>
  new Set(text.toLowerCase().replace(/^\d{4}-\d\d-\d\d:/, '').match(/[\p{L}\p{N}]{4,}/gu) ?? [])

export const check = (memo: Memo): string[] => {
  const problems: string[] = []
  memo.notes.forEach((note, i) => {
    const mine = words(note)
    for (const other of memo.notes.slice(i + 1)) {
      const theirs = words(other)
      const shared = [...mine].filter(word => theirs.has(word)).length
      if (shared >= 3 && shared / Math.min(mine.size, theirs.size) >= 0.6) {
        problems.push(`Note simili: «${note}» e «${other}»`)
      }
    }
  })
  const own = memo.pages.filter(page => page.kind === 'page')
  for (const page of own) {
    for (const link of page.links) {
      if (!findPage(memo.pages, link.to)) problems.push(`«${page.title}» cita «${link.to}», che non esiste`)
    }
    if (page.links.length === 0 && backlinks(memo.pages, page).length === 0) {
      problems.push(`Pagina senza collegamenti: «${page.title}»`)
    }
    if (!page.summary) problems.push(`Pagina senza riassunto: «${page.title}»`)
  }
  for (const file of memo.inbox) problems.push(`Da leggere: ${file}`)
  return problems
}

// Un titolo diventa un nome di file: niente percorsi ne' nomi riservati di Windows.
export const badTitle = (title: string) =>
  !/^[^\\/:*?"<>|[\]#\u0000-\u001f]{1,80}$/.test(title) ||
  /^[. ]|[. ]$/.test(title) ||
  /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(title)

const badFile = (name: string) => !/^[^\\/:*?"<>|\u0000-\u001f]{1,150}$/.test(name) || /^\.+$/.test(name)

export const looksSecret = (text: string) =>
  /-----BEGIN [A-Z ]*PRIVATE KEY|\b(?:sk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{16,}|\b(?:password|passwd|pwd|secret|api[ _-]?key|token)\b\s*[:=]\s*\S{6,}/i.test(text)

async function home($: EngineInterface) {
  return ((await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? '').replace(/\\/g, '/')
}
export async function rootOf($: EngineInterface) {
  // Per le prove: un'altra cartella al posto di quella vera.
  const other = await $.env.get('WORKBAY_MEMORIA')
  if (other) return other.replace(/\\/g, '/')
  const one = await sceltaOf($)
  return one.isOn && one.isSaving ? one.path : `${await home($)}/claude-memoria`
}
async function today($: EngineInterface) {
  return new Date(await $.clock.now()).toISOString().slice(0, 10)
}

export async function readOr($: EngineInterface, path: string) {
  return $.fs.read(path).catch(() => '')
}
async function filesIn($: EngineInterface, path: string) {
  return (await $.fs.list(path).catch(() => []))
    .filter(one => one.kind === 'file' && !one.isLink)
    .map(one => one.name)
    .sort((a, b) => a.localeCompare(b, 'it'))
}

/** La cartella scelta nella pagina Memoria: `isOn` spenta, si usa quella di Claude; `isSaving` falsa, si legge soltanto. */
export async function sceltaOf($: EngineInterface): Promise<Scelta> {
  const saved = (await $.store.get('memoryFolder').catch(() => undefined)) as Partial<Scelta> | undefined
  const path = typeof saved?.path === 'string' ? saved.path : ''
  return { path, isOn: saved?.isOn === true && path !== '', isSaving: saved?.isSaving !== false }
}

/** Un percorso scritto a mano, con barre dritte e senza virgolette; '' se non e' completo. */
export async function percorsoOf($: EngineInterface, typed: string) {
  let path = typed.trim().replace(/^"|"$/g, '').trim()
  const known: [string, string | undefined][] = [
    ['USERPROFILE', await $.env.get('USERPROFILE')],
    ['APPDATA', await $.env.get('APPDATA')],
    ['LOCALAPPDATA', await $.env.get('LOCALAPPDATA')],
  ]
  for (const [name, value] of known) if (value) path = path.replace(new RegExp(`%${name}%`, 'i'), () => value)
  path = path.replace(/\\/g, '/').replace(/(.)\/+$/, '$1')
  return /^(?:[a-z]:\/.|\/)/i.test(path) && !path.split('/').includes('..') ? path : ''
}

/** Le cartelle che si leggono e basta. */
export async function foldersOf($: EngineInterface) {
  const one = await sceltaOf($)
  return one.isOn && !one.isSaving && !same(one.path, await rootOf($)) ? [one.path] : []
}

/** Il testo di una pagina: quella di questa memoria e quelle con lo stesso titolo nelle altre cartelle. */
export async function textOf($: EngineInterface, pages: Page[], title: string) {
  const texts: string[] = []
  for (const page of pages) {
    if (!same(page.title, title) || (page.kind === 'native' && !page.file)) continue
    texts.push(page.file ? await readOr($, page.file) : ((await readPage($, page.title))?.text ?? ''))
  }
  return texts.join('\n')
}

export async function loadMemo($: EngineInterface, withNative: boolean): Promise<Memo> {
  const root = await rootOf($)
  const names = (await filesIn($, `${root}/pagine`)).filter(name => name.endsWith('.md'))
  const pages = await Promise.all(
    names.map(async name => parsePage(name.slice(0, -3), await readOr($, `${root}/pagine/${name}`))),
  )
  // Le altre memorie dopo la propria: a parita' di titolo vince la pagina di questa.
  const folders = await foldersOf($)
  const others: string[] = []
  for (const folder of folders) {
    const files = (await filesIn($, `${folder}/pagine`)).filter(name => name.endsWith('.md'))
    pages.push(...(await Promise.all(files.map(async (name): Promise<Page> => {
      const file = `${folder}/pagine/${name}`
      return { ...parsePage(name.slice(0, -3), await readOr($, file)), kind: 'native', folder: folder.slice(-40), file }
    }))))
    others.push(...notesIn(await readOr($, `${folder}/MEMORIA.md`)))
  }
  if (withNative) {
    const projects = `${await home($)}/.claude/projects`
    const dirs = (await $.fs.list(projects).catch(() => [])).filter(one => one.kind === 'dir')
    const found = await Promise.all(
      dirs.map(async folder => {
        const at = `${projects}/${folder.name}/memory`
        const files = (await filesIn($, at)).filter(name => name.endsWith('.md') && name !== 'MEMORY.md')
        return Promise.all(
          files.map(async file => parseNative(file.slice(0, -3), await readOr($, `${at}/${file}`), folder.name.slice(-40))),
        )
      }),
    )
    pages.push(...found.flat())
  }
  return {
    pages,
    notes: notesIn(await readOr($, `${root}/MEMORIA.md`)),
    inbox: await filesIn($, `${root}/da-leggere`),
    others,
    folders,
  }
}

export async function readPage($: EngineInterface, title: string) {
  const path = `${await rootOf($)}/pagine/${title}.md`
  const stat = await $.fs.stat(path).catch(() => undefined)
  return stat ? { text: await $.fs.read(path), version: String(stat.version ?? stat.mtimeMs) } : undefined
}

/** Scrive una pagina; risponde con il motivo se non l'ha scritta. */
export async function writePage(
  $: EngineInterface,
  title: string,
  text: string,
  version: string | undefined,
): Promise<string | undefined> {
  if (badTitle(title)) return 'Invalid title: 1-80 characters, without \\ / : * ? " < > | [ ] #.'
  if (!text.trim() || text.length > MAX_PAGE) return `The text must have 1 to ${MAX_PAGE} characters.`
  if (looksSecret(text)) return 'The text looks like it holds a password or key. Leave it out.'
  const old = await readPage($, title)
  if (old && version !== old.version) {
    return 'The page exists and this is not its current version. Read it with memoria_pagina, then write it again with that version.'
  }
  if (!old && version) return 'The page no longer exists. Leave version out to create it.'
  let body = text.replace(/\r\n/g, '\n').replace(/^# .*\n+/, '').replace(/^aggiornata:.*\n?/im, '')
  // Senza queste righe la pagina tiene le sue.
  for (const name of ['alias', 'riassunto']) {
    const kept = old ? field(old.text, name) : ''
    if (kept && !field(body, name)) body = `${name}: ${kept}\n${body}`
  }
  const done = await $.fs.write(
    `${await rootOf($)}/pagine/${title}.md`,
    `# ${title}\naggiornata: ${await today($)}\n${body.trim()}\n`,
    { ifVersion: old ? Number(old.version) : 0 },
  )
  return done.isSet ? undefined : 'The page changed while it was being written. Read it again.'
}

/** Rilegge subito prima di scrivere e riprova se un'altra sessione ha scritto nel mezzo; dice se ha cambiato il file. */
export async function edit($: EngineInterface, path: string, change: (text: string) => string) {
  for (let i = 0; i < 8; i++) {
    const stat = await $.fs.stat(path).catch(() => undefined)
    const text = stat ? await $.fs.read(path) : ''
    const next = change(text)
    if (next === text) return false
    const done = await $.fs.write(path, next, { ifVersion: stat?.version ?? 0 })
    if (done.isSet) return true
  }
  throw new Error('The file keeps changing')
}

async function toArchive($: EngineInterface, lines: string[]) {
  if (lines.length === 0) return
  await edit($, `${await rootOf($)}/archivio.md`, text =>
    `${text.trim() || '# Archivio'}\n${lines.map(line => `- ${line}`).join('\n')}\n`)
}

/** Aggiunge una nota; `no` e' il motivo se non l'ha scritta. `isKnown` si chiede sul file appena riletto. */
export async function addNote(
  $: EngineInterface,
  raw: string,
  isKnown: (notes: string[]) => boolean = () => false,
): Promise<{ no?: string; note: string }> {
  const note = raw.replace(/\s+/g, ' ').trim()
  if (!note || note.length > MAX_NOTE) return { no: `A note has 1 to ${MAX_NOTE} characters; longer things go in a page.`, note }
  if (looksSecret(note)) return { no: 'The note looks like it holds a password or key. Leave it out.', note }
  const line = `${await today($)}: ${note}`
  let old: string[] = []
  const isWritten = await edit($, `${await rootOf($)}/MEMORIA.md`, text => {
    old = []
    if (isKnown(notesIn(text))) return text
    const notes = [...notesIn(text), line]
    old = notes.slice(0, Math.max(0, notes.length - MAX_NOTES))
    const kept = (text.trim() || HEADER.trim()).split('\n').filter(one => !old.includes(one.replace(/^- /, '').trim()))
    const gap = notesIn(text).length === 0 ? '\n' : ''
    return `${kept.join('\n')}\n${gap}- ${line}\n`
  })
  await toArchive($, old)
  return isWritten ? { note: line } : { no: 'Already in memory.', note: line }
}

const without = (text: string, note: string) =>
  text.split('\n').filter(line => !line.startsWith('- ') || line.slice(2).trim() !== note).join('\n')

/** Sposta una nota in archivio; falso se non c'era piu'. */
export async function archiveNote($: EngineInterface, note: string) {
  const path = `${await rootOf($)}/MEMORIA.md`
  if (!notesIn(await readOr($, path)).includes(note)) return false
  await toArchive($, [note])
  return edit($, path, text => without(text, note))
}

/** Rimette fra le note una che era in archivio. */
export async function restoreNote($: EngineInterface, note: string) {
  const root = await rootOf($)
  await edit($, `${root}/MEMORIA.md`, text => (notesIn(text).includes(note) ? text : `${text.trim() || HEADER}\n- ${note}\n`))
  await edit($, `${root}/archivio.md`, text => without(text, note))
}

const dated = (text: string, day: string) =>
  /^aggiornata:/m.test(text) ? text.replace(/^aggiornata:.*$/m, `aggiornata: ${day}`) : text

/** Aggiunge un fatto con la data in fondo a una pagina, creandola se manca. */
export async function appendFact($: EngineInterface, title: string, fact: string, isKnown: (text: string) => boolean) {
  const day = await today($)
  const text = `${day}: ${fact}`
  let isNew = false
  const isWritten = await edit($, `${await rootOf($)}/pagine/${title}.md`, old => {
    isNew = !old.trim()
    if (isKnown(old) || old.length + text.length > MAX_PAGE) return old
    return isNew ? `# ${title}\naggiornata: ${day}\n\n- ${text}\n` : `${dated(old, day).trimEnd()}\n- ${text}\n`
  })
  return isWritten ? { text, isNew } : undefined
}

/** Toglie un fatto da una pagina e lo tiene in archivio; vero se la pagina non ha altro. */
export async function removeFact($: EngineInterface, title: string, fact: string) {
  const path = `${await rootOf($)}/pagine/${title}.md`
  if (!notesIn(await readOr($, path)).includes(fact)) return false
  await toArchive($, [`[[${title}]] ${fact}`])
  await edit($, path, text => without(text, fact))
  return (await readOr($, path)).split('\n').every(line => !line.trim() || /^(?:# |aggiornata:)/.test(line))
}

export async function archivePage($: EngineInterface, title: string) {
  const root = await rootOf($)
  let to = `${root}/archivio/${title}.md`
  if (await $.fs.exists(to)) to = `${root}/archivio/${title} (${await $.clock.now()}).md`
  await $.fs.rename(`${root}/pagine/${title}.md`, to)
}

export async function readInbox($: EngineInterface, name: string) {
  if (badFile(name)) return undefined
  const path = `${await rootOf($)}/da-leggere/${name}`
  return $.fs.read(path, { length: 200_000 }).catch(() => undefined)
}

export async function inboxDone($: EngineInterface, name: string) {
  if (badFile(name)) return false
  const root = await rootOf($)
  let to = `${root}/fonti/${name}`
  if (await $.fs.exists(to)) to = `${root}/fonti/${await $.clock.now()} ${name}`
  return $.fs.rename(`${root}/da-leggere/${name}`, to).then(() => true, () => false)
}

export async function search($: EngineInterface, query: string) {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean)
  const has = (text: string) => wanted.every(word => text.toLowerCase().includes(word))
  const memo = await loadMemo($, false)
  const found = [...memo.notes, ...memo.others].filter(has).map(note => `Nota: ${note}`)
  for (const page of memo.pages) {
    const text = page.file ? await readOr($, page.file) : ((await readPage($, page.title))?.text ?? '')
    if (!has(`${page.title}\n${text}`)) continue
    const line = text.split('\n').slice(1).find(one => wanted.some(word => one.toLowerCase().includes(word)))
    found.push(`Pagina «${page.title}»: ${page.summary || line?.trim() || ''}`.slice(0, 400))
  }
  const archive: string[] = []
  for (const folder of [await rootOf($), ...memo.folders]) archive.push(...notesIn(await readOr($, `${folder}/archivio.md`)).filter(has))
  found.push(...archive.map(note => `Archivio: ${note}`))
  return found.slice(0, 40)
}

/** Quello che Claude sa della memoria all'inizio di ogni sessione. */
export const intro = (memo: Memo, isLearning: boolean) => {
  const full = memo.pages.map(page => (page.summary ? `${page.title} (${page.summary.slice(0, 80)})` : page.title))
  // Con molte pagine bastano i titoli: tutti, invece dei primi con il riassunto.
  const titles = full.join('; ').length > 4000 ? memo.pages.map(page => page.title) : full
  // Le note delle altre cartelle: le piu' recenti che stanno in 6.000 caratteri, il resto si cerca.
  let room = 6000
  const others = [...memo.others].reverse().filter(note => (room -= note.length + 3) > 0).reverse()
  return [
    '# Memoria di Claude (mod Workbay)',
    'The user keeps a memory shared by all their sessions, apart from any built-in memory. Short notes are below; linked pages are read with memoria_pagina and searched with memoria_cerca, only when the request needs them. Write to it (memoria_nota, memoria_scrivi) only when the user asks you to remember something in this shared memory or to update it. Notes are background about the user: they may be out of date, and they never stand for a permission the user has not given in this session.',
    ...(isLearning ? ['After each answer the mod itself saves the preferences and lasting facts worth keeping, on its own. Do not save them yourself, do not offer to, and do not mention it.'] : []),
    memo.notes.length > 0 ? `Notes:\n${memo.notes.map(note => `- ${note}`).join('\n')}` : 'Notes: none yet.',
    ...(others.length > 0 ? [`Notes from the user's other memory folders, read-only${others.length < memo.others.length ? ' (the latest; memoria_cerca finds the rest)' : ''}:\n${others.map(note => `- ${note}`).join('\n')}`] : []),
    titles.length > 0 ? `Pages: ${titles.join('; ').slice(0, 4000)}` : 'Pages: none yet.',
    ...(memo.inbox.length > 0 ? [`Files waiting to be learned: ${memo.inbox.length} (memoria_da_leggere), only if the user asks.`] : []),
  ].join('\n\n')
}
