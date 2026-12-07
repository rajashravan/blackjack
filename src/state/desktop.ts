import { DEFAULT_RULES, type Rules } from '../engine/rules'
import { type GameState, STARTING_BANKROLL } from '../engine/game'
import { loadJSON, saveJSON } from './stats'

/** Bridge from electron/preload.cjs; absent in the browser build. */
export const desktop = (window as unknown as { desktop?: { openWidget: () => void; closeWidget: () => void; resizeWidget: (width: number) => void } }).desktop

export interface Prefs {
  beginner: boolean
  quiz: boolean
  rules: Rules
  bankroll: number
  widgetBet: number
  martingale: boolean
  martingaleBase: number
}

export const PREFS_KEY = 'bj.prefs.v1'

export function loadPrefs(): Prefs {
  const p = loadJSON<Prefs>(PREFS_KEY, { beginner: true, quiz: false, rules: DEFAULT_RULES, bankroll: STARTING_BANKROLL, widgetBet: 25, martingale: false, martingaleBase: 10 })
  // Fill in rules added since these prefs were saved.
  return { ...p, rules: { ...DEFAULT_RULES, ...p.rules } }
}

/** Merge into the saved prefs so the app and the widget don't overwrite each other's fields. */
export const savePrefs = (patch: Partial<Prefs>) => saveJSON(PREFS_KEY, { ...loadPrefs(), ...patch })

const GAME_KEY = 'bj.game.v1'

/** The live table (shoe, hands, bankroll), so the app and the widget can hand a game back and forth mid-hand. */
export function loadGame(): GameState | undefined {
  try {
    const raw = localStorage.getItem(GAME_KEY)
    if (!raw) return undefined
    const g = JSON.parse(raw) as GameState
    return { ...g, rules: { ...DEFAULT_RULES, ...g.rules } }
  } catch {
    return undefined
  }
}

export function saveGame(s: GameState) {
  try {
    localStorage.setItem(GAME_KEY, JSON.stringify(s))
  } catch {
    /* storage unavailable: switching modes just starts a fresh shoe */
  }
}
