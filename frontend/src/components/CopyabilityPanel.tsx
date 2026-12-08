import type { Copyability } from '../types'
import { formatPct, formatSignedUsd } from '../lib/format'
import { followerPnlFrom } from '../lib/report'
import { ArrowUpRightIcon } from './Icons'
import { EquityCurve } from './EquityCurve'

interface CopyabilityPanelProps {
  copyability: Copyability
  pnl30d: number
  idPrefix?: string
}

export function CopyabilityPanel({
  copyability,
  pnl30d,
  idPrefix = 'report',
}: CopyabilityPanelProps) {
  const {
    verdict,
    verdictTone,
    rawRoi,
    copyRoi,
    edgeRetained,
    delaySeconds,
    slippageBps,
    note,
    traderCurve,
    followerCurve,
  } = copyability

  const follower = followerPnlFrom(pnl30d, rawRoi, copyRoi)
  const gap = follower - pnl30d

  return (
    <section className="copy-panel" aria-labelledby={`${idPrefix}-copy-panel-title`}>
      <div className="copy-panel__head">
        <h3 id={`${idPrefix}-copy-panel-title`} className="copy-panel__title">
          Copy-ability
        </h3>
        <span className={`copy-panel__verdict copy-panel__verdict--${verdictTone}`}>
          {verdict}
        </span>
      </div>

      <div className="copy-panel__pnl">
        <div className="copy-panel__pnl-tile">
          <span className="copy-panel__label">Trader PnL</span>
          <span
            className={`copy-panel__pnl-value ${pnl30d >= 0 ? 'is-positive' : 'is-negative'}`}
          >
            {formatSignedUsd(pnl30d)}
          </span>
          <span className="copy-panel__pnl-sub">{formatPct(rawRoi, true)} ROI</span>
        </div>
        <div className="copy-panel__pnl-tile">
          <span className="copy-panel__label">Follower PnL</span>
          <span
            className={`copy-panel__pnl-value ${follower >= 0 ? 'is-positive' : 'is-negative'}`}
          >
            {formatSignedUsd(follower)}
          </span>
          <span className="copy-panel__pnl-sub">{formatPct(copyRoi, true)} after drag</span>
        </div>
        <div className="copy-panel__pnl-tile">
          <span className="copy-panel__label">Copy gap</span>
          <span
            className={`copy-panel__pnl-value ${gap >= 0 ? 'is-positive' : 'is-negative'}`}
          >
            {gap < 0 ? '−' : '+'}
            {formatSignedUsd(Math.abs(gap)).replace(/^[+−]/, '')}
          </span>
          <span className="copy-panel__pnl-sub">{edgeRetained}% edge kept</span>
        </div>
      </div>

      <EquityCurve traderCurve={traderCurve} followerCurve={followerCurve} />

      <div className="copy-panel__retained">
        <div className="copy-panel__retained-row">
          <span>Edge retained</span>
          <strong>{edgeRetained}%</strong>
        </div>
        <div
          className="copy-panel__track"
          role="img"
          aria-label={`${edgeRetained} percent of the raw edge survives copy execution`}
        >
          <span
            className="copy-panel__fill"
            style={{ width: `${edgeRetained}%` }}
          />
        </div>
      </div>

      <p className="copy-panel__note">{note}</p>

      <div className="copy-panel__assumptions">
        <span>{delaySeconds}s delay</span>
        <span>{(slippageBps / 100).toFixed(2)}% slippage</span>
        <span>no leverage</span>
        <span>5% max position</span>
      </div>

      <a href="#how-it-works" className="copy-panel__link">
        How we model this
        <ArrowUpRightIcon size={13} />
      </a>
    </section>
  )
}
