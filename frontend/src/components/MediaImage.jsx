import { useState } from 'react'

export function MediaImage({ src, alt = '', className = '', ...rest }) {
  const [loaded, setLoaded] = useState(false)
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
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
      className={`${className} ${loaded ? 'is-loaded' : 'is-loading-img'}`}
      {...rest}
    />
  )
}
