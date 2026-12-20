import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { NewJobInput } from '@shared/types'
import { api, ApiError } from './api'

/*
 * Jobs registered without internet wait here (in the phone's storage) and upload by themselves
 * when the signal comes back. Each job carries its own id, so a retry can never create it twice.
 */

const KEY = 'la11-outbox-v1'
const EVENT = 'la11-outbox'

export interface OutboxItem {
  input: NewJobInput
  queuedAt: string
  /** Set when the server rejected it (e.g. a washer was deactivated): needs a human. */
  error?: string
}

function read(): OutboxItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as OutboxItem[]
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

let cache = read()
function write(items: OutboxItem[]) {
  cache = items
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch {
    // Storage full or blocked: the item stays in memory until the page closes.
  }
  dispatchEvent(new Event(EVENT))
}

export function enqueue(input: NewJobInput) {
  write([...cache.filter(i => i.input.id !== input.id), { input, queuedAt: new Date().toISOString() }])
}

export function discard(id: string) {
  write(cache.filter(i => i.input.id !== id))
}

export function useOutbox(): OutboxItem[] {
  return useSyncExternalStore(
    cb => {
      addEventListener(EVENT, cb)
      addEventListener('storage', cb)
      return () => {
        removeEventListener(EVENT, cb)
        removeEventListener('storage', cb)
      }
    },
    () => cache,
  )
}

let flushing = false
/** Uploads what is waiting. Returns how many were uploaded. */
export async function flushOutbox(qc: QueryClient): Promise<number> {
  if (flushing || !navigator.onLine) return 0
  flushing = true
  let done = 0
  try {
    for (const item of read()) {
      if (item.error) continue
      try {
        await api('app/jobs', { body: item.input })
        discard(item.input.id)
        done++
      } catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) {
          write(read().map(i => (i.input.id === item.input.id ? { ...i, error: e.message } : i)))
          continue
        }
        break // Still offline (or the server is down): try again later.
      }
    }
  } finally {
    flushing = false
  }
  if (done) await qc.invalidateQueries({ queryKey: ['jobs'] })
  return done
}

export const isNetworkError = (e: unknown) => e instanceof ApiError && e.status === 0
