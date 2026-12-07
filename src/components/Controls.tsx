import { type GameState, isFreeDouble, isFreeSplit } from '../engine/game'
import { type Action, ACTION_ORDER, type Analysis, type InsuranceAnalysis } from '../engine/odds'
import { ACTION_LABEL, pct, per100 } from '../engine/strategy'
import { Chip, CHIP_VALUES } from './PlayingCard'

const KEYS: Record<Action, string> = { hit: 'H', stand: 'S', double: 'D', split: 'P', surrender: 'R' }

interface Props {
  s: GameState
  legal: Action[]
  analysis?: Analysis
  insurance?: InsuranceAnalysis
  /** Show odds on the buttons (beginner mode, not quizzing). */
  showOdds: boolean
  onChip: (v: number) => void
  onClear: () => void
  onDeal: () => void
  onPlay: (a: Action) => void
  onInsurance: (take: boolean) => void
  onResetBankroll: () => void
}

export function Controls(p: Props) {
  const { s } = p
  if (s.phase === 'betting' || s.phase === 'settled') {
    const nextBet = s.phase === 'settled' ? Math.min(s.lastBet, s.bankroll) : s.bet
    if (s.bankroll < 5) {
      return (
        <div className="controls">
          <div className="broke">
            You're out of chips. That's what the house edge does over time.
            <button className="btn btn-gold" onClick={p.onResetBankroll}>
              Reset bankroll to $1,000
            </button>
          </div>
        </div>
      )
    }
    return (
      <div className="controls">
        <div className="chip-rack">
          {CHIP_VALUES.map((v) => (
            <Chip key={v} value={v} onClick={() => p.onChip(v)} disabled={v > s.bankroll} />
          ))}
        </div>
        <div className="control-buttons">
          {/* Always rendered (hidden when unused) so the chips don't shift when the first one is added. */}
          <button
            className={`btn btn-ghost ${s.phase === 'betting' && s.bet > 0 ? '' : 'is-hidden'}`}
            onClick={p.onClear}
            disabled={!(s.phase === 'betting' && s.bet > 0)}
          >
            Clear
          </button>
          <button className="btn btn-gold btn-deal" onClick={p.onDeal} disabled={nextBet <= 0}>
            {s.phase === 'settled' ? `Deal again · $${nextBet}` : nextBet > 0 ? `Deal · $${nextBet}` : 'Pick a chip'}
            <kbd>Space</kbd>
          </button>
        </div>
      </div>
    )
  }

  if (s.phase === 'insurance') {
    const ins = p.insurance
    const evTake = ins?.ev ?? 0
    const playerBJ = s.hands[0] && s.hands[0].cards.length === 2 && s.hands[0].cards.some((c) => c.rank === 'A') && s.hands[0].cards.some((c) => ['10', 'J', 'Q', 'K'].includes(c.rank))
    return (
      <div className="controls">
        <div className="prompt-text">
          Dealer shows an Ace. {playerBJ ? 'Take even money?' : 'Insurance?'}
        </div>
        <div className="action-row">
          <ActionButton label={playerBJ ? 'Even money' : 'Insure'} hotkey="I" onClick={() => p.onInsurance(true)} odds={p.showOdds ? `EV ${per100(evTake)}` : undefined} best={p.showOdds && evTake > 0} />
          <ActionButton label="No thanks" hotkey="N" onClick={() => p.onInsurance(false)} odds={p.showOdds ? 'EV $0.00' : undefined} best={p.showOdds && evTake <= 0} />
        </div>
      </div>
    )
  }

  if (s.phase === 'playing') {
    const hand = s.hands[s.active]
    const freeDouble = !!hand && isFreeDouble(hand, s.rules)
    const freeSplit = !!hand && isFreeSplit(hand, s.rules)
    return (
      <div className="controls">
        <div className="action-row">
          {ACTION_ORDER.filter((a) => p.legal.includes(a)).map((a) => {
            const o = p.analysis?.outcomes[a]
            return (
              <ActionButton
                key={a}
                label={(a === 'double' && freeDouble) || (a === 'split' && freeSplit) ? `Free ${ACTION_LABEL[a].toLowerCase()}` : ACTION_LABEL[a]}
                hotkey={KEYS[a]}
                onClick={() => p.onPlay(a)}
                odds={p.showOdds && o ? (a === 'surrender' ? 'Get back half' : `Win ${pct(o.win)}`) : undefined}
                ev={p.showOdds && o ? per100(o.ev) : undefined}
                best={p.showOdds && p.analysis?.best === a}
              />
            )
          })}
        </div>
        {p.showOdds && <div className="ev-hint">EV = average result per $100 bet if you played this spot forever</div>}
      </div>
    )
  }

  return (
    <div className="controls">
      <div className="prompt-text dealer-turn">Dealer's turn…</div>
    </div>
  )
}

function ActionButton(props: { label: string; hotkey: string; onClick: () => void; odds?: string; ev?: string; best?: boolean }) {
  return (
    <button className={`action-btn ${props.best ? 'is-best' : ''}`} onClick={props.onClick}>
      {props.best && <span className="best-tag">Best</span>}
      <span className="action-label">
        {props.label}
        <kbd>{props.hotkey}</kbd>
      </span>
      {props.odds && (
        <span className="action-odds">
          {props.odds}
          {props.ev && <b className={props.ev.startsWith('−') ? 'neg' : 'pos'}>{props.ev}</b>}
        </span>
      )}
    </button>
  )
}
