export type Link = {
  phase: 'idle' | 'connecting' | 'connected'
  /** Il PC collegato, o quello a cui ci si sta collegando. */
  host: string
  error: string
  /** Collegato in SSH a un Linux, e non in WinRM a un Windows. */
  isSsh: boolean
  /** Che cosa dice di essere il PC collegato in SSH. */
  system: string
}

export type Choices = { ssh: boolean; https: boolean; trust: boolean; guide: boolean }

export type Ran = { command: string; outcome: 'running' | 'ok' | 'failed' }

/** I valori di questo PC; `null` finche' non arriva la prima lettura. */
export type Pc = {
  cpu: number
  ram: number
  disks: { name: string; free: number; total: number }[]
  /** Byte al secondo, una lettura ogni 2 secondi: l'ultima e' la piu' recente. */
  net: { down: number; up: number }[]
} | null

/** Che cosa mostra il pannello: la raccolta o uno strumento. */
export type View = 'home' | 'remote' | 'memory' | 'activity' | 'council' | 'themes' | 'drawings' | 'thread' | 'pending' | 'documents'

export type PageLink = { to: string; relation: string; isDeduced: boolean }

export type Page = {
  title: string
  /** `page`: una pagina di questa memoria; `native`: una nota che Claude Code tiene per una cartella. */
  kind: 'page' | 'native'
  summary: string
  aliases: string[]
  updated: string
  /** Il `tipo:` scritto nella pagina. */
  type?: string
  links: PageLink[]
  folder?: string
  /** Il file di una pagina letta da un'altra cartella (la scelta della pagina Memoria): non si scrive mai. */
  file?: string
}

/** `others`: le note delle altre cartelle, in sola lettura; `folders`: quelle cartelle. */
export type Memo = { pages: Page[]; notes: string[]; inbox: string[]; others: string[]; folders: string[] }

/** `query` filtra la mappa; `tab` e' la sezione sotto; `confirm` cio' che si sta per archiviare. */
export type Look = { selected: string; query: string; tab: 'pages' | 'notes' | 'learned' | 'check'; confirm: string; isSettings: boolean }

/** Una cosa imparata da sola dopo una risposta; `text` e' la riga com'e' scritta nel file, data compresa. */
export type Imparata = {
  id: string
  at: number
  kind: 'rule' | 'fact' | 'gone'
  page?: string
  text: string
  isNewPage?: boolean
  isUndone?: boolean
}
export type Scelta = { path: string; isOn: boolean; isSaving: boolean }
/** La scelta com'e' sullo schermo; `draft` e' il percorso che si sta scrivendo. */
export type Luogo = Scelta & { draft: string; error: string; isOpen: boolean }
export type Impara = { isOn: boolean; list: Imparata[] }

/** I colori dei disegni nelle risposte. */
export type ColorMode = 'auto' | 'light' | 'dark'

/** Il tema in uso ('' nessuno) e quali mostra l'elenco. */
export type Tema = { id: string; window: 'dark' | 'light'; error: string }

export type Parere = { id: string; phase: 'running' | 'ok' | 'failed'; text: string; isOpen: boolean }

export type Consiglio = {
  /** I consulenti scelti. */
  seats: string[]
  /** I programmi esterni presenti su questo PC; `null` finche' non si cercano. */
  found: string[] | null
  question: string
  answers: Parere[]
  verdict: { phase: 'running' | 'ok' | 'failed'; text: string } | null
  error: string
}

export type Passo = { id: number; text: string; /** `redone`: non riuscito, ma la stessa chiamata ripetuta poi e' riuscita. */ phase: 'running' | 'ok' | 'failed' | 'redone'; isHelper: boolean; seconds: number }

export type Modifica = { path: string; added: number; removed: number; patch: string; isCut: boolean }

export type Uso = {
  context: number
  limits: { kind: 'five_hour' | 'seven_day'; percent: number; resetsAt: string }[]
  usd: number
}

/** Le richieste pronte sopra la casella; `back`: da quanti millisecondi la conversazione e' ferma, 0 se non lo e'. */
export type Aiuti = { tips: { label: string; text: string }[]; back: number }
/** A che punto era la conversazione alla sua ultima risposta. */
export type Ripresa = { at: number; question: string; answer: string; open: string; files: string[] }

export type Attivita = { steps: Passo[]; files: Modifica[]; open: string; isBusy: boolean; usage: Uso | null }

/** `redo`: non riuscito, ma la stessa chiamata ripetuta poi e' riuscita. */
export type Voce = { text: string; phase: 'todo' | 'run' | 'ok' | 'bad' | 'redo' }
export type FileCambiato = { path: string; added: number; removed: number }

/** Il lavoro della risposta in corso (`work`) o dell'ultima finita (`done`); `off` non mostra nulla. */
export type Barra = {
  phase: 'off' | 'work' | 'done'
  seconds: number
  /** Le tappe che Claude si e' dato; vuoto se non ne ha scritte. */
  plan: Voce[]
  /** I passaggi, nell'ordine in cui sono partiti. */
  steps: (Voce & { id: number; isCommand: boolean })[]
  files: FileCambiato[]
  /** Gli errori ancora aperti; `id` e' il passaggio. */
  errors: { id: number; text: string }[]
  end: 'answer' | 'aborted' | 'refusal' | 'error'
  isOpen: boolean
}

/** Una domanda della conversazione. `id` e' la riga nella chat; `uuid` il messaggio salvato, se si conosce. */
export type Riga = { id: string; uuid: string; text: string; answer: string; at: number }
/** Un punto salvato con la stella. */
export type Stella = { id: string; kind: 'domanda' | 'testo' | 'codice'; text: string; at: number }
export type Filo = { tab: 'domande' | 'stelle'; query: string; /** La risposta aperta sotto una domanda. */ reading: { id: string; text: string } | null; isAll: boolean }

/** Una cosa che aspetta l'utente. `reply` e' la risposta da cui viene; vuoto se l'ha scritta lui. */
export type Attesa = { id: string; reply: string; kind: 'domanda' | 'passo' | 'via' | 'controllo' | 'mia'; text: string; at: number; isDone?: true; /** Il passo dell'elenco in chat da cui viene: quale elenco, quale riga, le spunte di partenza. */ card?: { key: string; at: number; start: string } }
export type Sospesi = { voci: Attesa[]; /** Le risposte lette, dalla piu' vecchia. */ replies: string[] }
export type SospesiVista = { more: '' | 'vecchie' | 'fatte'; draft: string; /** La risposta aperta sotto una voce. */ reading: { id: string; text: string } | null }

/** Un documento della conversazione: un file, o una pagina pubblicata (allora `path` e' il suo indirizzo). */
export type Documento = {
  path: string
  /** Consegnato o creato da Claude, allegato dall'utente, solo letto, aggiunto a mano. */
  kind: 'consegnato' | 'creato' | 'allegato' | 'letto' | 'aggiunto'
  isPinned?: true
  isHidden?: true
}
export type DocumentiVista = { query: string; draft: string; isRead: boolean; missing: string[]; error: string }

/** Le scelte sui disegni di sfondo: valgono per tutte le conversazioni. */
export type CopertineScelte = {
  isOn: boolean
  tinta: 'tema' | 'grafite' | 'notte' | 'acqua' | 'bosco' | 'sabbia' | 'terracotta' | 'malva'
  stile: 'sfumato' | 'carta' | 'linee' | 'retino'
  forza: 'leggera' | 'media' | 'forte'
}
/** Il disegno di questa conversazione: lo stesso soggetto con un altro numero e' composto in modo diverso. */
export type Disegno = { soggetto: string; n: number }

/** Le scelte sulla luce attorno al campo di testo: valgono per tutte le conversazioni. */
export type AloneScelte = {
  isOn: boolean
  misura: 'filo' | 'minimo' | 'piccolo' | 'medio' | 'grande'
  colore: 'multicolore' | 'tema' | 'azzurro' | 'acqua' | 'verde' | 'oro' | 'arancio' | 'rosso' | 'rosa' | 'viola' | 'bianco'
  moto: 'fermo' | 'respira' | 'giro'
  forza: 'leggera' | 'media' | 'forte'
}

export type Peso = { name: string; tokens: number }
/** Quanto e' pieno il contesto: solo nomi e numeri, mai i testi. */
export type Contesto = {
  total: number
  max: number
  percent: number
  /** A quanti token si compatta da solo; 0 se e' spento. */
  limit: number
  isExact: boolean
  rows: { id: string; kind: 'used' | 'free' | 'buffer' | 'deferred'; name: string; tokens: number; hex: string }[]
  servers: { name: string; tokens: number; count: number }[]
  skills: Peso[]
  talk: Peso[]
  tools: Peso[]
}
/** `open`: '' chiuso; 'all' i dettagli in vista; altrimenti il gruppo aperto. */
export type ContestoVista = { open: '' | 'all' | 'talk' | 'servers' | 'skills' | 'later'; isBusy: boolean; note: string; compactedAt: number }

/** I limiti del piano all'ultima lettura: solo percentuali e orari. `at` e' quando sono arrivati. */
export type Limiti = { at: number; windows: { kind: string; percent: number; resetsAt: string }[] }

/** La versione in uso e l'ultima vista su GitHub. */
export type Versione = { current: string; latest: string; phase: 'idle' | 'running' | 'done' | 'failed' }

/** I capitoli aperti o chiusi a mano: «risposta:numero». */
export type Capitoli = Record<string, boolean>

export type StatoSottoagente = 'lavora' | 'attende' | 'finito' | 'errore' | 'fermato'

export type Sottoagente = {
  id: string
  /** Il compito, con le parole di chi l'ha affidato. */
  text: string
  type: string
  model: string
  effort: string
  state: StatoSottoagente
  /** Inizio del lavoro in corso, e i millisecondi gia' lavorati nei giri precedenti. */
  since: number
  worked: number
  /** Che cosa sta facendo adesso. */
  doing: string
  steps: number
  bad: number
  tokens: number
  max: number
  /** Il sottoagente che l'ha chiamato; vuoto se l'ha chiamato Claude. */
  parent: string
  /** La sua risposta finale, accorciata. */
  answer: string
  /** L'app lo ha elencato almeno una volta. */
  isListed: boolean
}

/** `open`: di chi si legge la risposta; `all`: tutti i conclusi, e non solo gli ultimi. */
export type SottoagentiVista = { open: string; all: boolean }

/** `rosso`: cancella, spegne o isola. `giallo`: cambia qualcosa, o cancella singoli file. */
export type Livello = 'rosso' | 'giallo'
export type Giudizio = { level: Livello; why: string }
/** `segnala`: solo il segno; `rossi`: conferma per i rossi; `tutti`: conferma anche per i gialli. */
export type Modo = 'segnala' | 'rossi' | 'tutti'
export type Segnalato = { id: string; level: Livello; why: string; command: string; where: 'pc' | 'remoto'; isAsked: boolean; outcome: 'attesa' | 'partito' | 'riuscito' | 'errore' | 'fermato' }

declare module 'claude-code' {
  interface PluginState {
    workbay: {
      link: Shaped<Link>
      choices: Shaped<Choices>
      ran: Shaped<Ran[]>
      pc: Shaped<Pc>
      view: Shaped<View>
      memo: Shaped<Memo | null>
      look: Shaped<Look>
      learn: Shaped<Impara>
      place: Shaped<Luogo>
      tema: Shaped<Tema>
      temaTab: 'colori' | 'disegno' | 'luce'
      council: Shaped<Consiglio>
      activity: Shaped<Attivita>
      drawOn: boolean
      formOn: boolean
      stepsOn: boolean
      helpsOn: boolean
      bar: Shaped<Barra>
      barOn: boolean
      chaptersOn: boolean
      chapters: Shaped<Capitoli>
      rows: Shaped<Riga[]>
      stars: Shaped<Stella[]>
      thread: Shaped<Filo>
      threadOn: boolean
      openOn: boolean
      autoOpened: boolean
      pending: Shaped<Sospesi>
      pendingView: Shaped<SospesiVista>
      pendingOn: boolean
      docs: Shaped<Documento[]>
      docsView: Shaped<DocumentiVista>
      docsOn: boolean
      covers: Shaped<CopertineScelte>
      cover: Shaped<Disegno>
      coverList: boolean
      glow: Shaped<AloneScelte>
      ctx: Shaped<Contesto | null>
      ctxView: Shaped<ContestoVista>
      limits: Shaped<Limiti | null>
      limitsOn: boolean
      agents: Shaped<Sottoagente[]>
      agentsNow: number
      agentsView: Shaped<SottoagentiVista>
      agentsOn: boolean
      checkOn: boolean
      checkMode: Modo
      checkSeen: Shaped<Segnalato[]>
      checkDraft: string
      release: Shaped<Versione>
      updatesOn: boolean
      opened: Shaped<Record<string, boolean>>
      redone: Shaped<string[]>
      helps: Shaped<Aiuti>
      last: Shaped<Ripresa | null>
      checks: Shaped<Record<string, string>>
      fields: Shaped<Record<string, string>>
      pressed: string
      drawMode: ColorMode
      drawSize: number
      drawNotes: Shaped<Record<string, string>>
    }
  }
}
