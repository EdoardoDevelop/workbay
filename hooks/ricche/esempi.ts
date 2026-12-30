/** Richieste pronte: etichetta del pulsante e testo che va nella casella. */
export const ITEMS: readonly (readonly [string, string])[] = [
  ['Schema di rete', 'Disegna lo schema di questa rete: internet, firewall, switch, VLAN uffici, VLAN server e VLAN VoIP.'],
  ['Diagramma di una procedura', 'Disegna il diagramma dei passaggi per sostituire un firewall da un cliente, con i controlli e il piano di ritorno.'],
  ['Sequenza tra sistemi', 'Disegna la sequenza dei messaggi di un accesso VPN con doppio fattore.'],
  ['Grafico da dati', 'Fai un grafico a colonne con questi dati: '],
]

export const FORMA_ITEMS: readonly (readonly [string, string])[] = [
  ['Procedura da spuntare', 'Dammi la procedura passo per passo, da spuntare, per sostituire uno switch in un ufficio.'],
  ['Tabella con stati', 'Fai una tabella di esempio con cinque dispositivi di rete: indirizzo, stato e spazio usato.'],
  ['Comando con campi', 'Dammi il comando PowerShell per impostare un IP fisso su una scheda di rete, coi valori da riempire.'],
]
