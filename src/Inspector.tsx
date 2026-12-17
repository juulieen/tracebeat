import { useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpFromLine,
  AudioLines,
  Check,
  ChevronDown,
  LockKeyhole,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react'
import type { Style } from './scene.ts'
import type { Timing } from './timing.ts'
import { RouteIcon } from './Timeline.tsx'
import type { Route } from './routes.ts'
import { samples } from './demo.ts'

export type Media = { name: string; url: string; video: boolean }
export type Song = { name: string; buffer: AudioBuffer }
export type Kind = 'routes' | 'background' | 'song'
type InputProps = {
  title: string
  subtitle: string
  icon: ReactNode
  kind: Kind
  accept: string
  select: (files: File[], kind: Kind) => void
  fr: boolean
}

function FileRow({ kind, title, subtitle, icon, accept, select, fr }: InputProps) {
  const [hover, setHover] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const label = fr
    ? {
        routes: 'Importer des GPX',
        background: 'Importer une photo ou vidéo',
        song: 'Importer de la musique',
      }
    : { routes: 'Import GPX files', background: 'Import photo or video', song: 'Import music' }
  return (
    <>
      <input
        hidden
        ref={input}
        type="file"
        accept={accept}
        aria-label={label[kind]}
        multiple={kind === 'routes'}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length) select(files, kind)
        }}
      />
      <button
        className={'file ' + (hover ? 'over' : '')}
        onClick={() => input.current?.click()}
        title={label[kind]}
        onDragOver={(e) => {
          e.preventDefault()
          setHover(true)
        }}
        onDragLeave={() => setHover(false)}
        onDrop={(e) => {
          e.preventDefault()
          setHover(false)
          const files = Array.from(e.dataTransfer.files)
          if (files.length) select(files, kind)
        }}
      >
        <span className={'art ' + kind}>{icon}</span>
        <span className="fileinfo">
          <strong>{title}</strong>
          <small>{subtitle}</small>
        </span>
        <ArrowUpFromLine className="upload" size={16} />
      </button>
    </>
  )
}

type Props = {
  fr: boolean
  routes: Route[]
  background: Media
  song: Song | null
  timing: Timing
  style: Style
  select: InputProps['select']
  reset: () => void
  retime: (t: Timing) => void
  restyle: (style: Style) => void
}
const colors = ['#ff581b', '#ffffff', '#d5ff47', '#54d9ff', '#cd99ff', '#ff6397']

export function Inspector({
  fr,
  routes,
  background,
  song,
  timing,
  style,
  select,
  reset,
  retime,
  restyle,
}: Props) {
  const [bpm, setBpm] = useState<string | null>(null)
  function tempo(value: number) {
    retime({ ...timing, bpm: Math.max(40, Math.min(240, Math.round(value))) })
  }
  const demo = routes === samples
  const demoSong = song?.name === 'Ridgeline'
  const demoPhoto = background.url === './ridgeline.png'
  const props = { fr, select }
  return (
    <aside>
      <section>
        <div className="label">
          <h2>{fr ? 'Médias' : 'Media'}</h2>
          <button className="reset" onClick={reset}>
            <RotateCcw size={13} />
            {fr ? 'Réinitialiser' : 'Reset'}
          </button>
        </div>
        <div className="sources">
          <FileRow
            {...props}
            kind="routes"
            accept=".gpx"
            icon={<RouteIcon route={routes[0]} />}
            title={
              routes.length +
              ' ' +
              (fr
                ? 'tracé' + (routes.length > 1 ? 's' : '')
                : 'route' + (routes.length > 1 ? 's' : '')) +
              (demo ? (fr ? ' de démo' : ' · Demo') : '')
            }
            subtitle={fr ? 'Importer des fichiers GPX' : 'Import GPX files'}
          />
          <FileRow
            {...props}
            kind="background"
            accept="image/*,video/*"
            icon={
              background.video ? (
                <video src={background.url} muted playsInline />
              ) : (
                <img src={background.url} alt="" />
              )
            }
            title={demoPhoto ? (fr ? 'Crêtes au couchant' : 'Afterglow') : background.name}
            subtitle={fr ? 'Fond · Photo ou vidéo' : 'Backdrop · Photo or video'}
          />
          <FileRow
            {...props}
            kind="song"
            accept="audio/*"
            icon={<AudioLines />}
            title={song?.name ?? '…'}
            subtitle={
              (fr ? 'Musique' : 'Music') +
              (demoSong ? ' · 120 BPM' : song ? ' · ' + song.buffer.duration.toFixed(1) + ' s' : '')
            }
          />
        </div>
      </section>
      <section>
        <h2>{fr ? 'Rythme' : 'Timing'}</h2>
        <div className="tempo">
          <label>
            <span>Tempo</span>
            <div className="stepper">
              <button aria-label="-1 BPM" onClick={() => tempo(timing.bpm - 1)}>
                <Minus size={14} />
              </button>
              <input
                type="number"
                min={40}
                max={240}
                aria-label="BPM"
                value={bpm ?? timing.bpm}
                onChange={(e) => setBpm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
                onBlur={() => {
                  if (bpm) tempo(Number(bpm))
                  setBpm(null)
                }}
              />
              <small>BPM</small>
              <button aria-label="+1 BPM" onClick={() => tempo(timing.bpm + 1)}>
                <Plus size={14} />
              </button>
            </div>
          </label>
          <label>
            <span>{fr ? 'Par tracé' : 'Per route'}</span>
            <div className="select">
              <select
                value={timing.beats}
                onChange={(e) => retime({ ...timing, beats: Number(e.target.value) })}
              >
                {[1, 2, 4, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} {fr ? 'temps' : n === 1 ? 'beat' : 'beats'}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </div>
          </label>
        </div>
        {song && !demoSong && (
          <label className="row start">
            {fr ? 'Début du son (s)' : 'Audio start (s)'}
            <input
              type="number"
              min="0"
              max={song.buffer.duration}
              step=".01"
              value={timing.start}
              onChange={(e) =>
                retime({
                  ...timing,
                  start: Math.min(
                    Math.max(0, song.buffer.duration - 0.01),
                    Math.max(0, Number(e.target.value)),
                  ),
                })
              }
            />
          </label>
        )}
      </section>
      <section className="appearance">
        <h2>{fr ? 'Style du tracé' : 'Route style'}</h2>
        <div className="row">
          {fr ? 'Couleur' : 'Color'}
          <div className="swatches">
            {colors.map((color) => (
              <button
                key={color}
                title={color}
                aria-pressed={style.color === color}
                style={{ background: color }}
                onClick={() => restyle({ ...style, color })}
              >
                {style.color === color && <Check size={14} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
        {(['size', 'height'] as const).map((key) => (
          <label className="row slider" key={key}>
            <span>
              {key === 'size' ? (fr ? 'Taille' : 'Size') : fr ? 'Position Y' : 'Position Y'}
            </span>
            <input
              type="range"
              min={key === 'size' ? 22 : 21}
              max={key === 'size' ? 82 : 72}
              value={style[key]}
              onChange={(e) => restyle({ ...style, [key]: Number(e.target.value) })}
            />
            <output>{style[key]}%</output>
          </label>
        ))}
        <label className="row">
          Distance (km)
          <input
            type="checkbox"
            role="switch"
            checked={style.distance}
            onChange={(e) => restyle({ ...style, distance: e.target.checked })}
          />
        </label>
      </section>
      <footer>
        <LockKeyhole size={13} />
        {fr ? 'Tes fichiers restent sur cet appareil.' : 'Your files stay on this device.'}
      </footer>
    </aside>
  )
}
