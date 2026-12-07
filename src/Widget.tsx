import { type ReactNode, useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { PlayingCard } from './components/PlayingCard'
import { cardValue, createShoe, handTotal } from './engine/cards'
import { gameReducer, initialState, legalActions, needsShuffle, STARTING_BANKROLL } from './engine/game'
import type { Action } from './engine/odds'
import { loadGame, loadPrefs, savePrefs, saveGame } from './state/desktop'

const BETS = [5, 10, 25, 50, 100, 250, 500]
const WIDGET_ACTIONS: { action: Action; label: string; key: string }[] = [
  { action: 'hit', label: 'Hit', key: 'H' },
  { action: 'stand', label: 'Stand', key: 'S' },
  { action: 'surrender', label: 'Surrender', key: 'R' },
]

const money = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`

export function Widget({ win = window, onClose }: { win?: Window; onClose?: () => void }) {
  const prefs = useMemo(loadPrefs, [])
  const [s, dispatch] = useReducer(gameReducer, undefined, () => loadGame() ?? initialState(prefs.rules, prefs.bankroll))
  useEffect(() => saveGame(s), [s])
  const [bet, setBet] = useState(prefs.widgetBet)

  useEffect(() => savePrefs({ bankroll: s.bankroll, widgetBet: bet }), [s.bankroll, bet])

  // The widget skips insurance: always decline (it's the right play anyway).
  useEffect(() => {
    if (s.phase === 'insurance') dispatch({ type: 'INSURANCE', take: false })
  }, [s.phase])

  useEffect(() => {
    if (s.phase !== 'dealer') return
    const t = setTimeout(() => dispatch({ type: 'DEALER_STEP' }), s.dealer.length === 2 ? 700 : 500)
    return () => clearTimeout(t)
  }, [s.phase, s.dealer.length])

  const legal = legalActions(s)
  const between = s.phase === 'betting' || s.phase === 'settled'
  const affordable = Math.min(bet, s.bankroll)

  const deal = useCallback(() => {
    if (!between || affordable < 5) return
    dispatch({ type: 'CLEAR_BET' })
    dispatch({ type: 'ADD_CHIP', amount: affordable })
    dispatch({ type: 'DEAL', newShoe: needsShuffle(s) ? createShoe(s.rules.decks, s.shoeNo + 1) : undefined })
  }, [between, affordable, s])

  const play = useCallback((a: Action) => legal.includes(a) && dispatch({ type: 'PLAY', action: a }), [legal])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (between && (k === ' ' || k === 'enter')) {
        e.preventDefault()
        deal()
      }
      const hit = WIDGET_ACTIONS.find((w) => w.key.toLowerCase() === k)
      if (hit && s.phase === 'playing') play(hit.action)
    }
    win.addEventListener('keydown', onKey)
    return () => win.removeEventListener('keydown', onKey)
  }, [win, between, deal, play, s.phase])

  const hand = s.hands[s.active] ?? s.hands[s.hands.length - 1]
  const dealerTotal = s.holeRevealed ? handTotal(s.dealer).total : s.dealer[0] ? cardValue(s.dealer[0]) === 1 ? 11 : cardValue(s.dealer[0]) : undefined
  const net = s.roundNet
  const stepBet = (dir: 1 | -1) => {
    const i = BETS.indexOf(bet)
    setBet(BETS[Math.max(0, Math.min(BETS.length - 1, (i === -1 ? 2 : i) + dir))])
  }

  return (
    <div className="widget">
      <header className="widget-bar">
        <span className="brand-mark">♠</span>
        <span className="widget-bankroll">{money(s.bankroll)}</span>
        {onClose && (
          <button className="widget-icon" onClick={onClose} title="Back to the full app">
            ⤢
          </button>
        )}
      </header>

      <div className="widget-felt">
        <WidgetHand label="Dealer" total={dealerTotal}>
          {s.dealer.map((c, i) => (
            <PlayingCard key={c.id} card={c} small faceDown={i === 1 && !s.holeRevealed} delay={s.dealer.length <= 2 && i < 2 ? (i * 2 + 1) * 140 : 0} from={{ x: 120, y: -60 }} />
          ))}
        </WidgetHand>

        <div className="widget-result">
          {s.phase === 'settled' && net !== undefined ? (
            <span className={net > 0 ? 'pos' : net < 0 ? 'neg' : ''}>
              {hand?.result === 'blackjack' ? 'Blackjack! ' : hand?.result === 'bust' ? 'Bust ' : hand?.result === 'surrender' ? 'Surrendered ' : ''}
              {net > 0 ? `+${money(net)}` : net < 0 ? `−${money(-net)}` : 'Push'}
            </span>
          ) : s.phase === 'dealer' ? (
            <span className="muted">Dealer's turn…</span>
          ) : null}
        </div>

        <WidgetHand label="You" total={hand ? handTotal(hand.cards).total : undefined}>
          {hand?.cards.map((c, i) => (
            <PlayingCard key={c.id} card={c} small delay={hand.cards.length <= 2 && i < 2 ? i * 2 * 140 : 0} from={{ x: 120, y: -200 }} />
          ))}
        </WidgetHand>
      </div>

      <footer className="widget-controls">
        {between ? (
          s.bankroll < 5 ? (
            <button className="btn btn-gold widget-wide" onClick={() => dispatch({ type: 'RESET_BANKROLL', amount: STARTING_BANKROLL })}>
              Out of chips · reset to $1,000
            </button>
          ) : (
            <>
              <div className="bet-stepper">
                <button onClick={() => stepBet(-1)} aria-label="Lower bet">−</button>
                <span>{money(affordable)}</span>
                <button onClick={() => stepBet(1)} aria-label="Raise bet">+</button>
              </div>
              <button className="btn btn-gold widget-deal" onClick={deal}>
                Deal
              </button>
            </>
          )
        ) : (
          WIDGET_ACTIONS.map(({ action, label, key }) => (
            <button key={action} className="widget-action" onClick={() => play(action)} disabled={!legal.includes(action)}>
              {label}
              <kbd>{key}</kbd>
            </button>
          ))
        )}
      </footer>
    </div>
  )
}

function WidgetHand({ label, total, children }: { label: string; total?: number; children: ReactNode }) {
  return (
    <div className="widget-hand">
      <div className="widget-hand-head">
        <span>{label}</span>
        {total !== undefined && <b>{total}</b>}
      </div>
      <div className="cards widget-cards">{children}</div>
    </div>
  )
}
