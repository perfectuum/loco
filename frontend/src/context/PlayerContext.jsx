import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { musicApi } from '../lib/api'
import { useAuth } from './AuthContext'

const PlayerContext = createContext(null)
const PlayerTimeContext = createContext({ currentTime: 0, duration: 0 })

/** Persists audio playback and mini video player across route transitions without re-rendering unrelated views on time ticks. */
export function PlayerProvider({ children }) {
  const { user } = useAuth()
  const audioRef = useRef(null)

  const [{ queue, currentIndex, isPlaying }, setPlayback] = useState({
    queue: [], currentIndex: -1, isPlaying: false,
  })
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
    if (!el) return
    if (!currentTrack) {
      el.pause()
      if (el.hasAttribute('src')) {
        el.removeAttribute('src')
        el.removeAttribute('data-track-id')
        el.load()
      }
      setCurrentTime(0)
      setDuration(0)
      return
    }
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
      setPlayback({ queue: nextQueue, currentIndex: idx >= 0 ? idx : 0, isPlaying: true })
    } else {
      setPlayback(prev => {
        const idx = prev.queue.findIndex(item => item.id === track.id)
        if (idx >= 0) {
          return { ...prev, currentIndex: idx, isPlaying: true }
        }
        return { queue: [track, ...prev.queue], currentIndex: 0, isPlaying: true }
      })
    }
    if (user) {
      musicApi.recordPlay(track.id).catch(() => {})
    }
  }, [user])

  const togglePlay = useCallback(() => {
    setPlayback(prev => prev.currentIndex < 0 ? prev : { ...prev, isPlaying: !prev.isPlaying })
  }, [])

  const next = useCallback(() => {
    if (queue.length === 0) return
    const nextIdx = (currentIndex + 1) % queue.length
    setPlayback(prev => ({ ...prev, currentIndex: nextIdx, isPlaying: true }))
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
    setPlayback(prev => ({ ...prev, currentIndex: prevIdx, isPlaying: true }))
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
    setPlayback(prev => {
      if (prev.queue.some(item => item.id === track.id)) return prev
      return { ...prev, queue: [...prev.queue, track], currentIndex: Math.max(0, prev.currentIndex) }
    })
  }, [])

  const removeFromQueue = useCallback(idx => {
    setPlayback(prev => {
      if (idx < 0 || idx >= prev.queue.length) return prev
      const nextQueue = prev.queue.filter((_, i) => i !== idx)
      if (nextQueue.length === 0) {
        return { queue: [], currentIndex: -1, isPlaying: false }
      }
      const nextIndex = idx < prev.currentIndex ? prev.currentIndex - 1 : prev.currentIndex
      return { ...prev, queue: nextQueue, currentIndex: Math.min(nextIndex, nextQueue.length - 1) }
    })
  }, [])

  const updateTrackInQueue = useCallback((trackId, patch) => {
    setPlayback(prev => ({
      ...prev,
      queue: prev.queue.map(item => (item.id === trackId ? { ...item, ...patch } : item)),
    }))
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
