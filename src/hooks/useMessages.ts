import { InfiniteData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import useTicker from '../components/useTicker'
import { getTimeline, TimelineResponse } from '../lib/api'
import { Message, WebSocketMessage } from '../lib/types'
import { useWebSocket } from './useWebSocket'

const MESSAGES_QUERY_KEY = ['messages'] as const

export type MessagesPageParam = {
  before?: number
  after?: number
}

/**
 * Hook for managing messages with infinite loading and real-time updates.
 * Handles initial loading, pagination, and live WebSocket updates.
 */
export const useMessages = () => {
  const queryClient = useQueryClient()
  const { ticker, isOffline, setIsOffline } = useTicker()
  const wasOfflineRef = useRef(isOffline)

  const refetchMessages = useCallback(() => {
    void queryClient.refetchQueries({ queryKey: MESSAGES_QUERY_KEY })
  }, [queryClient])

  // When coming back online, refetch messages to fill any gaps
  useEffect(() => {
    if (wasOfflineRef.current && !isOffline) {
      // We just came back online - refetch to fill any gaps
      refetchMessages()
    }
    wasOfflineRef.current = isOffline
  }, [isOffline, refetchMessages])

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isFetched, isFetching, isLoading, isError, isFetchNextPageError, error } = useInfiniteQuery({
    queryKey: MESSAGES_QUERY_KEY,
    queryFn: async ({ pageParam }: { pageParam?: MessagesPageParam }) => {
      try {
        const timeline = await getTimeline(pageParam || {})
        setIsOffline(false)
        return timeline
      } catch (err) {
        if (err instanceof TypeError) {
          setIsOffline(true)
        }
        throw err
      }
    },
    getNextPageParam: (lastPage: TimelineResponse) => {
      // Check if there are messages in the last page
      if (lastPage.data.messages.length === 0) {
        return undefined
      }

      // Get the oldest message ID from the last page for pagination
      const oldestMessage = lastPage.data.messages[lastPage.data.messages.length - 1]
      return { before: oldestMessage.id }
    },
    initialPageParam: undefined,
    enabled: !!ticker, // Only fetch when ticker is available
    refetchOnMount: 'always', // Restored messages may be outdated
    refetchOnWindowFocus: 'always', // Phones suspend the connection in the background
    refetchInterval: query => (query.state.status === 'error' ? 30 * 1000 : false),
  })

  // Memoized messages array from all pages
  const messages: Message[] = useMemo(() => {
    return data?.pages.flatMap(page => page.data.messages) ?? []
  }, [data?.pages])

  // Add new message to the beginning of the first page
  const addMessage = useCallback(
    (newMessage: Message) => {
      queryClient.setQueryData<InfiniteData<TimelineResponse>>(MESSAGES_QUERY_KEY, oldData => {
        if (!oldData) return oldData

        // Prevent duplicate messages
        const messageExists = oldData.pages.some(page => page.data.messages.some(msg => msg.id === newMessage.id))
        if (messageExists) return oldData

        // Add to the first page or create one if needed
        const newPages = [...oldData.pages]
        if (newPages.length > 0) {
          newPages[0] = {
            ...newPages[0],
            data: {
              ...newPages[0].data,
              messages: [newMessage, ...newPages[0].data.messages],
            },
          }
        } else {
          // Create first page if none exists
          newPages.push({
            data: { messages: [newMessage] },
          })
        }

        return {
          ...oldData,
          pages: newPages,
        }
      })
    },
    [queryClient]
  )

  // Remove message from all pages
  const removeMessage = useCallback(
    (messageId: number) => {
      queryClient.setQueryData<InfiniteData<TimelineResponse>>(MESSAGES_QUERY_KEY, oldData => {
        if (!oldData) return oldData

        const newPages = oldData.pages.map(page => ({
          ...page,
          data: {
            ...page.data,
            messages: page.data.messages.filter(msg => msg.id !== messageId),
          },
        }))

        return {
          ...oldData,
          pages: newPages,
        }
      })
    },
    [queryClient]
  )

  // WebSocket integration for real-time updates
  useWebSocket({
    // A request that started before the connection was open may miss messages. Waiting for the
    // first one ensures that the refetch below starts a new request.
    enabled: !!ticker && isFetched,
    onOpen: refetchMessages,
    onMessage: (wsMessage: WebSocketMessage) => {
      // Only handle messages for the current ticker
      if (wsMessage.tickerId !== ticker?.id) return

      // The response of a running request may lack this change and would overwrite it
      const mayBeOverwritten = queryClient.isFetching({ queryKey: MESSAGES_QUERY_KEY }) > 0

      switch (wsMessage.type) {
        case 'message_created':
          addMessage(wsMessage.data.message)
          break
        case 'message_deleted':
          removeMessage(wsMessage.data.messageId)
          break
        default: {
          // Log unknown message types for debugging
          const exhaustiveCheck: never = wsMessage
          console.warn('Received unknown WebSocket message type:', exhaustiveCheck)
        }
      }

      if (mayBeOverwritten) {
        refetchMessages()
      }
    },
  })

  return {
    messages,
    fetchNextPage, // Load older messages
    hasNextPage,
    isFetching,
    isFetchingNextPage,
    isLoading,
    isError,
    isFetchNextPageError,
    error,
  }
}
