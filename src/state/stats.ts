import type { Category } from '../engine/strategy'

export type Choice = 'hit' | 'stand' | 'double' | 'split' | 'surrender' | 'insurance' | 'no-insurance'
export type Grade = 'correct' | 'close' | 'mistake'
export type DecisionCategory = Category | 'insurance'

export interface Decision {
  t: number
  category: DecisionCategory
  label: string
  chosen: Choice
  best: Choice
  /** EV given up versus the best play, in bet units. */
  evLoss: number
  grade: Grade
  bet: number
}

export interface Stats {
  decisions: number
  correct: number
  close: number
  evLost: number
  /** EV lost in dollars (evLoss × bet). */
  dollarsLost: number
  byCategory: Record<DecisionCategory, { n: number; correct: number }>
  mistakes: Decision[]
  streak: number
  bestStreak: number
  hands: number
  net: number
}

/** A choice within this many bet units of the best counts as a close call, not a mistake. */
export const CLOSE_CALL = 0.005

export function emptyStats(): Stats {
  return {
    decisions: 0,
    correct: 0,
    close: 0,
    evLost: 0,
    dollarsLost: 0,
    byCategory: { hard: { n: 0, correct: 0 }, soft: { n: 0, correct: 0 }, pair: { n: 0, correct: 0 }, insurance: { n: 0, correct: 0 } },
    mistakes: [],
    streak: 0,
    bestStreak: 0,
    hands: 0,
    net: 0,
  }
}

export function gradeOf(evLoss: number): Grade {
  if (evLoss < 1e-9) return 'correct'
  if (evLoss < CLOSE_CALL) return 'close'
  return 'mistake'
}

export function recordDecision(s: Stats, d: Decision): Stats {
  const ok = d.grade !== 'mistake'
  const cat = s.byCategory[d.category]
  const streak = ok ? s.streak + 1 : 0
  return {
    ...s,
    decisions: s.decisions + 1,
    correct: s.correct + (d.grade === 'correct' ? 1 : 0),
    close: s.close + (d.grade === 'close' ? 1 : 0),
    evLost: s.evLost + d.evLoss,
    dollarsLost: s.dollarsLost + d.evLoss * d.bet,
    byCategory: { ...s.byCategory, [d.category]: { n: cat.n + 1, correct: cat.correct + (ok ? 1 : 0) } },
    mistakes: d.grade === 'mistake' ? [d, ...s.mistakes].slice(0, 40) : s.mistakes,
    streak,
    bestStreak: Math.max(s.bestStreak, streak),
  }
}

export function recordHand(s: Stats, net: number): Stats {
  return { ...s, hands: s.hands + 1, net: s.net + net }
}

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}

export function saveJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable: preferences just won't persist */
  }
}
