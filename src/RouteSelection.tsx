import { useRef, useState } from 'react'
import { Check, ListChecks, X } from 'lucide-react'
import type { Route } from './routes.ts'
import type { Reveal, RevealSettings } from './choreography.ts'
import { defaultVisible } from './library.ts'
import { PageNav, pageSize } from './PageNav.tsx'
import { RouteIcon } from './Timeline.tsx'

export function initialSelection(routes: Route[]) {
  return {
    routes,
    order: routes,
    count: Math.min(defaultVisible, routes.length),
    progressive: false,
    revealSettings: { start: 1, solo: false, transitions: null as number | null },
    cycling: false,
    fromStrava: false,
    reading: false,
    poolSize: routes.length,
  }
}
export type Selection = ReturnType<typeof initialSelection>

type Props = {
  fr: boolean
  selection: Selection
  reveal: Reveal
  setSelection: (selection: Selection) => void
  stop: () => void
  importing?: boolean
}

export function RouteSelection({ fr, selection, reveal, setSelection, stop, importing }: Props) {
  const { routes, order, count, cycling, poolSize, progressive } = selection
  const limit = cycling ? poolSize : routes.length
  const dialog = useRef<HTMLDialogElement>(null)
  const [picked, setPicked] = useState<Set<Route> | null>(null)
  const [page, setPage] = useState(0)
  const [draft, setDraft] = useState<string | null>(null)
  const title = fr ? 'Choisir les tracés' : 'Choose routes'
  const first = reveal?.counts[0]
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
          disabled={importing}
          onClick={() => {
            stop()
            setPage(0)
            setPicked(new Set(order.slice(0, cycling ? poolSize : count)))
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
            onChange={(e) => setDraft(e.currentTarget.value)}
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
        {first !== undefined && first < count && (
          <span aria-hidden="true">
            {first} → {count}
          </span>
        )}
        <input
          type="checkbox"
          role="switch"
          checked={progressive}
          disabled={count < 2 && !progressive}
          onChange={(e) => setSelection({ ...selection, progressive: e.target.checked })}
        />
      </label>
      {reveal && (
        <RevealControls
          fr={fr}
          reveal={reveal}
          settings={selection.revealSettings}
          change={(patch) =>
            setSelection({
              ...selection,
              revealSettings: { ...selection.revealSettings, ...patch },
            })
          }
        />
      )}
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
                  {picked.size} / {routes.length}
                </small>
              </h2>
              <button aria-label={fr ? 'Fermer' : 'Close'} onClick={close}>
                <X size={20} />
              </button>
            </div>
            <div className="choices" key={page}>
              {routes.slice(page * pageSize, (page + 1) * pageSize).map((r, i) => {
                const on = picked.has(r)
                return (
                  <button
                    key={i}
                    aria-pressed={on}
                    onClick={() => {
                      const next = new Set(picked)
                      if (on) next.delete(r)
                      else next.add(r)
                      setPicked(next)
                    }}
                  >
                    <span>#{page * pageSize + i + 1}</span>
                    {on && <Check size={14} />}
                    <RouteIcon route={r} />
                    {r.km.toFixed(2)} km
                  </button>
                )
              })}
            </div>
            <div>
              <PageNav fr={fr} page={page} total={routes.length} change={setPage} />
              <div className="label">
                <div className="row">
                  <button className="choose" onClick={() => setPicked(new Set(routes))}>
                    {fr ? 'Tous' : 'Select all'}
                  </button>
                  <button className="choose" onClick={() => setPicked(new Set())}>
                    {fr ? 'Aucun' : 'Clear all'}
                  </button>
                </div>
                <button
                  className="export"
                  disabled={!picked.size}
                  onClick={() => {
                    setSelection({
                      ...selection,
                      order: [...picked, ...routes.filter((r) => !picked.has(r))],
                      cycling,
                      poolSize: cycling ? picked.size : routes.length,
                      count: cycling ? Math.min(count, picked.size) : picked.size,
                    })
                    close()
                  }}
                >
                  {fr ? 'Appliquer' : 'Apply'}
                </button>
              </div>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}

function RevealControls({
  fr,
  reveal: { counts, minimumGroup, minimum, maximum },
  settings: { start, solo, transitions },
  change,
}: {
  fr: boolean
  reveal: NonNullable<Reveal>
  settings: Selection['revealSettings']
  change: (patch: RevealSettings) => void
}) {
  const count = counts.at(-1)!
  const preview = counts.length > 8 ? [...counts.slice(0, 4), '…', count] : counts
  const group = counts[solo ? 1 : 0]
  const label = solo ? (fr ? 'Après le solo' : 'After solo') : fr ? 'Au départ' : 'Start with'
  return (
    <div className="reveal-settings">
      <label className="row">
        {fr ? 'Intro en solo' : 'Solo intro'}
        <input
          type="checkbox"
          role="switch"
          checked={solo}
          aria-describedby="reveal-preview"
          onChange={(e) => {
            const checked = e.target.checked
            change({ solo: checked, start: checked && start === 1 ? Math.min(8, count) : start })
          }}
        />
      </label>
      <div className="row">
        <label htmlFor="reveal-start">{label}</label>
        <input
          id="reveal-start"
          type="range"
          min={minimumGroup}
          max={count}
          value={group}
          disabled={minimumGroup === count}
          aria-label={
            fr ? `Tracés ${label.toLowerCase()}` : solo ? 'Routes after solo' : 'Starting routes'
          }
          aria-describedby="reveal-preview"
          onChange={(e) => change({ start: e.currentTarget.valueAsNumber })}
        />
        <output htmlFor="reveal-start">{group}</output>
      </div>
      {maximum > minimum && (
        <div className="row">
          <label htmlFor="reveal-transitions">Transitions</label>
          <input
            id="reveal-transitions"
            type="range"
            min={minimum}
            max={maximum}
            value={counts.length - 1}
            aria-label={fr ? 'Transitions d’apparition' : 'Reveal transitions'}
            aria-describedby="reveal-preview"
            onChange={(e) => change({ transitions: e.currentTarget.valueAsNumber })}
          />
          <output htmlFor="reveal-transitions">{counts.length - 1}</output>
          <button
            aria-label={fr ? 'Nombre de transitions automatique' : 'Automatic reveal transitions'}
            aria-pressed={transitions === null}
            onClick={() => change({ transitions: null })}
          >
            Auto
          </button>
        </div>
      )}
      <small id="reveal-preview">
        {fr ? 'Tracés' : 'Routes'} · {preview.join(' → ')}
      </small>
    </div>
  )
}
