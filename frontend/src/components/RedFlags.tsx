import type { RedFlag } from '../types'
import { flagSeverityRank } from '../lib/score'
import { CheckIcon, PlusIcon } from './Icons'

interface RedFlagsProps {
  flags: RedFlag[]
  idPrefix?: string
}

export function RedFlags({ flags, idPrefix = 'report' }: RedFlagsProps) {
  const sorted = [...flags].sort(
    (a, b) => flagSeverityRank(a.severity) - flagSeverityRank(b.severity),
  )

  return (
    <section className="flags" aria-labelledby={`${idPrefix}-flags-title`}>
      <div className="flags__head">
        <h3 id={`${idPrefix}-flags-title`} className="flags__title">
          Red flags
        </h3>
        <span className={`flags__count ${flags.length > 0 ? 'has-flags' : ''}`}>
          {flags.length === 0 ? 'Clear' : `${flags.length} found`}
        </span>
      </div>

      {sorted.length === 0 ? (
        <div className="flags__empty">
          <span className="flags__empty-icon" aria-hidden="true">
            <CheckIcon size={15} />
          </span>
          <p>
            No material red flags in the tracked record. That is rare — size
            responsibly anyway.
          </p>
        </div>
      ) : (
        <div className="flags__list">
          {sorted.map((flag) => (
            <details className={`flag flag--${flag.severity}`} key={flag.id}>
              <summary className="flag__summary">
                <span className={`flag__dot flag__dot--${flag.severity}`} aria-hidden="true" />
                <span className="flag__title">{flag.title}</span>
                <span className="flag__severity">{flag.severity}</span>
                <span className="flag__toggle" aria-hidden="true">
                  <PlusIcon size={12} />
                </span>
              </summary>
              <p className="flag__detail">{flag.detail}</p>
            </details>
          ))}
        </div>
      )}
    </section>
  )
}
