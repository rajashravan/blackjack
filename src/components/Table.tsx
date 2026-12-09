import { cardValue, handTotal } from '../engine/cards'
import type { GameState, PlayerHand } from '../engine/game'
import { chipStack, PlayingCard } from './PlayingCard'

const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`

export function Table({ s }: { s: GameState }) {
  const shoeLeft = s.shoe.length / s.shoeSize
  const cut = 1 - s.rules.penetration
  const showTotalOf = (h: PlayerHand) => {
    const t = handTotal(h.cards)
    return t.soft && t.total !== 21 ? `${t.total - 10} / ${t.total}` : String(t.total)
  }
  const dealerTotal = s.holeRevealed ? handTotal(s.dealer).total : s.dealer[0] ? cardValue(s.dealer[0]) === 1 ? '1 / 11' : String(cardValue(s.dealer[0])) : ''
  const initialDeal = s.hands.length === 1 && s.hands[0].cards.length <= 2
  const playing = s.phase === 'playing'

  return (
    <div className="felt">
      <div className="felt-texture" />
      <svg className="felt-arc" viewBox="0 0 1000 300" preserveAspectRatio="xMidYMid meet" aria-hidden>
        <defs>
          <path id="arc-outer" d="M 110 70 Q 500 330 890 70" />
          <path id="arc-inner" d="M 150 105 Q 500 365 850 105" />
        </defs>
        <path d="M 60 20 Q 500 270 940 20" className="arc-line" />
        <text className="arc-text-main">
          <textPath href="#arc-outer" startOffset="50%" textAnchor="middle">
            BLACKJACK PAYS {s.rules.blackjackPays === 1.5 ? '3 TO 2' : '6 TO 5'}
          </textPath>
        </text>
        <text className="arc-text-sub">
          <textPath href="#arc-inner" startOffset="50%" textAnchor="middle">
            DEALER {s.rules.hitSoft17 ? 'HITS' : 'STANDS ON'} SOFT 17 · {s.rules.push22 ? 'DEALER 22 PUSHES' : 'INSURANCE PAYS 2 TO 1'}
          </textPath>
        </text>
      </svg>

      <div className="shoe" title={`${s.shoe.length} cards left`}>
        <div className="shoe-stack">
          <div className="shoe-card" />
          <div className="shoe-card" />
          <div className="shoe-card" />
        </div>
        <div className="shoe-meter">
          <div className="shoe-fill" style={{ width: `${shoeLeft * 100}%` }} />
          <div className="shoe-cut" style={{ left: `${cut * 100}%` }} />
        </div>
        <span className="shoe-label">{s.shoe.length} cards</span>
      </div>
      {s.justShuffled && s.phase !== 'betting' && <div className="shuffle-pill">Fresh shoe shuffled</div>}

      <section className="dealer-area">
        <div className="area-label">Dealer</div>
        <div className="hand-row">
          {s.dealer.length > 0 && (
            <div className="hand">
              <div className="cards">
                {s.dealer.map((c, i) => (
                  <PlayingCard
                    key={c.id}
                    card={c}
                    faceDown={i === 1 && !s.holeRevealed}
                    delay={initialDeal && i < 2 ? (i * 2 + 1) * 180 : 0}
                    from={{ x: 380, y: -40 }}
                  />
                ))}
              </div>
              <div className="total-pill">{dealerTotal}</div>
            </div>
          )}
        </div>
      </section>

      <section className="player-area">
        <div className="hand-row">
          {s.hands.map((h, hi) => {
            const active = playing && hi === s.active && s.hands.length > 1
            const waiting = playing && hi !== s.active && !h.done
            return (
              <div key={hi} className={`hand player-hand ${active ? 'is-active' : ''} ${waiting ? 'is-waiting' : ''}`}>
                {h.result && <ResultBadge h={h} />}
                <div className="cards">
                  {h.cards.map((c, i) => (
                    <PlayingCard key={c.id} card={c} delay={initialDeal && i < 2 ? i * 2 * 180 : 0} from={{ x: 380, y: -380 }} />
                  ))}
                </div>
                <div className="total-pill">{showTotalOf(h)}</div>
                <BetStack amount={h.bet} free={h.free} doubled={h.doubled} />
              </div>
            )
          })}
          {s.hands.length === 0 && (
            <div className="bet-spot">
              {s.bet > 0 ? <BetStack amount={s.bet} /> : <span className="bet-spot-label">Place your bet</span>}
            </div>
          )}
        </div>
        {s.insuranceBet > 0 && <div className="insurance-chip">Insurance {money(s.insuranceBet)}</div>}
      </section>

      {s.phase === 'settled' && s.roundNet !== undefined && <RoundBanner s={s} />}
    </div>
  )
}

function BetStack({ amount, free = 0, doubled }: { amount: number; free?: number; doubled?: boolean }) {
  const chips = chipStack(amount + free)
  return (
    <div className="bet-stack">
      <div className="stack">
        {chips.map((v, i) => (
          <span key={i} className={`stack-chip chip-${v}`} style={{ bottom: i * 5 }} />
        ))}
      </div>
      <span className="bet-amount">
        {money(amount)}
        {doubled && !free && <em> ×2</em>}
        {free > 0 && <em className="free-chip"> + {money(free)} free</em>}
      </span>
    </div>
  )
}

function ResultBadge({ h }: { h: PlayerHand }) {
  const labels: Record<string, string> = { win: 'Win', lose: 'Lose', push: 'Push', blackjack: 'Blackjack', surrender: 'Surrendered', bust: 'Bust' }
  const net = h.net ?? 0
  return (
    <div className={`result-badge result-${h.result}`}>
      {labels[h.result!]}
      {net !== 0 && <span>{net > 0 ? ` +${money(net)}` : ` −${money(-net)}`}</span>}
    </div>
  )
}

function RoundBanner({ s }: { s: GameState }) {
  const net = s.roundNet ?? 0
  const bj = s.hands.some((h) => h.result === 'blackjack')
  const dealerBJ = s.dealer.length === 2 && handTotal(s.dealer).total === 21
  const allBust = s.hands.every((h) => h.result === 'bust')
  // The dealer plays out even after you bust, so "Dealer wins" would be wrong next to a busted dealer.
  const title = bj ? 'Blackjack!' : allBust ? 'You busted' : net > 0 ? 'You win' : net < 0 ? (dealerBJ ? 'Dealer blackjack' : 'Dealer wins') : 'Push'
  return (
    <div className={`round-banner ${net > 0 ? 'up' : net < 0 ? 'down' : 'even'}`} key={s.round}>
      <div className="round-title">{title}</div>
      <div className="round-net">{net === 0 ? 'Bet returned' : net > 0 ? `+${money(net)}` : `−${money(-net)}`}</div>
    </div>
  )
}
