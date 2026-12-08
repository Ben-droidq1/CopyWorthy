import type { Grade } from '../types'
import { gradeTone } from '../lib/score'

interface GradeBadgeProps {
  grade: Grade
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function GradeBadge({ grade, size = 'md', className }: GradeBadgeProps) {
  return (
    <span
      className={`grade-badge grade-badge--${gradeTone(grade)} grade-badge--${size} ${className ?? ''}`}
      aria-label={`Grade ${grade}`}
    >
      {grade}
    </span>
  )
}
