import { upcardPhrase, valueLabel } from './cards'
import type { Action, Analysis } from './odds'
import { analyzeHand } from './odds'
import type { Rules } from './rules'

export type Category = 'hard' | 'soft' | 'pair'

export interface ChartCell {
  best: Action
  /** What to do when the best move isn't allowed (double or surrender after hitting). */
  fallback: 'hit' | 'stand'
}

export interface ChartRow {
  key: string
  label: string
  category: Category
  cells: ChartCell[] // upcards 2..10, A
}

export const CHART_UPCARDS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1]

function cellFor(values: number[], up: number, rules: Rules, isPair: boolean): ChartCell {
  const legal: Action[] = ['hit', 'stand', 'double']
  if (isPair) legal.push('split')
  if (rules.surrender) legal.push('surrender')
  const a = analyzeHand({ values, upcard: up, visible: [...values, up], legal, rules })
  const fallback = a.outcomes.hit!.ev > a.outcomes.stand!.ev ? 'hit' : 'stand'
  return { best: a.best, fallback }
}

export function buildChart(rules: Rules): ChartRow[] {
  const rows: ChartRow[] = []
  const hardReps: Record<number, number[]> = {
    5: [2, 3], 6: [2, 4], 7: [2, 5], 8: [3, 5], 9: [4, 5], 10: [4, 6], 11: [5, 6],
    12: [10, 2], 13: [10, 3], 14: [10, 4], 15: [10, 5], 16: [10, 6], 17: [10, 7],
  }
  for (let t = 5; t <= 17; t++) {
    rows.push({
      key: `hard-${t}`,
      label: t === 17 ? '17+' : t === 5 ? '5–8' : String(t),
      category: 'hard',
      cells: CHART_UPCARDS.map((up) => cellFor(hardReps[t], up, rules, false)),
    })
    if (t === 5) t = 8
  }
  for (let x = 2; x <= 9; x++) {
    rows.push({
      key: `soft-${x + 11}`,
      label: `A,${x}`,
      category: 'soft',
      cells: CHART_UPCARDS.map((up) => cellFor([1, x], up, rules, false)),
    })
  }
  for (const v of [2, 3, 4, 5, 6, 7, 8, 9, 10, 1]) {
    rows.push({
      key: `pair-${v}`,
      label: `${valueLabel(v)},${valueLabel(v)}`,
      category: 'pair',
      cells: CHART_UPCARDS.map((up) => cellFor([v, v], up, rules, true)),
    })
  }
  return rows
}

/** Which chart row a hand belongs to. */
export function chartRowKey(values: number[], canSplit: boolean): string {
  if (values.length === 2 && values[0] === values[1] && canSplit) return `pair-${values[0]}`
  const hard = values.reduce((a, b) => a + b, 0)
  const ace = values.includes(1)
  if (ace && hard + 10 <= 21) {
    const softTotal = hard + 10
    if (softTotal >= 21) return 'hard-17'
    return `soft-${Math.max(13, softTotal)}`
  }
  if (hard <= 8) return 'hard-5'
  if (hard >= 17) return 'hard-17'
  return `hard-${hard}`
}

export function categoryOf(values: number[], canSplit: boolean): Category {
  if (values.length === 2 && values[0] === values[1] && canSplit) return 'pair'
  const hard = values.reduce((a, b) => a + b, 0)
  return values.includes(1) && hard + 10 <= 21 ? 'soft' : 'hard'
}

export function handLabel(a: Pick<Analysis, 'total' | 'soft' | 'pairValue'>, canSplit: boolean): string {
  if (a.pairValue !== undefined && canSplit) return `Pair of ${a.pairValue === 1 ? 'Aces' : `${a.pairValue}s`}`
  return `${a.soft ? 'Soft' : 'Hard'} ${a.total}`
}

export const ACTION_LABEL: Record<Action, string> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
  surrender: 'Surrender',
}

export const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`

/** EV in bet units → "+$4.20" / "−$15.40" per $100 bet. */
export function per100(ev: number): string {
  const v = ev * 100
  const abs = Math.abs(v)
  const s = abs >= 10 ? abs.toFixed(1) : abs.toFixed(2)
  if (abs < 0.005) return '$0.00'
  return `${v < 0 ? '−' : '+'}$${s}`
}

/** Plain-English reasons for the best move. */
export function explain(a: Analysis, up: number, canSplit: boolean): string[] {
  const lines: string[] = []
  const upP = upcardPhrase(up)
  const dBust = a.dealerBustPays
  const dealerMakes = 1 - dBust
  const p10 = a.nextCard[10]
  const o = a.outcomes
  const weakUp = up >= 2 && up <= 6
  const t = a.total

  switch (a.best) {
    case 'split':
      if (a.pairValue === 1)
        lines.push('Two Aces played together are only a soft 12. Split, and each Ace gets a 31% shot at a 10-value card for 21.')
      else if (a.pairValue === 8)
        lines.push('Two 8s make 16, the worst total in blackjack. Splitting trades one bad hand for two hands that each start at 8.')
      else if (weakUp)
        lines.push(`The dealer shows ${upP} and busts ${pct(dBust)} of the time. Splitting puts more money out while the dealer is weak.`)
      else lines.push(`Starting two hands from ${a.pairValue} beats playing ${t} as one hand.`)
      break
    case 'double':
      if (a.soft)
        lines.push(`Soft ${t} can't bust with one card, and the dealer busts ${pct(dBust)} of the time with ${upP}. Double your bet while you're the favorite.`)
      else
        lines.push(`${pct(p10)} of cards are worth 10, which would give you ${t + 10}. You win ${pct(o.double!.win)} of the time if you double, so put more money on a hand you're likely to win.`)
      break
    case 'surrender': {
      const other = a.runnerUp ? o[a.runnerUp]! : undefined
      lines.push(
        `${a.soft ? 'Soft' : 'Hard'} ${t} against ${upP} is a losing spot: you'd win only ${pct(other?.win ?? 0)} if you play it. That loses about ${per100(other?.ev ?? 0).replace('−', '')} per $100, while surrendering loses exactly $50.`,
      )
      break
    }
    case 'stand':
      if (t >= 17 && !a.soft)
        lines.push(`Hitting ${t} busts ${pct(a.bustIfHit)} of the time. Stand and make the dealer beat you.`)
      else if (a.soft)
        lines.push(`Soft ${t} is already a decent hand against ${upP}. Standing wins ${pct(o.stand!.win)} of the time.`)
      else
        lines.push(`The dealer shows ${upP} and busts ${pct(dBust)} of the time. Hitting ${t} busts ${pct(a.bustIfHit)}, so let the dealer take the risk.`)
      break
    case 'hit':
      if (!a.soft && t <= 11) lines.push(`You can't bust with one card from ${t}, so every card helps.`)
      else if (a.soft) lines.push(`Soft ${t} can't bust on the next card because the Ace can drop to 1. Take a free shot at a better hand.`)
      else if (!weakUp)
        lines.push(`The dealer ends on 17 or better ${pct(dealerMakes)} of the time with ${upP}. Standing on ${t} wins only ${pct(o.stand?.win ?? 0)}, so you need to improve, even though hitting busts ${pct(a.bustIfHit)}.`)
      else
        lines.push(`The dealer's ${up} isn't weak enough here. Hitting wins ${pct(o.hit!.win)} of the time, standing ${pct(o.stand?.win ?? 0)}.`)
      break
  }

  if (a.best === 'double' && a.freeDouble)
    lines.push("This double is free: the house puts up the extra bet, so if the hand loses you only lose your original bet.")
  if (a.best === 'split' && a.freeSplit)
    lines.push("This split is free: the second hand is the house's money. If it wins you collect, if it loses it costs you nothing.")

  if (a.runnerUp) {
    const gap = o[a.best]!.ev - o[a.runnerUp]!.ev
    if (gap < 0.02)
      lines.push(`Close call: ${ACTION_LABEL[a.best].toLowerCase()} is only ${per100(gap).replace('+', '')} per $100 better than ${ACTION_LABEL[a.runnerUp].toLowerCase()}.`)
  }

  const thumb = ruleOfThumb(a, canSplit)
  if (thumb) lines.push(thumb)
  return lines
}

function ruleOfThumb(a: Analysis, canSplit: boolean): string | undefined {
  if (a.pairValue !== undefined && canSplit && a.freeSplit)
    return 'Rule of thumb with free splits: split every pair you can. A free split is a free extra hand. The exception is 5s, which are often better doubled.'
  if (a.freeDouble) return 'Rule of thumb with free doubles: always double hard 9, 10 and 11. The extra bet can win but never lose.'
  if (a.pairValue !== undefined && canSplit) return 'Rule of thumb: always split Aces and 8s; never split 10s or 5s.'
  if (a.best === 'surrender') return 'Rule of thumb: surrender hard 16 against 9, 10 or Ace, and hard 15 against 10.'
  if (a.soft) return 'Rule of thumb: never stand on soft 17 or less. Soft 18 stands against 2, 7 and 8 and hits against 9, 10 and Ace.'
  if (a.total <= 8) return 'Rule of thumb: always hit 8 or less.'
  if (a.total <= 11) return 'Rule of thumb: double 11 against nearly anything, 10 against 2–9, and 9 against 3–6.'
  if (a.total <= 16) return 'Rule of thumb: stand on 12–16 when the dealer shows 2–6, and hit when they show 7 through Ace. Exception: hit 12 against 2 or 3.'
  return 'Rule of thumb: always stand on hard 17 or more.'
}
