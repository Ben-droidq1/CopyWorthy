interface RankDeltaProps {
  delta: number
  className?: string
}

export function RankDelta({ delta, className }: RankDeltaProps) {
  if (delta === 0) {
    return (
      <span
        className={`rank-delta rank-delta--flat ${className ?? ''}`}
        title="No change since the last snapshot"
      >
        <span aria-hidden="true">—</span>
        <span className="sr-only">No rank change</span>
      </span>
    )
  }

  const up = delta > 0
  return (
    <span
      className={`rank-delta ${up ? 'rank-delta--up' : 'rank-delta--down'} ${className ?? ''}`}
      title={`${up ? 'Up' : 'Down'} ${Math.abs(delta)} places since the last snapshot`}
    >
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
      <span aria-hidden="true">{Math.abs(delta)}</span>
      <span className="sr-only">
        {up ? 'Up' : 'Down'} {Math.abs(delta)} {Math.abs(delta) === 1 ? 'place' : 'places'}
      </span>
    </span>
  )
}
