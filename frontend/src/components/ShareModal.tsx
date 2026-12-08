import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store/AppStore'
import { drawShareCard } from '../lib/shareCard'
import { walletShareUrl } from '../lib/url'
import { CopyButton } from './CopyButton'
import { DownloadIcon } from './Icons'
import { Modal } from './Modal'
import { shortAddress } from '../lib/format'

type DrawState = 'idle' | 'drawing' | 'ready' | 'error'

export function ShareModal() {
  const { shareOpen, setShareOpen, currentReport } = useApp()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [drawState, setDrawState] = useState<DrawState>('idle')
  const [drawKey, setDrawKey] = useState(0)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  useEffect(() => {
    if (!shareOpen || !currentReport) return
    const canvas = canvasRef.current
    if (!canvas) return

    let active = true
    setDrawState('drawing')
    setDownloadError(null)

    drawShareCard(canvas, currentReport)
      .then(() => {
        if (active) setDrawState('ready')
      })
      .catch(() => {
        if (active) setDrawState('error')
      })

    return () => {
      active = false
    }
  }, [shareOpen, currentReport, drawKey])

  if (!currentReport) return null

  const handleClose = () => setShareOpen(false)

  const handleDownload = () => {
    const canvas = canvasRef.current
    if (!canvas || drawState !== 'ready') return
    setDownloadError(null)
    canvas.toBlob((blob) => {
      if (!blob) {
        setDownloadError('The PNG could not be generated. Please try again.')
        return
      }
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `copyworthy-${shortAddress(currentReport.address, 6, 4).replace('…', '-')}.png`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
    }, 'image/png')
  }

  return (
    <Modal
      open={shareOpen}
      onClose={handleClose}
      titleId="share-title"
      variant="center"
      className="share-modal"
    >
      <div className="share-panel">
        <header className="share-panel__head">
          <p className="eyebrow">
            Share card <span className="eyebrow__sep" aria-hidden="true">/</span>{' '}
            1080 × 1080
          </p>
          <h2 id="share-title" className="share-title">
            Take the receipts with you.
          </h2>
          <p className="share-panel__lede">
            A square card for the timeline. The wallet address stays encoded in
            the report link, so anyone can re-run the score.
          </p>
        </header>

        <div className="share-preview">
          <canvas
            ref={canvasRef}
            className={`share-canvas ${drawState === 'ready' ? 'is-ready' : ''}`}
            role="img"
            aria-label={`Share card for ${currentReport.label}: grade ${currentReport.grade}, score ${currentReport.score} out of 100.`}
          />
          {drawState !== 'ready' && (
            <div className="share-preview__state" role="status" aria-live="polite">
              {drawState === 'error' ? (
                <>
                  <span className="share-preview__mark" aria-hidden="true">!</span>
                  <p>The share card could not be drawn.</p>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setDrawKey((key) => key + 1)}
                  >
                    Try again
                  </button>
                </>
              ) : (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <p>Drawing the share card…</p>
                </>
              )}
            </div>
          )}
        </div>

        <div className="share-actions">
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleDownload}
            disabled={drawState !== 'ready'}
          >
            <DownloadIcon size={16} />
            Download PNG
          </button>
          <CopyButton
            text={walletShareUrl(currentReport.address)}
            label="Copy report link"
            copiedLabel="Link copied"
            className="btn btn--ghost"
            showIcon={false}
          >
            <span>Copy report link</span>
          </CopyButton>
        </div>

        {downloadError && (
          <p className="share-error" role="alert">
            {downloadError}
          </p>
        )}

        <p className="share-panel__foot">
          Halftone included. Data as of the report date. Not financial advice.
        </p>
      </div>
    </Modal>
  )
}
