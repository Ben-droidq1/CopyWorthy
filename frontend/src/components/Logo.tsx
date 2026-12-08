interface LogoMarkProps {
  size?: number
  className?: string
}

export function LogoMark({ size = 26, className }: LogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 26 26"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="26" height="26" fill="currentColor" />
      <g fill="#FCF6E9">
        <circle cx="7" cy="7" r="1.55" />
        <circle cx="13" cy="7" r="1.55" />
        <circle cx="19" cy="7" r="1.55" />
        <circle cx="7" cy="13" r="1.55" />
        <circle cx="13" cy="13" r="1.55" />
        <circle cx="19" cy="13" r="1.55" />
        <circle cx="7" cy="19" r="1.55" />
        <circle cx="13" cy="19" r="1.55" />
      </g>
      <circle cx="19" cy="19" r="1.55" fill="#F0C861" />
    </svg>
  )
}

interface LogoProps {
  className?: string
  markSize?: number
}

export function Logo({ className, markSize = 26 }: LogoProps) {
  return (
    <span className={`logo ${className ?? ''}`}>
      <LogoMark size={markSize} />
      <span className="logo__word">
        copyworthy
        <span className="logo__beta">beta</span>
      </span>
    </span>
  )
}
