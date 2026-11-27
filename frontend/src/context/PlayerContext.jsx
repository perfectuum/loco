import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { musicApi } from '../lib/api'
import { useAuth } from './AuthContext'

const PlayerContext = createContext(null)
const PlayerTimeContext = createContext({ currentTime: 0, duration: 0 })

/** Persists audio playback and mini video player across route transitions without re-rendering unrelated views on time ticks. */
export function PlayerProvider({ children }) {
  const { user } = useAuth()
  const audioRef = useRef(null)

  const [queue, setQueue] = useState([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState(0.75)
  const [muted, setMuted] = useState(false)
  const [miniVideo, setMiniVideo] = useState(null)

  const currentTrack = currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null

  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    el.volume = muted ? 0 : volume
  }, [volume, muted])

  useEffect(() => {
    const el = audioRef.current
    if (!el || !currentTrack) return
    if (el.getAttribute('data-track-id') !== currentTrack.id) {
      el.setAttribute('data-track-id', currentTrack.id)
      el.src = currentTrack.audioUrl
      el.currentTime = 0
      setCurrentTime(0)
      setDuration(currentTrack.durationSeconds || 0)
    }
    if (isPlaying) {
      el.play().catch(() => {})
    } else {
      el.pause()
    }
  }, [currentTrack, isPlaying])

  const playTrack = useCallback((track, nextQueue = null) => {
    if (!track) return
    if (Array.isArray(nextQueue) && nextQueue.length > 0) {
      const idx = nextQueue.findIndex(item => item.id === track.id)
      setQueue(nextQueue)
      setCurrentIndex(idx >= 0 ? idx : 0)
    } else {
      setQueue(prev => {
        const idx = prev.findIndex(item => item.id === track.id)
        if (idx >= 0) {
          setCurrentIndex(idx)
          return prev
        }
        const updated = [track, ...prev]
        setCurrentIndex(0)
        return updated
      })
    }
    setIsPlaying(true)
    if (user) {
      musicApi.recordPlay(track.id).catch(() => {})
    }
  }, [user])

  const togglePlay = useCallback(() => {
    if (!currentTrack) return
    setIsPlaying(prev => !prev)
  }, [currentTrack])

  const next = useCallback(() => {
    if (queue.length === 0) return
    const nextIdx = (currentIndex + 1) % queue.length
    setCurrentIndex(nextIdx)
    setIsPlaying(true)
    if (user && queue[nextIdx]) {
      musicApi.recordPlay(queue[nextIdx].id).catch(() => {})
    }
  }, [queue, currentIndex, user])

  const prev = useCallback(() => {
    if (queue.length === 0) return
    const el = audioRef.current
    if (el && el.currentTime > 3) {
      el.currentTime = 0
      setCurrentTime(0)
      return
    }
    const prevIdx = (currentIndex - 1 + queue.length) % queue.length
    setCurrentIndex(prevIdx)
    setIsPlaying(true)
    if (user && queue[prevIdx]) {
      musicApi.recordPlay(queue[prevIdx].id).catch(() => {})
    }
  }, [queue, currentIndex, user])

  const seek = useCallback(sec => {
    const el = audioRef.current
    if (!el) return
    el.currentTime = sec
    setCurrentTime(sec)
  }, [])

  const setVolume = useCallback(v => {
    const clamped = Math.max(0, Math.min(1, Number(v)))
    setVolumeState(clamped)
    if (clamped > 0) setMuted(false)
  }, [])

  const toggleMute = useCallback(() => {
    setMuted(m => !m)
  }, [])

  const addToQueue = useCallback(track => {
    if (!track) return
    setQueue(prev => {
      if (prev.some(item => item.id === track.id)) return prev
      if (prev.length === 0) setCurrentIndex(0)
      return [...prev, track]
    })
  }, [])

  const removeFromQueue = useCallback(idx => {
    setQueue(prev => {
      const nextQueue = prev.filter((_, i) => i !== idx)
      if (nextQueue.length === 0) {
        setCurrentIndex(-1)
        setIsPlaying(false)
      } else if (idx < currentIndex) {
        setCurrentIndex(c => Math.max(0, c - 1))
      } else if (idx === currentIndex) {
        setCurrentIndex(c => Math.min(c, nextQueue.length - 1))
      }
      return nextQueue
    })
  }, [currentIndex])

  const updateTrackInQueue = useCallback((trackId, patch) => {
    setQueue(prev => prev.map(item => (item.id === trackId ? { ...item, ...patch } : item)))
  }, [])

  const openMiniVideo = useCallback((video, startTime = 0) => setMiniVideo({ video, startTime }), [])
  const closeMiniVideo = useCallback(() => setMiniVideo(null), [])

  const value = useMemo(() => ({
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    volume,
    muted,
    playTrack,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    toggleMute,
    addToQueue,
    removeFromQueue,
    updateTrackInQueue,
    miniVideo,
    openMiniVideo,
    closeMiniVideo,
  }), [
    queue, currentIndex, currentTrack, isPlaying, volume, muted,
    playTrack, togglePlay, next, prev, seek, setVolume, toggleMute,
    addToQueue, removeFromQueue, updateTrackInQueue, miniVideo, openMiniVideo, closeMiniVideo,
  ])

  const timeValue = useMemo(() => ({ currentTime, duration }), [currentTime, duration])

  return (
    <PlayerContext.Provider value={value}>
      <PlayerTimeContext.Provider value={timeValue}>
        <audio
          ref={audioRef}
          preload="metadata"
          onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={e => {
            if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
              setDuration(e.currentTarget.duration)
            }
          }}
          onEnded={next}
        />
        {children}
      </PlayerTimeContext.Provider>
    </PlayerContext.Provider>
  )
}

export function usePlayer() {
  return useContext(PlayerContext)
}

export function usePlayerTime() {
  return useContext(PlayerTimeContext)
}
