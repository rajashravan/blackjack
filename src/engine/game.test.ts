import { describe, expect, it } from 'vitest'
import type { Card, Rank } from './cards'
import { type GameState, gameReducer, initialState, legalActions, martingaleAdvice } from './game'
import { DEFAULT_RULES } from './rules'

// Deal order: player, dealer up, player, dealer hole, then draws.
function stacked(ranks: Rank[]): Card[] {
  const filler: Rank[] = Array(60).fill('2')
  return [...ranks, ...filler].map((rank, i) => ({ rank, suit: '♠', id: `t-${i}` }))
}

function dealWith(ranks: Rank[], bet = 100, rules = DEFAULT_RULES): GameState {
  let s = initialState(rules)
  s = gameReducer(s, { type: 'ADD_CHIP', amount: bet })
  return gameReducer(s, { type: 'DEAL', newShoe: stacked(ranks) })
}

const finishDealer = (s: GameState) => {
  while (s.phase === 'dealer') s = gameReducer(s, { type: 'DEALER_STEP' })
  return s
}

describe('payouts', () => {
  it('pays blackjack 3:2 immediately', () => {
    const s = dealWith(['A', '9', 'K', '7'])
    expect(s.phase).toBe('settled')
    expect(s.hands[0].result).toBe('blackjack')
    expect(s.bankroll).toBe(1150)
  })

  it('doubling a win pays double', () => {
    let s = dealWith(['6', '6', '5', 'K', 'K']) // 11 vs 6 (dealer 16), draw K -> 21
    s = gameReducer(s, { type: 'PLAY', action: 'double' })
    s = finishDealer(s) // dealer draws a 2 filler... 16+2=18
    expect(s.hands[0].result).toBe('win')
    expect(s.bankroll).toBe(1200)
  })

  it('surrender returns half', () => {
    let s = dealWith(['10', '10', '6', '7'])
    s = finishDealer(gameReducer(s, { type: 'PLAY', action: 'surrender' }))
    expect(s.hands[0].result).toBe('surrender')
    expect(s.bankroll).toBe(950)
  })

  it('dealer blackjack under a 10 is checked before you play', () => {
    const s = dealWith(['9', 'K', '9', 'A'])
    expect(s.phase).toBe('settled')
    expect(s.hands[0].result).toBe('lose')
    expect(s.bankroll).toBe(900)
  })
})

describe('splits and insurance', () => {
  it('splits into two hands that each draw and settle', () => {
    let s = dealWith(['8', '6', '8', '10', '3', '10']) // 8,8 vs 6/10(16)
    expect(legalActions(s)).toContain('split')
    s = gameReducer(s, { type: 'PLAY', action: 'split' })
    expect(s.hands).toHaveLength(2)
    expect(s.bankroll).toBe(800)
    expect(legalActions(s)).not.toContain('surrender')
    s = gameReducer(s, { type: 'PLAY', action: 'stand' }) // 8,3 = 11 (bad play, fine)
    s = gameReducer(s, { type: 'PLAY', action: 'stand' }) // 8,10 = 18
    s = finishDealer(s) // dealer 16 + 2 = 18
    expect(s.hands.map((h) => h.result)).toEqual(['lose', 'push'])
    expect(s.bankroll).toBe(900)
  })

  it('split aces get one card each', () => {
    let s = dealWith(['A', '9', 'A', '8', 'K', '5'])
    s = gameReducer(s, { type: 'PLAY', action: 'split' })
    expect(s.hands.every((h) => h.done && h.cards.length === 2)).toBe(true)
    s = finishDealer(s) // dealer 17
    expect(s.hands.map((h) => h.result)).toEqual(['win', 'lose']) // 21 (not blackjack) and 16
    expect(s.bankroll).toBe(1000)
  })

  it('insurance pays 2:1 when the dealer has blackjack', () => {
    let s = dealWith(['10', 'A', '9', 'K'])
    expect(s.phase).toBe('insurance')
    s = gameReducer(s, { type: 'INSURANCE', take: true })
    expect(s.phase).toBe('settled')
    expect(s.bankroll).toBe(1000) // lose 100, insurance wins 100
  })
})

describe('free doubles and free splits', () => {
  const free = { ...DEFAULT_RULES, freeDoubles: true, freeSplits: true }

  it('a lost free double only costs the original bet', () => {
    let s = dealWith(['6', '10', '4', '9', '2'], 100, free) // 10 vs 19, draws 2 -> 12
    expect(legalActions(s)).toContain('double')
    s = gameReducer(s, { type: 'PLAY', action: 'double' })
    expect(s.bankroll).toBe(900) // nothing extra taken
    s = finishDealer(s)
    expect(s.hands[0].result).toBe('lose')
    expect(s.bankroll).toBe(900)
  })

  it('a won free double pays on both bets', () => {
    let s = dealWith(['6', '6', '5', '10', 'K'], 100, free) // 11 vs 16, draws K -> 21; dealer draws 2 -> 18
    s = gameReducer(s, { type: 'PLAY', action: 'double' })
    s = finishDealer(s)
    expect(s.hands[0].result).toBe('win')
    expect(s.bankroll).toBe(1200)
  })

  it('doubles a soft hand with real money', () => {
    let s = dealWith(['A', '6', '8', '10', '2'], 100, free) // soft 19 is not a free double
    s = gameReducer(s, { type: 'PLAY', action: 'double' })
    expect(s.bankroll).toBe(800)
  })

  it('a free split hand costs nothing when it loses and pays when it wins', () => {
    let s = dealWith(['8', '10', '8', '9', '10', '3'], 100, free) // 8,8 vs 19
    s = gameReducer(s, { type: 'PLAY', action: 'split' })
    expect(s.bankroll).toBe(900) // no money taken for the second hand
    s = gameReducer(s, { type: 'PLAY', action: 'stand' }) // 18 loses to 19
    s = finishDealer(gameReducer(s, { type: 'PLAY', action: 'stand' })) // 11 loses to 19
    expect(s.hands.map((h) => h.result)).toEqual(['lose', 'lose'])
    expect(s.bankroll).toBe(900) // lost only the original 100

    let w = dealWith(['8', '6', '8', '10', '10', '10', '9'], 100, free) // 8,8 vs 16
    w = gameReducer(w, { type: 'PLAY', action: 'split' })
    w = gameReducer(w, { type: 'PLAY', action: 'stand' }) // 18
    w = gameReducer(w, { type: 'PLAY', action: 'stand' }) // 18
    w = finishDealer(w) // dealer 16 + 9 = 25, busts
    expect(w.hands.map((h) => h.result)).toEqual(['win', 'win'])
    expect(w.bankroll).toBe(1200)
  })

  it('10s are never split for free', () => {
    const s = dealWith(['10', '6', 'K', '10'], 100, free)
    s.bankroll = 0
    expect(legalActions(s)).not.toContain('split')
  })
})

describe('martingale', () => {
  it('doubles after each loss and resets after a win', () => {
    let s = dealWith(['9', 'K', '9', 'A']) // dealer blackjack: loss
    expect(s.lossStreak).toBe(1)
    s = gameReducer(s, { type: 'DEAL', newShoe: stacked(['10', '10', '6', '7']) })
    s = finishDealer(gameReducer(s, { type: 'PLAY', action: 'surrender' })) // loss
    expect(s.lossStreak).toBe(2)
    s = gameReducer(s, { type: 'DEAL', newShoe: stacked(['A', '9', 'K', '7']) }) // blackjack: win
    expect(s.lossStreak).toBe(0)
  })

  it('says what to bet and how long the bankroll lasts', () => {
    expect(martingaleAdvice(10, { lossStreak: 3, martingaleNext: 80, bankroll: 1000 })).toEqual({ bet: 80, streak: 3, betsCovered: 3, biggestBet: 320 }) // 80+160+320 = 560
    expect(martingaleAdvice(10, { lossStreak: 0, bankroll: 1000 }).betsCovered).toBe(6) // 10..320 = 630
    expect(martingaleAdvice(10, { lossStreak: 7, martingaleNext: 1280, bankroll: 1000 }).betsCovered).toBe(0) // $1,280 > bankroll
  })

  it('doubles the bet that lost, not the base bet', () => {
    const base = 10
    let s = gameReducer(initialState(), { type: 'ADD_CHIP', amount: 50 })
    s = gameReducer(s, { type: 'DEAL', newShoe: stacked(['9', 'K', '9', 'A']) }) // $50 loses to dealer blackjack
    expect(martingaleAdvice(base, s).bet).toBe(100)
    s = gameReducer(s, { type: 'CLEAR_BET' })
    s = gameReducer(s, { type: 'ADD_CHIP', amount: 100 })
    s = gameReducer(s, { type: 'DEAL', newShoe: stacked(['10', '10', '7', '7']) })
    s = finishDealer(gameReducer(s, { type: 'PLAY', action: 'stand' })) // 17 v 17: push
    expect(martingaleAdvice(base, s).bet).toBe(100)
    s = gameReducer(s, { type: 'DEAL', newShoe: stacked(['A', '9', 'K', '7']) }) // blackjack: win
    expect(martingaleAdvice(base, s).bet).toBe(base)
  })
})

describe('dealer 22 pushes', () => {
  const push22 = { ...DEFAULT_RULES, push22: true }

  it('turns a dealer 22 into a push for hands still in play', () => {
    let s = dealWith(['10', '6', '8', '10', '6'], 100, push22) // 18 vs 16, dealer draws 6 -> 22
    s = finishDealer(gameReducer(s, { type: 'PLAY', action: 'stand' }))
    expect(s.hands[0].result).toBe('push')
    expect(s.bankroll).toBe(1000)
  })

  it('still pays when the dealer busts past 22', () => {
    let s = dealWith(['10', '6', '8', '10', '7'], 100, push22) // dealer 16 + 7 = 23
    s = finishDealer(gameReducer(s, { type: 'PLAY', action: 'stand' }))
    expect(s.hands[0].result).toBe('win')
  })

  it('still pays a blackjack', () => {
    const s = dealWith(['A', '6', 'K', '10'], 100, push22)
    expect(s.hands[0].result).toBe('blackjack')
    expect(s.bankroll).toBe(1150)
  })
})

describe('dealer plays out', () => {
  it('draws to completion even after you bust, without changing the loss', () => {
    let s = dealWith(['10', '6', '6', '10', 'K', '5']) // 16 vs 16, hit K -> bust; dealer then draws 5 -> 21
    s = gameReducer(s, { type: 'PLAY', action: 'hit' })
    expect(s.phase).toBe('dealer')
    s = finishDealer(s)
    expect(s.dealer).toHaveLength(3)
    expect(s.hands[0].result).toBe('bust')
    expect(s.bankroll).toBe(900)
  })
})
