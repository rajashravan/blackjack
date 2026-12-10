import { type Card, cardValue, createShoe, handTotal, isBlackjack } from './cards'
import type { Action } from './odds'
import { DEFAULT_RULES, type Rules } from './rules'

export type Phase = 'betting' | 'insurance' | 'playing' | 'dealer' | 'settled'
export type HandResult = 'win' | 'lose' | 'push' | 'blackjack' | 'surrender' | 'bust'

export interface PlayerHand {
  cards: Card[]
  /** The player's own money on this hand. */
  bet: number
  /** House money on this hand from free doubles and free splits: wins pay on it, losses cost nothing. */
  free?: number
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
  /** Rounds lost in a row (pushes don't break it), for the martingale bet suggestion. */
  lossStreak?: number
  /** Martingale's next bet while a losing streak is open: double the bet that just lost, or the same bet again after a push. */
  martingaleNext?: number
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
  | { type: 'RESET_STREAK' }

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
  const stake = handStake(h)
  if (two && (isFreeDouble(h, s.rules) || ((!h.fromSplit || s.rules.doubleAfterSplit) && s.bankroll >= stake))) out.push('double')
  if (two && cardValue(h.cards[0]) === cardValue(h.cards[1]) && s.hands.length < s.rules.maxHands && (isFreeSplit(h, s.rules) || s.bankroll >= stake))
    out.push('split')
  if (two && s.rules.surrender && s.hands.length === 1 && !h.fromSplit) out.push('surrender')
  return out
}

/** Total money riding on a hand, the player's and the house's. */
export const handStake = (h: PlayerHand) => h.bet + (h.free ?? 0)

/** Free double: a two-card hard 9, 10 or 11 when the free-doubles rule is on. */
export function isFreeDouble(h: PlayerHand, rules: Rules): boolean {
  if (!rules.freeDoubles || h.cards.length !== 2) return false
  const t = handTotal(h.cards)
  return !t.soft && t.total >= 9 && t.total <= 11
}

/** Free split: any pair except 10-value cards when the free-splits rule is on. */
export function isFreeSplit(h: PlayerHand, rules: Rules): boolean {
  return rules.freeSplits && h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]) && cardValue(h.cards[0]) !== 10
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
  // The dealer always plays out, even when every hand busted or surrendered, so you can see what would have happened.
  // Busted and surrendered hands are already decided, so this never changes a result.
  s.holeRevealed = true
  s.phase = 'dealer'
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
    } else if (d === 22 && s.rules.push22) {
      h.result = 'push'
      payout = h.bet
    } else if (d > 21 || p > d) {
      h.result = 'win'
      payout = h.bet + handStake(h)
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
  s.lossStreak = roundNet < 0 ? (s.lossStreak ?? 0) + 1 : roundNet > 0 ? 0 : (s.lossStreak ?? 0)
  s.martingaleNext = roundNet < 0 ? s.lastBet * 2 : s.lossStreak > 0 ? s.lastBet : undefined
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
        case 'double': {
          const stake = handStake(h)
          if (isFreeDouble(h, s.rules)) h.free = (h.free ?? 0) + stake
          else {
            s.bankroll -= stake
            h.bet += stake
          }
          h.doubled = true
          h.cards.push(draw(s))
          h.done = true
          break
        }
        case 'surrender':
          h.surrendered = true
          h.done = true
          break
        case 'split': {
          const stake = handStake(h)
          const free = isFreeSplit(h, s.rules)
          if (!free) s.bankroll -= stake
          const aces = cardValue(h.cards[0]) === 1
          const second = h.cards.pop()!
          const newHand: PlayerHand = { ...h, cards: [second], fromSplit: true, splitAces: aces, done: false, bet: free ? 0 : stake, free: free ? stake : 0 }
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
      return { ...state, ...CLEAR_TABLE, bankroll: a.amount, bet: 0, lossStreak: 0, martingaleNext: undefined }
    case 'RESET_STREAK':
      return { ...state, lossStreak: 0, martingaleNext: undefined }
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

export interface MartingaleAdvice {
  /** What the system says to bet next: the base bet, or double the bet that just lost while a losing streak is open. */
  bet: number
  streak: number
  /** How many doubling bets in a row, starting with this one, the bankroll can cover. */
  betsCovered: number
  /** The biggest bet in that run. */
  biggestBet: number
}

export function martingaleAdvice(base: number, s: Pick<GameState, 'lossStreak' | 'martingaleNext' | 'bankroll'>): MartingaleAdvice {
  const streak = s.lossStreak ?? 0
  const bankroll = s.bankroll
  // Games saved before martingaleNext existed fall back to doubling the base once per loss.
  const bet = streak === 0 ? base : (s.martingaleNext ?? base * 2 ** streak)
  let betsCovered = 0
  let spent = 0
  while (spent + bet * 2 ** betsCovered <= bankroll) {
    spent += bet * 2 ** betsCovered
    betsCovered++
  }
  return { bet, streak, betsCovered, biggestBet: betsCovered ? bet * 2 ** (betsCovered - 1) : 0 }
}
