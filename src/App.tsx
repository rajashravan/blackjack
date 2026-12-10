import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { CoachPanel, type Feedback } from './components/CoachPanel'
import { Controls } from './components/Controls'
import { SettingsModal, StatsModal, StrategyChartModal, Toggle } from './components/Modals'
import { Table } from './components/Table'
import { cardValue, createShoe, valueLabel } from './engine/cards'
import { gameReducer, initialState, legalActions, martingaleAdvice, needsShuffle, STARTING_BANKROLL, tableVisibleValues } from './engine/game'
import { type Action, analyzeHand, analyzeInsurance, evLoss, playerEdge } from './engine/odds'
import type { Rules } from './engine/rules'
import { categoryOf, chartRowKey, handLabel } from './engine/strategy'
import { loadGame, loadPrefs, savePrefs, saveGame } from './state/desktop'
import { type Decision, emptyStats, gradeOf, loadJSON, recordDecision, recordHand, saveJSON, type Stats } from './state/stats'

const ROUND_KEY = 'bj.round.v1'

interface SavedRound {
  round: number
  decisions: Decision[]
  feedback?: Feedback
}

const STATS_KEY = 'bj.stats.v1'

export function App({ onOpenWidget }: { onOpenWidget?: () => void }) {
  const savedPrefs = useMemo(loadPrefs, [])
  const [s, dispatch] = useReducer(gameReducer, undefined, () => loadGame() ?? initialState(savedPrefs.rules, savedPrefs.bankroll))
  useEffect(() => saveGame(s), [s])
  const [beginner, setBeginner] = useState(savedPrefs.beginner)
  const [quiz, setQuiz] = useState(savedPrefs.quiz)
  const [martingale, setMartingale] = useState(savedPrefs.martingale)
  const [martingaleBase, setMartingaleBase] = useState(savedPrefs.martingaleBase)
  const [stats, setStats] = useState<Stats>(() => loadJSON(STATS_KEY, emptyStats()))
  // The round's coaching survives reloads (e.g. coming back from the widget) as long as it's still the same round.
  const savedRound = useMemo(() => loadJSON<SavedRound>(ROUND_KEY, { round: -1, decisions: [] }), [])
  const sameRound = savedRound.round === s.round
  const [feedback, setFeedback] = useState<Feedback | undefined>(sameRound ? savedRound.feedback : undefined)
  const [roundDecisions, setRoundDecisions] = useState<Decision[]>(sameRound ? savedRound.decisions : [])
  useEffect(() => saveJSON(ROUND_KEY, { round: s.round, decisions: roundDecisions, feedback }), [s.round, roundDecisions, feedback])
  const [peek, setPeek] = useState(false)
  const [modal, setModal] = useState<'chart' | 'stats' | 'settings'>()

  useEffect(
    () => savePrefs({ beginner, quiz, rules: s.rules, bankroll: s.bankroll, martingale, martingaleBase }),
    [beginner, quiz, s.rules, s.bankroll, martingale, martingaleBase],
  )
  const martingaleTip = martingale ? martingaleAdvice(martingaleBase, s) : undefined
  useEffect(() => saveJSON(STATS_KEY, stats), [stats])

  const legal = useMemo(() => legalActions(s), [s])
  const hand = s.hands[s.active]
  const upcard = s.dealer[0] ? cardValue(s.dealer[0]) : undefined
  const canSplit = legal.includes('split')

  const analysis = useMemo(() => {
    if (s.phase !== 'playing' || !hand || upcard === undefined || legal.length === 0) return undefined
    return analyzeHand({ values: hand.cards.map(cardValue), upcard, visible: tableVisibleValues(s), legal, rules: s.rules })
  }, [s, hand, upcard, legal])

  const insurance = useMemo(() => (s.phase === 'insurance' ? analyzeInsurance(tableVisibleValues(s), s.rules) : undefined), [s])
  const houseEdge = useMemo(() => playerEdge(s.rules), [s.rules])

  // A new decision point hides the odds again in quiz mode.
  useEffect(() => setPeek(false), [s.phase, s.active, hand?.cards.length])

  // Dealer draws one card at a time.
  useEffect(() => {
    if (s.phase !== 'dealer') return
    const t = setTimeout(() => dispatch({ type: 'DEALER_STEP' }), s.dealer.length === 2 ? 900 : 650)
    return () => clearTimeout(t)
  }, [s.phase, s.dealer.length])

  // Count each finished round once.
  const countedRound = useRef(0)
  useEffect(() => {
    if (s.phase === 'settled' && s.roundNet !== undefined && countedRound.current !== s.round) {
      countedRound.current = s.round
      setStats((st) => recordHand(st, s.roundNet!))
    }
  }, [s.phase, s.round, s.roundNet])

  const log = useCallback((d: Decision, f: Omit<Feedback, 'decision'>) => {
    setStats((st) => recordDecision(st, d))
    setRoundDecisions((r) => [...r, d])
    setFeedback({ decision: d, ...f })
  }, [])

  const play = useCallback(
    (a: Action) => {
      if (!legal.includes(a)) return
      if (analysis && hand && upcard !== undefined) {
        const values = hand.cards.map(cardValue)
        const loss = evLoss(analysis, a)
        log(
          {
            t: Date.now(),
            category: categoryOf(values, canSplit),
            label: `${handLabel(analysis, canSplit)} vs ${valueLabel(upcard)}`,
            chosen: a,
            best: analysis.best,
            evLoss: loss,
            grade: gradeOf(loss),
            bet: hand.bet,
          },
          { analysis, upcard, canSplit },
        )
      }
      dispatch({ type: 'PLAY', action: a })
    },
    [legal, analysis, hand, upcard, canSplit, log],
  )

  const takeInsurance = useCallback(
    (take: boolean) => {
      if (s.phase !== 'insurance' || !insurance) return
      const bestTake = insurance.ev > 0
      const loss = take === bestTake ? 0 : Math.abs(insurance.ev)
      log(
        {
          t: Date.now(),
          category: 'insurance',
          label: 'Insurance vs A',
          chosen: take ? 'insurance' : 'no-insurance',
          best: bestTake ? 'insurance' : 'no-insurance',
          evLoss: loss,
          grade: gradeOf(loss),
          bet: s.hands[0].bet,
        },
        { insurance, upcard: 1, canSplit: false },
      )
      dispatch({ type: 'INSURANCE', take })
    },
    [s, insurance, log],
  )

  const deal = useCallback(() => {
    if (s.phase !== 'betting' && s.phase !== 'settled') return
    setFeedback(undefined)
    setRoundDecisions([])
    dispatch({ type: 'DEAL', newShoe: needsShuffle(s) ? createShoe(s.rules.decks, s.shoeNo + 1) : undefined })
  }, [s])

  const changeRules = (rules: Rules) => {
    setFeedback(undefined)
    dispatch({ type: 'SET_RULES', rules, newShoe: createShoe(rules.decks, s.shoeNo + 1) })
  }

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modal || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (s.phase === 'playing') {
        const map: Record<string, Action> = { h: 'hit', s: 'stand', d: 'double', p: 'split', r: 'surrender' }
        if (map[k]) play(map[k])
      } else if (s.phase === 'insurance') {
        if (k === 'i' || k === 'y') takeInsurance(true)
        if (k === 'n') takeInsurance(false)
      } else if ((s.phase === 'betting' || s.phase === 'settled') && (k === ' ' || k === 'enter')) {
        e.preventDefault()
        deal()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [s.phase, play, takeInsurance, deal, modal])

  const highlight =
    s.phase === 'playing' && hand && upcard !== undefined ? { row: chartRowKey(hand.cards.map(cardValue), canSplit), up: upcard } : undefined
  const midHand = s.phase !== 'betting' && s.phase !== 'settled'

  return (
    <div className={`app ${beginner ? 'with-coach' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">♠</span>
          <span className="brand-name">Twenty-One</span>
          <span className="brand-sub">blackjack school</span>
        </div>
        <div className="topbar-right">
          <div className="bankroll">
            <span className="muted small">Bankroll</span>
            <span className="bankroll-amt">${s.bankroll.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
          </div>
          <Toggle
            on={beginner}
            onChange={setBeginner}
            label={
              <>
                <span className="label-long">Beginner mode</span>
                <span className="label-short">Coach</span>
              </>
            }
          />
          {onOpenWidget && (
            <button
              className="icon-btn"
              onClick={onOpenWidget}
              title="Float as a small widget"
            >
              ⧉
            </button>
          )}
          <button className="icon-btn" onClick={() => setModal('chart')} title="Strategy chart">
            ▦
          </button>
          <button className="icon-btn" onClick={() => setModal('stats')} title="Your progress">
            ◔
          </button>
          <button className="icon-btn" onClick={() => setModal('settings')} title="Settings">
            ⚙
          </button>
        </div>
      </header>

      <main className="main">
        <div className="table-wrap">
          <Table s={s} />
          <Controls
            s={s}
            legal={legal}
            analysis={analysis}
            insurance={insurance}
            showOdds={beginner && (!quiz || peek)}
            onChip={(amount) => dispatch({ type: 'ADD_CHIP', amount })}
            martingale={martingaleTip}
            onBetAndDeal={(amount) => {
              dispatch({ type: 'CLEAR_BET' })
              dispatch({ type: 'ADD_CHIP', amount })
              deal()
            }}
            onResetStreak={() => dispatch({ type: 'RESET_STREAK' })}
            onClear={() => dispatch({ type: 'CLEAR_BET' })}
            onDeal={deal}
            onPlay={play}
            onInsurance={takeInsurance}
            onResetBankroll={() => dispatch({ type: 'RESET_BANKROLL', amount: STARTING_BANKROLL })}
          />
        </div>
        {beginner && (
          <CoachPanel
            phase={s.phase}
            analysis={analysis}
            insurance={insurance}
            upcard={upcard}
            canSplit={canSplit}
            quiz={quiz}
            peek={peek}
            onPeek={() => setPeek(true)}
            onToggleQuiz={() => setQuiz((q) => !q)}
            feedback={feedback}
            roundDecisions={roundDecisions}
            stats={stats}
            houseEdge={houseEdge}
            onOpenChart={() => setModal('chart')}
            onOpenStats={() => setModal('stats')}
          />
        )}
      </main>

      {modal === 'chart' && <StrategyChartModal rules={s.rules} highlight={highlight} onClose={() => setModal(undefined)} />}
      {modal === 'stats' && <StatsModal stats={stats} onClose={() => setModal(undefined)} onReset={() => setStats(emptyStats())} />}
      {modal === 'settings' && (
        <SettingsModal
          rules={s.rules}
          houseEdge={houseEdge}
          midHand={midHand}
          onChange={changeRules}
          onClose={() => setModal(undefined)}
          onResetBankroll={() => dispatch({ type: 'RESET_BANKROLL', amount: STARTING_BANKROLL })}
          martingale={martingale}
          martingaleBase={martingaleBase}
          onMartingale={setMartingale}
          onMartingaleBase={setMartingaleBase}
        />
      )}
    </div>
  )
}
