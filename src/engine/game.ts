import { type Card, cardValue, createShoe, handTotal, isBlackjack } from './cards'
import type { Action } from './odds'
import { DEFAULT_RULES, type Rules } from './rules'

export type Phase = 'betting' | 'insurance' | 'playing' | 'dealer' | 'settled'
export type HandResult = 'win' | 'lose' | 'push' | 'blackjack' | 'surrender' | 'bust'

export interface PlayerHand {
  cards: Card[]
  bet: number
  doubled: boolean
  done: boolean
  fromSplit: boolean
  splitAces: boolean
  surrendered: boolean
  result?: HandResult
  /** Net win/loss for this hand once settled. */
  net?: number
}

export interface GameState {
  rules: Rules
  shoe: Card[]
  shoeSize: number
  shoeNo: number
  justShuffled: boolean
  bankroll: number
  bet: number
  lastBet: number
  phase: Phase
  hands: PlayerHand[]
  active: number
  dealer: Card[]
  holeRevealed: boolean
  insuranceBet: number
  insuranceNet?: number
  roundNet?: number
  round: number
}

export type GameAction =
  | { type: 'ADD_CHIP'; amount: number }
  | { type: 'CLEAR_BET' }
  | { type: 'DEAL'; newShoe?: Card[] }
  | { type: 'INSURANCE'; take: boolean }
  | { type: 'PLAY'; action: Action }
  | { type: 'DEALER_STEP' }
  | { type: 'NEW_ROUND' }
  | { type: 'SET_RULES'; rules: Rules; newShoe: Card[] }
  | { type: 'RESET_BANKROLL'; amount: number }

export const STARTING_BANKROLL = 1000

export function initialState(rules: Rules = DEFAULT_RULES, bankroll = STARTING_BANKROLL): GameState {
  const shoe = createShoe(rules.decks, 1)
  return {
    rules,
    shoe,
    shoeSize: shoe.length,
    shoeNo: 1,
    justShuffled: false,
    bankroll,
    bet: 0,
    lastBet: 25,
    phase: 'betting',
    hands: [],
    active: 0,
    dealer: [],
    holeRevealed: false,
    insuranceBet: 0,
    round: 0,
  }
}

export function needsShuffle(s: GameState): boolean {
  return s.shoe.length < s.shoeSize * (1 - s.rules.penetration) || s.shoe.length < 20
}

function draw(s: GameState): Card {
  const [c, ...rest] = s.shoe
  s.shoe = rest
  return c
}

export function legalActions(s: GameState): Action[] {
  if (s.phase !== 'playing') return []
  const h = s.hands[s.active]
  if (!h || h.done) return []
  const two = h.cards.length === 2
  const out: Action[] = ['hit', 'stand']
  if (two && (!h.fromSplit || s.rules.doubleAfterSplit) && s.bankroll >= h.bet) out.push('double')
  if (two && cardValue(h.cards[0]) === cardValue(h.cards[1]) && s.hands.length < s.rules.maxHands && s.bankroll >= h.bet)
    out.push('split')
  if (two && s.rules.surrender && s.hands.length === 1 && !h.fromSplit) out.push('surrender')
  return out
}

function clone(s: GameState): GameState {
  return { ...s, hands: s.hands.map((h) => ({ ...h, cards: [...h.cards] })), dealer: [...s.dealer] }
}

/** Move to the next unfinished hand, dealing a split hand its second card; or hand over to the dealer. */
function advance(s: GameState) {
  while (s.active < s.hands.length) {
    const h = s.hands[s.active]
    if (h.cards.length === 1) {
      h.cards.push(draw(s))
      if (h.splitAces || handTotal(h.cards).total === 21) h.done = true
    }
    if (!h.done) return
    s.active++
  }
  const live = s.hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21)
  s.holeRevealed = true
  if (live) s.phase = 'dealer'
  else settle(s)
}

function dealerShouldHit(s: GameState): boolean {
  const t = handTotal(s.dealer)
  return t.total < 17 || (t.total === 17 && t.soft && s.rules.hitSoft17)
}

function settle(s: GameState) {
  s.holeRevealed = true
  const dealerBJ = isBlackjack(s.dealer)
  const d = handTotal(s.dealer).total
  let roundNet = 0
  for (const h of s.hands) {
    const p = handTotal(h.cards).total
    const playerBJ = !h.fromSplit && isBlackjack(h.cards)
    let payout: number // amount returned to the bankroll
    if (h.surrendered) {
      h.result = 'surrender'
      payout = h.bet / 2
    } else if (p > 21) {
      h.result = 'bust'
      payout = 0
    } else if (playerBJ && dealerBJ) {
      h.result = 'push'
      payout = h.bet
    } else if (playerBJ) {
      h.result = 'blackjack'
      payout = h.bet + h.bet * s.rules.blackjackPays
    } else if (dealerBJ) {
      h.result = 'lose'
      payout = 0
    } else if (d > 21 || p > d) {
      h.result = 'win'
      payout = h.bet * 2
    } else if (p === d) {
      h.result = 'push'
      payout = h.bet
    } else {
      h.result = 'lose'
      payout = 0
    }
    h.net = payout - h.bet
    h.done = true
    roundNet += h.net
    s.bankroll += payout
  }
  if (s.insuranceBet > 0) {
    s.insuranceNet = dealerBJ ? s.insuranceBet * 2 : -s.insuranceBet
    if (dealerBJ) s.bankroll += s.insuranceBet * 3
    roundNet += s.insuranceNet
  }
  s.roundNet = roundNet
  s.phase = 'settled'
}

/** After the deal (or the insurance decision): dealer peek, naturals, or start play. */
function afterPeek(s: GameState) {
  const up = cardValue(s.dealer[0])
  if ((up === 1 || up === 10) && isBlackjack(s.dealer)) return settle(s)
  if (isBlackjack(s.hands[0].cards)) return settle(s)
  s.phase = 'playing'
}

export function gameReducer(state: GameState, a: GameAction): GameState {
  switch (a.type) {
    case 'ADD_CHIP': {
      if (state.phase !== 'betting' && state.phase !== 'settled') return state
      const base = state.phase === 'settled' ? 0 : state.bet
      const bet = Math.min(base + a.amount, state.bankroll)
      return { ...state, ...resetTable(state), bet }
    }
    case 'CLEAR_BET':
      return { ...state, ...resetTable(state), bet: 0 }
    case 'NEW_ROUND':
      return { ...state, ...resetTable(state), bet: Math.min(state.lastBet, state.bankroll) }
    case 'DEAL': {
      const bet = state.phase === 'settled' ? Math.min(state.lastBet, state.bankroll) : state.bet
      if (bet <= 0 || bet > state.bankroll) return state
      const s = clone({ ...state, ...resetTable(state) })
      s.justShuffled = false
      if (a.newShoe) {
        s.shoe = a.newShoe
        s.shoeSize = a.newShoe.length
        s.shoeNo++
        s.justShuffled = true
      }
      s.bet = bet
      s.lastBet = bet
      s.bankroll -= bet
      s.round++
      const hand: PlayerHand = { cards: [], bet, doubled: false, done: false, fromSplit: false, splitAces: false, surrendered: false }
      hand.cards.push(draw(s))
      s.dealer.push(draw(s))
      hand.cards.push(draw(s))
      s.dealer.push(draw(s))
      s.hands = [hand]
      s.active = 0
      if (cardValue(s.dealer[0]) === 1) {
        s.phase = 'insurance'
        return s
      }
      afterPeek(s)
      return s
    }
    case 'INSURANCE': {
      if (state.phase !== 'insurance') return state
      const s = clone(state)
      if (a.take) {
        const ins = Math.min(s.hands[0].bet / 2, s.bankroll)
        s.insuranceBet = ins
        s.bankroll -= ins
      }
      afterPeek(s)
      return s
    }
    case 'PLAY': {
      if (!legalActions(state).includes(a.action)) return state
      const s = clone(state)
      const h = s.hands[s.active]
      switch (a.action) {
        case 'hit':
          h.cards.push(draw(s))
          if (handTotal(h.cards).total >= 21) h.done = true
          break
        case 'stand':
          h.done = true
          break
        case 'double':
          s.bankroll -= h.bet
          h.bet *= 2
          h.doubled = true
          h.cards.push(draw(s))
          h.done = true
          break
        case 'surrender':
          h.surrendered = true
          h.done = true
          break
        case 'split': {
          s.bankroll -= h.bet
          const aces = cardValue(h.cards[0]) === 1
          const second = h.cards.pop()!
          const newHand: PlayerHand = { ...h, cards: [second], fromSplit: true, splitAces: aces, done: false }
          h.fromSplit = true
          h.splitAces = aces
          h.cards.push(draw(s))
          if (aces) {
            h.done = true
            newHand.cards.push(draw(s))
            newHand.done = true
          } else if (handTotal(h.cards).total === 21) h.done = true
          s.hands.splice(s.active + 1, 0, newHand)
          break
        }
      }
      if (h.done) advance(s)
      return s
    }
    case 'DEALER_STEP': {
      if (state.phase !== 'dealer') return state
      const s = clone(state)
      if (dealerShouldHit(s)) s.dealer.push(draw(s))
      else settle(s)
      return s
    }
    case 'SET_RULES':
      return {
        ...state,
        ...CLEAR_TABLE,
        rules: a.rules,
        shoe: a.newShoe,
        shoeSize: a.newShoe.length,
        shoeNo: state.shoeNo + 1,
        bankroll: state.bankroll + (state.phase === 'settled' || state.phase === 'betting' ? 0 : activeStake(state)),
      }
    case 'RESET_BANKROLL':
      return { ...state, ...CLEAR_TABLE, bankroll: a.amount, bet: 0 }
  }
}

function activeStake(s: GameState): number {
  return s.hands.reduce((a, h) => a + h.bet, 0) + s.insuranceBet
}

const CLEAR_TABLE: Partial<GameState> = {
  phase: 'betting',
  hands: [],
  dealer: [],
  active: 0,
  holeRevealed: false,
  insuranceBet: 0,
  insuranceNet: undefined,
  roundNet: undefined,
}

function resetTable(s: GameState): Partial<GameState> {
  return s.phase === 'settled' || s.phase === 'betting' ? CLEAR_TABLE : {}
}

export function tableVisibleValues(s: GameState): number[] {
  const vals = s.hands.flatMap((h) => h.cards.map(cardValue))
  if (s.dealer[0]) vals.push(cardValue(s.dealer[0]))
  return vals
}
