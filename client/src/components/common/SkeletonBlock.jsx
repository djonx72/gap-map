/**
 * SkeletonBlock — reusable skeleton primitive with transform-based shimmer sweep,
 * optional wave stagger via `--i` (`index` prop), and optional cross-fade into real content.
 *
 * Props:
 *  - width: string (default '100%')
 *  - height: string (default '1rem')
 *  - radius: string (default '0.5rem')
 *  - index: number (optional wave stagger index, sets `--i`)
 *  - loading: boolean (optional; when provided with `children`, cross-fades to `children` once false)
 *  - children: React.ReactNode (optional real content for cross-fade mode)
 *  - className: optional additional classes
 */
export default function SkeletonBlock({
  width = '100%',
  height = '1rem',
  radius = '0.5rem',
  index = 0,
  loading,
  children,
  className = '',
}) {
  if (typeof loading === 'boolean' && children !== undefined) {
    if (!loading) {
      return (
        <div
          className={className}
          style={{
            animation: 'gm-rise var(--dur-base) var(--ease-out) both',
          }}
        >
          {children}
        </div>
      )
    }

    return (
      <div
        className={`shimmer bg-control-bg ${className}`.trim()}
        style={{
          width,
          height,
          borderRadius: radius,
          '--i': index,
        }}
        aria-hidden="true"
      />
    )
  }

  return (
    <div
      className={`shimmer bg-control-bg ${className}`.trim()}
      style={{
        width,
        height,
        borderRadius: radius,
        '--i': index,
      }}
      aria-hidden="true"
    />
  )
}
