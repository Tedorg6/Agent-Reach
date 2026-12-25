import { Globe } from 'lucide-react'
import { PLATFORM_LABEL, type Platform } from '../lib/types'

// Lucide has no brand icons, so these are drawn to match its outline style.
const PATHS = {
  tiktok: <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />,
  instagram: (
    <>
      <rect width="20" height="20" x="2" y="2" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </>
  ),
  youtube: (
    <>
      <rect width="20" height="14" x="2" y="5" rx="4" />
      <path d="m10 15 5-3-5-3z" />
    </>
  ),
  facebook: <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />,
}

export function PlatformIcon({ platform, size = 16, label = false }: { platform: Platform; size?: number; label?: boolean }) {
  const a11y = label ? ({ role: 'img', 'aria-label': PLATFORM_LABEL[platform] } as const) : ({ 'aria-hidden': true } as const)
  if (platform === 'other') return <Globe size={size} strokeWidth={2} {...a11y} />
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...a11y}>
      {PATHS[platform]}
    </svg>
  )
}
