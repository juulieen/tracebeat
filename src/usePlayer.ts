import { useEffect, useRef, useState } from 'react'
import { paint, type Scene } from './scene.ts'

// AudioContext is the master clock. Never advance the montage by counting repaints.
export function usePlayer(scene: Scene | null, audio: AudioBuffer | null) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const context = useRef<AudioContext | null>(null)
  const source = useRef<AudioBufferSourceNode | null>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [position, setTime] = useState(0)
  const time = audio && position >= audio.duration ? 0 : position
  const started = useRef(0)
  const audition = useRef(false)
  const clip = scene?.background instanceof HTMLVideoElement ? scene.background : null

  function stop() {
    if (source.current) {
      source.current.stop()
      source.current.disconnect()
      source.current = null
    }
    clip?.pause()
    setPlaying(false)
  }
  function resume() {
    const ctx = (context.current ??= new AudioContext())
    void ctx.resume()
    return ctx
  }
  // Unlock audio on the click, then wait for the new excerpt and its
  // choreography before starting either the sound or the video.
  function playNextExcerpt() {
    stop()
    resume()
    setTime(0)
    audition.current = true
  }
  function play(position: number) {
    if (!audio || !scene) return
    stop()
    const ctx = resume()
    const node = ctx.createBufferSource()
    node.buffer = audio
    node.loop = true
    if (!muted) node.connect(ctx.destination)
    source.current = node
    started.current = ctx.currentTime - position
    node.start(0, position)
    if (clip) {
      clip.currentTime = position % clip.duration
      void clip.play().catch(() => {})
    }
    setPlaying(true)
  }
  function toggle() {
    if (playing) stop()
    else play(time)
  }
  function mute() {
    if (muted) source.current?.connect(context.current!.destination)
    else source.current?.disconnect()
    setMuted(!muted)
  }
  function jump(position: number, duration = audio?.duration ?? 0) {
    const t = Math.max(0, Math.min(position, duration - 0.0001))
    setTime(t)
    if (source.current) play(t)
  }

  // Resizing a running edit needs a new audio source as well as a new
  // timeline. Preserve the playhead if it still lies inside the new edit.
  useEffect(() => {
    if (position !== time) setTime(time)
    if (audition.current) {
      audition.current = false
      play(0)
    } else if (source.current && source.current.buffer !== audio) play(time)
  }, [audio])

  useEffect(() => {
    if (!playing || !audio) return
    let frame: number
    const tick = () => {
      const t = (context.current!.currentTime - started.current) % audio.duration
      if (clip && Math.abs(clip.currentTime - (t % clip.duration)) > 0.09)
        clip.currentTime = t % clip.duration
      setTime(t)
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [playing, audio, clip])

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d', { alpha: false })
    if (!scene || !ctx) return
    const draw = () => paint(ctx, scene, time)
    draw()
    if (clip && !playing) {
      clip.addEventListener('seeked', draw)
      if (Math.abs(clip.currentTime - (time % clip.duration)) > 0.001)
        clip.currentTime = time % clip.duration
      return () => clip.removeEventListener('seeked', draw)
    }
  }, [scene, clip, time, playing])
  useEffect(
    () => () => {
      void context.current?.close()
    },
    [],
  )
  return { canvas, time, playing, muted, stop, toggle, mute, jump, playNextExcerpt }
}
