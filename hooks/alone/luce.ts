// Una luce attorno al campo di testo. `composer` e' il riquadro che dice l'app, riletto a ogni fotogramma:
// quando il testo va a capo e il campo cresce, la luce cresce con lui.
import { PI, abs, atan, composer, cos, exp, fract, length, max, min, mix, picture, shader, sin, size, smoothstep, step, still, time, values, vec2, vec3, vec4 } from 'claude-code/shader'

const set = values({ r: [0, 1], g: [0, 1], b: [0, 1], forza: [0, 1], moto: [0, 2], multi: [0, 1], ampiezza: [-1, 1] })
const RAGGIO = 14

const alone = picture(p => {
  // Senza la posizione del campo non si disegna niente.
  const known = step(0.02, composer.z - composer.x)
  const low = vec2(composer.xy * size)
  const high = vec2(composer.zw * size)
  const half = vec2((high - low) * 0.5)
  const at = vec2(p.point - (low + high) * 0.5)
  // Distanza dal bordo del campo, ad angoli tondi: negativa dentro.
  const q = vec2(abs(at) - half + RAGGIO)
  const d = length(vec2(max(q, vec2(0)))) + min(max(q.x, q.y), 0) - RAGGIO
  const far = max(d, 0)

  const moves = 1 - still
  // 0 fermo, 1 respira, 2 gira.
  const breathes = 1 - min(abs(set.moto - 1), 1)
  const turns = max(set.moto - 1, 0)
  const breath = mix(1, 0.68 + 0.32 * sin(time * PI * 0.4), breathes * moves)
  // Una luce che fa il giro del bordo in dieci secondi; coi colori girano loro, e la luce resta piena.
  const turn = atan(at.y / max(half.y, 1), at.x / max(half.x, 1)) / (2 * PI)
  const near = abs(fract(turn + time * 0.1) - 0.5) * 2
  const lap = mix(1, 0.25 + smoothstep(0.55, 1, near), turns * moves * (1 - set.multi))

  // L'app sfoca lo sfondo attorno al campo, quindi la luce esce sempre un poco piu' larga di come e' disegnata.
  // Per averla stretta il colore si ferma sotto il campo, che e' opaco: ne esce solo il filo sfocato.
  const w = max(set.ampiezza, 0)
  const thin = max(-set.ampiezza, 0)
  const end = mix(-3, 4, w) - 2.5 * thin
  const body = 1 - smoothstep(end, end + mix(1.5, 9, w), d)
  const tail = 0.4 * w * w * exp(-far / 18)
  // Piu' e' stretta, meno se ne vede: si compensa con la forza.
  const a = min(max(body, tail) * breath * lap * min(set.forza * (mix(1.6, 1, w) + thin), 1), 1)

  const hue = (turn + time * 0.1 * turns * moves) * 2 * PI
  const many = vec3(0.56 + 0.44 * cos(vec3(hue) + vec3(0, 2.1, 4.2)))
  const base = vec3(mix(vec3(set.r, set.g, set.b), many, set.multi))
  // Vicino al bordo la luce schiarisce: il velo dell'app la smorza.
  const tint = vec3(mix(base, vec3(1), (0.35 - 0.2 * set.multi) * exp(-far / 10)))
  return vec4(vec4(tint * a, a) * known)
})

export default shader({ fps: 30, passes: [alone] })
