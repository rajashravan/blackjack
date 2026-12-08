export interface Rules {
  decks: number
  /** Dealer hits soft 17 (H17) instead of standing (S17). */
  hitSoft17: boolean
  doubleAfterSplit: boolean
  /** Late surrender: give up half the bet on the first two cards, after the dealer checks for blackjack. */
  surrender: boolean
  /** Blackjack payout as a multiple of the bet: 1.5 for 3:2, 1.2 for 6:5. */
  blackjackPays: number
  /** Free Bet style: the house funds doubles on two-card hard 9, 10 and 11. */
  freeDoubles: boolean
  /** Free Bet style: the house funds splits of any pair except 10-value cards. */
  freeSplits: boolean
  /** Free Bet style: when the dealer finishes on exactly 22, every hand still in play pushes (blackjacks still pay). */
  push22: boolean
  maxHands: number
  /** Fraction of the shoe dealt before reshuffling. */
  penetration: number
}

export const DEFAULT_RULES: Rules = {
  decks: 6,
  hitSoft17: false,
  doubleAfterSplit: true,
  surrender: true,
  blackjackPays: 1.5,
  freeDoubles: false,
  freeSplits: false,
  push22: false,
  maxHands: 4,
  penetration: 0.75,
}

export function rulesSummary(r: Rules): string {
  return [
    `${r.decks} deck${r.decks > 1 ? 's' : ''}`,
    r.hitSoft17 ? 'Dealer hits soft 17' : 'Dealer stands on soft 17',
    r.doubleAfterSplit ? 'Double after split' : 'No double after split',
    r.surrender ? 'Late surrender' : 'No surrender',
    r.blackjackPays === 1.5 ? 'Blackjack pays 3:2' : 'Blackjack pays 6:5',
    ...(r.freeDoubles ? ['Free doubles on 9–11'] : []),
    ...(r.freeSplits ? ['Free splits'] : []),
    ...(r.push22 ? ['Dealer 22 pushes'] : []),
  ].join(' · ')
}
