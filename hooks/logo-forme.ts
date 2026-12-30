/**
 * L'icona: una chiave inglese a tratto, 18x18 pixel, senza riquadro.
 * Accanto alla casella l'app non accetta SVG: li' lo stesso tratto e' una fila di cerchi, che resta liscia.
 */
export const SIDE = 18
export const CORAL = '#d97757'

const THICK = 2.2
const HANDLE = { from: { x: 3.2, y: 14.8 }, to: { x: 8.6, y: 9.4 } }
// La testa e' un anello aperto in alto a destra, da un angolo all'altro (in gradi, in senso orario).
const HEAD = { x: 11.4, y: 6.6, radius: 3.9, from: 0, to: 270 }

const onHead = (degrees: number) => ({
  x: HEAD.x + HEAD.radius * Math.cos((degrees * Math.PI) / 180), y: HEAD.y + HEAD.radius * Math.sin((degrees * Math.PI) / 180),
})
const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count)

/** I cerchi, dall'angolo in alto a sinistra di ognuno. */
export const DOTS = [
  ...steps(10).map(t => ({ x: HANDLE.from.x + (HANDLE.to.x - HANDLE.from.x) * t, y: HANDLE.from.y + (HANDLE.to.y - HANDLE.from.y) * t })),
  ...steps(24).map(t => onHead(HEAD.from + (HEAD.to - HEAD.from) * t)),
].map(p => ({ x: p.x - THICK / 2, y: p.y - THICK / 2, across: THICK }))

const start = onHead(HEAD.from)
const end = onHead(HEAD.to)
export const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}" fill="none" stroke="${CORAL}" stroke-width="${THICK}" stroke-linecap="round"><path d="M${HANDLE.from.x} ${HANDLE.from.y}L${HANDLE.to.x} ${HANDLE.to.y}M${start.x} ${start.y}A${HEAD.radius} ${HEAD.radius} 0 1 1 ${end.x} ${end.y}"/></svg>`
