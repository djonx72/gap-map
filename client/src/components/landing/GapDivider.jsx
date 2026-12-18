/**
 * GapDivider — thin brand gap line that dips and recovers between landing sections.
 * Draws via stroke-dashoffset on a CSS scroll-driven view() timeline (pathLength=1).
 * Visible by default if scroll-driven timelines are unsupported or under reduced motion.
 */
export default function GapDivider({ className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={`max-w-6xl mx-auto px-6 py-2 flex items-center justify-center ${className}`.trim()}
    >
      <svg
        viewBox="0 0 800 32"
        fill="none"
        preserveAspectRatio="none"
        className="w-full h-7 text-amber/60"
      >
        <path
          d="M0 14 H310 C355 14 370 28 400 28 C430 28 445 6 490 6 H800"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="gm-gap-divider-path"
        />
      </svg>
    </div>
  )
}
