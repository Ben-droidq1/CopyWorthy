import { useApp } from '../store/AppStore'
import { InsufficientData } from './InsufficientData'
import { ReportCard } from './ReportCard'
import { ReportError } from './ReportError'
import { ReportSkeleton } from './ReportSkeleton'

export function ReportSection() {
  const { status, report, wallet } = useApp()

  if (status === 'idle' && !report) return null

  return (
    <section
      id="report"
      className="report-section"
      aria-labelledby="report-section-title"
    >
      <div className="container">
        <h2 id="report-section-title" className="sr-only">
          Wallet report
        </h2>
        {status === 'loading' && <ReportSkeleton address={wallet} />}
        {status === 'error' && <ReportError />}
        {status === 'success' &&
          report &&
          (report.status === 'scored' ? (
            <ReportCard report={report} />
          ) : (
            <InsufficientData report={report} />
          ))}
      </div>
    </section>
  )
}
