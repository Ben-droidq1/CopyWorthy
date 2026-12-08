import type { SubScores } from '../types'
import { SUB_SCORES } from '../lib/score'

interface RadarChartProps {
  subScores: SubScores
}

const WIDTH = 380
const HEIGHT = 326
const CENTER_X = 190
const CENTER_Y = 158
const RADIUS = 102
const LABEL_RADIUS = 129

const LABEL_OFFSETS: Record<string, { dx: number; dy: number }> = {
  profitability: { dx: 0, dy: -7 },
  consistency: { dx: 6, dy: 2 },
  risk: { dx: 6, dy: 8 },
  activity: { dx: -6, dy: 8 },
  copyability: { dx: -6, dy: 2 },
}

function angleFor(index: number): number {
  return -Math.PI / 2 + (index * 2 * Math.PI) / 5
}

function pointAt(angle: number, radius: number): [number, number] {
  return [
    CENTER_X + Math.cos(angle) * radius,
    CENTER_Y + Math.sin(angle) * radius,
  ]
}

function polygonPoints(radius: number): string {
  return Array.from({ length: 5 }, (_, index) => {
    const [x, y] = pointAt(angleFor(index), radius)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

export function RadarChart({ subScores }: RadarChartProps) {
  const dataPoints = SUB_SCORES.map((definition, index) => {
    const value = subScores[definition.key]
    const [x, y] = pointAt(angleFor(index), (value / 100) * RADIUS)
    return { x, y, value, definition, index }
  })
  const dataPolygon = dataPoints
    .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ')

  return (
    <svg
      className="radar"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Score breakdown radar. ${SUB_SCORES.map(
        (definition) => `${definition.label} ${subScores[definition.key]} out of 100`,
      ).join('. ')}.`}
    >
      <title>Score breakdown radar</title>
      <g className="radar__grid">
        {[0.25, 0.5, 0.75, 1].map((level) => (
          <polygon
            key={level}
            points={polygonPoints(RADIUS * level)}
            fill="none"
            className="radar__grid-ring"
          />
        ))}
        {SUB_SCORES.map((definition, index) => {
          const [x, y] = pointAt(angleFor(index), RADIUS)
          return (
            <line
              key={definition.key}
              x1={CENTER_X}
              y1={CENTER_Y}
              x2={x}
              y2={y}
              className="radar__axis"
            />
          )
        })}
      </g>

      <polygon points={dataPolygon} className="radar__data" />
      <polygon points={dataPolygon} fill="none" className="radar__data-line" />

      {dataPoints.map((point) => (
        <circle
          key={point.definition.key}
          cx={point.x}
          cy={point.y}
          r="3.4"
          className="radar__dot"
        />
      ))}

      {SUB_SCORES.map((definition, index) => {
        const angle = angleFor(index)
        const [rawX, rawY] = pointAt(angle, LABEL_RADIUS)
        const offset = LABEL_OFFSETS[definition.key]
        const x = rawX + offset.dx
        const y = rawY + offset.dy
        const cosine = Math.cos(angle)
        const anchor = cosine > 0.25 ? 'start' : cosine < -0.25 ? 'end' : 'middle'
        return (
          <g key={definition.key} className="radar__label">
            <text x={x} y={y} textAnchor={anchor}>
              {definition.shortLabel}
            </text>
            <text x={x} y={y + 14} textAnchor={anchor} className="radar__value">
              {subScores[definition.key]}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
