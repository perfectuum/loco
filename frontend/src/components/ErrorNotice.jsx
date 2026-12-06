export function ErrorNotice({ message, onRetry }) {
  if (!message) return null
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-400">
      <p className="min-w-0 flex-1 break-words">{message}</p>
      {onRetry && <button type="button" className="secondary-button" onClick={onRetry}>Повторить</button>}
    </div>
  )
}
