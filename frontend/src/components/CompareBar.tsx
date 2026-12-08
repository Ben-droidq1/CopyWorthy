import { useApp } from '../store/AppStore'
import { shortAddress } from '../lib/format'
import { CloseIcon } from './Icons'

export function CompareBar() {
  const {
    activeComparePair,
    compareOpen,
    openCompare,
    clearCompare,
    leaderboard,
    report,
  } = useApp()

  if (!activeComparePair || compareOpen) return null

  const nameFor = (address: string) => {
    if (report?.address.toLowerCase() === address.toLowerCase()) return report.label
    return (
      leaderboard.find(
        (entry) => entry.address.toLowerCase() === address.toLowerCase(),
      )?.label ?? shortAddress(address)
    )
  }

  const [first, second] = activeComparePair

  return (
    <div className="compare-bar" role="region" aria-label="Comparison ready">
      <div className="compare-bar__copy">
        <span className="compare-bar__eyebrow">Compare ready</span>
        <span className="compare-bar__wallets">
          <span>{nameFor(first)}</span>
          <span className="compare-bar__vs">vs</span>
          <span>{nameFor(second)}</span>
        </span>
      </div>
      <div className="compare-bar__actions">
        <button
          type="button"
          className="btn btn--acid btn--sm"
          onClick={() => openCompare(activeComparePair)}
        >
          Compare wallets
        </button>
        <button
          type="button"
          className="compare-bar__clear"
          onClick={clearCompare}
          aria-label="Clear comparison selection"
        >
          <CloseIcon size={15} />
        </button>
      </div>
    </div>
  )
}
