import { useEffect, useState } from 'react'
import { mockChats } from '../data/mockChats'
import { getChats } from '../lib/api'

export function useChats(source) {
  const [state, setState] = useState({ chats: mockChats, loading: false, error: '' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (source === 'mock') {
      setState({ chats: mockChats, loading: false, error: '' })
      return
    }
    const controller = new AbortController()
    setState({ chats: [], loading: true, error: '' })
    getChats(controller.signal)
      .then(chats => {
        if (!controller.signal.aborted) setState({ chats, loading: false, error: '' })
      })
      .catch(error => {
        if (!controller.signal.aborted) setState({ chats: [], loading: false, error: error.name === 'TimeoutError' ? 'Сервер не ответил вовремя. Попробуйте ещё раз.' : error.message })
      })
    return () => controller.abort()
  }, [source, attempt])

  return { ...state, retry: () => setAttempt(value => value + 1) }
}
