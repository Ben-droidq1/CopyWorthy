import type { Copyability } from '../types'
import { followerPnlFrom } from '../lib/report'
import { ArrowUpRightIcon } from './Icons'
import { EquityCurve } from './EquityCurve'
import { PnlBars } from './PnlBars'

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
        <PnlBars trader={pnl30d} follower={follower} edgeRetained={edgeRetained} />
      </div>

      <EquityCurve traderCurve={traderCurve} followerCurve={followerCurve} />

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
