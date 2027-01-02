// Il personaggio di Claude a quadretti, una posa per ogni stato. Animato solo mentre lavora o aspetta.
import type { Sottoagente } from '../../types'

export type Posa = 'pensa' | 'legge' | 'scrive' | 'attende' | 'finito' | 'errore' | 'fermato'
const CORALLO = '#d97757'
const SPENTO = '#8f8a85'
const OCCHI = '#1f1e1d'

/** Che posa prende, da quello che sta facendo. */
export function posaOf(one: Sottoagente): Posa {
  if (one.state !== 'lavora') return one.state
  if (one.doing === '') return 'pensa'
  return /^(Legge|Cerca|Apre)/.test(one.doing) ? 'legge' : 'scrive'
}

const r = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`
const g = (name: string, body: string) => `<g class="${name}">${body}</g>`
const linea = (d: string, color: string, width = 1.3) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`

const MOTO: Record<Posa, string> = {
  pensa: '.c{animation:su 1s steps(1) infinite}.p1,.p2,.p3{animation:punti 1s steps(1) infinite}.p2{animation-delay:.25s}.p3{animation-delay:.5s}@keyframes punti{0%{opacity:1}60%{opacity:.15}}',
  legge: '.c{animation:su .5s steps(1) infinite}.g1{animation:passo .5s steps(1) infinite}.g2{animation:passo .5s steps(1) infinite -.25s}.o{animation:guarda 1s steps(1) infinite}@keyframes guarda{0%{transform:translateX(-1px)}33%{transform:none}66%{transform:translateX(1px)}}',
  scrive: '.b1{animation:batte .25s steps(1) infinite}.b2{animation:batte .25s steps(1) infinite -.125s}.c{animation:su .5s steps(1) infinite}@keyframes batte{50%{transform:translateY(-2px)}}',
  attende: '.c{animation:respira 2s ease-in-out infinite}@keyframes respira{50%{transform:translateY(.8px)}}',
  finito: '', errore: '', fermato: '',
}
const BOLLO: Partial<Record<Posa, string>> = {
  finito: `<circle cx="25" cy="17" r="4.6" fill="#3fa66a"/>${linea('M22.9 17.1l1.5 1.5 2.8-3.1', '#fff')}`,
  errore: `<circle cx="25" cy="17" r="4.6" fill="#e5605c"/>${linea('M23.3 15.3l3.4 3.4M26.7 15.3l-3.4 3.4', '#fff')}`,
  fermato: '<circle cx="25" cy="17" r="4.6" fill="#8a8f98"/><rect x="23.4" y="15.4" width="3.2" height="3.2" fill="#fff"/>',
}

export function clawd(posa: Posa): string {
  const pelle = posa === 'fermato' ? SPENTO : CORALLO
  const siede = posa === 'attende'
  const giu = siede ? 2 : 0
  const occhi = posa === 'finito' ? linea('M8 9l1.5-2 1.5 2M17 9l1.5-2 1.5 2', OCCHI)
    : posa === 'errore' ? linea('M8 6.5l3 3M11 6.5l-3 3M17 6.5l3 3M20 6.5l-3 3', OCCHI)
    : siede || posa === 'fermato' ? r(8, 8, 3, 1, OCCHI) + r(17, 8, 3, 1, OCCHI)
    : posa === 'pensa' ? r(9, 5, 2, 3, OCCHI) + r(18, 5, 2, 3, OCCHI)
    : r(8, 6, 2, 3, OCCHI) + r(18, 6, 2, 3, OCCHI)
  const gambe = siede ? '' : g('g1', r(7, 14, 2, 4, pelle) + r(16, 14, 2, 4, pelle)) + g('g2', r(10, 14, 2, 4, pelle) + r(19, 14, 2, 4, pelle))
  const su = posa === 'finito' ? 5 : 9
  const corpo = g('c', r(6, 3, 16, 11, pelle) + g('b1', r(2, su, 4, 3, pelle)) + g('b2', r(22, su, 4, 3, pelle)) + g('o', occhi))
  const extra = posa === 'pensa' ? `<g fill="#8a8f98"><rect class="p1" x="24" y="4" width="1.6" height="1.6"/><rect class="p2" x="26.6" y="2.4" width="1.6" height="1.6"/><rect class="p3" x="29.2" y=".8" width="1.6" height="1.6"/></g>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="33" viewBox="0 0 32 22"><style>${MOTO[posa]}@keyframes su{50%{transform:translateY(1px)}}@keyframes passo{50%{transform:translateY(-1.5px)}}@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style><g shape-rendering="crispEdges" transform="translate(0 ${giu + 2})">${gambe}${corpo}</g>${extra}${BOLLO[posa] ?? ''}</svg>`
}
