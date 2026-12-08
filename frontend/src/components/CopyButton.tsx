import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckIcon, CopyIcon } from './Icons'

interface CopyButtonProps {
  text: string
  label: string
  copiedLabel?: string
  className?: string
  children?: ReactNode
  showIcon?: boolean
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  document.execCommand('copy')
  textarea.remove()
}

export function CopyButton({
  text,
  label,
  copiedLabel = 'Copied',
  className,
  children,
  showIcon = true,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const timeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current)
    }
  }, [])

  const handleClick = async () => {
    try {
      await copyText(text)
      setCopied(true)
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current)
      timeoutRef.current = window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <button
      type="button"
      className={`copy-button ${className ?? ''}`}
      onClick={handleClick}
      aria-label={copied ? copiedLabel : label}
    >
      {showIcon &&
        (copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />)}
      {children ?? <span>{copied ? copiedLabel : label}</span>}
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? copiedLabel : ''}
      </span>
    </button>
  )
}
