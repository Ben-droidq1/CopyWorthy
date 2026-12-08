import type { Copyability } from '../types'
import { ArrowUpRightIcon } from './Icons'
import { EquityCurve } from './EquityCurve'
import { PnlBars } from './PnlBars'

interface CopyabilityPanelProps {
  copyability: Copyability
  idPrefix?: string
}

export function CopyabilityPanel({
  copyability,
  idPrefix = 'report',
}: CopyabilityPanelProps) {
  const {
    verdict,
    verdictTone,
    edgeRetained,
    delaySeconds,
    slippageBps,
    note,
    traderTotalPnl,
    followerTotalPnl,
    traderCurve,
    followerCurve,
  } = copyability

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
        <PnlBars
          trader={traderTotalPnl}
          follower={followerTotalPnl}
          edgeRetained={edgeRetained}
        />
      </div>

      <EquityCurve traderCurve={traderCurve} followerCurve={followerCurve} />

      <p className="copy-panel__note">{note}</p>

      <div className="copy-panel__assumptions">
        <span>{delaySeconds}s delay</span>
        <span>{(slippageBps / 100).toFixed(2)}% slippage</span>
        <span>same leverage</span>
        <span>10k stake</span>
      </div>

      <a href="#how-it-works" className="copy-panel__link">
        How we model this
        <ArrowUpRightIcon size={13} />
      </a>
    </section>
  )
}
