import type { ScoredReport } from '../types'
import { CopyabilityPanel } from './CopyabilityPanel'
import { RadarChart } from './RadarChart'
import { RedFlags } from './RedFlags'
import { StatsGrid } from './StatsGrid'
import { SubScoreBars } from './SubScoreBars'
import { TradeList } from './TradeList'
import { ArrowRightIcon } from './Icons'

interface ReportDetailsProps {
  report: ScoredReport
  idPrefix?: string
  variant?: 'report' | 'compare'
  onCollapse?: () => void
  controlsId?: string
}

export function ReportDetails({
  report,
  idPrefix = 'report',
  variant = 'report',
  onCollapse,
  controlsId,
}: ReportDetailsProps) {
  return (
    <div
      className={`report-details ${
        variant === 'compare' ? 'report-details--compare' : ''
      }`}
    >
      <div className="report-details__body">
        <section
          className="panel breakdown"
          aria-labelledby={`${idPrefix}-breakdown-title`}
        >
          <div className="panel__head">
            <h3 id={`${idPrefix}-breakdown-title`} className="panel__title">
              Score breakdown
            </h3>
            <span className="panel__meta">5 weighted signals</span>
          </div>
          <div className="breakdown__grid">
            <div className="breakdown__radar">
              <RadarChart subScores={report.subScores} />
            </div>
            <SubScoreBars subScores={report.subScores} />
          </div>
        </section>

        <div className="report-details__side">
          <CopyabilityPanel
            copyability={report.copyability}
            pnl30d={report.stats.pnl30d}
            idPrefix={idPrefix}
          />
          <RedFlags flags={report.flags} idPrefix={idPrefix} />
        </div>
      </div>

      <StatsGrid stats={report.stats} idPrefix={idPrefix} />
      <TradeList
        trades={report.trades}
        totalTrades={report.stats.trades30d}
        idPrefix={idPrefix}
      />

      {onCollapse && (
        <div className="report-details__foot">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={onCollapse}
            aria-controls={controlsId}
            aria-expanded="false"
          >
            Show less
            <ArrowRightIcon size={14} className="is-up" />
          </button>
        </div>
      )}
    </div>
  )
}
