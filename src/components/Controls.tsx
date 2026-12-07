import { type GameState, isFreeDouble, isFreeSplit, type MartingaleAdvice } from '../engine/game'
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
  martingale?: MartingaleAdvice
  onSetBet: (amount: number) => void
  onResetStreak: () => void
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
        {p.martingale && (
          <div className="mg-row">
            <MartingaleHint m={p.martingale} currentBet={s.phase === 'betting' ? s.bet : 0} onSetBet={p.onSetBet} onResetStreak={p.onResetStreak} />
          </div>
        )}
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

const fmt = (n: number) => `$${n.toLocaleString()}`

/** Its own row above the chips, present for the whole betting phase, so clicking chips never moves anything. */
function MartingaleHint({ m, currentBet, onSetBet, onResetStreak }: { m: MartingaleAdvice; currentBet: number; onSetBet: (n: number) => void; onResetStreak: () => void }) {
  const streakText = m.streak === 0 ? 'Fresh start' : `${m.streak} loss${m.streak === 1 ? '' : 'es'} in a row`
  if (m.betsCovered === 0)
    return (
      <div className="martingale-hint broke-hint">
        <span>
          <b>Martingale says bet {fmt(m.bet)}</b>, but your bankroll can't cover it. This is how the system breaks: one long losing streak wipes out all the small wins.
        </span>
        <button className="btn btn-ghost" onClick={onResetStreak}>
          Start over
        </button>
      </div>
    )
  const following = currentBet === m.bet
  return (
    <div className="martingale-hint">
      <span className="mg-label">Martingale</span>
      <span>
        <b>Bet {fmt(m.bet)}</b>
        <span className="muted">
          {' '}· {streakText} · your bankroll covers {m.betsCovered === 1 ? 'just this bet' : `${m.betsCovered} bets in a row (${fmt(m.bet)} → ${fmt(m.biggestBet)})`}
        </span>
      </span>
      {following ? (
        <span className="mg-ok">✓ Set</span>
      ) : (
        <button className="btn btn-gold mg-use" onClick={() => onSetBet(m.bet)}>
          Bet {fmt(m.bet)}
        </button>
      )}
    </div>
  )
}
