export type Suit = '♠' | '♥' | '♦' | '♣'
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K'

export interface Card {
  rank: Rank
  suit: Suit
  id: string
}

export const SUITS: Suit[] = ['♠', '♥', '♦', '♣']
export const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

/** Blackjack value of a rank, with the Ace counted as 1 (1..10). */
export function cardValue(card: Pick<Card, 'rank'>): number {
  if (card.rank === 'A') return 1
  if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') return 10
  return Number(card.rank)
}

export function isRed(card: Card): boolean {
  return card.suit === '♥' || card.suit === '♦'
}

export interface HandTotal {
  /** Best total, counting one Ace as 11 when that doesn't bust. */
  total: number
  /** Sum with every Ace counted as 1. */
  hard: number
  soft: boolean
}

export function handTotal(cards: Card[]): HandTotal {
  let hard = 0
  let hasAce = false
  for (const c of cards) {
    const v = cardValue(c)
    hard += v
    if (v === 1) hasAce = true
  }
  const soft = hasAce && hard + 10 <= 21
  return { total: soft ? hard + 10 : hard, hard, soft }
}

export function isBlackjack(cards: Card[]): boolean {
  return cards.length === 2 && handTotal(cards).total === 21
}

export function createShoe(decks: number, shoeNo: number): Card[] {
  const cards: Card[] = []
  let i = 0
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({ rank, suit, id: `${shoeNo}-${i++}` })
      }
    }
  }
  for (let j = cards.length - 1; j > 0; j--) {
    const k = Math.floor(Math.random() * (j + 1))
    ;[cards[j], cards[k]] = [cards[k], cards[j]]
  }
  return cards
}

export function valueLabel(v: number): string {
  return v === 1 ? 'A' : String(v)
}

/** "a 6", "an 8", "an Ace" — for sentences. */
export function upcardPhrase(v: number): string {
  if (v === 1) return 'an Ace'
  if (v === 8) return 'an 8'
  return `a ${v}`
}
