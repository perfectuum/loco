import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { notificationsApi, refreshSession } from '../lib/api'

const WebSocketContext = createContext(null)

function needsRefresh(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const { exp } = JSON.parse(atob(payload))
    return typeof exp === 'number' && exp * 1000 <= Date.now() + 5000
  } catch {
    return false
  }
}

/** Manages real-time WebSocket connection, online presence, typing states, and live notifications. */
export function WebSocketProvider({ children }) {
  const { user, accessToken } = useAuth()
  const [onlineUsers, setOnlineUsers] = useState(() => new Set())
  const [typingByChat, setTypingByChat] = useState({})
  const [notifications, setNotifications] = useState([])
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [connected, setConnected] = useState(false)

  const wsRef = useRef(null)
  const listenersRef = useRef(new Set())
  const typingTimersRef = useRef(new Map())

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([])
      setUnreadNotifications(0)
      return
    }
    try {
      const res = await notificationsApi.list()
      setNotifications(res.data || [])
      setUnreadNotifications(res.meta?.unreadCount || 0)
    } catch {
      return
    }
  }, [user])

  useEffect(() => {
    loadNotifications()
  }, [loadNotifications])

  useEffect(() => {
    if (!user || !accessToken) {
      setConnected(false)
      setOnlineUsers(new Set())
      setTypingByChat({})
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
      return
    }

    let closedByEffect = false
    let reconnectTimer = null

    function scheduleReconnect() {
      if (!closedByEffect) reconnectTimer = window.setTimeout(reconnect, 2500)
    }

    async function reconnect() {
      if (closedByEffect) return
      if (!needsRefresh(accessToken)) {
        connect()
        return
      }
      try {
        // The auth provider receives the refreshed session and starts a new connection.
        await refreshSession()
      } catch {
        scheduleReconnect()
      }
    }

    function connect() {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(accessToken)}`
      const socket = new WebSocket(url)
      wsRef.current = socket

      socket.onopen = () => {
        if (!closedByEffect) setConnected(true)
      }

      socket.onclose = () => {
        if (closedByEffect) return
        setConnected(false)
        scheduleReconnect()
      }

      socket.onmessage = event => {
        let parsed
        try {
          parsed = JSON.parse(event.data)
        } catch {
          return
        }
        if (!parsed?.type) return

        if (parsed.type === 'presence:init') {
          setOnlineUsers(new Set(parsed.data?.onlineUsers || []))
        } else if (parsed.type === 'presence') {
          setOnlineUsers(prev => {
            const next = new Set(prev)
            if (parsed.data?.online) next.add(parsed.data.userId)
            else next.delete(parsed.data.userId)
            return next
          })
        } else if (parsed.type === 'typing:start' || parsed.type === 'typing:stop') {
          const { chatId, userId: senderId, displayName } = parsed.data || {}
          if (!chatId || !senderId || senderId === user.id) return
          const timerKey = `${chatId}:${senderId}`
          if (typingTimersRef.current.has(timerKey)) {
            clearTimeout(typingTimersRef.current.get(timerKey))
            typingTimersRef.current.delete(timerKey)
          }
          if (parsed.type === 'typing:stop') {
            setTypingByChat(prev => {
              const chatMap = { ...(prev[chatId] || {}) }
              delete chatMap[senderId]
              return { ...prev, [chatId]: chatMap }
            })
          } else {
            setTypingByChat(prev => ({
              ...prev,
              [chatId]: { ...(prev[chatId] || {}), [senderId]: displayName || 'Пользователь' },
            }))
            const tid = window.setTimeout(() => {
              setTypingByChat(prev => {
                const chatMap = { ...(prev[chatId] || {}) }
                delete chatMap[senderId]
                return { ...prev, [chatId]: chatMap }
              })
            }, 3500)
            typingTimersRef.current.set(timerKey, tid)
          }
        } else if (parsed.type === 'notification:new' && parsed.data) {
          setNotifications(prev => [parsed.data, ...prev])
          setUnreadNotifications(n => n + 1)
        }

        for (const fn of listenersRef.current) {
          try {
            fn(parsed)
          } catch {
            continue
          }
        }
      }
    }

    connect()

    return () => {
      closedByEffect = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      for (const tid of typingTimersRef.current.values()) {
        clearTimeout(tid)
      }
      typingTimersRef.current.clear()
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
    }
  }, [user, accessToken])

  const subscribe = useCallback(fn => {
    listenersRef.current.add(fn)
    return () => listenersRef.current.delete(fn)
  }, [])

  const sendTyping = useCallback((chatId, isTyping) => {
    const socket = wsRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN || !chatId) return
    socket.send(JSON.stringify({ type: isTyping ? 'typing:start' : 'typing:stop', chatId }))
  }, [])

  const markNotificationRead = useCallback(async id => {
    await notificationsApi.readOne(id)
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, isRead: true } : n)))
    setUnreadNotifications(n => Math.max(0, n - 1))
  }, [])

  const markAllNotificationsRead = useCallback(async () => {
    await notificationsApi.readAll()
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })))
    setUnreadNotifications(0)
  }, [])

  const value = useMemo(() => ({
    connected,
    onlineUsers,
    typingByChat,
    notifications,
    unreadNotifications,
    loadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    subscribe,
    sendTyping,
  }), [
    connected, onlineUsers, typingByChat, notifications, unreadNotifications,
    loadNotifications, markNotificationRead, markAllNotificationsRead, subscribe, sendTyping,
  ])

  return (
    <WebSocketContext.Provider value={value}>
      {children}
    </WebSocketContext.Provider>
  )
}

export function useWS() {
  return useContext(WebSocketContext)
}
