export function Brand({ compact = false, className = '' }) {
  return (
    <span className={`brand ${className}`} aria-label="LOCO">
      <img src="/assets/mark.svg" width="44" height="44" alt="" />
      {!compact && <span className="wordmark">LOCO</span>}
    </span>
  )
}
