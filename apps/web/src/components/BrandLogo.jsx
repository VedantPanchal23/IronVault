export default function BrandLogo({ compact = false, size = 28 }) {
  return (
    <span className="row" style={{ gap: 9 }}>
      <svg width={size} height={size} viewBox="0 0 512 512" fill="none" aria-hidden="true">
        <rect width="512" height="512" rx="116" fill="#0d0e11" />
        <polygon points="256,70 416,162 416,350 256,442 96,350 96,162" fill="#14171c" stroke="var(--acc, #a3e635)" strokeWidth="22" strokeLinejoin="round" />
        <rect x="140" y="242" width="232" height="28" rx="8" fill="#f5f5f7" />
        <rect x="152" y="192" width="32" height="128" rx="9" fill="var(--acc, #a3e635)" />
        <rect x="328" y="192" width="32" height="128" rx="9" fill="var(--acc, #a3e635)" />
        <rect x="114" y="224" width="24" height="64" rx="6" fill="#9ca3af" />
        <rect x="374" y="224" width="24" height="64" rx="6" fill="#9ca3af" />
      </svg>
      {!compact && (
        <span style={{ fontWeight: 800, letterSpacing: '-0.025em', fontSize: '1.05rem', color: 'var(--ink)' }}>
          Iron<span style={{ color: 'var(--acc-ink)' }}>Vault</span>
        </span>
      )}
    </span>
  )
}
