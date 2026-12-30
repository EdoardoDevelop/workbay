// La freccia di cio' che si apre e si chiude: un segno sottile, uguale ovunque. Il carattere ⌄ cambia da un font all'altro.
const segno = (path: string, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><path d="${path}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`

/** `color` si legge su chiaro e su scuro: un'immagine non segue il colore del testo. */
export const freccia = (isOpen: boolean, color = '#8a8f98') => segno(isOpen ? 'M4 6.25l4 4 4-4' : 'M6.25 4l4 4-4 4', color)
