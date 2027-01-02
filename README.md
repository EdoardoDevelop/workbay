# Workbay

Un pannello di strumenti di fianco alla chat di **Claude Code**: che cosa sta facendo Claude, le cose rimaste in sospeso, il contesto, i limiti del piano, la memoria, i PC remoti e i temi. Tutto in italiano.

*A side panel of tools for Claude Code. The interface is in Italian.*

> Workbay è un progetto indipendente: non è fatto né approvato da Anthropic. Claude e il suo personaggio, richiamato nel riquadro dei sottoagenti, sono di Anthropic.

## Che cosa c'è dentro

- **Attività**: i passaggi di Claude dal vivo, i file cambiati, una barra di avanzamento sopra il campo di testo
- **Sottoagenti**: chi sta lavorando per Claude, che cosa fa e com'è finita
- **Comandi pericolosi**: un segno accanto ai comandi che cancellano, spengono o scollegano, con una conferma prima di partire. È un aiuto, non una garanzia: riconosce i comandi più noti
- **Filo**: tutte le domande della conversazione, con ricerca e punti salvati
- **In sospeso**: domande senza risposta e passi da spuntare, raccolti dalle risposte
- **Documenti**: i file della conversazione, a portata di clic
- **Contesto e limiti**: che cosa riempie la conversazione e quanto resta del piano
- **Consiglio**: la stessa domanda a più AI, con una sintesi
- **PC remoto**: comandi su Windows (WinRM) e Linux (SSH), con la tua conferma
- **Memoria**: note e pagine collegate, con mappa, valide in tutte le sessioni
- **Aspetto**: avvisi, tabelle da copiare, schemi, grafici e formule nelle risposte
- **Temi**: colori, sfondi animati, disegni e luce attorno al campo di testo

Quasi tutto si accende e si spegne da **Aspetto delle risposte** e da **Temi**.

## Che cosa serve

- Windows 10 o 11: su altri sistemi PC remoto, valori del PC e altre parti non funzionano
- Claude Code recente; il pannello è pensato per la scheda Code dell'app Claude

## Installazione

In un terminale:

```
claude plugin install workbay --marketplace EdoardoDevelop/workbay
```

Oppure nell'app: **+** accanto al campo di testo, **Plugin**, aggiungi il marketplace `EdoardoDevelop/workbay`, poi aggiungi Workbay.

Apri una sessione nuova, o scrivi `/reload-plugins`. Il pannello si apre anche con `/workbay`.

## Aggiornamenti

Quando esce una versione nuova compare un avviso in cima al pannello, con il pulsante **Aggiorna**. A mano:

```
claude plugin marketplace update workbay
claude plugin update workbay@workbay
```

Poi `/reload-plugins`, o una sessione nuova. Per farlo fare a Claude Code da solo: `/plugin` in un terminale, scheda **Marketplaces**, `workbay`, attiva l'aggiornamento automatico.

Le novità sono in [CHANGELOG.md](CHANGELOG.md).

## Che cosa legge e che cosa manda

- **Memoria**: file di testo sul tuo PC, nella cartella `claude-memoria` del tuo utente se non ne scegli un'altra.
- **«Impara da solo»** è acceso: dopo una risposta, domanda e risposta passano a un modello Claude leggero, con il tuo account, per decidere se c'è qualcosa da ricordare. Consuma un po' del tuo piano. Si spegne dalla pagina Memoria.
- **Consiglio**: la domanda va solo alle AI che scegli. Antigravity e OpenCode la mandano ai rispettivi fornitori.
- **PC remoto**: la password si scrive in una finestra di Windows, non nel pannello né in chat, e non viene salvata.
- **Avviso di versione**: al massimo ogni sei ore legge il numero dell'ultima versione da GitHub. Si spegne da Aspetto delle risposte.
- Nessuna statistica d'uso viene raccolta.

## Licenza

MIT, vedi [LICENSE](LICENSE). Alcune parti sono di altri autori e tengono la loro licenza: vedi [hooks/temi/PROVENIENZA.md](hooks/temi/PROVENIENZA.md), [hooks/ricche/PROVENIENZA.md](hooks/ricche/PROVENIENZA.md) e [hooks/ricche/vendor/NOTICE.md](hooks/ricche/vendor/NOTICE.md).
