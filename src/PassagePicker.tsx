import { useEffect, useMemo, useState } from 'react'
import { AudioLines, Check, Pause, Play, RotateCcw } from 'lucide-react'
import type { Music } from './music.ts'
import type { Timing, Mode, Cue } from './timing.ts'
import { describePassage, rankPassages, type Passage, type SearchMessage } from './passages.ts'
import PassageWorker from './passages.worker.ts?worker&inline'

type Props = {
  fr: boolean
  buffer: AudioBuffer
  duration: number
  timing: Timing
  mode: Mode
  template: Cue[]
  music: Music
  recurring: boolean
  pulses: boolean
  playing: boolean
  toggle: () => void
  select: (start: number) => void
}

function stamp(t: number) {
  const centiseconds = Math.round(t * 100)
  const seconds = Math.floor(centiseconds / 100) % 60
  const decimal = String(centiseconds % 100)
    .padStart(2, '0')
    .replace(/0+$/, '')
  return (
    Math.floor(centiseconds / 6000) +
    ':' +
    String(seconds).padStart(2, '0') +
    (decimal ? '.' + decimal : '')
  )
}

function usePassages(buffer: AudioBuffer, duration: number, mode: Mode, template: Cue[]) {
  const job = useMemo(
    () => ({ buffer, duration, mode, template }),
    [buffer, duration, mode, template],
  )
  const [result, setResult] = useState<{ job: typeof job; passages: Passage[] | null }>()
  useEffect(() => {
    // Debounce duration changes while the visible route count is being dragged.
    setResult(undefined)
    let worker: Worker | undefined
    const finish = (passages: Passage[] | null) => {
      worker?.terminate()
      setResult({ job, passages })
    }
    const timer = setTimeout(() => {
      try {
        worker = new PassageWorker()
        worker.onerror = worker.onmessageerror = () => finish(null)
        worker.onmessage = ({ data }: MessageEvent<SearchMessage>) => {
          if ('passages' in data) return finish(data.passages)
          try {
            const { offset, length } = data
            const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, ch) =>
              buffer.getChannelData(ch).slice(offset, offset + length),
            )
            worker?.postMessage(
              channels,
              channels.map((channel) => channel.buffer),
            )
          } catch {
            finish(null)
          }
        }
        worker.postMessage({
          length: buffer.length,
          sampleRate: buffer.sampleRate,
          duration,
          mode,
          template,
        })
      } catch {
        finish(null)
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      worker?.terminate()
    }
  }, [job])
  return result?.job === job ? result.passages : undefined
}

export function PassagePicker({
  fr,
  buffer,
  duration,
  timing,
  mode,
  template,
  music,
  recurring,
  pulses,
  playing,
  toggle,
  select,
}: Props) {
  const passages = usePassages(buffer, duration, mode, template)
  const current = useMemo(() => describePassage(timing.start, music, timing.cues), [timing, music])
  // Keep the original excerpt and the same rows throughout an audition.
  // Choosing B after A must not turn A into the new starting point.
  const [trial, setTrial] = useState<{ from: Passage; to: number; choices: Passage[] }>()
  useEffect(() => setTrial(undefined), [buffer, duration, mode, template])
  useEffect(() => {
    if (trial && trial.to !== timing.start) setTrial(undefined)
  }, [trial, timing.start])
  const active = trial?.to === timing.start ? trial : undefined
  const origin = active?.from ?? current
  const ranked = useMemo(
    () => passages && rankPassages(passages, origin, recurring, pulses),
    [passages, origin, recurring, pulses],
  )
  const choices = active?.choices ?? ranked?.choices
  if (!choices?.length) {
    const text =
      passages === undefined
        ? fr
          ? 'Recherche de passages à essayer…'
          : 'Finding passages to try…'
        : passages === null
          ? fr
            ? 'Recherche indisponible. Tu peux régler le début du son.'
            : 'Search unavailable. You can set the audio start.'
          : fr
            ? 'Aucun autre passage assez bien calé.'
            : 'No other suitable passage found.'
    return (
      <small className="passage-status" role="status">
        {text}
      </small>
    )
  }
  const title =
    choices.length > 1
      ? fr
        ? 'Comparer les passages'
        : 'Compare passages'
      : fr
        ? 'Passage à essayer'
        : 'Try a passage'
  return (
    <div className="passage" role="group" aria-label={title}>
      <div className="passage-title">
        <AudioLines size={15} />
        {title}
      </div>
      {choices.map((passage) => {
        const { start } = passage
        const selected = active?.to === start
        const { matched, total, onCut } = recurring ? passage.recurring : passage.regular
        const hits = pulses ? matched : onCut
        const action = selected
          ? playing
            ? 'Pause'
            : fr
              ? 'Reprendre'
              : 'Resume'
          : fr
            ? 'Essayer'
            : 'Try passage'
        const Icon = selected && playing ? Pause : Play
        return (
          <button
            key={start}
            className="passage-choice"
            aria-current={selected}
            onClick={() => {
              if (selected) return toggle()
              setTrial({ from: origin, to: start, choices })
              select(start)
            }}
          >
            <span className="passage-play">
              <Icon size={13} fill="currentColor" />
              <span className="sr-only">{action}</span>
            </span>
            <span className="passage-details">
              <span className="row">
                <strong>
                  {stamp(start)} – {stamp(start + duration)}
                </strong>
                {selected ? (
                  <span className="passage-tag">
                    <Check size={12} />
                    {fr ? 'Sélectionné' : 'Selected'}
                  </span>
                ) : (
                  ranked?.recommended === passage && (
                    <span className="passage-tag">{fr ? 'Conseillé' : 'Recommended'}</span>
                  )
                )}
              </span>
              <small>
                {fr ? `${hits}/${total} accents calés` : `${hits}/${total} accents in sync`}
                {pulses && onCut > 0 && (fr ? ` · ${onCut} sur une coupe` : ` · ${onCut} on a cut`)}
              </small>
            </span>
          </button>
        )
      })}
      {active && (
        <button
          className="passage-back"
          onClick={() => {
            setTrial(undefined)
            select(origin.start)
          }}
        >
          <RotateCcw size={14} />
          {fr ? 'Revenir à ' : 'Back to '}
          {stamp(origin.start)}
        </button>
      )}
    </div>
  )
}
