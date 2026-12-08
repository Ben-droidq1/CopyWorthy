import { shortAddress } from '../lib/format'

interface ReportSkeletonProps {
  address: string | null
}

export function ReportSkeleton({ address }: ReportSkeletonProps) {
  return (
    <div
      className="report-card report-card--skeleton"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="report-summary">
        <header className="rs-head">
          <div className="rs-ident">
            <p className="eyebrow">
              Wallet report
              <span className="eyebrow__sep" aria-hidden="true">/</span>
              Reading the full history
            </p>
            <div className="skeleton skeleton--title" />
            <div className="skeleton skeleton--address" />
            <div className="skeleton__status">
              <span className="spinner" aria-hidden="true" />
              <span>
                Scoring {address ? shortAddress(address) : 'wallet'} — this takes
                a moment.
              </span>
            </div>
          </div>
          <div className="rs-grade rs-grade--skeleton">
            <div className="skeleton skeleton--grade" />
            <div className="skeleton skeleton--rank" />
          </div>
        </header>

        <div className="skeleton skeleton--verdict" />
        <div className="skeleton skeleton--flags" />
        <div className="rs-tiles rs-tiles--skeleton">
          {Array.from({ length: 3 }, (_, index) => (
            <div className="rs-tile" key={index}>
              <div className="skeleton skeleton--label" />
              <div className="skeleton skeleton--tile" />
            </div>
          ))}
        </div>
        <div className="skeleton skeleton--pnl" />
      </div>
    </div>
  )
}
