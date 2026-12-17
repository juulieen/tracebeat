import { useEffect, useRef, useState } from 'react'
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
import { initialSelection, type Selection } from './RouteSelection.tsx'
import type { Sport } from './activities.ts'
import type { Collection, Page } from './archive.ts'

type Props = { fr: boolean; stop: () => void; setSelection: (s: Selection) => void }
const currentYear = new Date().getFullYear()
const years = Array.from({ length: currentYear - 1969 }, (_, i) => currentYear - i)

export function StravaImport({ fr, stop, setSelection }: Props) {
  const title = fr ? 'Importer depuis Strava' : 'Import from Strava'
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [year, setYear] = useState(0)
  const [sport, setSport] = useState<Sport>('all')
  const [offsets, setOffsets] = useState([0])
  const [collection, setCollection] = useState<Collection | null>(null)
  const [page, setPage] = useState<Page | null>(null)
  const [selected, setSelected] = useState(new Set<number>())
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState('')
  const cancel = useRef<AbortController | null>(null)
  const rows = page?.activities || []
  const picks = rows.filter((_, i) => selected.has(i))
  const all = picks.length === rows.length

  useEffect(() => {
    if (location.hash === '#gpx') dialog.current?.showModal()
    return () => cancel.current?.abort()
  }, [])
  useEffect(() => () => collection?.close(), [collection])

  function clear() {
    cancel.current?.abort()
    setPending(false)
    setStatus('')
    setCollection(null)
    setPage(null)
    setSelected(new Set())
    setOffsets([0])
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
      else setCollection(data)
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
    setPage(null)
    setSelected(new Set())
    import('./archive.ts')
      .then(({ readPage }) =>
        readPage(collection, year, sport, offsets.at(-1)!, signal, (n) => {
          if (!signal.aborted) setStatus((fr ? 'Fichiers analysés · ' : 'Files checked · ') + n)
        }),
      )
      .then((data) => {
        if (signal.aborted) return
        setPage(data)
        setSelected(new Set(data.activities.map((_, i) => i)))
        const messages = []
        if (!data.activities.length)
          messages.push(fr ? 'Aucun tracé GPS trouvé.' : 'No GPS tracks found.')
        if (data.skipped)
          messages.push(
            data.skipped +
              (fr
                ? data.skipped === 1
                  ? ' activité ignorée.'
                  : ' activités ignorées.'
                : data.skipped === 1
                  ? ' activity skipped.'
                  : ' activities skipped.'),
          )
        setStatus(messages.join(' '))
        setPending(false)
      })
      .catch(() => {
        if (signal.aborted) return
        setStatus(
          fr
            ? 'Lecture interrompue. Réessaie avec un autre fichier.'
            : 'Unable to read tracks. Try another file.',
        )
        setPending(false)
      })
    return () => cancel.current?.abort()
  }, [collection, year, sport, offsets, fr])

  async function download() {
    const signal = begin()
    try {
      const { exportTracks } = await import('./archive.ts')
      const { name, blob } = await exportTracks(picks, signal, (n) => {
        if (!signal.aborted) setStatus('GPX · ' + n + ' / ' + picks.length)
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
    const routes = picks.map((a) => a.route)
    setSelection({ ...initialSelection(routes), cycling: routes.length > 16, fromStrava: true })
    dialog.current?.close()
  }
  return (
    <>
      <button
        className="from-strava choose"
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
                {fr
                  ? 'Pour récupérer toutes tes sorties, ouvre '
                  : 'To get all your activities, open '}
                <a target="_blank" rel="noreferrer" href="https://www.strava.com/account">
                  {fr ? 'Mon compte Strava' : 'My Strava account'}
                  <ArrowUpRight size={13} />
                </a>
                {fr
                  ? ' et demande le téléchargement de ton compte. Suis le lien reçu par e-mail et dépose le ZIP ici, sans le décompresser.'
                  : ' and request a download of your account. Follow the link in your email and drop the unopened ZIP here.'}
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
                    setOffsets([0])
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
                    setOffsets([0])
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
          {status && <small role="status">{status}</small>}
          {page && (page.next !== undefined || offsets.length > 1) && (
            <div className="row">
              <button
                className="choose"
                disabled={pending || offsets.length === 1}
                onClick={() => setOffsets(offsets.slice(0, -1))}
              >
                {fr ? 'Précédent' : 'Previous'}
              </button>
              {fr ? 'Lot' : 'Batch'} {offsets.length}
              <button
                className="choose"
                disabled={pending || page.next === undefined}
                onClick={() => setOffsets([...offsets, page.next!])}
              >
                {fr ? 'Suivant' : 'Next'}
              </button>
            </div>
          )}
          {rows.length > 0 && (
            <>
              <div className="label">
                <strong>
                  {picks.length} / {rows.length} {fr ? 'sélectionnés' : 'selected'}
                </strong>
                <button
                  disabled={pending}
                  className="choose"
                  onClick={() => setSelected(all ? new Set() : new Set(rows.map((_, i) => i)))}
                >
                  {all ? (fr ? 'Aucun' : 'Clear all') : fr ? 'Tous' : 'Select all'}
                </button>
              </div>
              <div className="activities">
                {rows.map(({ route, date, sport, name }, i) => (
                  <button
                    key={i}
                    disabled={pending}
                    aria-pressed={selected.has(i)}
                    onClick={() => {
                      const next = new Set(selected)
                      if (next.has(i)) next.delete(i)
                      else next.add(i)
                      setSelected(next)
                    }}
                  >
                    <span>{selected.has(i) && <Check size={14} />}</span>
                    <RouteIcon route={route} />
                    <div>
                      {sport || name}
                      {(date || sport) && <small>{date || name}</small>}
                    </div>
                    {route.km.toFixed(2)} km
                  </button>
                ))}
              </div>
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
            {rows.length > 0 && (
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
