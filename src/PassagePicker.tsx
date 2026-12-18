import { useEffect, useMemo, useState } from 'react'
import { AudioLines, Play, RotateCcw } from 'lucide-react'
import type { Music } from './music.ts'
import type { Timing, Mode, Cue } from './timing.ts'
import { describePassage, recommend, type Passage, type SearchMessage } from './passages.ts'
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
  select,
}: Props) {
  const passages = usePassages(buffer, duration, mode, template)
  const current = useMemo(() => describePassage(timing.start, music, timing.cues), [timing, music])
  const [trial, setTrial] = useState<{ from: number; to: number }>()
  useEffect(() => setTrial(undefined), [buffer, duration, mode, template])
  useEffect(() => {
    if (trial && trial.to !== timing.start) setTrial(undefined)
  }, [trial, timing.start])
  const suggestion = passages && recommend(passages, current, recurring, pulses)
  const active = trial && trial.to === timing.start
  const passage = active ? current : suggestion
  if (!passage) {
    const text =
      passages === undefined
        ? fr
          ? 'Recherche du passage le mieux calé…'
          : 'Finding a passage that fits…'
        : passages === null
          ? fr
            ? 'Recherche indisponible. Tu peux régler le début du son.'
            : 'Search unavailable. You can set the audio start.'
          : fr
            ? 'Aucun passage nettement mieux calé.'
            : 'No clearly better match found.'
    return (
      <small className="passage-status" role="status">
        {text}
      </small>
    )
  }
  const { matched, total, onCut } = recurring ? passage.recurring : passage.regular
  const hits = pulses ? matched : onCut
  return (
    <div className="passage" aria-live="polite">
      <div className="row">
        <span>
          <AudioLines size={15} />
          {active
            ? fr
              ? 'Passage utilisé'
              : 'Using suggestion'
            : fr
              ? 'Passage suggéré'
              : 'Suggested passage'}
        </span>
        <strong>
          {stamp(passage.start)} – {stamp(passage.start + duration)}
        </strong>
      </div>
      <div className="row">
        <small>
          {fr ? `${hits}/${total} accents calés` : `${hits}/${total} accents in sync`}
          {pulses && onCut > 0 && (
            <>
              <br />
              {fr ? `dont ${onCut} sur une coupe` : `${onCut} on a cut`}
            </>
          )}
        </small>
        {active ? (
          <button
            onClick={() => {
              setTrial(undefined)
              select(trial.from)
            }}
          >
            <RotateCcw size={14} />
            {fr ? 'Revenir à ' : 'Back to '}
            {stamp(trial.from)}
          </button>
        ) : (
          <button
            onClick={() => {
              setTrial({ from: timing.start, to: passage.start })
              select(passage.start)
            }}
          >
            <Play size={13} fill="currentColor" />
            {fr ? 'Essayer' : 'Try passage'}
          </button>
        )}
      </div>
    </div>
  )
}
