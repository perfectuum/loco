import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Eye,
  Heart,
  History,
  Maximize,
  MessageSquare,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePlayer } from '../context/PlayerContext'
import { videosApi, usersApi } from '../lib/api'
import { Avatar } from '../components/Avatar'
import { DropZone } from '../components/DropZone'
import { MediaImage } from '../components/MediaImage'
import { formatChatTime } from '../lib/formatChatTime'
import { countLabel, formatDuration, formatViews } from '../lib/validation'
import { ErrorNotice } from '../components/ErrorNotice'

const VIDEO_CATEGORIES = ['Все', 'Технологии', 'Игры', 'Разработка', 'Путешествия', 'Дизайн', 'Музыка']

/** Управляет воспроизведением, перемоткой, громкостью и полноэкранным режимом одного видео. */
function CustomVideoPlayer({ src, poster, onMinimize }) {
  const wrapRef = useRef(null)
  const videoRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)
  const [vol, setVol] = useState(0.85)
  const [muted, setMuted] = useState(false)

  useEffect(() => {
    setPlaying(false)
    setCur(0)
    if (videoRef.current) videoRef.current.volume = vol
  }, [src])

  function togglePlay() {
    const el = videoRef.current
    if (!el) return
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => {})
    } else {
      el.pause()
      setPlaying(false)
    }
  }

  function toggleFullscreen() {
    const el = wrapRef.current
    if (!el) return
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else el.requestFullscreen?.().catch(() => {})
  }

  return (
    <div ref={wrapRef} className="video-player-wrap">
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        playsInline
        onClick={togglePlay}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={e => setCur(e.currentTarget.currentTime)}
        onLoadedMetadata={e => setDur(e.currentTarget.duration || 0)}
        onEnded={() => setPlaying(false)}
      />
      <div className="vp-controls">
        <button type="button" className="vp-play" onClick={togglePlay} aria-label={playing ? 'Пауза' : 'Воспроизвести'}>
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <time>{formatDuration(cur)} / {formatDuration(dur)}</time>
        <input
          type="range"
          min={0}
          max={Math.max(dur, 1)}
          step={0.1}
          value={Math.min(cur, Math.max(dur, 1))}
          onChange={e => {
            const v = Number(e.target.value)
            if (videoRef.current) videoRef.current.currentTime = v
            setCur(v)
          }}
          aria-label="Перемотка видео"
          className="vp-seek"
        />
        <button
          type="button"
          className="vp-mute"
          onClick={() => {
            const nextMuted = !muted
            setMuted(nextMuted)
            if (videoRef.current) videoRef.current.muted = nextMuted
          }}
          aria-label={muted ? 'Включить звук' : 'Выключить звук'}
        >
          {muted || vol === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : vol}
          onChange={e => {
            const val = Number(e.target.value)
            setVol(val)
            setMuted(val === 0)
            if (videoRef.current) {
              videoRef.current.volume = val
              videoRef.current.muted = val === 0
            }
          }}
          aria-label="Громкость видео"
          className="vp-vol"
        />
        {onMinimize && (
          <button type="button" className="vp-mini" onClick={() => onMinimize(cur)} title="Открыть в мини-плеере" aria-label="Мини-плеер">
            <PictureInPicture2 size={17} />
          </button>
        )}
        <button type="button" className="vp-full" onClick={toggleFullscreen} title="Полноэкранный режим" aria-label="Полный экран">
          <Maximize size={17} />
        </button>
      </div>
    </div>
  )
}

export function VideoPage() {
  const { videoId } = useParams()
  const { user } = useAuth()
  const { openMiniVideo } = usePlayer()
  const navigate = useNavigate()

  const [videos, setVideos] = useState([])
  const [category, setCategory] = useState('Все')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [historyMode, setHistoryMode] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [publishOpen, setPublishOpen] = useState(false)
  const [form, setForm] = useState({ title: '', description: '', category: 'Технологии', videoUrl: '', thumbnailUrl: '', durationSeconds: 8 })
  const [publishing, setPublishing] = useState(false)

  const [detail, setDetail] = useState(null)
  const [commentBody, setCommentBody] = useState('')
  const hasLoadedCatalogRef = useRef(false)
  const catalogReqRef = useRef(0)
  const watchScrollRef = useRef(null)

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 180)
    return () => clearTimeout(t)
  }, [search])

  const loadCatalog = useCallback(async ({ silent = false } = {}) => {
    const reqId = ++catalogReqRef.current
    setError('')
    if (!silent) setLoading(true)
    try {
      const list = await videosApi.list({ q: debouncedSearch, category, history: historyMode })
      if (reqId !== catalogReqRef.current) return
      hasLoadedCatalogRef.current = true
      setVideos(list || [])
    } catch (err) {
      if (reqId === catalogReqRef.current) setError(err.message || 'Не удалось загрузить видео.')
    } finally {
      if (reqId === catalogReqRef.current) setLoading(false)
    }
  }, [debouncedSearch, category, historyMode])

  useEffect(() => {
    if (!videoId) loadCatalog({ silent: hasLoadedCatalogRef.current })
  }, [videoId, loadCatalog])

  useEffect(() => {
    if (!videoId) {
      setDetail(null)
      return
    }
    watchScrollRef.current?.scrollTo({ top: 0 })
    let active = true
    setLoading(true)
    setError('')
    setDetail(null)
    videosApi.get(videoId)
      .then(data => {
        if (!active) return
        setDetail(data)
        videosApi.recordView(videoId)
          .then(res => {
            if (active && res?.viewsCount !== undefined) {
              setDetail(prev => (prev ? { ...prev, video: { ...prev.video, viewsCount: res.viewsCount } } : prev))
            }
          })
          .catch(() => {})
      })
      .catch(err => { if (active) setError(err.message || 'Не удалось открыть видео.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [videoId])

  /** Публикует данные о загруженном видео. При ошибке форма остаётся открытой. */
  async function publishVideo(e) {
    e.preventDefault()
    if (!form.title.trim() || !form.videoUrl.trim()) return
    setPublishing(true)
    setError('')
    try {
      const created = await videosApi.create(form)
      setPublishOpen(false)
      setForm({ title: '', description: '', category: 'Технологии', videoUrl: '', thumbnailUrl: '', durationSeconds: 8 })
      navigate(`/video/${created.id}`)
    } catch (err) {
      setError(err.message || 'Не удалось опубликовать видео.')
    } finally {
      setPublishing(false)
    }
  }

  async function toggleLike() {
    if (!user) {
      navigate('/login')
      return
    }
    if (!detail?.video) return
    const v = detail.video
    const nextLiked = !v.isLiked
    setDetail(prev => ({
      ...prev,
      video: { ...prev.video, isLiked: nextLiked, likesCount: Math.max(0, prev.video.likesCount + (nextLiked ? 1 : -1)) },
    }))
    try {
      if (nextLiked) await videosApi.like(v.id)
      else await videosApi.unlike(v.id)
    } catch (err) {
      setDetail(prev => ({ ...prev, video: { ...prev.video, isLiked: v.isLiked, likesCount: v.likesCount } }))
      setError(err.message)
    }
  }

  async function toggleSubscribe() {
    if (!user) {
      navigate('/login')
      return
    }
    const author = detail?.video?.author
    if (!author || author.id === user.id) return
    const next = !author.isFollowing
    setDetail(prev => ({
      ...prev,
      video: {
        ...prev.video,
        author: { ...author, isFollowing: next, followersCount: Math.max(0, author.followersCount + (next ? 1 : -1)) },
      },
    }))
    try {
      if (next) await usersApi.follow(author.id)
      else await usersApi.unfollow(author.id)
    } catch (err) {
      setDetail(prev => ({ ...prev, video: { ...prev.video, author } }))
      setError(err.message)
    }
  }

  async function submitComment(e) {
    e.preventDefault()
    if (!user) {
      navigate('/login')
      return
    }
    const trimmed = commentBody.trim()
    if (!trimmed || !detail?.video) return
    setError('')
    try {
      const created = await videosApi.addComment(detail.video.id, trimmed)
      setDetail(prev => ({ ...prev, comments: [...(prev.comments || []), created] }))
      setCommentBody('')
    } catch (err) {
      setError(err.message)
    }
  }

  async function deleteCurrentVideo() {
    if (!detail?.video) return
    setError('')
    try {
      await videosApi.remove(detail.video.id)
      navigate('/video')
    } catch (err) {
      setError(err.message)
    }
  }

  if (videoId) {
    if (!loading && !detail?.video) {
      return (
        <div className="page-scroll"><div className="page-container">
          <Link to="/video" className="back-link mb-12"><ArrowLeft size={16} /> Назад к каталогу видео</Link>
          <ErrorNotice message={error || 'Видео не найдено.'} />
        </div></div>
      )
    }
    if (loading) {
      return (
        <div className="page-scroll">
          <div className="page-container">
            <div className="card skeleton-box" style={{ height: 380 }} />
          </div>
        </div>
      )
    }
    const { video, recommended = [], comments = [] } = detail
    return (
      <div className="page-scroll" ref={watchScrollRef}>
        <div className="page-container">
          <Link to="/video" className="back-link mb-12"><ArrowLeft size={16} /> Назад к каталогу видео</Link>
          <ErrorNotice message={error} />
          <div className="video-watch-layout">
            <div className="video-main-col">
              <CustomVideoPlayer
                key={video.id}
                src={video.videoUrl}
                poster={video.thumbnailUrl}
                onMinimize={curTime => {
                  openMiniVideo(video, curTime)
                  navigate('/home')
                }}
              />

              <div className="watch-meta-card card">
                <div className="watch-title-row">
                  <h1>{video.title}</h1>
                  {user?.id === video.author.id && (
                    <button type="button" className="icon-danger-btn" onClick={deleteCurrentVideo} title="Удалить видео">
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
                <div className="watch-stats-bar">
                  <div className="watch-author">
                    <Link to={`/profile/${video.author.username}`}>
                      <Avatar avatarKey={video.author.avatarKey} avatarUrl={video.author.avatarUrl} name={video.author.displayName} size="small" />
                    </Link>
                    <div>
                      <Link to={`/profile/${video.author.username}`}><strong>{video.author.displayName}</strong></Link>
                      <small>{video.author.followersCount} {countLabel(video.author.followersCount, 'подписчик', 'подписчика', 'подписчиков')}</small>
                    </div>
                    {user?.id !== video.author.id && (
                      <button type="button" className={`mini-follow-btn ${video.author.isFollowing ? 'is-following' : ''}`} onClick={toggleSubscribe}>
                        {video.author.isFollowing ? 'Вы подписаны' : 'Подписаться'}
                      </button>
                    )}
                  </div>
                  <div className="watch-actions">
                    <span className="watch-stat"><Eye size={16} /> {formatViews(video.viewsCount)}</span>
                    <button type="button" className={`action-pill ${video.isLiked ? 'is-liked' : ''}`} onClick={toggleLike}>
                      <Heart size={16} fill={video.isLiked ? 'currentColor' : 'none'} /> {video.likesCount}
                    </button>
                  </div>
                </div>
                {video.description && (
                  <div className="watch-desc">
                    <small>{video.category} · {formatChatTime(video.createdAt)}</small>
                    <p>{video.description}</p>
                  </div>
                )}
              </div>

              <div className="card watch-comments">
                <h3><MessageSquare size={17} /> Комментарии ({comments.length})</h3>
                <form className="comment-form" onSubmit={submitComment}>
                  <input
                    placeholder={user ? 'Оставьте комментарий к видео...' : 'Войдите, чтобы комментировать'}
                    value={commentBody}
                    onChange={e => setCommentBody(e.target.value)}
                    disabled={!user}
                  />
                  <button type="submit" disabled={!user || !commentBody.trim()} aria-label="Отправить">
                    <Send size={15} />
                  </button>
                </form>
                <div className="comments-list">
                  {comments.map(c => (
                    <div key={c.id} className="comment-row">
                      <Avatar avatarKey={c.author.avatarKey} avatarUrl={c.author.avatarUrl} name={c.author.displayName} size="tiny" />
                      <div className="comment-bubble">
                        <div className="comment-meta">
                          <Link to={`/profile/${c.author.username}`}><strong>{c.author.displayName}</strong></Link>
                          <time>{formatChatTime(c.createdAt)}</time>
                        </div>
                        <p>{c.body}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <aside className="video-rec-col">
              <h3>Рекомендуемые видео</h3>
              <div className="rec-list">
                {recommended.map(rec => (
                  <Link key={rec.id} to={`/video/${rec.id}`} className="card rec-card">
                    <div className="rec-thumb">
                      <MediaImage src={rec.thumbnailUrl} alt={rec.title} />
                      <span>{formatDuration(rec.durationSeconds)}</span>
                    </div>
                    <div className="rec-copy">
                      <strong>{rec.title}</strong>
                      <small>{rec.author.displayName}</small>
                      <small>{formatViews(rec.viewsCount)} просм.</small>
                    </div>
                  </Link>
                ))}
              </div>
            </aside>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page-scroll">
      <div className="page-container">
        {!publishOpen && <ErrorNotice message={error} onRetry={() => loadCatalog()} />}
        <div className="page-header-row">
          <div>
            <span className="eyebrow">ВИДЕОПЛАТФОРМА</span>
            <h1>Видео<span className="accent-point">.</span></h1>
          </div>
          <div className="header-actions-row">
            {user && (
              <>
                <button type="button" className={`secondary-button ${historyMode ? 'is-active-filter' : ''}`} onClick={() => setHistoryMode(h => !h)}>
                  <History size={16} /> История просмотров
                </button>
                <button type="button" className="primary-button compact-btn" onClick={() => setPublishOpen(true)}>
                  <Plus size={16} /> Опубликовать видео
                </button>
              </>
            )}
          </div>
        </div>

        <div className="toolbar-row">
          <div className="pill-tabs wrap-tabs">
            {VIDEO_CATEGORIES.map(cat => (
              <button key={cat} type="button" aria-selected={!historyMode && category === cat} onClick={() => { setHistoryMode(false); setCategory(cat) }}>
                {cat}
              </button>
            ))}
          </div>
          <label className="search-field inline-search">
            <Search size={16} />
            <input placeholder="Поиск видео" value={search} onChange={e => setSearch(e.target.value)} />
          </label>
        </div>

        {loading ? (
          <div className="video-grid">
            {[1, 2, 3, 4].map(i => <div key={i} className="card skeleton-box" style={{ height: 240 }} />)}
          </div>
        ) : videos.length === 0 ? (
          <div className="card empty-card">
            <strong>{historyMode ? 'История просмотров пуста' : 'Видео не найдены'}</strong>
            <p>{historyMode ? 'Откройте любой ролик из каталога.' : 'Попробуйте изменить фильтр или опубликуйте новое видео.'}</p>
          </div>
        ) : (
          <div className="video-grid">
            {videos.map(v => (
              <Link key={v.id} to={`/video/${v.id}`} className="card video-card">
                <div className="video-thumb">
                  {v.thumbnailUrl ? (
                    <MediaImage src={v.thumbnailUrl} alt={v.title} />
                  ) : (
                    <video src={v.videoUrl} preload="metadata" muted playsInline className="video-thumb-fallback" />
                  )}
                  <span className="video-dur">{formatDuration(v.durationSeconds)}</span>
                </div>
                <div className="video-card-body">
                  <Avatar avatarKey={v.author.avatarKey} avatarUrl={v.author.avatarUrl} name={v.author.displayName} size="small" />
                  <div className="video-card-meta">
                    <h3>{v.title}</h3>
                    <span>{v.author.displayName}</span>
                    <small>{formatViews(v.viewsCount)} просм. · {formatChatTime(v.createdAt)}</small>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {publishOpen && (
        <div className="modal-backdrop" onClick={() => setPublishOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Опубликовать видео</h3>
              <button type="button" onClick={() => setPublishOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={publishVideo} className="modal-form">
              <ErrorNotice message={error} />
              <input className="text-input" placeholder="Название видео" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} required />
              <textarea className="text-input" rows={3} placeholder="Описание видео" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
              <select className="text-input" value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}>
                {VIDEO_CATEGORIES.filter(c => c !== 'Все').map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <DropZone accept="video/mp4,video/webm" label="Перетащите видеофайл (MP4, WebM)" onUploaded={(url, media) => setForm(p => ({ ...p, videoUrl: url, durationSeconds: media.durationSeconds }))} compact />
              <DropZone accept="image/*" label="Загрузить обложку видео" onUploaded={url => setForm(p => ({ ...p, thumbnailUrl: url }))} compact />
              <button type="submit" className="primary-button" disabled={publishing || !form.videoUrl}>
                {publishing ? 'Публикация...' : 'Опубликовать'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
