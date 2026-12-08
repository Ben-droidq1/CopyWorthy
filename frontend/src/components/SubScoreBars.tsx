import type { SubScores } from '../types'
import { SUB_SCORES } from '../lib/score'

interface SubScoreBarsProps {
  subScores: SubScores
}

export function SubScoreBars({ subScores }: SubScoreBarsProps) {
  return (
    <div className="subscore-list">
      {SUB_SCORES.map((definition) => {
        const value = subScores[definition.key]
        const contribution = (value * definition.weight) / 100
        return (
          <div className="subscore" key={definition.key}>
            <div className="subscore__top">
              <span className="subscore__label">{definition.label}</span>
              <span className="subscore__weight">{definition.weight}% weight</span>
              <span className="subscore__value">{value}</span>
            </div>
            <div
              className="subscore__track"
              role="img"
              aria-label={`${definition.label}: ${value} out of 100`}
            >
              <span
                className="subscore__fill"
                style={{ width: `${value}%` }}
              />
            </div>
            <span className="subscore__meta">
              Contributes {contribution.toFixed(1)} pts
            </span>
            <span className="subscore__note">{definition.description}</span>
          </div>
        )
      })}
    </div>
  )
}
