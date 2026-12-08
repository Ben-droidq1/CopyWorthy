import halftoneShare from '../assets/halftone-share.jpg'
import type { FlagSeverity, ScoredReport } from '../types'
import { formatPct, formatSignedUsd } from './format'
import { followerPnl, topFlags, verdictFor } from './report'

const CREAM = '#F4EAD9'
const PAPER = '#FCF6E9'
const INK = '#0C2A31'
const MUTED = '#6B6C7E'
const COBALT = '#0F4A54'
const ACID = '#F0C861'
const GREEN = '#15704C'
const RED = '#C43A26'
const AMBER = '#E3B341'
const MUTED_DOT = '#8B8A76'

const SANS = '"Archivo", "Segoe UI", Arial, sans-serif'
const SERIF = '"Fraunces", Georgia, "Times New Roman", serif'
const MONO = '"Azeret Mono", ui-monospace, "Courier New", monospace'

const IMAGE_WIDTH = 440
const PANEL_X = 440
const CONTENT_X = 496
const CONTENT_RIGHT = 1032

let imagePromise: Promise<HTMLImageElement> | null = null

function loadImage(src: string): Promise<HTMLImageElement> {
  if (!imagePromise) {
    imagePromise = new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Could not load the share artwork.'))
      image.src = src
    })
  }
  return imagePromise
}

function drawLogoMark(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  context.fillStyle = COBALT
  context.fillRect(x, y, size, size)
  const dot = size * 0.06
  const gap = (size - dot * 3) / 4
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      context.fillStyle = row === 2 && column === 2 ? ACID : PAPER
      context.beginPath()
      context.arc(
        x + gap + dot / 2 + column * (dot + gap),
        y + gap + dot / 2 + row * (dot + gap),
        dot / 2,
        0,
        Math.PI * 2,
      )
      context.fill()
    }
  }
}

function drawWrappedText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): void {
  const words = text.split(' ')
  let line = ''
  let lineIndex = 0
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (context.measureText(test).width > maxWidth && line) {
      context.fillText(line, x, y + lineIndex * lineHeight)
      lineIndex += 1
      line = word
      if (lineIndex >= maxLines - 1) break
    } else {
      line = test
    }
  }
  if (lineIndex < maxLines) {
    context.fillText(line, x, y + lineIndex * lineHeight)
  }
}

function severityColor(severity: FlagSeverity): string {
  if (severity === 'danger') return RED
  if (severity === 'warning') return AMBER
  return MUTED_DOT
}

export async function drawShareCard(
  canvas: HTMLCanvasElement,
  report: ScoredReport,
): Promise<void> {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is not supported in this browser.')

  if (document.fonts?.ready) {
    await document.fonts.ready
  }
  const image = await loadImage(halftoneShare)

  canvas.width = 1080
  canvas.height = 1080
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.textBaseline = 'alphabetic'

  // Base
  context.fillStyle = CREAM
  context.fillRect(0, 0, 1080, 1080)

  // Full-bleed halftone, cropped to a tall right-hand band of the hall.
  context.save()
  context.beginPath()
  context.rect(0, 0, IMAGE_WIDTH, 1080)
  context.clip()
  const cropWidth = image.height * (IMAGE_WIDTH / 1080)
  const cropX = Math.max(0, image.width * 0.58 - cropWidth / 2)
  context.drawImage(
    image,
    cropX,
    0,
    cropWidth,
    image.height,
    0,
    0,
    IMAGE_WIDTH,
    1080,
  )
  context.restore()

  // Soften the bottom of the photograph so the caption can sit on it.
  const imageShade = context.createLinearGradient(0, 760, 0, 1080)
  imageShade.addColorStop(0, 'rgba(5, 29, 34, 0)')
  imageShade.addColorStop(1, 'rgba(5, 29, 34, 0.5)')
  context.fillStyle = imageShade
  context.fillRect(0, 760, IMAGE_WIDTH, 320)

  // Report panel.
  context.fillStyle = PAPER
  context.fillRect(PANEL_X, 0, 1080 - PANEL_X, 1080)
  context.fillStyle = COBALT
  context.fillRect(PANEL_X, 0, 2, 1080)

  // Image annotations.
  context.fillStyle = 'rgba(252, 246, 233, 0.78)'
  context.font = `500 11px ${MONO}`
  context.textAlign = 'left'
  context.fillText('HALFTONE STUDY 01', 28, 42)
  context.fillStyle = 'rgba(252, 246, 233, 0.9)'
  context.font = `500 10px ${MONO}`
  context.fillText('GRAND CENTRAL', 28, 1004)
  context.fillText('NEW YORK · 40.75°N', 28, 1022)

  // Brand.
  drawLogoMark(context, CONTENT_X, 62, 26)
  context.fillStyle = INK
  context.font = `600 23px ${SANS}`
  context.fillText('copyworthy', CONTENT_X + 38, 84)
  context.fillStyle = MUTED
  context.font = `500 10px ${MONO}`
  context.fillText('BETA', CONTENT_X + 178, 82)

  context.textAlign = 'right'
  context.fillStyle = COBALT
  context.font = `600 11px ${MONO}`
  context.fillText('SOLANA PERPS · TRACKED REPORT', CONTENT_RIGHT, 83)

  context.strokeStyle = 'rgba(12, 42, 49, 0.2)'
  context.lineWidth = 1
  context.beginPath()
  context.moveTo(CONTENT_X, 118)
  context.lineTo(CONTENT_RIGHT, 118)
  context.stroke()

  // Labels.
  context.textAlign = 'left'
  context.fillStyle = MUTED
  context.font = `500 11px ${MONO}`
  context.fillText('COPYWORTHY GRADE', CONTENT_X, 178)
  context.textAlign = 'right'
  context.fillText('COPYWORTHY SCORE', CONTENT_RIGHT, 178)

  // Grade.
  context.textAlign = 'left'
  context.fillStyle = COBALT
  context.font = `400 250px ${SERIF}`
  context.fillText(report.grade, CONTENT_X - 4, 420)

  // Score and denominator.
  context.textAlign = 'right'
  const denominator = '/100'
  context.font = `500 20px ${MONO}`
  const denominatorWidth = context.measureText(denominator).width
  context.fillStyle = MUTED
  context.fillText(denominator, CONTENT_RIGHT, 340)
  context.font = `600 96px ${SANS}`
  context.fillStyle = INK
  context.fillText(
    String(report.score),
    CONTENT_RIGHT - denominatorWidth - 10,
    340,
  )

  // Identity.
  context.textAlign = 'left'
  context.fillStyle = INK
  context.font = `600 31px ${SANS}`
  context.fillText(report.label, CONTENT_X, 466)
  context.fillStyle = MUTED
  context.font = `400 13px ${MONO}`
  context.fillText(report.address, CONTENT_X, 492)

  // Plain-English verdict.
  context.fillStyle = COBALT
  context.font = `600 10px ${MONO}`
  context.fillText('THE READ', CONTENT_X, 524)
  context.fillStyle = INK
  context.font = `400 21px ${SERIF}`
  drawWrappedText(context, verdictFor(report), CONTENT_X, 552, 500, 26, 2)

  // Copy simulation.
  context.strokeStyle = 'rgba(12, 42, 49, 0.2)'
  context.beginPath()
  context.moveTo(CONTENT_X, 594)
  context.lineTo(CONTENT_RIGHT, 594)
  context.stroke()

  context.fillStyle = MUTED
  context.font = `500 11px ${MONO}`
  context.textAlign = 'left'
  context.fillText('COPY SIMULATION · FULL HISTORY', CONTENT_X, 624)

  const trader = report.stats.pnlUsd
  const follower = followerPnl(report)
  const gap = follower - trader

  const pnlColumns: Array<{
    label: string
    value: number
    sub: string
    x: number
  }> = [
    { label: 'TRADER', value: trader, sub: `${formatPct(report.stats.roi * 100, true)} ROI`, x: CONTENT_X },
    {
      label: 'FOLLOWER',
      value: follower,
      sub: `${formatPct(report.copyability.copyRoi * 100, true)} AFTER DRAG`,
      x: 748,
    },
  ]

  for (const column of pnlColumns) {
    context.textAlign = 'left'
    context.fillStyle = MUTED
    context.font = `500 10px ${MONO}`
    context.fillText(column.label, column.x, 658)
    context.fillStyle = column.value >= 0 ? GREEN : RED
    context.font = `600 31px ${SANS}`
    context.fillText(formatSignedUsd(column.value), column.x, 696)
    context.fillStyle = MUTED
    context.font = `500 9px ${MONO}`
    context.fillText(column.sub, column.x, 716)
  }

  context.textAlign = 'right'
  context.fillStyle = MUTED
  context.font = `500 10px ${MONO}`
  context.fillText('EDGE KEPT', CONTENT_RIGHT, 658)
  context.fillStyle = COBALT
  context.font = `600 25px ${SANS}`
  context.fillText(`${Math.round(report.copyability.edgeRetained * 100)}%`, CONTENT_RIGHT, 692)
  context.fillStyle = gap >= 0 ? GREEN : RED
  context.font = `600 10px ${MONO}`
  context.fillText(
    `${gap < 0 ? '−' : '+'}${formatSignedUsd(Math.abs(gap)).replace(/^[+−]/, '')} COPY GAP`,
    CONTENT_RIGHT,
    712,
  )

  // Edge-retained bar.
  const barY = 740
  context.fillStyle = 'rgba(12, 42, 49, 0.13)'
  context.fillRect(CONTENT_X, barY, CONTENT_RIGHT - CONTENT_X, 5)
  context.fillStyle = COBALT
  context.fillRect(
    CONTENT_X,
    barY,
    (CONTENT_RIGHT - CONTENT_X) * report.copyability.edgeRetained,
    5,
  )

  // Flags.
  context.strokeStyle = 'rgba(12, 42, 49, 0.2)'
  context.beginPath()
  context.moveTo(CONTENT_X, 770)
  context.lineTo(CONTENT_RIGHT, 770)
  context.stroke()

  const flags = topFlags(report.flags, 2)
  context.textAlign = 'left'
  context.fillStyle = MUTED
  context.font = `500 11px ${MONO}`
  context.fillText('TOP FLAGS', CONTENT_X, 802)
  context.textAlign = 'right'
  context.fillStyle = MUTED
  context.font = `500 9px ${MONO}`
  context.fillText(
    report.flags.length === 0
      ? 'CLEAR'
      : `${Math.min(2, report.flags.length)} OF ${report.flags.length}`,
    CONTENT_RIGHT,
    802,
  )

  if (flags.length === 0) {
    context.textAlign = 'left'
    context.fillStyle = GREEN
    context.font = `500 16px ${SANS}`
    context.fillText('No material red flags in the record.', CONTENT_X, 838)
  } else {
    flags.forEach((flag, index) => {
      const y = 836 + index * 34
      context.fillStyle = severityColor(flag.severity)
      context.fillRect(CONTENT_X, y - 10, 7, 7)

      context.textAlign = 'left'
      context.fillStyle = INK
      context.font = `500 15px ${SANS}`
      context.fillText(flag.title, CONTENT_X + 17, y)

      context.textAlign = 'right'
      context.fillStyle = MUTED
      context.font = `600 9px ${MONO}`
      context.fillText(flag.severity.toUpperCase(), CONTENT_RIGHT, y)
    })
  }

  // Footer.
  context.strokeStyle = 'rgba(12, 42, 49, 0.2)'
  context.beginPath()
  context.moveTo(CONTENT_X, 952)
  context.lineTo(CONTENT_RIGHT, 952)
  context.stroke()

  context.textAlign = 'left'
  context.fillStyle = INK
  context.font = `600 12px ${MONO}`
  context.fillText('copyworthy.app', CONTENT_X, 994)
  context.textAlign = 'right'
  context.fillStyle = MUTED
  context.font = `400 10px ${MONO}`
  context.fillText('Tracked history · not financial advice', CONTENT_RIGHT, 994)

  // Hairline frame.
  context.strokeStyle = 'rgba(12, 42, 49, 0.22)'
  context.lineWidth = 1
  context.strokeRect(0.5, 0.5, 1079, 1079)
}
