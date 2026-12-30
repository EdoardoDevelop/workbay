// L'icona accanto alla casella: gira nella finestra e dice alla mod quando la si clicca.
import type { ClientModule } from 'claude-code'

import { CORAL, DOTS, SIDE } from './logo-forme'

type State = { isOver: boolean; isDown: boolean }

// Una cella nell'app, in pixel: serve a fare tondi i cerchi.
const CELL = { wide: 7.5, tall: 16.5 }
// L'area e' alta due righe e poggia in basso: da qui l'icona sta al centro della riga del modello.
const DOWN = 0.69
// Col mouse sopra: piu' accesa e piu' grande, dal centro.
const OVER = '#ff9a70'
const GROWN = 1.25
// Dove non e' dipinto nulla l'app lascia passare il clic: questo nero quasi vuoto rende cliccabile tutta l'area.
// Un colore, anche leggerissimo, sullo sfondo scuro si intravede.
const CATCH = '#00000001'

const Icona: ClientModule<{ columns: number; rows: number }, State> = (props, surface) => {
  const { Box } = surface.elements
  const now = surface.state ?? { isOver: false, isDown: false }

  surface.onPointer(event => {
    const old = surface.state ?? now
    if (event.type === 'enter') surface.setState({ ...old, isOver: true })
    else if (event.type === 'leave') surface.setState({ isOver: false, isDown: false })
    else if (event.type === 'down' && event.button === 'left') surface.setState({ isOver: true, isDown: true })
    else if (event.type === 'up' && old.isDown) {
      surface.setState({ ...old, isDown: false })
      const isInside = event.x >= 0 && event.y >= 0 && event.x < props.columns && event.y < props.rows
      if (isInside) surface.post({ toggle: true })
    }
  })

  const aside = (props.columns - SIDE / CELL.wide) / 2
  const isLit = now.isOver && !now.isDown
  const color = isLit ? OVER : CORAL
  const zoom = isLit ? GROWN : 1
  const grow = (at: number) => SIDE / 2 + (at - SIDE / 2) * zoom

  return (
    <Box width={props.columns} height={props.rows} backgroundColor={CATCH}>
      {DOTS.map((dot, i) => (
        <Box
          key={`d${i}`} position="absolute" padding={0} left={aside + grow(dot.x) / CELL.wide} top={DOWN + grow(dot.y) / CELL.tall}
          width={(dot.across * zoom) / CELL.wide} height={(dot.across * zoom) / CELL.tall} borderStyle="round" borderColor={color} backgroundColor={color}
        />
      ))}
    </Box>
  )
}

export default Icona
