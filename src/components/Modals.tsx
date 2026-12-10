import { type ReactNode, useEffect, useMemo } from 'react'
import { valueLabel } from '../engine/cards'
import type { Rules } from '../engine/rules'
import { ACTION_LABEL, buildChart, CHART_UPCARDS, pct, per100 } from '../engine/strategy'
import type { Stats } from '../state/stats'

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

const CODE: Record<string, string> = { hit: 'H', stand: 'S', double: 'D', split: 'P', surrender: 'R' }

export function StrategyChartModal({ rules, highlight, onClose }: { rules: Rules; highlight?: { row: string; up: number }; onClose: () => void }) {
  const rows = useMemo(() => buildChart(rules), [rules])
  const sections: { title: string; cat: string }[] = [
    { title: 'Hard totals', cat: 'hard' },
    { title: 'Soft totals (Ace counted as 11)', cat: 'soft' },
    { title: 'Pairs', cat: 'pair' },
  ]
  return (
    <Modal title="Basic strategy" onClose={onClose} wide>
      <p className="muted">
        The mathematically best play for every starting hand under your table's rules. Find your hand on the left and the dealer's upcard on top.
        {highlight && ' Your current hand is outlined.'}
      </p>
      <div className="legend">
        {(['hit', 'stand', 'double', 'split', 'surrender'] as const).map((a) => (
          <span key={a} className={`legend-item c-${CODE[a]}`}>
            <i>{CODE[a]}</i> {ACTION_LABEL[a]}
          </span>
        ))}
        <span className="legend-note">Can't double or surrender (after hitting)? Use the small letter.</span>
      </div>
      <div className="chart-grid">
        {sections.map((sec) => (
          <table key={sec.cat} className="chart">
            <caption>{sec.title}</caption>
            <thead>
              <tr>
                <th />
                {CHART_UPCARDS.map((u) => (
                  <th key={u}>{valueLabel(u)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows
                .filter((r) => r.category === sec.cat)
                .map((r) => (
                  <tr key={r.key} className={highlight?.row === r.key ? 'row-hl' : ''}>
                    <th>{r.label}</th>
                    {r.cells.map((c, i) => {
                      const code = CODE[c.best]
                      const hl = highlight?.row === r.key && highlight.up === CHART_UPCARDS[i]
                      return (
                        <td key={i} className={`c-${code} ${hl ? 'cell-hl' : ''}`} title={`${r.label} vs ${valueLabel(CHART_UPCARDS[i])}: ${ACTION_LABEL[c.best]}`}>
                          {code}
                          {(code === 'D' || code === 'R') && <sub>{c.fallback === 'hit' ? 'h' : 's'}</sub>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
            </tbody>
          </table>
        ))}
      </div>
    </Modal>
  )
}

export function StatsModal({ stats, onClose, onReset }: { stats: Stats; onClose: () => void; onReset: () => void }) {
  const cats: { key: keyof Stats['byCategory']; label: string }[] = [
    { key: 'hard', label: 'Hard hands' },
    { key: 'soft', label: 'Soft hands' },
    { key: 'pair', label: 'Pairs' },
    { key: 'insurance', label: 'Insurance' },
  ]
  const acc = stats.decisions ? (stats.correct + stats.close) / stats.decisions : 0
  return (
    <Modal title="Your progress" onClose={onClose} wide>
      <div className="stat-tiles">
        <Tile big={stats.decisions ? pct(acc) : '—'} label="decisions right" />
        <Tile big={String(stats.decisions)} label="decisions made" />
        <Tile big={`${stats.streak}`} label={`current streak (best ${stats.bestStreak})`} />
        <Tile big={`$${stats.dollarsLost.toFixed(2)}`} label="expected $ lost to mistakes" />
        <Tile big={`${stats.net >= 0 ? '+' : '−'}$${Math.abs(stats.net).toFixed(2)}`} label={`net over ${stats.hands} hand${stats.hands === 1 ? '' : 's'}`} />
      </div>
      <p className="footnote">
        Your net win/loss swings with luck. "Expected $ lost to mistakes" doesn't: it's what your wrong decisions cost you on average, and it's the number to drive to zero.
      </p>

      <h3 className="section-title">Accuracy by hand type</h3>
      <div className="cat-bars">
        {cats.map((c) => {
          const v = stats.byCategory[c.key]
          const a = v.n ? v.correct / v.n : 0
          return (
            <div key={c.key} className="cat-bar">
              <span className="cat-label">{c.label}</span>
              <span className="cat-track">
                <i style={{ width: `${a * 100}%` }} className={a >= 0.9 ? 'good' : a >= 0.75 ? 'ok' : 'weak'} />
              </span>
              <span className="cat-val">{v.n ? `${pct(a)} of ${v.n}` : '—'}</span>
            </div>
          )
        })}
      </div>

      <h3 className="section-title">Recent mistakes</h3>
      {stats.mistakes.length === 0 ? (
        <p className="muted">None yet. Keep it up.</p>
      ) : (
        <div className="mistake-list">
          {stats.mistakes.slice(0, 15).map((m, i) => (
            <div key={i} className="mistake">
              <b>{m.label}</b>
              <span>
                you {m.chosen === 'no-insurance' ? 'declined insurance' : m.chosen === 'insurance' ? 'took insurance' : `chose ${ACTION_LABEL[m.chosen as keyof typeof ACTION_LABEL].toLowerCase()}`}, best was{' '}
                <b>{m.best === 'no-insurance' ? 'decline' : m.best === 'insurance' ? 'insure' : ACTION_LABEL[m.best as keyof typeof ACTION_LABEL].toLowerCase()}</b>
              </span>
              <span className="neg">{per100(-m.evLoss)} / $100</span>
            </div>
          ))}
        </div>
      )}
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onReset}>
          Reset stats
        </button>
      </div>
    </Modal>
  )
}

function Tile({ big, label }: { big: string; label: string }) {
  return (
    <div className="tile">
      <span className="tile-big">{big}</span>
      <span className="tile-label">{label}</span>
    </div>
  )
}

export function SettingsModal({
  rules,
  houseEdge,
  onChange,
  onClose,
  onResetBankroll,
  midHand,
  martingale,
  martingaleBase,
  onMartingale,
  onMartingaleBase,
}: {
  martingale: boolean
  martingaleBase: number
  onMartingale: (on: boolean) => void
  onMartingaleBase: (base: number) => void
  rules: Rules
  houseEdge: number
  onChange: (r: Rules) => void
  onClose: () => void
  onResetBankroll: () => void
  midHand: boolean
}) {
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => onChange({ ...rules, [k]: v })
  return (
    <Modal title="Settings" onClose={onClose}>
      {midHand && <p className="warn">Changing rules now ends the current hand. Your bet is returned and the shoe is reshuffled.</p>}
      <div className="settings">
        <Setting label="Decks in the shoe" hint="Fewer decks are slightly better for you.">
          <div className="seg-control">
            {[1, 2, 4, 6, 8].map((d) => (
              <button key={d} className={rules.decks === d ? 'on' : ''} onClick={() => set('decks', d)}>
                {d}
              </button>
            ))}
          </div>
        </Setting>
        <Setting label="Soft 17" hint="Dealer hitting soft 17 costs you about 0.2%.">
          <div className="seg-control">
            <button className={!rules.hitSoft17 ? 'on' : ''} onClick={() => set('hitSoft17', false)}>
              Dealer stands
            </button>
            <button className={rules.hitSoft17 ? 'on' : ''} onClick={() => set('hitSoft17', true)}>
              Dealer hits
            </button>
          </div>
        </Setting>
        <Setting label="Blackjack pays" hint="6:5 costs about 1.4%. Walk away from those tables.">
          <div className="seg-control">
            <button className={rules.blackjackPays === 1.5 ? 'on' : ''} onClick={() => set('blackjackPays', 1.5)}>
              3 : 2
            </button>
            <button className={rules.blackjackPays === 1.2 ? 'on' : ''} onClick={() => set('blackjackPays', 1.2)}>
              6 : 5
            </button>
          </div>
        </Setting>
        <Setting label="Double after split">
          <Toggle on={rules.doubleAfterSplit} onChange={(v) => set('doubleAfterSplit', v)} />
        </Setting>
        <Setting label="Late surrender" hint="Give up half your bet instead of playing a bad hand.">
          <Toggle on={rules.surrender} onChange={(v) => set('surrender', v)} />
        </Setting>
        <Setting label="Free doubles" hint="The house funds doubles on a two-card hard 9, 10 or 11. Lose, and you only lose your original bet.">
          <Toggle on={rules.freeDoubles} onChange={(v) => set('freeDoubles', v)} />
        </Setting>
        <Setting label="Free splits" hint="The house funds splits of any pair except 10s. The new hand can win but never costs you.">
          <Toggle on={rules.freeSplits} onChange={(v) => set('freeSplits', v)} />
        </Setting>
        <Setting label="Dealer 22 pushes" hint="If the dealer busts with exactly 22, every hand still in play pushes. Blackjacks still pay. This is the catch that pays for free doubles and splits.">
          <Toggle on={rules.push22} onChange={(v) => set('push22', v)} />
        </Setting>
      </div>
      <div className="edge-readout">
        {houseEdge < 0 ? (
          <>
            House edge with perfect play: <b>{pct(-houseEdge, 2)}</b>
          </>
        ) : (
          <>
            Player edge with perfect play: <b className="pos">+{pct(houseEdge, 2)}</b>. These rules favor you.
          </>
        )}
      </div>
      <h3 className="section-title">Betting system</h3>
      <div className="settings">
        <Setting label="Martingale" hint="Shows what to bet: double after every loss, back to the base bet after a win. It can't beat the house edge. It trades lots of small wins for rare, huge losses.">
          <Toggle on={martingale} onChange={onMartingale} />
        </Setting>
        {martingale && (
          <Setting label="Base bet">
            <div className="seg-control">
              {[5, 10, 25, 50, 100].map((b) => (
                <button key={b} className={martingaleBase === b ? 'on' : ''} onClick={() => onMartingaleBase(b)}>
                  ${b}
                </button>
              ))}
            </div>
          </Setting>
        )}
      </div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onResetBankroll}>
          Reset bankroll to $1,000
        </button>
      </div>
    </Modal>
  )
}

function Setting({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="setting">
      <div>
        <div className="setting-label">{label}</div>
        {hint && <div className="muted small">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track" />
      {label && <span className="switch-label">{label}</span>}
    </label>
  )
}
