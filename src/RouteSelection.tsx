import { useRef, useState } from 'react'
import { Check, ListChecks, X } from 'lucide-react'
import type { Route } from './routes.ts'
import { RouteIcon } from './Timeline.tsx'

export function initialSelection(routes: Route[]) {
  return {
    routes,
    order: routes,
    count: Math.min(16, routes.length),
    progressive: false,
    cycling: false,
    fromStrava: false,
    poolSize: routes.length,
  }
}
export type Selection = ReturnType<typeof initialSelection>

type Props = {
  fr: boolean
  selection: Selection
  setSelection: (selection: Selection) => void
  stop: () => void
}

export function RouteSelection({ fr, selection, setSelection, stop }: Props) {
  const { routes, order, count, cycling, poolSize, progressive } = selection
  const limit = cycling ? poolSize : routes.length
  const dialog = useRef<HTMLDialogElement>(null)
  const [picked, setPicked] = useState<Route[] | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const title = fr ? 'Choisir les tracés' : 'Choose routes'
  const [caption, label] = progressive
    ? fr
      ? ['Jusqu’à', 'Nombre maximal de tracés à l’écran']
      : ['Up to', 'Maximum route count on screen']
    : cycling
      ? fr
        ? ['À l’écran', 'Nombre de tracés à l’écran']
        : ['On screen', 'Route count on screen']
      : fr
        ? ['Nombre', 'Nombre de tracés']
        : ['Count', 'Route count']
  function resize(value: number) {
    setSelection({ ...selection, count: value, poolSize: Math.max(poolSize, value) })
  }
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
            setPicked(order.slice(0, cycling ? poolSize : count))
            dialog.current?.showModal()
          }}
        >
          <ListChecks size={16} />
          {fr ? 'Choisir' : 'Choose'}
        </button>
      </div>
      <div className="row slider route-count">
        <label htmlFor="route-count">{caption}</label>
        <input
          id="route-count"
          type="range"
          min="1"
          max={limit}
          value={count}
          disabled={limit === 1}
          aria-label={label}
          onChange={(e) => resize(Number(e.target.value))}
        />
        <div className="quantity">
          <input
            type="number"
            min="1"
            max={limit}
            disabled={limit === 1}
            aria-label={label}
            value={draft ?? count}
            onChange={(e) => {
              const n = e.currentTarget.valueAsNumber
              setDraft(e.currentTarget.value)
              if (Number.isInteger(n) && n >= 1 && n <= limit) resize(n)
            }}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
              const n = e.currentTarget.valueAsNumber
              const value = Number.isFinite(n) ? Math.max(1, Math.min(limit, Math.round(n))) : count
              setDraft(null)
              if (value !== count) resize(value)
            }}
          />
          <span>/ {limit}</span>
        </div>
      </div>
      <label className="row reveal-routes">
        {fr ? 'Apparition progressive' : 'Gradual reveal'}
        {progressive && count > 1 && <span aria-hidden="true">1 → {count}</span>}
        <input
          type="checkbox"
          role="switch"
          checked={progressive}
          disabled={count < 2 && !progressive}
          onChange={(e) => setSelection({ ...selection, progressive: e.target.checked })}
        />
      </label>
      <label className="row">
        {fr ? 'Faire défiler les tracés' : 'Cycle through routes'}
        <input
          type="checkbox"
          role="switch"
          checked={cycling}
          disabled={routes.length < 2}
          onChange={(e) => setSelection({ ...selection, cycling: e.target.checked })}
        />
      </label>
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
                    ...selection,
                    order: [...picked, ...routes.filter((r) => !picked.includes(r))],
                    cycling,
                    poolSize: cycling ? picked.length : routes.length,
                    count: cycling ? Math.min(count, picked.length) : picked.length,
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
