import { useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeftRight,
  ArrowUpFromLine,
  AudioLines,
  Check,
  ChevronDown,
  Copy,
  LockKeyhole,
  Trash2,
  Plus,
  RotateCcw,
} from 'lucide-react'
import type { Style } from './scene.ts'
import type { Reveal } from './choreography.ts'
import type { assessExcerpt } from './recognition.ts'
import { maxDuration, normalDuration } from './duration.ts'
import { figures, maxFigures, type Cue, type Figure, type Timing, type Mode } from './timing.ts'
import { FigureIcon } from './Figures.tsx'
import { RouteIcon } from './Timeline.tsx'
import type { ImportTracks } from './library.ts'
import { StravaImport } from './StravaImport.tsx'
import { RouteSelection, type Selection } from './RouteSelection.tsx'
import { samples } from './demo.ts'
import { soundtracks, type Song, type Soundtrack } from './soundtracks.ts'

export type Media = { name: string; url: string; video: boolean }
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
  selection: Selection
  reveal: Reveal
  autoDuration: boolean
  setAutoDuration: (value: boolean) => void
  duration: number
  limited: boolean
  setSelection: (s: Selection) => void
  importTracks: ImportTracks
  importProgress: { done: number; total: number } | null
  cancelImport: () => void
  background: Media
  song: Song | null
  passage: ReactNode
  guidance: ReturnType<typeof assessExcerpt>
  recurringHits: number
  restoreUpload?: () => void
  switchSong: (track: Soundtrack) => void
  timing: Timing
  style: Style
  select: InputProps['select']
  reset: () => void
  retime: (t: Timing, selected?: number) => void
  index: number
  stop: () => void
  mode: Mode
  changeMode: (mode: Mode) => void
  restyle: (style: Style) => void
}
const colors = ['#ff581b', '#ffffff', '#d5ff47', '#54d9ff', '#cd99ff', '#ff6397']

export function Inspector({
  fr,
  selection,
  reveal,
  autoDuration,
  setAutoDuration,
  duration,
  limited,
  setSelection,
  importTracks,
  importProgress,
  cancelImport,
  background,
  song,
  passage,
  guidance,
  recurringHits,
  restoreUpload,
  switchSong,
  timing,
  style,
  select,
  reset,
  retime,
  index,
  stop,
  mode,
  changeMode,
  restyle,
}: Props) {
  const cues = timing.cues
  const cue = cues[index]
  const maxSeconds = Math.min(10, Math.round((maxDuration - duration + cue.seconds) * 100) / 100)
  function update(patch: Partial<Cue>) {
    retime({ ...timing, cues: cues.map((old, i) => (i === index ? { ...old, ...patch } : old)) })
  }
  function insert() {
    const next = cues.slice()
    next.splice(index + 1, 0, { figure: 'heart', seconds: 2 })
    retime({ ...timing, cues: next }, index + 1)
  }
  function remove() {
    const next = cues.filter((_, i) => i !== index)
    retime({ ...timing, cues: next }, Math.min(index, next.length - 1))
  }
  const routes = selection.routes
  const demo = routes === samples
  const demoSong = song?.demo
  const credit = song?.credit
  function recurringHint() {
    if (!recurringHits)
      return fr
        ? 'Aucune répétition assez nette dans cet extrait.'
        : 'No clear repeats in this excerpt.'
    if (!style.intensity)
      return fr
        ? 'Augmente l’intensité pour voir les mouvements.'
        : 'Raise intensity to see the gestures.'
    if (style.recurring)
      return fr
        ? `${recurringHits} accents en violet. Les graves soulèvent la figure, les sons plus clairs la font pivoter.`
        : `${recurringHits} accents in purple. Low sounds lift the figure, brighter ones turn it.`
    return fr
      ? 'Un même son déclenche le même geste, sans déplacer les coupes.'
      : 'Repeat a gesture when a sound returns. Cut timing stays the same.'
  }
  function durationHint() {
    if (selection.reading)
      return fr ? 'Calcul à la fin de l’import.' : 'Calculated when import finishes.'
    if (limited)
      return fr
        ? 'Durée maximale atteinte. Pour ralentir le défilement, affiche plus de tracés à la fois ou réduis la sélection.'
        : 'Maximum duration reached. Show more routes at once or select fewer to slow the rotation.'
    if (song?.demo && duration > normalDuration) {
      const passes = duration / normalDuration
      return fr
        ? passes + ' passages complets de « ' + song.name + ' ».'
        : song.name + ' plays ' + passes + ' times in full.'
    }
    if (song && duration + timing.start > song.buffer.duration)
      return fr
        ? 'La musique reprend au début du fichier.'
        : 'The music loops from the start of the file.'
    return fr
      ? 'La durée s’adapte à la sélection et au nombre de tracés visibles.'
      : 'Length follows your selection and the number of routes on screen.'
  }
  const alternatives = (Object.keys(soundtracks) as Soundtrack[]).filter((id) => id !== demoSong)
  const demoPhoto = background.url === './ridgeline.png'
  const props = { fr, select }
  const modes = {
    adaptive: [
      'Auto',
      fr
        ? 'La musique choisit les figures et leur durée.'
        : 'Music chooses the figures and their timing.',
    ],
    sync: [
      fr ? 'Coupes' : 'Sync cuts',
      fr ? 'Seules les coupes suivent la musique.' : 'Keep your figures and sync cuts to accents.',
    ],
    manual: [
      fr ? 'Manuel' : 'Manual',
      fr ? 'Tu choisis les figures et leur durée.' : 'You choose the figures and their timing.',
    ],
  }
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
            accept=".gpx,.tcx,.fit,.gz"
            icon={<RouteIcon route={selection.order[0]} />}
            title={
              routes.length +
              ' ' +
              (fr
                ? 'tracé' + (routes.length > 1 ? 's' : '')
                : 'route' + (routes.length > 1 ? 's' : '')) +
              (demo ? (fr ? ' de démo' : ' · Demo') : selection.fromStrava ? ' · Strava' : '')
            }
            subtitle={fr ? 'Importer des GPX, FIT ou TCX' : 'Import GPX, FIT or TCX'}
          />
          {importProgress && (
            <div className="route-progress">
              <div className="row">
                <span>
                  {fr ? 'Lecture' : 'Reading'} · {importProgress.done} / {importProgress.total}
                </span>
                {importProgress.done === importProgress.total ? (
                  <button className="choose" onClick={stop}>
                    {fr ? 'Voir tout' : 'Show all'}
                  </button>
                ) : (
                  <button className="choose" onClick={cancelImport}>
                    {fr ? 'Annuler' : 'Cancel'}
                  </button>
                )}
              </div>
              <progress
                aria-label={fr ? 'Import des tracés' : 'Importing routes'}
                max={importProgress.total}
                value={importProgress.done}
              />
            </div>
          )}
          <StravaImport {...{ fr, stop, importTracks }} importing={!!importProgress} />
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
            accept="audio/*,video/*"
            icon={<AudioLines />}
            title={song?.name ?? '…'}
            subtitle={
              (credit?.artist ?? (fr ? 'Musique' : 'Music')) +
              (song ? ' · ' + Number(song.buffer.duration.toFixed(1)) + ' s' : '')
            }
          />
          {passage}
          {guidance && (
            <MusicAdvice fr={fr} advice={guidance} current={demoSong} switchSong={switchSong} />
          )}
          <div
            className="soundtracks"
            role="group"
            aria-label={fr ? 'Musiques de démo' : 'Demo music'}
          >
            {alternatives
              .filter((id) => !guidance || id === 'monkeys')
              .map((id, i) => (
                <button key={id} className="alternate" onClick={() => switchSong(id)}>
                  {i === 0 && <ArrowLeftRight size={14} />}
                  {soundtracks[id].name}
                </button>
              ))}
            {credit && (
              <>
                <a href={credit.license} target="_blank" rel="noreferrer">
                  CC BY 4.0
                </a>
                <CopyCredit fr={fr} text={credit.text} />
              </>
            )}
            {restoreUpload && (
              <button className="alternate" onClick={restoreUpload}>
                <RotateCcw size={13} />
                {fr ? 'Revenir à mon extrait' : 'Restore my excerpt'}
              </button>
            )}
          </div>
        </div>
      </section>
      <section>
        <div className="label">
          <h2>{fr ? 'Chorégraphie' : 'Choreography'}</h2>
          <div className="edit">
            <button
              title={fr ? 'Supprimer la figure' : 'Delete figure'}
              disabled={cues.length === 1}
              onClick={remove}
            >
              <Trash2 size={15} />
            </button>
            <button
              title={fr ? 'Ajouter une figure' : 'Add figure'}
              disabled={cues.length >= maxFigures || duration + 2 > maxDuration}
              onClick={insert}
            >
              <Plus size={18} />
            </button>
          </div>
        </div>
        <div
          className="modes"
          role="group"
          aria-label={fr ? 'Mode de chorégraphie' : 'Choreography mode'}
        >
          {(Object.keys(modes) as Mode[]).map((key) => (
            <button
              key={key}
              aria-pressed={mode === key}
              title={modes[key][1]}
              onClick={() => changeMode(key)}
            >
              {modes[key][0]}
            </button>
          ))}
        </div>
        <small className="mode-description">{modes[mode][1]}</small>
        <label className="row slider intensity">
          <span>{fr ? 'Intensité' : 'Intensity'}</span>
          <input
            type="range"
            min="0"
            max="100"
            value={style.intensity}
            aria-label={fr ? 'Intensité' : 'Intensity'}
            aria-valuetext={style.intensity + ' %'}
            onChange={(e) => restyle({ ...style, intensity: e.currentTarget.valueAsNumber })}
          />
          <output>{style.intensity}%</output>
        </label>
        <div className="recurring-control">
          <label className="row">
            {fr ? 'Sons récurrents' : 'Recurring sounds'}
            <input
              type="checkbox"
              role="switch"
              checked={style.recurring}
              disabled={!recurringHits && !style.recurring}
              aria-describedby="recurring-help"
              onChange={(e) => restyle({ ...style, recurring: e.target.checked })}
            />
          </label>
          <small id="recurring-help">{recurringHint()}</small>
        </div>
        <div className="timing">
          <label>
            <span>
              Figure {index + 1} / {cues.length}
            </span>
            <div className="select">
              <FigureIcon figure={cue.figure} />
              <select
                aria-label="Figure"
                value={cue.figure}
                onFocus={stop}
                onChange={(e) => update({ figure: e.target.value as Figure })}
              >
                {(Object.keys(figures) as Figure[]).map((figure) => (
                  <option key={figure} value={figure}>
                    {figures[figure][fr ? 1 : 0]}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </div>
          </label>
          <label>
            <span>{fr ? 'Durée' : 'Duration'}</span>
            <div className="length">
              <input
                aria-label={fr ? 'Durée de la figure' : 'Figure duration'}
                key={index + '-' + cue.seconds}
                type="number"
                step=".01"
                min=".5"
                max={maxSeconds}
                defaultValue={cue.seconds}
                onFocus={stop}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
                onBlur={(e) => {
                  const raw = e.target.valueAsNumber
                  const seconds = Number.isFinite(raw)
                    ? Math.min(maxSeconds, Math.max(0.5, Math.round(raw * 100) / 100))
                    : cue.seconds
                  e.target.value = String(seconds)
                  if (seconds !== cue.seconds) update({ seconds })
                }}
              />
              <small>s</small>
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
              defaultValue={timing.start}
              key={song.name + timing.start}
              onFocus={stop}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              onBlur={(e) =>
                retime({
                  ...timing,
                  start: Math.min(
                    Math.max(0, song.buffer.duration - 0.01),
                    Math.max(0, Math.round(Number(e.target.value) * 100) / 100),
                  ),
                })
              }
            />
          </label>
        )}
      </section>
      <section className="appearance">
        <RouteSelection
          {...{ fr, selection, reveal, setSelection, stop }}
          importing={!!importProgress}
        />
        {selection.cycling && mode === 'adaptive' && (
          <div className="duration-setting">
            <label className="row">
              {fr ? 'Durée automatique' : 'Auto duration'}
              <span id="duration-value" aria-hidden="true">
                {Math.floor(duration / 60)}:{String(Math.floor(duration % 60)).padStart(2, '0')}
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={autoDuration}
                aria-describedby={autoDuration ? 'duration-value duration-hint' : 'duration-value'}
                onChange={(e) => setAutoDuration(e.target.checked)}
              />
            </label>
            {autoDuration && <small id="duration-hint">{durationHint()}</small>}
          </div>
        )}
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
            <span>{key === 'size' ? (fr ? 'Taille' : 'Size') : fr ? 'Hauteur' : 'Height'}</span>
            <input
              type="range"
              min={key === 'size' ? 40 : 25}
              max={key === 'size' ? 94 : 73}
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
        <label className="row">
          {fr ? 'Tombée de la nuit' : 'Nightfall'}
          <input
            type="checkbox"
            role="switch"
            checked={style.night}
            onChange={(e) => restyle({ ...style, night: e.target.checked })}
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

function MusicAdvice({
  fr,
  advice,
  current,
  switchSong,
}: {
  fr: boolean
  advice: NonNullable<Props['guidance']>
  current?: Soundtrack
  switchSong: Props['switchSong']
}) {
  const { reason } = advice
  const heading = {
    silent: fr ? 'Extrait presque silencieux' : 'Almost silent excerpt',
    sparse: fr ? 'Peu de frappes nettes' : 'Few clear hits',
    missed: fr ? 'Certains accents risquent de passer inaperçus' : 'Some accents may go unnoticed',
  }
  return (
    <div className="music-advice" role="note" aria-live="polite">
      <strong>{heading[reason]}</strong>
      <p>
        {reason === 'missed'
          ? fr
            ? `Sur l’extrait actuel, l’animation suit ${advice.matched} des ${advice.total} accents les plus nets. `
            : `On the current excerpt, the animation follows ${advice.matched} of the ${advice.total} clearest accents. `
          : fr
            ? 'Les figures risquent de peu bouger. '
            : 'The figures may barely move. '}
        {fr
          ? 'Essaie un refrain où chaque frappe ressort ou compare avec une démo.'
          : 'Try a chorus with distinct hits or compare with a demo.'}
      </p>
      <div>
        {current !== 'cairn' && (
          <button aria-label="Cairn" onClick={() => switchSong('cairn')}>
            Cairn <small>{fr ? 'Basses espacées' : 'Spaced bass hits'}</small>
          </button>
        )}
        {current !== 'ridgeline' && (
          <button aria-label="Ridgeline" onClick={() => switchSong('ridgeline')}>
            Ridgeline <small>{fr ? 'Percussions' : 'Drums'}</small>
          </button>
        )}
      </div>
    </div>
  )
}

function CopyCredit({ fr, text }: { fr: boolean; text: string }) {
  const [copied, setCopied] = useState(false)
  const label = fr ? 'Copier le crédit musical' : 'Copy music credit'
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(label, text)
    }
  }
  return (
    <button onClick={copy} title={label} aria-label={label}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? (fr ? 'Copié' : 'Copied') : fr ? 'Crédit' : 'Credit'}
    </button>
  )
}
