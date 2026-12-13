const MIME_BY_EXTENSION = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
  mp4: 'video/mp4', webm: 'video/webm',
}

/** Сверяет тип выбранного или перетащенного файла с правилами поля. */
export function acceptsFile(file, accept) {
  if (!accept || accept === '*/*') return true
  const name = file.name.toLowerCase()
  const mime = (file.type || MIME_BY_EXTENSION[name.split('.').pop()] || '').toLowerCase()
  return accept.toLowerCase().split(',').some(value => {
    const rule = value.trim()
    if (rule.startsWith('.')) return name.endsWith(rule)
    if (rule.endsWith('/*')) return mime.startsWith(rule.slice(0, -1))
    return mime === rule
  })
}

/** Определяет длительность записи в браузере и освобождает временный URL. */
export function readMediaDuration(file) {
  const mime = file.type || MIME_BY_EXTENSION[file.name.toLowerCase().split('.').pop()] || ''
  if (!/^(audio|video)\//.test(mime)) return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    const media = document.createElement(mime.startsWith('video/') ? 'video' : 'audio')
    const url = URL.createObjectURL(file)
    const finish = (duration, error) => {
      clearTimeout(timer)
      media.onloadedmetadata = null
      media.onerror = null
      media.removeAttribute('src')
      media.load()
      URL.revokeObjectURL(url)
      if (error) reject(new Error(error))
      else resolve(Math.max(1, Math.round(duration)))
    }
    const timer = setTimeout(() => finish(null, 'Не удалось прочитать медиафайл. Проверьте его формат.'), 10000)
    media.preload = 'metadata'
    media.onloadedmetadata = () => Number.isFinite(media.duration) && media.duration > 0
      ? finish(media.duration)
      : finish(null, 'Не удалось определить длительность файла.')
    media.onerror = () => finish(null, 'Браузер не может прочитать этот медиафайл.')
    media.src = url
  })
}
