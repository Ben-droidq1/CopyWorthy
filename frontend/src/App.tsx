import { useEffect } from 'react'
import { useApp } from './store/AppStore'
import { TopBar } from './components/TopBar'
import { Hero } from './components/Hero'
import { ReportSection } from './components/ReportSection'
import { LeaderboardSection } from './components/Leaderboard'
import { CompareBar } from './components/CompareBar'
import { ComparePanel } from './components/ComparePanel'
import { ShareModal } from './components/ShareModal'
import { HowItWorks } from './components/HowItWorks'
import { Footer } from './components/Footer'

function App() {
  const { scrollRequest, activeComparePair, compareOpen, status } = useApp()

  useEffect(() => {
    if (!scrollRequest) return
    let frame = 0
    let attempts = 0
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const behavior = reduced ? 'auto' : scrollRequest.behavior

    // Wait until the hero has actually collapsed to its compact layout. If we
    // measure while the full-height hero is still laid out, the page overshoots
    // and lands past the report.
    const scrollToReport = () => {
      const hero = document.querySelector<HTMLElement>('.hero')
      const heroReady =
        !hero ||
        (hero.classList.contains('hero--compact') &&
          hero.getBoundingClientRect().height < 400)

      if (!heroReady && attempts < 90) {
        attempts += 1
        frame = window.requestAnimationFrame(scrollToReport)
        return
      }

      const report = document.getElementById('report')
      if (!report) return
      const topbar = document.querySelector<HTMLElement>('.topbar')
      const offset = topbar?.getBoundingClientRect().height ?? 64
      window.scrollTo({
        top: window.scrollY + report.getBoundingClientRect().top - offset,
        behavior,
      })
    }

    frame = window.requestAnimationFrame(scrollToReport)

    return () => window.cancelAnimationFrame(frame)
  }, [scrollRequest])

  // If the report finished loading before the compact hero settled, the first
  // scroll can overshoot. Once the report is ready, nudge it back into place.
  useEffect(() => {
    if (status !== 'success' || !scrollRequest) return
    const report = document.getElementById('report')
    if (!report) return
    const top = report.getBoundingClientRect().top
    if (top < -120 && top > -1200) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const topbar = document.querySelector<HTMLElement>('.topbar')
      const offset = topbar?.getBoundingClientRect().height ?? 64
      window.scrollTo({
        top: window.scrollY + top - offset,
        behavior: reduced ? 'auto' : 'smooth',
      })
    }
  }, [status, scrollRequest])

  return (
    <div
      className={`app ${activeComparePair && !compareOpen ? 'has-compare' : ''}`}
      id="top"
    >
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <TopBar />
      <main id="main">
        <Hero />
        <ReportSection />
        <LeaderboardSection />
        <HowItWorks />
      </main>
      <Footer />
      <CompareBar />
      <ComparePanel />
      <ShareModal />
    </div>
  )
}

export default App
