import { useState } from 'react'

export function MediaImage({ src, alt = '', className = '', ...rest }) {
  const [failed, setFailed] = useState(false)

  if (!src || failed) {
    return (
      <div className={`media-fallback ${className}`} aria-label={alt || 'Изображение'}>
        <span>LOCO</span>
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
      {...rest}
    />
  )
}
