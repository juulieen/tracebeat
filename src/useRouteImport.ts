import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { defaultVisible, scan, type ImportTracks } from './library.ts'
import { initialSelection, type Selection } from './RouteSelection.tsx'
import type { Route } from './routes.ts'

type Progress = { done: number; total: number; routes: Route[]; fromStrava: boolean }

export function useRouteImport(
  selection: Selection,
  setSelection: Dispatch<SetStateAction<Selection>>,
  setNotice: (message: string) => void,
  fr: boolean,
  { playing, time }: { playing: boolean; time: number },
) {
  const lastTime = useRef(0)
  const [progress, setProgress] = useState<Progress | null>(null)
  const job = useRef<{ controller: AbortController; previous: Selection; started: boolean } | null>(
    null,
  )
  useEffect(() => () => job.current?.controller.abort(), [])

  function cancel() {
    const current = job.current
    if (!current) return
    current.controller.abort()
    job.current = null
    setProgress(null)
    setSelection(current.previous)
  }

  const start: ImportTracks = (entries, collection) => {
    const previous = job.current?.previous ?? selection
    cancel()
    setNotice('')
    if (!entries.length) {
      collection?.close()
      setNotice(fr ? 'Aucun parcours valide.' : 'No routes found.')
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    job.current = { controller, previous, started: false }
    const total = entries.length
    const fromStrava = !!collection
    setProgress({ done: 0, total, routes: [], fromStrava })
    scan(entries, signal, (done, routes) => {
      if (!signal.aborted) setProgress({ done, total, routes: routes.slice(), fromStrava })
    })
      .catch(() => {
        if (signal.aborted) return
        cancel()
        setNotice(fr ? 'Lecture interrompue.' : 'Reading interrupted.')
      })
      .finally(() => collection?.close())
  }

  // Adopt new batches between playbacks or while paused. Replanning the
  // rotation halfway through a shot would swap the on-screen tracks.
  useEffect(() => {
    const current = job.current
    const restarted = time < lastTime.current
    lastTime.current = time
    if (!current || !progress || (playing && !restarted)) return
    const { routes, done, total, fromStrava } = progress
    const finished = done === total
    if (routes.length && (finished || routes.length >= defaultVisible)) {
      const first = !current.started
      setSelection((prev) => ({
        ...(first ? initialSelection(routes) : prev),
        routes,
        order: routes,
        poolSize: routes.length,
        reading: !finished,
        fromStrava,
        cycling: first ? (finished ? routes.length : total) > defaultVisible : prev.cycling,
      }))
      current.started = true
    }
    if (!finished) return
    job.current = null
    setProgress(null)
    const skipped = total - routes.length
    if (!routes.length)
      setNotice(
        fr
          ? 'Aucun parcours valide. Choisis des fichiers contenant au moins deux points distincts.'
          : 'No routes found. Choose files with at least two distinct points.',
      )
    else if (skipped)
      setNotice(
        fr
          ? skipped === 1
            ? '1 fichier ignoré, invalide ou de plus de 20 Mo.'
            : skipped + ' fichiers ignorés, invalides ou de plus de 20 Mo.'
          : skipped === 1
            ? '1 file skipped. Invalid recording or larger than 20 MB.'
            : skipped + ' files skipped. Invalid recordings or larger than 20 MB.',
      )
  }, [progress, playing, time, fr, setSelection, setNotice])

  return { start, cancel, progress }
}
