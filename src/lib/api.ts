import { Message, Settings, Ticker } from './types'

export const ApiUrl = import.meta.env.TICKER_API_URL || '/api'

// The API returns attachment URLs relative to the site serving them, as
// /api/media/<file>. That resolves by itself with the default relative ApiUrl,
// but not when TICKER_API_URL points somewhere else.
export function mediaUrl(url: string): string {
  return url.startsWith('/api/') ? `${ApiUrl}${url.slice('/api'.length)}` : url
}

type InitResponseData = {
  settings: Settings
  ticker: Ticker | null
}

export type InitResponse = {
  data: InitResponseData
}

type TimelineResponseData = {
  messages: Message[]
}

export type TimelineResponse = {
  data: TimelineResponseData
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(path)

  if (!response.ok) {
    throw new Error(`The server responses with an error: ${response.statusText} (${response.status})`)
  }

  // The API reports some errors, like an unknown ticker, with status code 200
  const body = await response.json()
  if (body?.status === 'error') {
    throw new Error(body.error?.message || 'Unknown error')
  }

  return body
}

export async function getInit(): Promise<InitResponse> {
  return get(`${ApiUrl}/init`)
}

export type TimelineOpts = {
  after?: number
  before?: number
}

export async function getTimeline(opts: TimelineOpts): Promise<TimelineResponse> {
  if (opts.after != null) {
    return get(`${ApiUrl}/timeline?after=${opts.after}`)
  }

  if (opts.before != null) {
    return get(`${ApiUrl}/timeline?before=${opts.before}`)
  }

  return get(`${ApiUrl}/timeline`)
}
