import { FC, useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useMessages } from '../hooks/useMessages'
import EmptyMessageList from './EmptyMessageList'
import Loader from './Loader'
import Message from './Message'
import useTicker from './useTicker'

const MessageList: FC = () => {
  const { t } = useTranslation()
  const { messages, fetchNextPage, hasNextPage, isFetching, isFetchingNextPage, isLoading, isError, isFetchNextPageError, error } = useMessages()
  const { isOffline } = useTicker()

  const loadMoreSpinnerRef = useRef<HTMLDivElement>(null)

  const fetchOlderMessagesCallback = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      // Loading older messages would cancel a running refetch of the newest ones
      if (entries[0].isIntersecting && hasNextPage && !isFetching && !isFetchNextPageError && !isOffline) {
        void fetchNextPage()
      }
    },
    [fetchNextPage, hasNextPage, isFetching, isFetchNextPageError, isOffline]
  )

  // Intersection Observer for loading older messages
  useEffect(() => {
    const observer = new IntersectionObserver(fetchOlderMessagesCallback, {
      root: null,
      rootMargin: '0px',
      threshold: 1.0,
    })

    const currentRef = loadMoreSpinnerRef.current

    if (currentRef) {
      observer.observe(currentRef)
    }

    return () => {
      if (currentRef) {
        observer.unobserve(currentRef)
      }
    }
  }, [fetchOlderMessagesCallback])

  if (isLoading) {
    return <Loader content={t('loading')} />
  }

  if (isError && messages.length === 0) {
    return <div className="p-4 text-red-600 dark:text-red-400">{t('errorLoading', { message: error?.message || t('unknownError') })}</div>
  }

  if (messages.length === 0) {
    return <EmptyMessageList />
  }

  return (
    <div>
      {messages.map(message => (
        <Message key={message.id} message={message} />
      ))}
      {isFetchNextPageError && !isFetchingNextPage && (
        <div className="py-4 text-center text-red-600 dark:text-red-400">
          <p>{t('errorLoading', { message: error?.message || t('unknownError') })}</p>
          <button className="mt-2 underline" onClick={() => fetchNextPage()}>
            {t('reload')}
          </button>
        </div>
      )}
      {hasNextPage && !isFetchNextPageError && (
        <div ref={loadMoreSpinnerRef} className="py-4 text-center">
          {isFetchingNextPage ? <Loader content={t('loadingMore')} /> : <span className="text-gray-500 dark:text-gray-400">{t('loading')}</span>}
        </div>
      )}
    </div>
  )
}

export default MessageList
