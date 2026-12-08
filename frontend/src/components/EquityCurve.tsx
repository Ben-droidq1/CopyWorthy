import { formatCompactUsd } from '../lib/format'

interface EquityCurveProps {
  traderCurve: number[]
  followerCurve: number[]
}

const WIDTH = 520
const HEIGHT = 196
const PAD_X = 10
const PAD_TOP = 18
const PAD_BOTTOM = 16

function pathFor(values: number[], min: number, max: number): string {
  if (values.length === 0) return ''
  const span = max - min || 1
  const stepX = values.length > 1 ? (WIDTH - PAD_X * 2) / (values.length - 1) : 0
  return values
    .map((value, index) => {
      const x = PAD_X + index * stepX
      const y =
        PAD_TOP + (1 - (value - min) / span) * (HEIGHT - PAD_TOP - PAD_BOTTOM)
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

export function EquityCurve({ traderCurve, followerCurve }: EquityCurveProps) {
  if (traderCurve.length < 2 && followerCurve.length < 2) return null

  const all = [...traderCurve, ...followerCurve, 0]
  const min = Math.min(...all)
  const max = Math.max(...all)
  const span = max - min || 1
  const zeroY =
    PAD_TOP + (1 - (0 - min) / span) * (HEIGHT - PAD_TOP - PAD_BOTTOM)
  const traderEnd = traderCurve[traderCurve.length - 1] ?? 0
  const followerEnd = followerCurve[followerCurve.length - 1] ?? 0

  return (
    <div className="equity">
      <div className="equity__head">
        <div>
          <span className="equity__eyebrow">Equity curve</span>
          <span className="equity__title">Cumulative PnL · tracked history</span>
        </div>
        <div className="equity__legend">
          <span className="equity__key equity__key--trader">Trader</span>
          <span className="equity__key equity__key--follower">Follower</span>
        </div>
      </div>

      <svg
        className="equity__chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Cumulative profit and loss over the tracked history. Trader finishes at ${formatCompactUsd(
          traderEnd,
        )}; follower finishes at ${formatCompactUsd(followerEnd)} after execution drag.`}
      >
        <line
          x1={PAD_X}
          y1={zeroY}
          x2={WIDTH - PAD_X}
          y2={zeroY}
          className="equity__zero"
        />
        {followerCurve.length > 1 && (
          <path
            d={pathFor(followerCurve, min, max)}
            className="equity__line equity__line--follower"
          />
        )}
        {traderCurve.length > 1 && (
          <path
            d={pathFor(traderCurve, min, max)}
            className="equity__line equity__line--trader"
          />
        )}
      </svg>

      <div className="equity__axis" aria-hidden="true">
        <span>Start</span>
        <span>Today</span>
      </div>
    </div>
  )
}
