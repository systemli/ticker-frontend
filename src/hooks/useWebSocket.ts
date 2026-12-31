import { useEffect, useRef } from 'react'
import { ApiUrl } from '../lib/api'
import { WebSocketMessage } from '../lib/types'

type UseWebSocketOptions = {
  onMessage?: (message: WebSocketMessage) => void
  onOpen?: () => void
  enabled?: boolean
}

// React StrictMode mounts effects twice, the delay avoids a connection that is closed right away
const CONNECT_DELAY_MS = 50
const BASE_RECONNECT_DELAY_MS = 5 * 1000
const MAX_RECONNECT_DELAY_MS = 30 * 1000
const STABLE_CONNECTION_MS = 10 * 1000

function webSocketUrl(): string {
  if (ApiUrl.startsWith('/')) {
    const { protocol, host } = globalThis.location
    return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}${ApiUrl}/ws`
  }

  if (!/^https?:\/\//.test(ApiUrl)) {
    throw new Error('Invalid API URL: must start with http:// or https://')
  }

  return `${ApiUrl.replace(/^http/, 'ws')}/ws`
}

// The random delay keeps clients from reconnecting all at once after a server restart
function reconnectDelay(attempt: number): number {
  return Math.random() * Math.min(BASE_RECONNECT_DELAY_MS * 2 ** attempt, MAX_RECONNECT_DELAY_MS)
}

export const useWebSocket = ({ onMessage, onOpen, enabled = true }: UseWebSocketOptions = {}) => {
  // Callbacks change on every render, which must not reopen the connection
  const callbacksRef = useRef({ onMessage, onOpen })
  useEffect(() => {
    callbacksRef.current = { onMessage, onOpen }
  })

  useEffect(() => {
    if (!enabled) return

    let socket: WebSocket | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    let openedAt = 0

    const scheduleConnect = (delay: number) => {
      clearTimeout(timer)
      timer = setTimeout(connect, delay)
    }

    const connect = () => {
      clearTimeout(timer)
      if (socket) return

      let current: WebSocket
      try {
        current = new WebSocket(webSocketUrl())
      } catch (error) {
        console.error('Failed to create WebSocket connection:', error)
        return
      }
      socket = current

      current.onopen = () => {
        openedAt = Date.now()
        callbacksRef.current.onOpen?.()
      }

      current.onmessage = event => {
        try {
          callbacksRef.current.onMessage?.(JSON.parse(event.data) as WebSocketMessage)
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error)
        }
      }

      current.onclose = () => {
        socket = null
        if (openedAt > 0 && Date.now() - openedAt > STABLE_CONNECTION_MS) {
          attempts = 0
        }
        openedAt = 0
        scheduleConnect(reconnectDelay(attempts))
        attempts += 1
      }
    }

    // Phones suspend timers and connections in the background
    const handleWakeUp = () => {
      if (document.visibilityState === 'visible') {
        connect()
      }
    }

    scheduleConnect(CONNECT_DELAY_MS)
    globalThis.addEventListener('online', handleWakeUp)
    document.addEventListener('visibilitychange', handleWakeUp)

    return () => {
      clearTimeout(timer)
      globalThis.removeEventListener('online', handleWakeUp)
      document.removeEventListener('visibilitychange', handleWakeUp)

      if (socket) {
        socket.onopen = null
        socket.onmessage = null
        socket.onclose = null
        socket.close()
      }
    }
  }, [enabled])
}
