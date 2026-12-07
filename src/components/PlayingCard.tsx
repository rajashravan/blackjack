import type { CSSProperties } from 'react'
import { type Card, isRed } from '../engine/cards'

// Pip positions (x%, y%) for number cards; pips below the middle are drawn upside down.
const PIPS: Record<string, [number, number][]> = {
  '2': [[50, 18], [50, 82]],
  '3': [[50, 18], [50, 50], [50, 82]],
  '4': [[30, 18], [70, 18], [30, 82], [70, 82]],
  '5': [[30, 18], [70, 18], [50, 50], [30, 82], [70, 82]],
  '6': [[30, 18], [70, 18], [30, 50], [70, 50], [30, 82], [70, 82]],
  '7': [[30, 18], [70, 18], [50, 34], [30, 50], [70, 50], [30, 82], [70, 82]],
  '8': [[30, 18], [70, 18], [50, 34], [30, 50], [70, 50], [50, 66], [30, 82], [70, 82]],
  '9': [[30, 18], [70, 18], [30, 39], [70, 39], [50, 50], [30, 61], [70, 61], [30, 82], [70, 82]],
  '10': [[30, 18], [70, 18], [50, 29], [30, 39], [70, 39], [30, 61], [70, 61], [50, 71], [30, 82], [70, 82]],
}

const FACE_GLYPH: Record<string, string> = { J: '♞', Q: '♛', K: '♚' }

interface Props {
  card: Card
  faceDown?: boolean
  delay?: number
  /** Where the card flies in from, relative to its resting spot. */
  from?: { x: number; y: number }
  small?: boolean
}

export function PlayingCard({ card, faceDown = false, delay = 0, from = { x: 420, y: -320 }, small }: Props) {
  const style = {
    '--deal-delay': `${delay}ms`,
    '--from-x': `${from.x}px`,
    '--from-y': `${from.y}px`,
  } as CSSProperties
  const red = isRed(card)
  return (
    <div className={`card ${small ? 'card-sm' : ''}`} style={style}>
      <div className={`card-inner ${faceDown ? 'is-down' : ''}`}>
        <div className={`card-face card-front ${red ? 'red' : 'black'}`}>
          <Corner card={card} />
          <div className="card-center">
            {card.rank === 'A' ? (
              <span className="pip-ace">{card.suit}</span>
            ) : FACE_GLYPH[card.rank] ? (
              <div className="face-frame">
                <span className="face-glyph">{FACE_GLYPH[card.rank]}</span>
                <span className="face-letter">{card.rank}</span>
                <span className="face-suit">{card.suit}</span>
              </div>
            ) : (
              PIPS[card.rank].map(([x, y], i) => (
                <span key={i} className={`pip ${y > 50 ? 'flip' : ''} ${card.rank === '9' || card.rank === '10' ? 'pip-sm' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}>
                  {card.suit}
                </span>
              ))
            )}
          </div>
          <Corner card={card} bottom />
        </div>
        <div className="card-face card-back">
          <div className="card-back-pattern" />
        </div>
      </div>
    </div>
  )
}

function Corner({ card, bottom }: { card: Card; bottom?: boolean }) {
  return (
    <div className={`corner ${bottom ? 'corner-bottom' : ''}`}>
      <span className="corner-rank">{card.rank}</span>
      <span className="corner-suit">{card.suit}</span>
    </div>
  )
}

export const CHIP_VALUES = [5, 25, 100, 500] as const

export function Chip({ value, onClick, disabled, size = 'md' }: { value: number; onClick?: () => void; disabled?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button className={`chip chip-${value} chip-${size}`} onClick={onClick} disabled={disabled} type="button" aria-label={`Add $${value}`}>
      <span className="chip-value">{value}</span>
    </button>
  )
}

/** Break an amount into chip denominations for a stack on the felt. */
export function chipStack(amount: number): number[] {
  const out: number[] = []
  let rest = amount
  for (const v of [...CHIP_VALUES].reverse()) {
    while (rest >= v && out.length < 12) {
      out.push(v)
      rest -= v
    }
  }
  return out.reverse()
}
