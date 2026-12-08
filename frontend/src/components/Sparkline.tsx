interface SparklineProps {
  values: number[]
  label: string
  width?: number
  height?: number
}

export function Sparkline({
  values,
  label,
  width = 76,
  height = 24,
}: SparklineProps) {
  if (values.length < 2) return null

  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const padding = 2
  const stepX = (width - padding * 2) / (values.length - 1)
  const points = values.map((value, index) => {
    const x = padding + index * stepX
    const y = padding + (1 - (value - min) / range) * (height - padding * 2)
    return [x, y] as const
  })
  const linePath = points
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ')
  const areaPath = `${linePath} L${points[points.length - 1][0].toFixed(1)},${height} L${points[0][0].toFixed(1)},${height} Z`
  const positive = values[values.length - 1] >= 0
  const tone = positive ? 'positive' : 'negative'

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`sparkline sparkline--${tone}`}
      role="img"
      aria-label={label}
    >
      <path d={areaPath} fill="currentColor" opacity="0.1" />
      <path
        d={linePath}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx={points[points.length - 1][0]}
        cy={points[points.length - 1][1]}
        r="2"
        fill="currentColor"
      />
    </svg>
  )
}
