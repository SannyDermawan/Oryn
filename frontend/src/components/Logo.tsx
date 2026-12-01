export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="8.5" stroke="currentColor" strokeWidth="2.6" />
      <path d="M4.5 22c5.6-1.2 16.2-6.6 22.6-12.4" stroke="var(--mint)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="24.6" cy="11.4" r="1.9" fill="var(--mint)" />
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <Mark />
      <span>Oryn</span>
    </span>
  )
}
