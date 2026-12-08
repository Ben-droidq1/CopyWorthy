import type { Grade } from '../types'
import { gradeTone } from '../lib/score'

interface GradeBadgeProps {
  grade: Grade | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function GradeBadge({ grade, size = 'md', className }: GradeBadgeProps) {
  if (!grade) {
    return (
      <span
        className={`grade-badge grade-badge--bad grade-badge--${size} grade-badge--empty ${className ?? ''}`}
        aria-label="Not enough data to grade"
      >
        —
      </span>
    )
  }

  return (
    <span
      className={`grade-badge grade-badge--${gradeTone(grade)} grade-badge--${size} ${className ?? ''}`}
      aria-label={`Grade ${grade}`}
    >
      {grade}
    </span>
  )
}
