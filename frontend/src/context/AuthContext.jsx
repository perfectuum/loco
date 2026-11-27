import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  authApi,
  getStoredRefreshToken,
  refreshSession,
  setAuthListener,
  setAuthToken,
  setStoredRefreshToken,
} from '../lib/api'

const AuthContext = createContext(null)

/** Provides JWT session state and silent refresh lifecycle across the app. */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [accessToken, setAccessToken] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setAuthListener(session => {
      if (!session) {
        setUser(null)
        setAccessToken('')
      } else {
        setUser(session.user)
        setAccessToken(session.accessToken)
      }
    })

    let active = true
    ;(async () => {
      try {
        if (getStoredRefreshToken()) {
          const session = await refreshSession()
          if (active && session?.user) {
            setUser(session.user)
            setAccessToken(session.accessToken)
          }
        }
      } catch {
        setUser(null)
      } finally {
        if (active) setReady(true)
      }
    })()

    return () => {
      active = false
      setAuthListener(null)
    }
  }, [])

  const applySession = useCallback(session => {
    setAuthToken(session.accessToken)
    setStoredRefreshToken(session.refreshToken)
    setAccessToken(session.accessToken)
    setUser(session.user)
    return session.user
  }, [])

  const login = useCallback(async (loginValue, password) => {
    const session = await authApi.login({ login: loginValue, password })
    return applySession(session)
  }, [applySession])

  const register = useCallback(async payload => {
    const session = await authApi.register(payload)
    return applySession(session)
  }, [applySession])

  const logout = useCallback(async () => {
    const rt = getStoredRefreshToken()
    try {
      await authApi.logout(rt)
    } finally {
      setAuthToken('')
      setStoredRefreshToken('')
      setAccessToken('')
      setUser(null)
    }
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!accessToken) return null
    const fresh = await authApi.me()
    setUser(fresh)
    return fresh
  }, [accessToken])

  const value = useMemo(
    () => ({ user, setUser, accessToken, ready, login, register, logout, refreshProfile }),
    [user, accessToken, ready, login, register, logout, refreshProfile],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
