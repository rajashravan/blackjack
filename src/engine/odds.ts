import type { Rules } from './rules'

/**
 * Exact expected-value engine.
 *
 * Card probabilities come from a fresh shoe of `rules.decks` decks minus the cards
 * visible on the table. Within one calculation those probabilities stay fixed (the
 * standard "infinite deck after removal" approximation), which is within a few
 * hundredths of a percent of a full composition-dependent calculation for a shoe game.
 */

export type Action = 'hit' | 'stand' | 'double' | 'split' | 'surrender'
export const ACTION_ORDER: Action[] = ['hit', 'stand', 'double', 'split', 'surrender']

/** Probability of each card value, index 1..10 (index 0 unused). */
export type Probs = number[]

export interface Outcome {
  win: number
  push: number
  lose: number
  /** Expected profit in units of the original bet. */
  ev: number
  /** Probability the hand ends busted under this line of play. */
  bust: number
}

/** Dealer final totals: index 0..4 = 17..21, index 5 = bust (any), index 6 = busted on exactly 22 (part of index 5). */
export type DealerDist = number[]

export function compositionProbs(decks: number, removed: number[]): Probs {
  const counts = new Array(11).fill(0)
  for (let v = 1; v <= 9; v++) counts[v] = 4 * decks
  counts[10] = 16 * decks
  for (const v of removed) counts[v] = Math.max(0, counts[v] - 1)
  const total = counts.reduce((a, b) => a + b, 0)
  return counts.map((c) => c / total)
}

function totalOf(hard: number, ace: boolean): { total: number; soft: boolean } {
  const soft = ace && hard + 10 <= 21
  return { total: soft ? hard + 10 : hard, soft }
}

/** Distribution of the dealer's final total given the upcard, assuming the dealer peeked and has no blackjack. */
export function dealerDistribution(up: number, p: Probs, hitSoft17: boolean, peeked = true): DealerDist {
  const memo = new Map<number, DealerDist>()
  const from = (hard: number, ace: boolean): DealerDist => {
    const key = hard * 2 + (ace ? 1 : 0)
    const cached = memo.get(key)
    if (cached) return cached
    const { total, soft } = totalOf(hard, ace)
    let dist: DealerDist
    if (total > 21) {
      dist = [0, 0, 0, 0, 0, 1, total === 22 ? 1 : 0]
    } else if (total > 17 || (total === 17 && !(soft && hitSoft17))) {
      dist = [0, 0, 0, 0, 0, 0, 0]
      dist[total - 17] = 1
    } else {
      dist = [0, 0, 0, 0, 0, 0, 0]
      for (let v = 1; v <= 10; v++) {
        if (p[v] === 0) continue
        const sub = from(hard + v, ace || v === 1)
        for (let i = 0; i < 7; i++) dist[i] += p[v] * sub[i]
      }
    }
    memo.set(key, dist)
    return dist
  }

  // Hole card: excluded from making blackjack once the dealer has peeked.
  const q = p.slice()
  if (peeked && up === 1) q[10] = 0
  if (peeked && up === 10) q[1] = 0
  const qs = q.reduce((a, b) => a + b, 0)
  const result: DealerDist = [0, 0, 0, 0, 0, 0, 0]
  for (let v = 1; v <= 10; v++) {
    if (q[v] === 0) continue
    const sub = from(up + v, up === 1 || v === 1)
    for (let i = 0; i < 7; i++) result[i] += (q[v] / qs) * sub[i]
  }
  return result
}

function standOutcome(total: number, d: DealerDist, push22: boolean): Outcome {
  if (total > 21) return { win: 0, push: 0, lose: 1, ev: -1, bust: 1 }
  let win = push22 ? d[5] - d[6] : d[5]
  let push = push22 ? d[6] : 0
  for (let i = 0; i < 5; i++) {
    const dt = 17 + i
    if (dt < total) win += d[i]
    else if (dt === total) push += d[i]
  }
  const lose = Math.max(0, 1 - win - push)
  return { win, push, lose, ev: win - lose, bust: 0 }
}

const ZERO: Outcome = { win: 0, push: 0, lose: 0, ev: 0, bust: 0 }

function addScaled(acc: Outcome, o: Outcome, k: number): Outcome {
  return {
    win: acc.win + k * o.win,
    push: acc.push + k * o.push,
    lose: acc.lose + k * o.lose,
    ev: acc.ev + k * o.ev,
    bust: acc.bust + k * o.bust,
  }
}

/** Per-situation calculator: one dealer upcard, one set of card probabilities. */
class Calc {
  private bestMemo = new Map<number, Outcome>()
  private hitMemo = new Map<number, Outcome>()
  readonly dealer: DealerDist

  constructor(
    readonly p: Probs,
    up: number,
    readonly rules: Rules,
  ) {
    this.dealer = dealerDistribution(up, p, rules.hitSoft17)
  }

  stand(hard: number, ace: boolean): Outcome {
    return standOutcome(totalOf(hard, ace).total, this.dealer, this.rules.push22)
  }

  /** Best of stand/hit from this point (no doubling once you've hit). */
  bestAfterDraw(hard: number, ace: boolean): Outcome {
    const key = hard * 2 + (ace ? 1 : 0)
    const cached = this.bestMemo.get(key)
    if (cached) return cached
    const { total } = totalOf(hard, ace)
    let out: Outcome
    if (total > 21) out = { win: 0, push: 0, lose: 1, ev: -1, bust: 1 }
    else if (total === 21) out = this.stand(hard, ace)
    else {
      const s = this.stand(hard, ace)
      const h = this.hit(hard, ace)
      out = h.ev > s.ev ? h : s
    }
    this.bestMemo.set(key, out)
    return out
  }

  hit(hard: number, ace: boolean): Outcome {
    const key = hard * 2 + (ace ? 1 : 0)
    const cached = this.hitMemo.get(key)
    if (cached) return cached
    let out = ZERO
    for (let v = 1; v <= 10; v++) {
      if (this.p[v] === 0) continue
      out = addScaled(out, this.bestAfterDraw(hard + v, ace || v === 1), this.p[v])
    }
    this.hitMemo.set(key, out)
    return out
  }

  /** Double down. On a free double the house funds the second bet, so a loss costs only the original bet. */
  double(hard: number, ace: boolean, free = false): Outcome {
    let out = ZERO
    for (let v = 1; v <= 10; v++) {
      if (this.p[v] === 0) continue
      out = addScaled(out, this.stand(hard + v, ace || v === 1), this.p[v])
    }
    return { ...out, ev: free ? 2 * out.win - out.lose : 2 * out.ev }
  }

  isFreeDouble(hard: number, ace: boolean): boolean {
    const { total, soft } = totalOf(hard, ace)
    return this.rules.freeDoubles && !soft && total >= 9 && total <= 11
  }

  /**
   * Split a pair of `pairValue`. Outcome probabilities are per hand; `ev` covers both hands.
   * Resplits are not modeled in the EV (a small undercount for 2s, 3s, 6s, 7s, 8s, 9s).
   * On a free split the second hand is house money: its losses cost nothing, so its EV is `ev + lose`.
   */
  split(pairValue: number, free = false): Outcome {
    const ace = pairValue === 1
    let perHand = ZERO
    for (let v = 1; v <= 10; v++) {
      if (this.p[v] === 0) continue
      const hard = pairValue + v
      const handAce = ace || v === 1
      let o: Outcome
      if (ace) {
        o = this.stand(hard, handAce) // split Aces get one card each
      } else {
        const options = [this.stand(hard, handAce), this.hit(hard, handAce)]
        if (this.isFreeDouble(hard, handAce)) options.push(this.double(hard, handAce, true))
        else if (this.rules.doubleAfterSplit) options.push(this.double(hard, handAce))
        o = options.reduce((a, b) => (b.ev > a.ev ? b : a))
        if (totalOf(hard, handAce).total === 21) o = this.stand(hard, handAce)
      }
      perHand = addScaled(perHand, o, this.p[v])
    }
    return { ...perHand, ev: 2 * perHand.ev + (free ? perHand.lose : 0) }
  }
}

export interface HandInput {
  /** Card values 1..10 of the hand being played. */
  values: number[]
  upcard: number
  /** Every card value visible on the table (all player hands + dealer upcard). */
  visible: number[]
  legal: Action[]
  rules: Rules
}

export interface Analysis {
  outcomes: Partial<Record<Action, Outcome>>
  best: Action
  /** Second-best legal action, if any. */
  runnerUp?: Action
  dealer: DealerDist
  nextCard: Probs
  /** Chance the very next card busts you. */
  bustIfHit: number
  total: number
  soft: boolean
  pairValue?: number
  /** Chance the dealer busts in a way that pays you (with push 22, a dealer 22 pushes instead). */
  dealerBustPays: number
  /** Doubling this hand is on the house. */
  freeDouble: boolean
  /** Splitting this hand is on the house. */
  freeSplit: boolean
}

export function analyzeHand(input: HandInput): Analysis {
  const { values, upcard, visible, legal, rules } = input
  const p = compositionProbs(rules.decks, visible)
  const calc = new Calc(p, upcard, rules)
  const hard = values.reduce((a, b) => a + b, 0)
  const ace = values.includes(1)
  const { total, soft } = totalOf(hard, ace)
  const pairValue = values.length === 2 && values[0] === values[1] ? values[0] : undefined
  const freeDouble = values.length === 2 && calc.isFreeDouble(hard, ace)
  const freeSplit = rules.freeSplits && pairValue !== undefined && pairValue !== 10

  const outcomes: Partial<Record<Action, Outcome>> = {}
  for (const a of legal) {
    if (a === 'stand') outcomes.stand = calc.stand(hard, ace)
    if (a === 'hit') outcomes.hit = calc.hit(hard, ace)
    if (a === 'double') outcomes.double = calc.double(hard, ace, freeDouble)
    if (a === 'split' && pairValue !== undefined) outcomes.split = calc.split(pairValue, freeSplit)
    if (a === 'surrender') outcomes.surrender = { win: 0, push: 0, lose: 1, ev: -0.5, bust: 0 }
  }

  const ranked = (Object.keys(outcomes) as Action[]).sort((a, b) => outcomes[b]!.ev - outcomes[a]!.ev)

  let bustIfHit = 0
  for (let v = 1; v <= 10; v++) if (totalOf(hard + v, ace || v === 1).total > 21) bustIfHit += p[v]

  return {
    outcomes,
    best: ranked[0],
    runnerUp: ranked[1],
    dealer: calc.dealer,
    nextCard: p,
    bustIfHit,
    total,
    soft,
    pairValue,
    freeDouble,
    freeSplit,
    dealerBustPays: rules.push22 ? calc.dealer[5] - calc.dealer[6] : calc.dealer[5],
  }
}

export interface InsuranceAnalysis {
  /** Chance the dealer's hole card is worth 10. */
  dealerBlackjack: number
  /** EV of taking insurance, in units of the original bet (insurance costs half the bet). */
  ev: number
}

export function analyzeInsurance(visible: number[], rules: Rules): InsuranceAnalysis {
  const p = compositionProbs(rules.decks, visible)
  const p10 = p[10]
  return { dealerBlackjack: p10, ev: 0.5 * (3 * p10 - 1) }
}

/** How much worse (in bet units) a choice is than the best legal choice. */
export function evLoss(a: Analysis, chosen: Action): number {
  const best = a.outcomes[a.best]!.ev
  const got = a.outcomes[chosen]?.ev ?? best
  return Math.max(0, best - got)
}

/** Player edge over a full round with perfect basic strategy (negative = house edge). Ignores insurance. */
export function playerEdge(rules: Rules): number {
  const p = compositionProbs(rules.decks, [])
  let edge = 0
  for (let up = 1; up <= 10; up++) {
    const pBJ = up === 1 ? p[10] : up === 10 ? p[1] : 0
    for (let a = 1; a <= 10; a++) {
      for (let b = a; b <= 10; b++) {
        const pr = p[up] * p[a] * p[b] * (a === b ? 1 : 2)
        const playerBJ = (a === 1 && b === 10) || (a === 10 && b === 1)
        if (playerBJ) {
          edge += pr * (1 - pBJ) * rules.blackjackPays
          continue
        }
        const legal: Action[] = ['hit', 'stand', 'double']
        if (a === b) legal.push('split')
        if (rules.surrender) legal.push('surrender')
        const an = analyzeHand({ values: [a, b], upcard: up, visible: [a, b, up], legal, rules })
        edge += pr * (pBJ * -1 + (1 - pBJ) * an.outcomes[an.best]!.ev)
      }
    }
  }
  return edge
}
