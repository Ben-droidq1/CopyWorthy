import { shortAddress } from '../lib/format'
import { useApp } from '../store/AppStore'
import { ArrowRightIcon } from './Icons'

export function ReportError() {
  const { error, wallet, retryScore } = useApp()

  return (
    <div className="report-card report-card--error" role="alert">
      <div className="report-error">
        <span className="report-error__mark" aria-hidden="true">
          !
        </span>
        <p className="eyebrow">Report failed</p>
        <h2>No score for this wallet.</h2>
        <p className="report-error__message">
          {error ?? 'The wallet could not be scored right now. Please try again.'}
        </p>
        {wallet && (
          <p className="report-error__address">
            Attempted: <span>{shortAddress(wallet, 8, 6)}</span>
          </p>
        )}
        <div className="report-error__actions">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              void retryScore()
            }}
          >
            Try again
            <ArrowRightIcon size={15} />
          </button>
          <a href="#score" className="btn btn--ghost">
            Score another wallet
          </a>
        </div>
      </div>
    </div>
  )
}
