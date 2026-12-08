import { useCallback, useEffect, useRef, useState } from 'react'
import type { ScoredReport } from '../types'
import { shortAddress } from '../lib/format'
import { readExpandedPreference, writeExpandedPreference } from '../lib/report'
import { ReportDetails } from './ReportDetails'
import { ReportSummary } from './ReportSummary'

interface ReportCardProps {
  report: ScoredReport
}

const DETAILS_ID = 'report-details'

export function ReportCard({ report }: ReportCardProps) {
  const cardRef = useRef<HTMLElement>(null)
  const expandRef = useRef<HTMLDivElement>(null)
  const clipRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef(0)
  const settleRef = useRef(0)
  const [expanded, setExpanded] = useState<boolean>(readExpandedPreference)
  const [hasOpened, setHasOpened] = useState<boolean>(readExpandedPreference)
  const [height, setHeight] = useState<number | null>(
    readExpandedPreference() ? null : 0,
  )

  useEffect(() => {
    return () => {
      window.cancelAnimationFrame(frameRef.current)
      window.clearTimeout(settleRef.current)
    }
  }, [])

  const scrollCardTop = useCallback((behavior: ScrollBehavior) => {
    const card = cardRef.current
    if (!card) return
    const topbar = document.querySelector<HTMLElement>('.topbar')
    const offset = topbar?.getBoundingClientRect().height ?? 64
    window.scrollTo({
      top: window.scrollY + card.getBoundingClientRect().top - offset - 12,
      behavior,
    })
  }, [])

  const expand = useCallback(() => {
    setExpanded(true)
    setHasOpened(true)
    writeExpandedPreference(true)
    setHeight(0)
    window.clearTimeout(settleRef.current)
    window.cancelAnimationFrame(frameRef.current)
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = window.requestAnimationFrame(() => {
        const clip = clipRef.current
        if (!clip) return
        setHeight(clip.scrollHeight)
        settleRef.current = window.setTimeout(() => setHeight(null), 480)
      })
    })
  }, [])

  const collapse = useCallback(() => {
    const current = expandRef.current?.getBoundingClientRect().height ?? 0
    window.clearTimeout(settleRef.current)
    window.cancelAnimationFrame(frameRef.current)
    setHeight(current)
    setExpanded(false)
    writeExpandedPreference(false)
    frameRef.current = window.requestAnimationFrame(() => setHeight(0))
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => scrollCardTop(reduced ? 'auto' : 'smooth'), 40)
  }, [scrollCardTop])

  const toggle = useCallback(() => {
    if (expanded) {
      collapse()
    } else {
      expand()
    }
  }, [collapse, expand, expanded])

  return (
    <article
      ref={cardRef}
      className={`report-card report-card--expandable ${
        expanded ? 'is-expanded' : 'is-collapsed'
      }`}
      aria-labelledby="report-title"
    >
      <ReportSummary
        report={report}
        expanded={expanded}
        controlsId={DETAILS_ID}
        onToggle={toggle}
      />

      <div className="report-expand-wrap">
        {hasOpened && (
          <div
            ref={expandRef}
            id={DETAILS_ID}
            className={`report-expand ${expanded ? 'is-open' : ''}`}
            style={{ height: height === null ? 'auto' : `${height}px` }}
            aria-hidden={!expanded}
            inert={!expanded}
          >
            <div ref={clipRef} className="report-expand__clip">
              <ReportDetails
                report={report}
                idPrefix="report"
                onCollapse={collapse}
                controlsId={DETAILS_ID}
              />
            </div>
          </div>
        )}
      </div>

      {expanded && (
        <div className="report-sticky">
          <div className="report-sticky__inner">
            <span className="report-sticky__grade" aria-hidden="true">
              {report.grade}
            </span>
            <span className="report-sticky__copy">
              <strong>{report.label}</strong>
              <span>
                {shortAddress(report.address, 6, 4)} · {report.score}/100
              </span>
            </span>
            <button
              type="button"
              className="btn btn--acid btn--sm"
              onClick={collapse}
              aria-controls={DETAILS_ID}
              aria-expanded="false"
            >
              Show less
            </button>
          </div>
        </div>
      )}
    </article>
  )
}
