import { useRef, useState } from 'react'
import { UploadCloud, CheckCircle2, Loader2 } from 'lucide-react'
import { uploadFile } from '../lib/api'
import { acceptsFile, readMediaDuration } from '../lib/mediaFile'

export function DropZone({ accept = 'image/*', label = 'Перетащите файл сюда или нажмите', onUploaded, compact = false }) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [doneName, setDoneName] = useState('')

  /** Проверяет тип файла, определяет длительность записи и после загрузки вызывает onUploaded. */
  async function processFile(file) {
    if (!file) return
    setError('')
    setUploading(true)
    setDoneName('')
    try {
      if (!acceptsFile(file, accept)) throw new Error('Выберите файл подходящего типа для этого поля.')
      const durationSeconds = await readMediaDuration(file)
      const uploaded = await uploadFile(file)
      setDoneName(file.name)
      onUploaded(uploaded.url, { ...uploaded, durationSeconds })
    } catch (err) {
      setError(err.message || 'Не удалось загрузить файл')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div
      className={`dropzone ${dragging ? 'is-dragging' : ''} ${compact ? 'is-compact' : ''}`}
      onDragOver={e => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files?.[0]
        processFile(file)
      }}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click() } }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        hidden
        onChange={e => {
          const file = e.target.files?.[0]
          if (file) processFile(file)
          e.target.value = ''
        }}
      />
      {uploading ? (
        <span className="dropzone-state"><Loader2 size={18} className="spin" /> Загрузка файла...</span>
      ) : doneName ? (
        <span className="dropzone-state is-done"><CheckCircle2 size={18} /> Загружено: {doneName}</span>
      ) : (
        <span className="dropzone-state"><UploadCloud size={18} /> {label}</span>
      )}
      {error && <span className="field-error">{error}</span>}
    </div>
  )
}
