import { describe, expect, it } from 'vitest'
import { analyzeHand, analyzeInsurance, compositionProbs, dealerDistribution, playerEdge } from './odds'
import { DEFAULT_RULES } from './rules'
import { buildChart } from './strategy'

const code = (best: string) =>
  ({ hit: 'H', stand: 'S', double: 'D', split: 'P', surrender: 'R' })[best]!

function chartStrings(rules = DEFAULT_RULES) {
  return Object.fromEntries(buildChart(rules).map((r) => [r.label, r.cells.map((c) => code(c.best)).join('')]))
}

describe('basic strategy chart (6 decks, S17, DAS, late surrender)', () => {
  // Published 6-deck S17 DAS LS chart; columns are dealer 2,3,4,5,6,7,8,9,10,A.
  const expected: Record<string, string> = {
    '5–8': 'HHHHHHHHHH',
    '9': 'HDDDDHHHHH',
    '10': 'DDDDDDDDHH',
    '11': 'DDDDDDDDDH',
    '12': 'HHSSSHHHHH',
    '13': 'SSSSSHHHHH',
    '14': 'SSSSSHHHHH',
    '15': 'SSSSSHHHRH',
    '16': 'SSSSSHHRRR',
    '17+': 'SSSSSSSSSS',
    'A,2': 'HHHDDHHHHH',
    'A,3': 'HHHDDHHHHH',
    'A,4': 'HHDDDHHHHH',
    'A,5': 'HHDDDHHHHH',
    'A,6': 'HDDDDHHHHH',
    'A,7': 'SDDDDSSHHH',
    'A,8': 'SSSSSSSSSS',
    'A,9': 'SSSSSSSSSS',
    '2,2': 'PPPPPPHHHH',
    '3,3': 'PPPPPPHHHH',
    '4,4': 'HHHPPHHHHH',
    '5,5': 'DDDDDDDDHH',
    '6,6': 'PPPPPHHHHH',
    '7,7': 'PPPPPPHHHH',
    '8,8': 'PPPPPPPPPP',
    '9,9': 'PPPPPSPPSS',
    '10,10': 'SSSSSSSSSS',
    'A,A': 'PPPPPPPPPP',
  }

  it('matches the published chart cell for cell', () => {
    const got = chartStrings()
    const diffs = Object.entries(expected)
      .filter(([k, v]) => got[k] !== v)
      .map(([k, v]) => `${k}: expected ${v} got ${got[k]}`)
    expect(diffs).toEqual([])
  })

  it('switches the dealer-hits-soft-17 cells', () => {
    const got = chartStrings({ ...DEFAULT_RULES, hitSoft17: true })
    expect(got['11'][9]).toBe('D') // double 11 vs A
    expect(got['A,8'][4]).toBe('D') // double soft 19 vs 6
    expect(got['17+'][9]).toBe('R') // surrender 17 vs A
  })
})

describe('odds', () => {
  it('gives a house edge near the known ~0.4% for these rules', () => {
    const edge = playerEdge(DEFAULT_RULES)
    expect(edge).toBeLessThan(-0.002)
    expect(edge).toBeGreaterThan(-0.007)
  })

  it('6:5 blackjack costs the player about 1.4% more', () => {
    const diff = playerEdge(DEFAULT_RULES) - playerEdge({ ...DEFAULT_RULES, blackjackPays: 1.2 })
    expect(diff).toBeGreaterThan(0.012)
    expect(diff).toBeLessThan(0.016)
  })

  it('dealer with a 6 busts about 42% of the time', () => {
    const d = dealerDistribution(6, compositionProbs(6, []), false)
    expect(d[5]).toBeGreaterThan(0.41)
    expect(d[5]).toBeLessThan(0.43)
    expect(d.slice(0, 6).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9) // index 6 (exactly 22) is part of bust
  })

  it('outcome probabilities sum to 1', () => {
    const a = analyzeHand({ values: [10, 6], upcard: 10, visible: [10, 6, 10], legal: ['hit', 'stand', 'double', 'surrender'], rules: DEFAULT_RULES })
    for (const o of Object.values(a.outcomes)) expect(o!.win + o!.push + o!.lose).toBeCloseTo(1, 9)
    expect(a.bustIfHit).toBeGreaterThan(0.6)
  })

  it('insurance is a losing bet off the top of a shoe', () => {
    const ins = analyzeInsurance([1, 10, 6], DEFAULT_RULES)
    expect(ins.ev).toBeLessThan(0)
    expect(ins.dealerBlackjack).toBeLessThan(1 / 3)
  })
})

describe('free bets', () => {
  const free = { ...DEFAULT_RULES, freeDoubles: true, freeSplits: true }

  it('a free double is worth 2×win − lose', () => {
    const a = analyzeHand({ values: [6, 5], upcard: 10, visible: [6, 5, 10], legal: ['hit', 'stand', 'double'], rules: free })
    const d = a.outcomes.double!
    expect(a.freeDouble).toBe(true)
    expect(d.ev).toBeCloseTo(2 * d.win - d.lose, 12)
    expect(a.best).toBe('double')
  })

  it('a free split adds back the second hand\'s losses', () => {
    const paid = analyzeHand({ values: [8, 8], upcard: 10, visible: [8, 8, 10], legal: ['hit', 'stand', 'split'], rules: { ...DEFAULT_RULES, freeSplits: false } })
    const freeSplit = analyzeHand({ values: [8, 8], upcard: 10, visible: [8, 8, 10], legal: ['hit', 'stand', 'split'], rules: { ...DEFAULT_RULES, freeSplits: true } })
    expect(freeSplit.outcomes.split!.ev).toBeCloseTo(paid.outcomes.split!.ev + paid.outcomes.split!.lose, 12)
  })

  it('free doubles and splits hand the player the edge', () => {
    expect(playerEdge(free)).toBeGreaterThan(0.03)
  })
})

describe('dealer 22 pushes', () => {
  it('tracks 22 as part of the dealer\'s busts', () => {
    const d = dealerDistribution(6, compositionProbs(6, []), false)
    expect(d[6]).toBeGreaterThan(0.08)
    expect(d[6]).toBeLessThan(d[5])
  })

  it('makes free doubles and splits a house game again', () => {
    const freeBet = { ...DEFAULT_RULES, freeDoubles: true, freeSplits: true, push22: true }
    expect(playerEdge(freeBet)).toBeLessThan(0)
    expect(playerEdge(freeBet)).toBeGreaterThan(-0.03)
    expect(playerEdge({ ...DEFAULT_RULES, push22: true })).toBeLessThan(-0.05) // push 22 alone is brutal
  })
})
