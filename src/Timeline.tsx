import { memo, useMemo, type PointerEvent } from 'react'
import {
  DiamondPlus,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
} from 'lucide-react'
import type { Music } from './music.ts'
import type { Route } from './routes.ts'
import { figures, type Cue } from './timing.ts'
import { FigureIcon } from './Figures.tsx'
import type { usePlayer } from './usePlayer.ts'

export const RouteIcon = memo(function RouteIcon({ route }: { route: Route }) {
  return (
    <svg
      viewBox="0 0 120 100"
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeLinecap="round"
      strokeWidth="5.5"
      aria-hidden
    >
      {route.paths.map((path, i) => (
        <polyline
          key={i}
          points={path
            .map(([x, y]) => Math.round(x * 100 + 60) + ',' + Math.round(y * 100 + 50))
            .join(' ')}
        />
      ))}
    </svg>
  )
})

function stamp(t: number) {
  const pad = (v: number) => String(Math.floor(v)).padStart(2, '0')
  return pad(t / 60) + ':' + pad(t % 60) + '.' + Math.floor((t * 10) % 10)
}
// One RMS bar per column in a 960 × 34 view box.
export function wavePath(audio: AudioBuffer, bars = 320) {
  const data = audio.getChannelData(0)
  const step = 960 / bars
  let d = ''
  for (let i = 0; i < bars; i++) {
    const left = Math.floor((i * data.length) / bars)
    const right = Math.max(left + 1, Math.floor(((i + 1) * data.length) / bars))
    let total = 0
    for (let j = left; j < right; j++) total += (data[j] ?? 0) ** 2
    const peak = Math.max(1, Math.min(16, 42 * Math.sqrt(total / (right - left))))
    d +=
      'M' +
      (step * (i + 0.5)).toFixed(2) +
      ' ' +
      (17 - peak).toFixed(2) +
      'v' +
      (2 * peak).toFixed(2)
  }
  return d
}
const Wave = memo(function Wave({ audio }: { audio: AudioBuffer }) {
  const path = useMemo(() => wavePath(audio), [audio])
  return (
    <svg className="waveform" viewBox="0 0 960 34" preserveAspectRatio="none" aria-hidden>
      <path d={path} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
})

type Props = {
  player: ReturnType<typeof usePlayer>
  audio: AudioBuffer | null
  cues: Cue[]
  goTo: (index: number) => void
  index: number
  duration: number
  fr: boolean
  expanded: boolean
  expand: () => void
  markHere: () => void
  music: Music | null
  recurring: boolean
}
export function Timeline({
  player,
  audio,
  cues,
  index,
  duration,
  goTo,
  fr,
  expanded,
  expand,
  music,
  recurring,
  markHere,
}: Props) {
  const { playing, time, muted, jump, toggle, mute } = player
  const progress = (100 * time) / duration + '%'
  const seek = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    jump(((e.clientX - box.left) / box.width) * duration)
  }
  // The playhead moves every frame. Rebuild the long strip only on a cut.
  const figuresStrip = useMemo(
    () =>
      cues.map(({ figure, seconds }, i) => (
        <div
          key={i}
          title={figures[figure][fr ? 1 : 0] + ' · ' + seconds + ' s'}
          style={{ flex: seconds }}
          className={index === i ? 'active' : ''}
        >
          <FigureIcon figure={figure} />
          <span>{figures[figure][fr ? 1 : 0]}</span>
        </div>
      )),
    [cues, index, fr],
  )
  const markers = useMemo(
    () =>
      music?.events.map((a) => (
        <i
          key={a.time}
          className={a.kind}
          style={{
            left: (100 * a.time) / duration + '%',
            height: Math.min(100, 10 + a.score * 55) + '%',
          }}
        />
      )),
    [music, duration],
  )
  const repeated = useMemo(
    () =>
      recurring &&
      music?.gestures.map(({ time }) => (
        <i key={time} className="recurring" style={{ left: (100 * time) / duration + '%' }} />
      )),
    [music, duration, recurring],
  )
  const prev = fr ? 'Figure précédente' : 'Previous figure'
  const next = fr ? 'Figure suivante' : 'Next figure'
  const sound = fr ? 'Son de l’aperçu' : 'Preview sound'
  const size = fr ? 'Agrandir ou réduire' : 'Toggle large preview'
  return (
    <section className="timeline">
      <div className="transport">
        <div className="timecode">
          {stamp(time)} <span>/ {stamp(duration)}</span>
        </div>
        <div className="buttons">
          <button title={prev} onClick={() => goTo(index - 1)}>
            <SkipBack size={16} fill="currentColor" />
          </button>
          <button
            className="play"
            aria-label={playing ? 'Pause' : fr ? 'Lecture' : 'Play'}
            onClick={toggle}
            disabled={!audio}
          >
            {playing ? (
              <Pause size={17} fill="currentColor" />
            ) : (
              <Play size={17} fill="currentColor" />
            )}
          </button>
          <button title={next} onClick={() => goTo(index + 1)}>
            <SkipForward size={16} fill="currentColor" />
          </button>
        </div>
        <div className="buttons end">
          <button
            className="marker"
            disabled={cues.length < 2}
            title={fr ? 'Déplacer la coupe la plus proche ici (M)' : 'Move nearest cut here (M)'}
            onClick={markHere}
          >
            <DiamondPlus />
            <span>
              {fr ? 'Caler ici' : 'Mark here'} <kbd>M</kbd>
            </span>
          </button>
          <button title={sound} aria-pressed={!muted} onClick={mute}>
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button title={size} aria-pressed={expanded} onClick={expand}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      </div>
      <div
        className="scrubber"
        role="slider"
        aria-label={fr ? 'Position de lecture' : 'Playhead'}
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={time}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Home') jump(0)
          if (e.key === 'End') jump(duration)
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          seek(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e)
        }}
      >
        <div className="strip">{figuresStrip}</div>
        <div className="wave">
          {audio && <Wave audio={audio} />}
          {markers}
          {repeated}
        </div>
        <div className="cursor" style={{ left: progress }} />
      </div>
    </section>
  )
}
