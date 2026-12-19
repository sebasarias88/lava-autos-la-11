import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Job, JobStatus, PayMethod } from '@shared/types'
import { useToast } from '@/components/toast'
import { api, errorMessage } from './api'
import { keys } from './queries'
import { uploadPhoto } from './upload'

export const useActiveJobs = () => useQuery({ queryKey: keys.active, queryFn: () => api<Job[]>('app/jobs/active'), refetchInterval: 60_000 })

export const useJob = (id: string | null) => useQuery({ queryKey: keys.job(id ?? ''), queryFn: () => api<Job>(`app/jobs/${id}`), enabled: !!id })

/** After any change to a job: put the fresh copy in the cache and refresh every list that may show it. */
export function useJobUpdated() {
  const qc = useQueryClient()
  return async (job?: Job) => {
    if (job) qc.setQueryData(keys.job(job.id), job)
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['jobs'], predicate: q => !(job && q.queryKey[1] === 'one' && q.queryKey[2] === job.id) }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
      qc.invalidateQueries({ queryKey: ['me'] }),
      qc.invalidateQueries({ queryKey: keys.balances }),
    ])
  }
}

type Action =
  | { kind: 'status'; status: JobStatus }
  | { kind: 'collect'; method: PayMethod; deliver?: boolean }
  | { kind: 'uncollect' }
  | { kind: 'cancel'; reason: string }
  | { kind: 'restore' }

/** One mutation for the quick actions; `variables` tells which button shows the spinner. */
export function useJobAction(jobId: string) {
  const toast = useToast()
  const updated = useJobUpdated()
  return useMutation({
    mutationFn: (a: Action) => {
      if (a.kind === 'status') return api<Job>(`app/jobs/${jobId}/status`, { body: { status: a.status } })
      if (a.kind === 'collect') return api<Job>(`app/jobs/${jobId}/collect`, { body: { method: a.method, deliver: a.deliver ?? true } })
      if (a.kind === 'cancel') return api<Job>(`app/jobs/${jobId}/cancel`, { body: { reason: a.reason } })
      return api<Job>(`app/jobs/${jobId}/${a.kind}`, { body: {} })
    },
    onSuccess: async job => {
      await updated(job)
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
}

export function usePhotoUpload(jobId: string) {
  const toast = useToast()
  const updated = useJobUpdated()
  return useMutation({
    mutationFn: async ({ files, stage }: { files: File[]; stage: 'arrival' | 'departure' }) => {
      let job: Job | undefined
      for (const f of files) job = await uploadPhoto<Job>(`app/jobs/${jobId}/photos?stage=${stage}`, f)
      return job
    },
    onSuccess: async job => {
      await updated(job)
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
}

export const nextStep: Partial<Record<JobStatus, { status: JobStatus; label: string }>> = {
  waiting: { status: 'washing', label: 'Empezar a lavar' },
  washing: { status: 'ready', label: 'Marcar listo' },
}
