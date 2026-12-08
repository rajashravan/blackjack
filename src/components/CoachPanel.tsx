import type { CSSProperties } from 'react'
import { upcardPhrase, valueLabel } from '../engine/cards'
import type { Phase } from '../engine/game'
import { type Action, ACTION_ORDER, type Analysis, type InsuranceAnalysis } from '../engine/odds'
import { ACTION_LABEL, explain, handLabel, pct, per100 } from '../engine/strategy'
import type { Decision, Stats } from '../state/stats'

export interface Feedback {
  decision: Decision
  analysis?: Analysis
  insurance?: InsuranceAnalysis
  upcard: number
  canSplit: boolean
}

interface Props {
  phase: Phase
  analysis?: Analysis
  insurance?: InsuranceAnalysis
  upcard?: number
  canSplit: boolean
  quiz: boolean
  peek: boolean
  onPeek: () => void
  onToggleQuiz: () => void
  feedback?: Feedback
  roundDecisions: Decision[]
  stats: Stats
  houseEdge: number
  onOpenChart: () => void
  onOpenStats: () => void
}

const CHOICE_LABEL: Record<string, string> = { ...ACTION_LABEL, insurance: 'Take insurance', 'no-insurance': 'Decline insurance' }

export function CoachPanel(p: Props) {
  const reveal = !p.quiz || p.peek
  return (
    <aside className="coach">
      <header className="coach-head">
        <div>
          <div className="eyebrow">Beginner mode</div>
          <h2>Your coach</h2>
        </div>
        <label className="switch small" title="Hide the odds until you decide, then get graded">
          <input type="checkbox" checked={p.quiz} onChange={p.onToggleQuiz} />
          <span className="switch-track" />
          <span className="switch-label">Quiz me</span>
        </label>
      </header>

      <div className="coach-body">
        {p.feedback && p.phase !== 'betting' && <FeedbackCard f={p.feedback} detailed={p.quiz} />}

        {p.phase === 'playing' && p.analysis && p.upcard !== undefined && (
          <>
            {reveal ? (
              <DecisionCoach a={p.analysis} up={p.upcard} canSplit={p.canSplit} />
            ) : (
              <QuizPrompt a={p.analysis} up={p.upcard} canSplit={p.canSplit} onPeek={p.onPeek} />
            )}
          </>
        )}

        {p.phase === 'insurance' && p.insurance && (reveal ? <InsuranceCoach ins={p.insurance} /> : <QuizPromptInsurance onPeek={p.onPeek} />)}

        {p.phase === 'dealer' && p.upcard !== undefined && (
          <section className="coach-card">
            <h3>Dealer plays out</h3>
            <p className="muted">
              The dealer has no choices: they must hit until they reach 17 or more{p.feedback?.analysis ? `, and with ${upcardPhrase(p.upcard)} showing they bust ${pct(p.feedback.analysis.dealerBustPays)} of the time` : ''}.
            </p>
          </section>
        )}

        {(p.phase === 'betting' || p.phase === 'settled') && (
          <BetweenHands decisions={p.roundDecisions} stats={p.stats} houseEdge={p.houseEdge} onOpenStats={p.onOpenStats} />
        )}
      </div>

      <footer className="coach-foot">
        <button className="link-btn" onClick={p.onOpenChart}>
          Strategy chart
        </button>
        <button className="link-btn" onClick={p.onOpenStats}>
          {p.stats.decisions > 0 ? `${pct((p.stats.correct + p.stats.close) / p.stats.decisions)} accuracy · stats` : 'Stats'}
        </button>
      </footer>
    </aside>
  )
}

function DecisionCoach({ a, up, canSplit }: { a: Analysis; up: number; canSplit: boolean }) {
  const lines = explain(a, up, canSplit)
  const actions = ACTION_ORDER.filter((x) => a.outcomes[x])
  return (
    <>
      <section className="coach-card hero">
        <div className="situation">
          {handLabel(a, canSplit)} <span className="vs">vs</span> {valueLabel(up)}
        </div>
        <div className="best-move">
          <span className="eyebrow">Best move</span>
          <strong>{ACTION_LABEL[a.best]}</strong>
        </div>
        <ul className="why">
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </section>
      <OddsTable a={a} actions={actions} />
      <DealerOutcomes a={a} up={up} />
      <NextCard a={a} />
    </>
  )
}

export function OddsTable({ a, actions, chosen }: { a: Analysis; actions?: Action[]; chosen?: string }) {
  const list = actions ?? ACTION_ORDER.filter((x) => a.outcomes[x])
  return (
    <section className="coach-card">
      <h3>
        Your options <span className="muted small">win · push · lose</span>
      </h3>
      <div className="odds-table">
        {list.map((x) => {
          const o = a.outcomes[x]!
          return (
            <div key={x} className={`odds-row ${x === a.best ? 'is-best' : ''} ${x === chosen ? 'is-chosen' : ''}`}>
              <span className="odds-name">
                {ACTION_LABEL[x]}
                {x === chosen && <em> you</em>}
              </span>
              {x === 'surrender' ? (
                <span className="odds-bar surrender-bar">Lose exactly half</span>
              ) : (
                <span className="odds-bar" title={`Win ${pct(o.win, 1)} · Push ${pct(o.push, 1)} · Lose ${pct(o.lose, 1)}${x === 'split' ? ' (per hand)' : ''}`}>
                  <i className="seg win" style={{ width: pct(o.win, 2) }}>{o.win > 0.14 ? pct(o.win) : ''}</i>
                  <i className="seg push" style={{ width: pct(o.push, 2) }} />
                  <i className="seg lose" style={{ width: pct(o.lose, 2) }}>{o.lose > 0.14 ? pct(o.lose) : ''}</i>
                </span>
              )}
              <span className={`odds-ev ${o.ev < 0 ? 'neg' : 'pos'}`}>{per100(o.ev)}</span>
            </div>
          )
        })}
      </div>
      <p className="footnote">EV is your average result per $100 bet. Split and double count all the money you put out.</p>
    </section>
  )
}

function DealerOutcomes({ a, up }: { a: Analysis; up: number }) {
  const push22 = a.dealerBustPays < a.dealer[5] - 1e-12
  // With push 22, split the dealer's busts into "22" (everyone pushes) and "23+" (you win).
  const bars = push22 ? [...a.dealer.slice(0, 5), a.dealer[6], a.dealerBustPays] : a.dealer.slice(0, 6)
  const labels = push22 ? ['17', '18', '19', '20', '21', '22 push', 'Bust'] : ['17', '18', '19', '20', '21', 'Bust']
  const max = Math.max(...bars)
  return (
    <section className="coach-card">
      <h3>
        Dealer showing {valueLabel(up)} finishes on…
      </h3>
      <div className="dealer-bars">
        {bars.map((v, i) => (
          <div key={i} className={`dbar ${i === bars.length - 1 ? 'bust' : push22 && i === 5 ? 'push22' : ''}`}>
            <span className="dbar-pct">{pct(v)}</span>
            <span className="dbar-fill" style={{ height: `${(v / max) * 100}%` }} />
            <span className="dbar-label">{labels[i]}</span>
          </div>
        ))}
      </div>
      <p className="footnote">
        {a.dealer[5] > 0.35
          ? `${upcardPhrase(up)[0].toUpperCase()}${upcardPhrase(up).slice(1)} is a weak card for the dealer: they bust ${pct(a.dealer[5])} of the time.`
          : `${upcardPhrase(up)[0].toUpperCase()}${upcardPhrase(up).slice(1)} is a strong card for the dealer: they bust only ${pct(a.dealer[5])} of the time.`}
        {push22 && ` But ${pct(a.dealer[6])} of the time they land on exactly 22, and then your hand pushes instead of winning.`}
      </p>
    </section>
  )
}

function NextCard({ a }: { a: Analysis }) {
  const ten = a.nextCard[10]
  return (
    <section className="coach-card compact">
      <div className="stat-pair">
        <div>
          <span className="stat-big">{pct(a.bustIfHit)}</span>
          <span className="muted small">bust if you hit</span>
        </div>
        <div>
          <span className="stat-big">{pct(ten)}</span>
          <span className="muted small">next card is a 10, J, Q or K</span>
        </div>
      </div>
      <div className="next-card-strip" title="Chance of each next card">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
          <span key={v} className="nc" style={{ '--h': `${(a.nextCard[v] / ten) * 100}%` } as CSSProperties}>
            <i />
            <b>{v === 10 ? '10' : valueLabel(v)}</b>
          </span>
        ))}
      </div>
    </section>
  )
}

function QuizPrompt({ a, up, canSplit, onPeek }: { a: Analysis; up: number; canSplit: boolean; onPeek: () => void }) {
  return (
    <section className="coach-card hero quiz">
      <div className="situation">
        {handLabel(a, canSplit)} <span className="vs">vs</span> {valueLabel(up)}
      </div>
      <p className="quiz-q">What's the best move?</p>
      <p className="muted">Make your call with the buttons (or H / S / D / P / R). You'll see the odds and your grade right after.</p>
      <button className="link-btn" onClick={onPeek}>
        Show me the odds first
      </button>
    </section>
  )
}

function QuizPromptInsurance({ onPeek }: { onPeek: () => void }) {
  return (
    <section className="coach-card hero quiz">
      <div className="situation">Insurance?</div>
      <p className="quiz-q">Should you take it?</p>
      <button className="link-btn" onClick={onPeek}>
        Show me the odds first
      </button>
    </section>
  )
}

function InsuranceCoach({ ins }: { ins: InsuranceAnalysis }) {
  return (
    <section className="coach-card hero">
      <div className="situation">Insurance</div>
      <div className="best-move">
        <span className="eyebrow">Best move</span>
        <strong>{ins.ev > 0 ? 'Take it' : 'Decline'}</strong>
      </div>
      <ul className="why">
        <li>
          Insurance is a side bet that the dealer's hidden card is worth 10. It costs half your bet and pays 2 to 1.
        </li>
        <li>
          To break even you need the dealer to have it 33.3% of the time. Right now it's {pct(ins.dealerBlackjack, 1)}, so insurance loses{' '}
          {per100(ins.ev).replace('−', '')} per $100 of your main bet.
        </li>
        <li>Rule of thumb: never take insurance or even money (unless you count cards).</li>
      </ul>
    </section>
  )
}

function FeedbackCard({ f, detailed }: { f: Feedback; detailed: boolean }) {
  const d = f.decision
  const title = d.grade === 'correct' ? 'Correct' : d.grade === 'close' ? 'Close call' : 'Not quite'
  return (
    <section className={`coach-card feedback grade-${d.grade}`}>
      <div className="feedback-head">
        <span className="grade-icon">{d.grade === 'correct' ? '✓' : d.grade === 'close' ? '≈' : '✕'}</span>
        <div>
          <strong>{title}</strong>
          <div className="muted small">{d.label}</div>
        </div>
      </div>
      {d.grade === 'correct' ? (
        <p>
          {CHOICE_LABEL[d.chosen]} was the best play.
        </p>
      ) : (
        <p>
          You chose <b>{CHOICE_LABEL[d.chosen].toLowerCase()}</b>; <b>{CHOICE_LABEL[d.best].toLowerCase()}</b> was best. That cost{' '}
          {per100(d.evLoss).replace('+', '')} per $100 on average
          {d.bet ? ` (about $${(d.evLoss * d.bet).toFixed(2)} on this $${d.bet} bet)` : ''}.
        </p>
      )}
      {detailed && f.analysis && d.grade !== 'correct' && (
        <ul className="why">
          {explain(f.analysis, f.upcard, f.canSplit).slice(0, 2).map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
      {detailed && f.analysis && <MiniOdds a={f.analysis} chosen={d.chosen} />}
    </section>
  )
}

function MiniOdds({ a, chosen }: { a: Analysis; chosen: string }) {
  return (
    <div className="mini-odds">
      {ACTION_ORDER.filter((x) => a.outcomes[x]).map((x) => (
        <span key={x} className={`mini ${x === a.best ? 'is-best' : ''} ${x === chosen ? 'is-chosen' : ''}`}>
          {ACTION_LABEL[x]} <b>{per100(a.outcomes[x]!.ev)}</b>
        </span>
      ))}
    </div>
  )
}

const TIPS = [
  'The dealer has no choices. You do, and those choices are the only edge you have.',
  "Assume the hidden card is a 10. Nearly a third of the deck is worth 10, so it's the single most likely value.",
  'Cards 2–6 are "bust cards" for the dealer. Against them, stop hitting stiff hands (12–16) and let the dealer bust.',
  'Never take insurance. It loses about 7% per bet off the top of the shoe.',
  "Losing streaks aren't mistakes. Grade your decisions, not your results.",
  'Doubling and splitting are how good players make up for the hands they lose. Don\'t be shy when the chart says go.',
  'Avoid 6:5 blackjack tables. That one rule costs you about 1.4% of every bet, more than three times the house edge with good rules.',
  'Soft hands (with an Ace counted as 11) can\'t bust with one more card, so they are safe to hit or double.',
]

function BetweenHands({ decisions, stats, houseEdge, onOpenStats }: { decisions: Decision[]; stats: Stats; houseEdge: number; onOpenStats: () => void }) {
  const tip = TIPS[stats.hands % TIPS.length]
  return (
    <>
      {decisions.length > 0 && (
        <section className="coach-card">
          <h3>Last hand review</h3>
          <ul className="review-list">
            {decisions.map((d, i) => (
              <li key={i} className={`grade-${d.grade}`}>
                <span className="grade-icon sm">{d.grade === 'correct' ? '✓' : d.grade === 'close' ? '≈' : '✕'}</span>
                <span>
                  <b>{d.label}</b>: {CHOICE_LABEL[d.chosen].toLowerCase()}
                  {d.grade !== 'correct' && <span className="muted"> (best: {CHOICE_LABEL[d.best].toLowerCase()})</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="coach-card">
        <h3>This table</h3>
        <p>
          {houseEdge < 0 ? (
            <>
              With perfect play, the house keeps about <b>{pct(-houseEdge, 2)}</b> of everything you bet. That's around{' '}
              <b>${(-houseEdge * 100).toFixed(2)}</b> per $100. Every mistake adds to it.
            </>
          ) : (
            <>
              These rules give <b>you</b> the edge: perfect play wins about <b>${(houseEdge * 100).toFixed(2)}</b> per $100 bet. No real casino
              offers free doubles or splits without a catch, like the dealer pushing on 22.
            </>
          )}
        </p>
        {stats.decisions > 0 && (
          <div className="stat-pair">
            <div>
              <span className="stat-big">{pct((stats.correct + stats.close) / stats.decisions)}</span>
              <span className="muted small">of {stats.decisions} decisions right</span>
            </div>
            <div>
              <span className="stat-big">${stats.dollarsLost.toFixed(2)}</span>
              <span className="muted small">given away to mistakes</span>
            </div>
          </div>
        )}
        {stats.decisions > 0 && (
          <button className="link-btn" onClick={onOpenStats}>
            See your weak spots →
          </button>
        )}
      </section>
      <section className="coach-card tip">
        <span className="eyebrow">Tip</span>
        <p>{tip}</p>
      </section>
    </>
  )
}
