import lightIcon from '../../../../build/icon.png'
import { MARK, WORD } from '../../../shared/logo'

/** Margin's mark (D1, design/README.md): three sound bars in signal orange becoming lines of text, the last the AI's. */
export function Logo({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg data-testid="logo" role="img" aria-label="Margin" width={size} height={size} viewBox="0 0 100 100" className={`shrink-0 ${className}`}
      fill="none" strokeWidth={6} strokeLinecap="round">
      <path d="M22 43V57M32 36V64M42 43V57" stroke="var(--signal)" />
      {/* lines in the text colour around it (ink on a page, white on the dark recording pill); the AI's line softer */}
      <path d="M54 36H78M54 50H74" stroke="currentColor" />
      <path d="M54 64H68" stroke="currentColor" strokeOpacity={0.55} />
    </svg>
  )
}

/** The wordmark: "margin", lowercase Manrope ExtraBold, the i's dot an orange sound bar (theme.css). Sized by its height. */
export function Wordmark({ height = 32 }: { height?: number }) {
  return (
    <span data-testid="wordmark" role="img" aria-label="Margin" className="mg-wordmark shrink-0" style={{ fontSize: height }}>
      marg<span className="mg-i">ı</span>n
    </span>
  )
}

/** The app tile used by the call prompt and its onboarding illustration. */
export function AppIcon({ className }: { className: string }) {
  return <picture className={className}>
    <source media="(prefers-color-scheme: dark)" srcSet="./favicon-dark.png" />
    <img src={lightIcon} alt="" className="size-full" />
  </picture>
}
