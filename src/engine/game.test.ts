import { describe, expect, it } from 'vitest'
import type { Card, Rank } from './cards'
import { type GameState, gameReducer, initialState, legalActions } from './game'

// Deal order: player, dealer up, player, dealer hole, then draws.
function stacked(ranks: Rank[]): Card[] {
  const filler: Rank[] = Array(60).fill('2')
  return [...ranks, ...filler].map((rank, i) => ({ rank, suit: '♠', id: `t-${i}` }))
}

function dealWith(ranks: Rank[], bet = 100): GameState {
  let s = initialState()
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
    s = gameReducer(s, { type: 'PLAY', action: 'surrender' })
    expect(s.phase).toBe('settled')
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
