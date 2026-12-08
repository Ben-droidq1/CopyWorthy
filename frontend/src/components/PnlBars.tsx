import { formatSignedUsd } from '../lib/format'

interface PnlBarsProps {
  trader: number
  follower: number
  /** When provided, shows how much of the edge survives copying. */
  edgeRetained?: number
  className?: string
}

function barWidth(value: number, max: number): string {
  if (max <= 0) return '0%'
  return `${Math.max(2, (Math.abs(value) / max) * 100)}%`
}

function gapTone(edgeRetained: number | undefined, gap: number): 'good' | 'warn' | 'bad' {
  if (edgeRetained === undefined) return gap >= 0 ? 'good' : 'bad'
  if (edgeRetained >= 0.7) return 'good'
  if (edgeRetained >= 0.4) return 'warn'
  return 'bad'
}

/**
 * Two bars on one scale: the trader's PnL and the follower's PnL after delay
 * and slippage. Same starting stake, so the length difference is the copy gap.
 */
export function PnlBars({ trader, follower, edgeRetained, className }: PnlBarsProps) {
  const max = Math.max(Math.abs(trader), Math.abs(follower), 1)
  const gap = follower - trader
  const tone = gapTone(edgeRetained, gap)

  return (
    <div className={`pnl-bars ${className ?? ''}`}>
      <div className="pnl-bars__head">
        <span className="pnl-bars__eyebrow">Trader vs follower</span>
        <span className={`pnl-bars__gap pnl-bars__gap--${tone}`}>
          {formatSignedUsd(gap)} gap
          {edgeRetained !== undefined
            ? ` \u00b7 ${Math.round(edgeRetained * 100)}% kept`
            : ''}
        </span>
      </div>

      <div className="pnl-bars__rows">
        <div className="pnl-bars__row">
          <span className="pnl-bars__label">Trader</span>
          <span
            className="pnl-bars__track"
            role="img"
            aria-label={`Trader PnL ${formatSignedUsd(trader)}`}
          >
            <span
              className={`pnl-bars__fill ${trader >= 0 ? 'is-up' : 'is-down'}`}
              style={{ width: barWidth(trader, max) }}
            />
          </span>
          <span className={`pnl-bars__value ${trader >= 0 ? 'is-up' : 'is-down'}`}>
            {formatSignedUsd(trader)}
          </span>
        </div>

        <div className="pnl-bars__row">
          <span className="pnl-bars__label">Follower</span>
          <span
            className="pnl-bars__track"
            role="img"
            aria-label={`Follower PnL ${formatSignedUsd(follower)}`}
          >
            <span
              className={`pnl-bars__fill ${follower >= 0 ? 'is-up' : 'is-down'}`}
              style={{ width: barWidth(follower, max) }}
            />
          </span>
          <span className={`pnl-bars__value ${follower >= 0 ? 'is-up' : 'is-down'}`}>
            {formatSignedUsd(follower)}
          </span>
        </div>
      </div>
    </div>
  )
}
