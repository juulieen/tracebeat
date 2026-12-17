import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, Download, Languages, LoaderCircle, RectangleVertical, X } from 'lucide-react'
import { samples } from './demo.ts'
import { parseGpx, type Route } from './routes.ts'
import { estimateBeat, excerpt, interval, routeAt, type Timing } from './timing.ts'
import { loadBackdrop, type Backdrop, type Scene, type Style } from './scene.ts'
import { Inspector, type Kind, type Media, type Song } from './Inspector.tsx'
import { Timeline } from './Timeline.tsx'
import { usePlayer } from './usePlayer.ts'
import '@fontsource/barlow-condensed/latin-700-italic.css'
import './style.css'

const original = { name: 'Afterglow', url: './ridgeline.png', video: false }
const defaults = { bpm: 120, beats: 1, start: 0 }
const visual = { color: '#ff581b', size: 57, height: 29, distance: true }
const decode = (data: ArrayBuffer) => new OfflineAudioContext(2, 1, 48000).decodeAudioData(data)
const demo = Promise.all([
  loadBackdrop(original.url),
  fetch('./ridgeline.mp3')
    .then((r) => r.arrayBuffer())
    .then(decode),
  document.fonts.load('italic 700 87px "Barlow Condensed"'),
])

function App() {
  const [fr, setFr] = useState(navigator.language.startsWith('fr'))
  const [routes, setRoutes] = useState<Route[]>(samples)
  const [background, setBackground] = useState<Media>(original)
  const [image, setImage] = useState<Backdrop | null>(null)
  const [song, setSong] = useState<Song | null>(null)
  const [timing, setTiming] = useState<Timing>(defaults)
  const [style, setStyle] = useState<Style>(visual)
  const [expanded, setExpanded] = useState(false)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  const controller = useRef<AbortController | null>(null)
  const step = interval(timing)
  const duration = step * routes.length
  const scene: Scene | null = useMemo(
    () => (image ? { routes, background: image, timing, style } : null),
    [routes, image, timing, style],
  )
  const audio = useMemo(
    () => (song ? excerpt(song.buffer, timing.start, duration) : null),
    [song, timing.start, duration],
  )
  const player = usePlayer(scene, audio)
  const index = routeAt(player.time, timing, routes.length)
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
        e.target instanceof HTMLSelectElement
      )
        return
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        player.toggle()
      }
      if (e.key === 'ArrowRight') player.jump(((index + 1) % routes.length) * step)
      if (e.key === 'ArrowLeft') player.jump(Math.max(0, index - 1) * step)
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
    setLoading(true)
    setNotice('')
    try {
      const [photo, buffer] = await demo
      setImage(photo)
      setBackground(original)
      setSong({ name: 'Ridgeline', buffer })
      setRoutes(samples)
      setTiming(defaults)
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
  function retime(t: Timing) {
    if (routes.length * interval(t) > 120) {
      setNotice(
        fr
          ? 'Durée maximale de 2 min. Réduis le nombre de temps ou de tracés.'
          : 'Two-minute limit. Use fewer beats or routes.',
      )
      return
    }
    rewind()
    setTiming(t)
    setNotice('')
  }
  async function select(files: File[], kind: Kind) {
    rewind()
    setNotice('')
    setLoading(true)
    try {
      if (kind === 'routes') {
        const imported: Route[] = []
        if (files.length > 120) {
          setNotice(fr ? 'Sélectionne 120 GPX maximum.' : 'Select up to 120 GPX files.')
          return
        }
        for (const file of files.sort((a, b) =>
          a.name.localeCompare(b.name, 'en', { numeric: true }),
        )) {
          if (file.size > 20_000_000) continue
          try {
            imported.push(parseGpx(await file.text()))
          } catch {
            continue
          }
        }
        if (!imported.length) {
          setNotice(
            fr
              ? 'Aucun parcours valide. Choisis des GPX contenant au moins deux points distincts.'
              : 'No routes found. Choose GPX files with at least two distinct points.',
          )
          return
        }
        if (imported.length * step > 120) {
          setNotice(
            fr
              ? 'Montage de plus de 2 min. Importe moins de GPX ou accélère le tempo.'
              : 'Over two minutes. Use fewer files or a faster tempo.',
          )
          return
        }
        setRoutes(imported)
        const skipped = files.length - imported.length
        if (skipped)
          setNotice(
            fr
              ? skipped + ' fichier(s) ignoré(s), invalide(s) ou de plus de 20 Mo.'
              : skipped + ' file(s) skipped. Invalid GPX or larger than 20 MB.',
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
        const beat = estimateBeat(buffer.getChannelData(0), buffer.sampleRate)
        const updated = { ...timing, ...beat }
        if (interval(updated) * routes.length > 120) updated.beats = 1
        setSong({ name: file.name, buffer })
        setTiming(updated)
        setNotice(
          fr
            ? 'Tempo et départ estimés. Ajuste-les à l’oreille dans Rythme.'
            : 'Estimated tempo and start. Fine-tune them under Timing.',
        )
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
            routes,
            background,
            song,
            timing,
            style,
            select,
            reset,
            retime,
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
              {String(index + 1).padStart(2, '0')}{' '}
              <span>/ {String(routes.length).padStart(2, '0')}</span>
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
            {...{ player, audio, routes, index, step, fr, expanded }}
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
