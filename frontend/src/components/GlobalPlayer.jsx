import { useEffect, useRef } from 'react'
import { Heart, ListMusic, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX, X, Maximize2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { usePlayer, usePlayerTime } from '../context/PlayerContext'
import { useAuth } from '../context/AuthContext'
import { musicApi } from '../lib/api'
import { formatDuration } from '../lib/validation'

export function GlobalPlayer() {
  const {
    currentTrack,
    isPlaying,
    volume,
    muted,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    toggleMute,
    updateTrackInQueue,
  } = usePlayer()
  const { currentTime, duration } = usePlayerTime()
  const { user } = useAuth()
  const navigate = useNavigate()

  async function handleLike() {
    if (!currentTrack) return
    if (!user) {
      navigate('/login')
      return
    }
    try {
      if (currentTrack.isLiked) {
        await musicApi.unlikeTrack(currentTrack.id)
        updateTrackInQueue(currentTrack.id, { isLiked: false, likesCount: Math.max(0, (currentTrack.likesCount || 1) - 1) })
      } else {
        await musicApi.likeTrack(currentTrack.id)
        updateTrackInQueue(currentTrack.id, { isLiked: true, likesCount: (currentTrack.likesCount || 0) + 1 })
      }
    } catch {
      return
    }
  }

  if (!currentTrack) {
    return (
      <div className="global-player is-idle" aria-label="Музыкальный плеер">
        <div className="gp-track">
          <div className="gp-cover gp-cover-empty"><ListMusic size={18} /></div>
          <div className="gp-meta">
            <strong>Плеер LOCO</strong>
            <span>Включите любой трек в разделе «Музыка», он продолжит играть при переходе</span>
          </div>
        </div>
        <Link to="/music" className="secondary-button gp-open-music">Открыть музыку</Link>
      </div>
    )
  }

  const maxSec = Math.max(duration || currentTrack.durationSeconds || 1, 1)

  return (
    <div className="global-player" aria-label="Глобальный музыкальный плеер">
      <div className="gp-track">
        <Link to="/music" className="gp-cover">
          {currentTrack.coverUrl ? <img src={currentTrack.coverUrl} alt={currentTrack.title} /> : <ListMusic size={18} />}
        </Link>
        <div className="gp-meta">
          <Link to="/music"><strong>{currentTrack.title}</strong></Link>
          <span>{currentTrack.artist}</span>
        </div>
        <button
          type="button"
          className={`gp-like ${currentTrack.isLiked ? 'is-liked' : ''}`}
          onClick={handleLike}
          aria-label={currentTrack.isLiked ? 'Убрать из любимых' : 'Мне нравится'}
          title={currentTrack.isLiked ? 'Убрать из любимых' : 'Мне нравится'}
        >
          <Heart size={16} fill={currentTrack.isLiked ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="gp-center">
        <div className="gp-controls">
          <button type="button" onClick={prev} aria-label="Предыдущий трек" title="Предыдущий"><SkipBack size={17} /></button>
          <button type="button" className="gp-play-btn" onClick={togglePlay} aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}>
            {isPlaying ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <button type="button" onClick={next} aria-label="Следующий трек" title="Следующий"><SkipForward size={17} /></button>
        </div>
        <div className="gp-progress">
          <time>{formatDuration(currentTime)}</time>
          <input
            type="range"
            min={0}
            max={maxSec}
            step={0.2}
            value={Math.min(currentTime, maxSec)}
            onChange={e => seek(Number(e.target.value))}
            aria-label="Позиция трека"
          />
          <time>{formatDuration(maxSec)}</time>
        </div>
      </div>

      <div className="gp-volume">
        <button type="button" onClick={toggleMute} aria-label={muted ? 'Включить звук' : 'Выключить звук'}>
          {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={muted ? 0 : volume}
          onChange={e => setVolume(Number(e.target.value))}
          aria-label="Громкость"
        />
      </div>
    </div>
  )
}

export function MiniVideoPlayer() {
  const { miniVideo, closeMiniVideo } = usePlayer()
  const videoRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    const el = videoRef.current
    if (!el || !miniVideo) return
    if (miniVideo.startTime > 0) {
      el.currentTime = miniVideo.startTime
    }
    el.play().catch(() => {})
  }, [miniVideo])

  if (!miniVideo?.video) return null

  return (
    <div className="mini-video-player" role="region" aria-label="Мини-плеер видео">
      <div className="mvp-head">
        <span>{miniVideo.video.title}</span>
        <div className="mvp-actions">
          <button
            type="button"
            onClick={() => {
              const vid = miniVideo.video.id
              closeMiniVideo()
              navigate(`/video/${vid}`)
            }}
            aria-label="Развернуть видео"
            title="Развернуть"
          >
            <Maximize2 size={14} />
          </button>
          <button type="button" onClick={closeMiniVideo} aria-label="Закрыть мини-плеер" title="Закрыть">
            <X size={15} />
          </button>
        </div>
      </div>
      <video ref={videoRef} src={miniVideo.video.videoUrl} controls playsInline className="mvp-video" />
    </div>
  )
}
