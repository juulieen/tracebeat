import { useRef, useState } from 'react'
import { Check, ListChecks, X } from 'lucide-react'
import type { Route } from './routes.ts'
import { RouteIcon } from './Timeline.tsx'

export function initialSelection(routes: Route[]) {
  return { routes, order: routes, count: Math.min(16, routes.length) }
}
export type Selection = ReturnType<typeof initialSelection>

type Props = {
  fr: boolean
  selection: Selection
  setSelection: (selection: Selection) => void
  stop: () => void
}

export function RouteSelection({ fr, selection, setSelection, stop }: Props) {
  const { routes, order, count } = selection
  const dialog = useRef<HTMLDialogElement>(null)
  const [picked, setPicked] = useState<Route[] | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const title = fr ? 'Choisir les tracés' : 'Choose routes'
  const label = fr ? 'Nombre de tracés' : 'Route count'
  function close() {
    dialog.current?.close()
    setPicked(null)
  }
  return (
    <>
      <div className="label">
        <h2>{fr ? 'Tracés' : 'Routes'}</h2>
        <button
          className="choose"
          aria-label={title}
          onClick={() => {
            stop()
            setPicked(order.slice(0, count))
            dialog.current?.showModal()
          }}
        >
          <ListChecks size={16} />
          {fr ? 'Choisir' : 'Choose'}
        </button>
      </div>
      <div className="row slider route-count">
        <label htmlFor="route-count">{fr ? 'Nombre' : 'Count'}</label>
        <input
          id="route-count"
          type="range"
          min="1"
          max={routes.length}
          value={count}
          disabled={routes.length === 1}
          aria-label={label}
          onChange={(e) => setSelection({ ...selection, count: Number(e.target.value) })}
        />
        <div className="quantity">
          <input
            type="number"
            min="1"
            max={routes.length}
            disabled={routes.length === 1}
            aria-label={label}
            value={draft ?? count}
            onChange={(e) => {
              const n = e.currentTarget.valueAsNumber
              setDraft(e.currentTarget.value)
              if (Number.isInteger(n) && n >= 1 && n <= routes.length)
                setSelection({ ...selection, count: n })
            }}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
              const n = e.currentTarget.valueAsNumber
              const value = Number.isFinite(n)
                ? Math.max(1, Math.min(routes.length, Math.round(n)))
                : count
              setDraft(null)
              if (value !== count) setSelection({ ...selection, count: value })
            }}
          />
          <span>/ {routes.length}</span>
        </div>
      </div>
      <dialog ref={dialog} className="picker" aria-label={title} onCancel={() => setPicked(null)}>
        {picked && (
          <>
            <div className="label">
              <h2>
                {title}{' '}
                <small>
                  {picked.length} / {routes.length}
                </small>
              </h2>
              <button aria-label={fr ? 'Fermer' : 'Close'} onClick={close}>
                <X size={20} />
              </button>
            </div>
            <div className="choices">
              {routes.map((r, i) => {
                const on = picked.includes(r)
                return (
                  <button
                    key={i}
                    aria-pressed={on}
                    onClick={() =>
                      setPicked(on ? picked.filter((route) => route !== r) : [...picked, r])
                    }
                  >
                    <span>#{i + 1}</span>
                    {on && <Check size={14} />}
                    <RouteIcon route={r} />
                    {r.km.toFixed(2)} km
                  </button>
                )
              })}
            </div>
            <div className="label">
              <div className="row">
                <button className="choose" onClick={() => setPicked(routes)}>
                  {fr ? 'Tous' : 'Select all'}
                </button>
                <button className="choose" onClick={() => setPicked([])}>
                  {fr ? 'Aucun' : 'Clear all'}
                </button>
              </div>
              <button
                className="export"
                disabled={!picked.length}
                onClick={() => {
                  setSelection({
                    routes,
                    order: [...picked, ...routes.filter((r) => !picked.includes(r))],
                    count: picked.length,
                  })
                  close()
                }}
              >
                {fr ? 'Appliquer' : 'Apply'}
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}
