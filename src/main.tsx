import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, Download, Languages, LoaderCircle, RectangleVertical, X } from 'lucide-react'
import { samples } from './demo.ts'
import type { Route } from './routes.ts'
import { maxRoutes } from './activities.ts'
import { parseRecording } from './recording.ts'
import {
  defaults,
  excerpt,
  figures,
  locate,
  mark,
  startOf,
  type Timing,
  type Mode,
} from './timing.ts'
import { compose } from './compose.ts'
import { arrange } from './choreography.ts'
import { rotation } from './rotation.ts'
import { initialSelection } from './RouteSelection.tsx'
import { align, analyze } from './music.ts'
import { loadBackdrop, tile, type Backdrop, type Scene, type Style } from './scene.ts'
import { Inspector, type Kind, type Media } from './Inspector.tsx'
import { defaultTrack, soundtracks, type Song, type Soundtrack } from './soundtracks.ts'
import { Timeline } from './Timeline.tsx'
import { usePlayer } from './usePlayer.ts'
import '@fontsource/barlow-condensed/latin-700-italic.css'
import './style.css'

const original = { name: 'Afterglow', url: './ridgeline.png', video: false }
const visual = {
  color: '#ff581b',
  size: 84,
  height: 30,
  intensity: 75,
  distance: true,
  night: true,
}
const decode = (data: ArrayBuffer) => new OfflineAudioContext(2, 1, 48000).decodeAudioData(data)

async function loadSong(demo: Soundtrack): Promise<Song> {
  const { name, url, credit } = soundtracks[demo]
  const response = await fetch(url)
  if (!response.ok) throw new Error('Missing soundtrack')
  return { name, buffer: await decode(await response.arrayBuffer()), demo, credit }
}

const defaultSong = loadSong(defaultTrack)
const demo = Promise.all([
  loadBackdrop(original.url),
  defaultSong,
  document.fonts.load('italic 700 87px "Barlow Condensed"'),
])

function App() {
  const [fr, setFr] = useState(navigator.language.startsWith('fr'))
  const [selection, setSelection] = useState(() => initialSelection(samples))
  const [background, setBackground] = useState<Media>(original)
  const [image, setImage] = useState<Backdrop | null>(null)
  const [song, setSong] = useState<Song | null>(null)
  const [edit, setTiming] = useState<Timing>(defaults)
  const [mode, setMode] = useState<Mode>('adaptive')
  const [style, setStyle] = useState<Style>(visual)
  const [expanded, setExpanded] = useState(false)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  const controller = useRef<AbortController | null>(null)
  const duration = startOf(edit.cues, edit.cues.length)
  const audio = useMemo(
    () => (song ? excerpt(song.buffer, edit.start, duration) : null),
    [song, edit.start, duration],
  )
  const music = useMemo(
    () =>
      audio
        ? analyze(
            Array.from({ length: audio.numberOfChannels }, (_, ch) => audio.getChannelData(ch)),
            audio.sampleRate,
          )
        : null,
    [audio],
  )
  const timing = useMemo(() => {
    if (!music || mode === 'manual') return edit
    const cues = mode === 'adaptive' ? compose(music, duration) : align(edit.cues, music.accents)
    return { start: edit.start, cues }
  }, [mode, music, edit, duration])
  const cues = timing.cues
  const { order, count, cycling, poolSize, progressive } = selection
  const total = cycling ? poolSize : count
  const plan = useMemo(
    () => arrange(cues, count, music ?? undefined, progressive),
    [cues, count, music, progressive],
  )
  const slots = useMemo(
    () =>
      rotation(
        plan.cues,
        plan.shots.map((shot) => shot.length),
        total,
        plan.music,
      ),
    [plan, total],
  )
  const resolution = count <= 4 && total <= 32 ? 640 : count <= 32 ? 320 : 160
  // Reuse the same canvases while dragging the count slider.
  const rasterize = useMemo(() => {
    const cache = new WeakMap<Route, ReturnType<typeof tile>>()
    return (route: Route) => {
      const cached = cache.get(route)
      if (cached) return cached
      const canvas = tile(route, style.color, style.distance, resolution)
      cache.set(route, canvas)
      return canvas
    }
  }, [resolution, style.color, style.distance])
  const tiles = useMemo(
    () => (image ? order.slice(0, total).map(rasterize) : []),
    [order, total, image, rasterize],
  )
  const credit = song?.credit
  const scene: Scene | null = useMemo(
    () =>
      image && music
        ? { tiles, slots, plan, background: image, timing, style, music, credit }
        : null,
    [tiles, slots, plan, image, timing, style, music, credit],
  )
  const player = usePlayer(scene, audio)
  const { index } = locate(cues, player.time)
  function goTo(next: number) {
    player.jump(startOf(cues, Math.max(0, next) % cues.length))
  }
  const busy = loading || progress !== null
  useEffect(() => {
    document.documentElement.lang = fr ? 'fr' : 'en'
  }, [fr])
  useEffect(() => {
    void reset()
  }, [])
  useEffect(
    () => () => {
      if (background.url.startsWith('blob:')) URL.revokeObjectURL(background.url)
    },
    [background],
  )
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setExpanded(false)
        controller.current?.abort()
        return
      }
      if (
        busy ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        player.toggle()
      }
      if (e.code === 'KeyM' && !e.repeat) markHere()
      if (e.key === 'ArrowRight') goTo(index + 1)
      if (e.key === 'ArrowLeft') goTo(index - 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function rewind() {
    player.stop()
    player.jump(0)
  }
  async function reset() {
    rewind()
    setSelection(initialSelection(samples))
    setLoading(true)
    setNotice('')
    try {
      const [photo, soundtrack] = await demo
      setImage(photo)
      setBackground(original)
      setSong(soundtrack)
      if (selection.fromStrava)
        setNotice(
          fr
            ? 'Tracés Strava effacés de cette session.'
            : 'Strava routes cleared from this session.',
        )
      setTiming(defaults)
      setMode('adaptive')
      setStyle(visual)
    } catch {
      setNotice(
        fr
          ? 'Impossible de charger la démo. Recharge la page.'
          : 'Demo unavailable. Reload the page.',
      )
    } finally {
      setLoading(false)
    }
  }
  function retime(t: Timing, selected = index) {
    if (t.cues === cues && t.start === timing.start) return
    player.stop()
    player.jump(
      t.start !== timing.start ? 0 : startOf(t.cues, selected),
      startOf(t.cues, t.cues.length),
    )
    if (t.start !== timing.start) {
      setTiming({ ...edit, start: t.start })
    } else if (
      mode === 'sync' &&
      t.cues.length === cues.length &&
      t.cues.every((c, i) => c.seconds === cues[i].seconds)
    ) {
      // Changing only a figure must not snap already snapped cuts again.
      setTiming({ ...edit, cues: edit.cues.map((c, i) => ({ ...c, figure: t.cues[i].figure })) })
    } else {
      setTiming(t)
      setMode('manual')
    }
    setNotice('')
  }
  function markHere() {
    const marked = mark(cues, player.time)
    if (marked === cues) {
      setNotice(
        fr
          ? 'Chaque figure doit durer entre 0,5 et 10 s.'
          : 'Each figure needs between 0.5 and 10 seconds.',
      )
      return
    }
    setTiming({ ...timing, cues: marked })
    setMode('manual')
    setNotice('')
  }
  function changeMode(next: Mode) {
    if (next === mode) return
    player.stop()
    // The first manual edit starts from the generated sequence. Later trips
    // to Auto can audition a new score without losing the hand-edited one.
    if (
      (mode === 'adaptive' && edit.cues === defaults.cues) ||
      (mode === 'sync' && next === 'manual')
    )
      setTiming(timing)
    setMode(next)
    setNotice('')
  }
  async function switchSong(track: Soundtrack) {
    rewind()
    setNotice('')
    setLoading(true)
    try {
      setSong(await (track === defaultTrack ? defaultSong : loadSong(track)))
      setTiming({ ...edit, start: 0 })
    } catch {
      setNotice(fr ? 'Impossible de charger ce morceau.' : 'Could not load this track.')
    } finally {
      setLoading(false)
    }
  }
  async function select(files: File[], kind: Kind) {
    rewind()
    setNotice('')
    setLoading(true)
    try {
      if (kind === 'routes') {
        const imported: Route[] = []
        if (files.length > maxRoutes) {
          setNotice(fr ? 'Sélectionne 120 fichiers maximum.' : 'Select up to 120 files.')
          return
        }
        for (const file of files.sort((a, b) =>
          a.name.localeCompare(b.name, 'en', { numeric: true }),
        )) {
          try {
            imported.push(await parseRecording(file.name, file))
          } catch {
            continue
          }
        }
        if (!imported.length) {
          setNotice(
            fr
              ? 'Aucun parcours valide. Choisis des fichiers contenant au moins deux points distincts.'
              : 'No routes found. Choose files with at least two distinct points.',
          )
          return
        }
        setSelection(initialSelection(imported))
        const skipped = files.length - imported.length
        if (skipped)
          setNotice(
            fr
              ? skipped + ' fichier(s) ignoré(s), invalide(s) ou de plus de 20 Mo.'
              : skipped + ' file(s) skipped. Invalid recording or larger than 20 MB.',
          )
      } else if (kind === 'background') {
        const file = files[0],
          url = URL.createObjectURL(file)
        const video = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name)
        try {
          const source = await loadBackdrop(url, video)
          setImage(source)
          setBackground({ name: file.name, url, video })
        } catch (error) {
          URL.revokeObjectURL(url)
          throw error
        }
      } else {
        const file = files[0]
        const buffer = await decode(await file.arrayBuffer())
        setSong({ name: file.name, buffer })
        setTiming({ ...edit, start: 0 })
      }
    } catch {
      setNotice(
        fr
          ? 'Fichier illisible. Essaie un autre format.'
          : 'Could not read that file. Try another format.',
      )
    } finally {
      setLoading(false)
    }
  }
  async function download() {
    if (!scene || !audio || busy) return
    player.stop()
    setNotice('')
    setProgress(0)
    const abort = new AbortController()
    controller.current = abort
    try {
      const { encode } = await import('./export.ts')
      const result = await encode(scene, audio, abort.signal, setProgress)
      abort.signal.throwIfAborted()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(result.blob)
      a.download = 'tracebeat' + result.extension
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    } catch (error) {
      if (!abort.signal.aborted) {
        console.error(error)
        setNotice(
          fr
            ? 'Export indisponible. Essaie Chrome sur ordinateur ou un montage plus court.'
            : 'Cannot export. Try desktop Chrome or a shorter edit.',
        )
      }
    } finally {
      setProgress(null)
      controller.current = null
    }
  }

  return (
    <>
      <div className={'editor' + (expanded ? ' expanded' : '')} inert={busy}>
        <header>
          <div className="brand">
            <img src="./mark.svg" alt="" />
            Tracebeat
          </div>
          <nav>
            <button
              className="lang"
              onClick={() => setFr(!fr)}
              aria-label={fr ? 'English' : 'Français'}
            >
              <Languages size={16} />
              {fr ? 'EN' : 'FR'}
            </button>
            <a href="https://github.com/juulieen/tracebeat" rel="noreferrer" target="_blank">
              GitHub
              <ArrowUpRight size={14} />
            </a>
            <button className="export" onClick={download} disabled={!scene || !audio}>
              <Download size={17} strokeWidth={2.2} />
              {fr ? 'Exporter' : 'Export'}
            </button>
          </nav>
        </header>
        <Inspector
          {...{
            fr,
            selection,
            setSelection,
            background,
            song,
            switchSong,
            timing,
            style,
            select,
            reset,
            retime,
            index,
            stop: player.stop,
            mode,
            changeMode,
            restyle: setStyle,
          }}
        />
        <main>
          <div className="stage">
            <div className="format">
              <RectangleVertical size={13} />
              9:16 <span>·</span> <b>1080p</b>
            </div>
            <div className="counter">
              <i />
              {figures[cues[index].figure][fr ? 1 : 0]}
              <span>
                {index + 1} / {cues.length}
              </span>
            </div>
            <button
              className="film"
              aria-label={fr ? 'Lire ou mettre en pause' : 'Play or pause'}
              onClick={player.toggle}
            >
              <canvas ref={player.canvas} width="720" height="1280" />
            </button>
          </div>
          <Timeline
            {...{ player, audio, cues, index, duration, goTo, fr, expanded, markHere, music }}
            expand={() => setExpanded(!expanded)}
          />
        </main>
      </div>
      {notice && (
        <div className="notice" role="status">
          {notice}
          <button onClick={() => setNotice('')} title={fr ? 'Fermer' : 'Dismiss'}>
            <X size={15} />
          </button>
        </div>
      )}
      {busy && (
        <div className="overlay">
          {loading ? (
            <LoaderCircle className="spin" />
          ) : (
            <div role="dialog" aria-modal="true" className="dialog">
              <h2>
                {fr ? 'Export de la vidéo' : 'Exporting video'}{' '}
                <span>{Math.floor(progress! * 100)}%</span>
              </h2>
              <progress value={progress!} max="1" />
              <button onClick={() => controller.current?.abort()}>
                {fr ? 'Annuler' : 'Cancel'}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
