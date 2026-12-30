import type { ThemeSetArgs } from 'claude-code'

// Da Claudecord di NassCT (MIT, vedi licenze/claudecord.txt): messaggi alla Discord e puntini di scrittura.

export const DOTS = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="12" viewBox="0 0 30 12">
<style>
circle { fill: #949ba4; animation: hop 1.2s ease-in-out infinite; }
circle:nth-child(2) { animation-delay: 0.15s; }
circle:nth-child(3) { animation-delay: 0.3s; }
@keyframes hop { 0%, 60%, 100% { transform: translateY(0); opacity: 0.55; } 30% { transform: translateY(-3px); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { circle { animation: none; opacity: 0.8; } }
</style>
<circle cx="5" cy="7" r="3.5"/><circle cx="15" cy="7" r="3.5"/><circle cx="25" cy="7" r="3.5"/>
</svg>`

export const DISCORD: NonNullable<ThemeSetArgs['style']> = {
  Text: { fontFamily: ['sans'] },
  Heading: { fontFamily: ['sans'], fontWeight: 'bold' },
  UserMessage: {
    backgroundColor: 'bg-user-message', color: 'text-user-message', borderColor: '#5865f2', borderWidth: 2, radius: 10, paddingX: 12, paddingY: 8,
  },
  AssistantMessage: { paddingX: 4 },
  ToolUse: {
    backgroundColor: 'surface-1', paddingLeft: 16, paddingRight: 10, paddingY: 6,
    fill: {
      vector: {
        viewBox: 24,
        slice: 8,
        paths: [
          { d: 'M4 0H20A4 4 0 0 1 24 4V20A4 4 0 0 1 20 24H4A4 4 0 0 1 0 20V4A4 4 0 0 1 4 0Z', color: 'surface-1' },
          { d: 'M4 0V24A4 4 0 0 1 0 20V4A4 4 0 0 1 4 0Z', color: '#5865f2' },
        ],
      },
    },
  },
}
