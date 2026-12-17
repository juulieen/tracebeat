import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Download,
  FileArchive,
  LoaderCircle,
  X,
} from 'lucide-react'
import { RouteIcon } from './Timeline.tsx'
import { PageNav, pageSize } from './PageNav.tsx'
import type { Sport } from './activities.ts'
import { filtered, scan, type Collection, type ImportTracks, type Recording } from './library.ts'

type Props = { fr: boolean; stop: () => void; importTracks: ImportTracks; importing: boolean }
const currentYear = new Date().getFullYear()
const years = Array.from({ length: currentYear - 1969 }, (_, i) => currentYear - i)

export function StravaImport({ fr, stop, importTracks, importing }: Props) {
  const title = fr ? 'Importer depuis Strava' : 'Import from Strava'
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [year, setYear] = useState(0)
  const [sport, setSport] = useState<Sport>('all')
  const [collection, setCollection] = useState<Collection | null>(null)
  const owned = useRef<Collection | null>(null)
  const [page, setPage] = useState(0)
  const [excluded, setExcluded] = useState(new Set<Recording>())
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState('')
  const cancel = useRef<AbortController | null>(null)
  const list = useMemo(
    () => (collection ? filtered(collection, year, sport) : []),
    [collection, year, sport],
  )
  const entries = useMemo(() => list.slice(page * pageSize, (page + 1) * pageSize), [list, page])
  const choices = list.filter((entry) => entry.route !== null)
  const picks = choices.filter((entry) => !excluded.has(entry))
  const all = picks.length === choices.length
  const skipped = list.length - choices.length
  const rows = entries.filter((entry) => entry.route)
  function resetFilter() {
    setPage(0)
    setExcluded(new Set())
  }
  useEffect(() => {
    if (location.hash === '#gpx') dialog.current?.showModal()
    return () => {
      cancel.current?.abort()
      owned.current?.close()
    }
  }, [])

  function clear() {
    cancel.current?.abort()
    setPending(false)
    setStatus('')
    owned.current?.close()
    owned.current = null
    setCollection(null)
    resetFilter()
    setYear(0)
    setSport('all')
  }
  function begin() {
    cancel.current?.abort()
    cancel.current = new AbortController()
    setPending(true)
    setStatus('')
    return cancel.current.signal
  }
  async function open(files: File[]) {
    if (!files.length) return
    const signal = begin()
    try {
      const { openCollection } = await import('./archive.ts')
      const data = await openCollection(files, signal)
      if (signal.aborted) data.close()
      else {
        owned.current = data
        setCollection(data)
      }
    } catch {
      if (signal.aborted) return
      setStatus(
        fr
          ? 'Archive illisible. Choisis un seul ZIP ou des fichiers GPX, FIT ou TCX.'
          : 'Cannot open these files. Choose one ZIP or GPX, FIT or TCX files.',
      )
      setPending(false)
    }
  }
  useEffect(() => {
    if (!collection) return
    const signal = begin()
    scan(entries, signal, (n) => {
      if (!signal.aborted)
        setStatus((fr ? 'Aperçus · ' : 'Previews · ') + n + ' / ' + entries.length)
    })
      .then(() => {
        if (signal.aborted) return
        setStatus('')
        setPending(false)
      })
      .catch(() => {
        if (signal.aborted) return
        setStatus(fr ? 'Lecture interrompue.' : 'Reading interrupted.')
        setPending(false)
      })
    return () => cancel.current?.abort()
  }, [collection, entries, fr])

  async function download() {
    const signal = begin()
    try {
      const { exportTracks } = await import('./archive.ts')
      let lastUpdate = 0
      const { name, blob } = await exportTracks(picks, signal, (n) => {
        const now = performance.now()
        if (!signal.aborted && now - lastUpdate > 100) {
          setStatus('GPX · ' + n + ' / ' + picks.length)
          lastUpdate = now
        }
      })
      if (signal.aborted) return
      const link = document.createElement('a')
      link.download = name
      link.href = URL.createObjectURL(blob)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      setStatus('')
    } catch {
      if (!signal.aborted)
        setStatus(
          fr
            ? 'Export impossible. Essaie une sélection plus petite.'
            : 'Could not export. Try a smaller selection.',
        )
    } finally {
      if (!signal.aborted) setPending(false)
    }
  }
  function apply() {
    if (!collection || pending || !picks.length) return
    // The editor now owns the ZIP until the last selected recording is read.
    owned.current = null
    importTracks(picks, collection)
    dialog.current?.close()
  }
  return (
    <>
      <button
        className="from-strava choose"
        disabled={importing}
        onClick={() => {
          stop()
          dialog.current?.showModal()
        }}
      >
        {title}
        <ChevronRight size={14} />
      </button>
      <dialog className="picker strava-import" ref={dialog} aria-label={title} onClose={clear}>
        <div className="label">
          <h2>{title}</h2>
          <button onClick={() => dialog.current?.close()} aria-label={fr ? 'Fermer' : 'Close'}>
            <X size={20} />
          </button>
        </div>
        <div className={collection ? 'import-list' : 'import-body'}>
          {!collection && (
            <>
              <p>
                {fr ? 'Pour récupérer toutes tes sorties, ' : 'To get all your activities, '}
                <a
                  target="_blank"
                  rel="noreferrer"
                  href="https://www.strava.com/athlete/download_my_account"
                >
                  {fr ? 'demande ton archive Strava' : 'request your Strava archive'}
                  <ArrowUpRight size={13} />
                </a>
                {fr
                  ? '. Télécharge le ZIP via le lien reçu par e-mail, puis dépose-le ici sans le décompresser.'
                  : '. Download the ZIP using the link in your email, then drop it here without unzipping it.'}
              </p>
              <input
                ref={input}
                hidden
                type="file"
                multiple
                accept=".zip,.gpx,.fit,.tcx,.gz"
                aria-label="Archive ZIP"
                onChange={(e) => {
                  void open(Array.from(e.target.files || []))
                  e.target.value = ''
                }}
              />
              <button
                className="zip-drop"
                disabled={pending}
                onClick={() => input.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  if (!pending) void open(Array.from(e.dataTransfer.files))
                }}
              >
                <FileArchive />
                <strong>{fr ? 'Choisir ou déposer le ZIP' : 'Choose or drop the ZIP'}</strong>
                <small>GPX · FIT · TCX · GZ</small>
              </button>
            </>
          )}
          {(!collection || collection.indexed) && (
            <div className="filters">
              <label>
                {fr ? 'Année' : 'Year'}
                <select
                  disabled={pending}
                  value={year}
                  onChange={(e) => {
                    setYear(Number(e.target.value))
                    resetFilter()
                  }}
                >
                  <option value={0}>{fr ? 'Toutes' : 'All years'}</option>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
              <label>
                Sport
                <select
                  disabled={pending}
                  value={sport}
                  onChange={(e) => {
                    setSport(e.target.value as Sport)
                    resetFilter()
                  }}
                >
                  <option value="all">{fr ? 'Tous les sports' : 'All sports'}</option>
                  <option value="run">{fr ? 'Course et trail' : 'Run and trail'}</option>
                  <option value="bike">{fr ? 'Vélo' : 'Ride'}</option>
                  <option value="walk">{fr ? 'Marche et randonnée' : 'Walk and hike'}</option>
                </select>
              </label>
            </div>
          )}
          {!collection && (
            <small>
              {fr
                ? 'Pour une seule activité sur Strava, ouvre le menu ⋯ puis « Exporter en GPX ». Tes fichiers restent sur cet appareil.'
                : 'For a single Strava activity, open the ⋯ menu and choose “Export GPX”. Files stay on this device.'}
            </small>
          )}
          {pending && (
            <div className="row">
              <LoaderCircle size={16} className="spin" />
              <button className="choose" onClick={clear}>
                {fr ? 'Annuler' : 'Cancel'}
              </button>
            </div>
          )}
          {(status || (collection && !pending && (skipped > 0 || !choices.length))) && (
            <small role="status">
              {status ||
                (!choices.length
                  ? fr
                    ? 'Aucun tracé GPS trouvé.'
                    : 'No GPS tracks found.'
                  : skipped +
                    (fr
                      ? skipped === 1
                        ? ' activité ignorée.'
                        : ' activités ignorées.'
                      : skipped === 1
                        ? ' activity skipped.'
                        : ' activities skipped.'))}
            </small>
          )}
          <PageNav fr={fr} page={page} total={list.length} change={setPage} disabled={pending} />
          {!pending && !rows.length && choices.length > 0 && (
            <small>
              {fr ? 'Aucun tracé valide sur cette page.' : 'No valid tracks on this page.'}
            </small>
          )}
          {choices.length > 0 && (
            <>
              <div className="label">
                <strong>
                  {picks.length} / {choices.length} {fr ? 'sélectionnés' : 'selected'}
                </strong>
                <button
                  disabled={pending}
                  className="choose"
                  onClick={() => setExcluded(all ? new Set(choices) : new Set())}
                >
                  {all ? (fr ? 'Aucun' : 'Clear all') : fr ? 'Tous' : 'Select all'}
                </button>
              </div>
              {rows.length > 0 && (
                <div className="activities" key={page}>
                  {rows.map((entry, i) => {
                    const { route, date, sport, name } = entry
                    if (!route) return null
                    const checked = !excluded.has(entry)
                    return (
                      <button
                        key={i}
                        disabled={pending}
                        aria-pressed={checked}
                        onClick={() => {
                          const next = new Set(excluded)
                          if (checked) next.add(entry)
                          else next.delete(entry)
                          setExcluded(next)
                        }}
                      >
                        <span>{checked && <Check size={14} />}</span>
                        <RouteIcon route={route} />
                        <div>
                          {sport || name}
                          {(date || sport) && <small>{date || name}</small>}
                        </div>
                        {route.km.toFixed(2)} km
                      </button>
                    )
                  })}
                </div>
              )}
              <small>
                {fr
                  ? 'Les GPX contiennent tes positions GPS réelles.'
                  : 'GPX files contain your actual GPS coordinates.'}
              </small>
            </>
          )}
        </div>
        {collection && (
          <div className="label import-actions">
            <button className="choose" onClick={clear}>
              {fr ? 'Retour' : 'Back'}
            </button>
            {choices.length > 0 && (
              <>
                <button
                  className="choose save-gpx"
                  disabled={pending || !picks.length}
                  onClick={download}
                  aria-label={fr ? 'Télécharger les GPX' : 'Download GPX'}
                >
                  <Download size={15} />
                  {picks.length > 1 ? 'GPX (.zip)' : 'GPX'}
                </button>
                <button className="export" disabled={pending || !picks.length} onClick={apply}>
                  {fr ? 'Importer' : 'Import'} ({picks.length})
                </button>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  )
}
