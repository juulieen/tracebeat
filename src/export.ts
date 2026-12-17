import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  WebMOutputFormat,
  Output,
  canEncodeVideo,
  canEncodeAudio,
} from 'mediabunny'
import { fps, width, height, paint, seek, loadBackdrop, type Scene } from './scene.ts'

export async function encode(
  scene: Scene,
  audio: AudioBuffer,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const config = { width, height, frameRate: fps, bitrate: 8_000_000 }
  const mp4 = await canEncodeVideo('avc', config)
  if (!mp4 && !(await canEncodeVideo('vp9', config))) throw new Error('unsupported')
  if (
    mp4 &&
    !(await canEncodeAudio('aac', {
      sampleRate: audio.sampleRate,
      numberOfChannels: audio.numberOfChannels,
      bitrate: 160000,
    }))
  ) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder')
    registerAacEncoder()
  }
  const format = mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat()
  const output = new Output({ format, target: new BufferTarget() })
  if (scene.credit) output.setMetadataTags({ comment: scene.credit.text })
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })!
  const video = new CanvasSource(canvas, { codec: mp4 ? 'avc' : 'vp9', bitrate: config.bitrate })
  const sound = new AudioBufferSource({ codec: mp4 ? 'aac' : 'opus', bitrate: 160000 })
  output.addVideoTrack(video, { frameRate: fps })
  output.addAudioTrack(sound)
  const background =
    scene.background instanceof HTMLVideoElement
      ? await loadBackdrop(scene.background.src, true)
      : scene.background
  await document.fonts.ready
  await output.start()
  try {
    await sound.add(audio)
    sound.close()
    // Export has its own clock. A slow encoder cannot shift later cuts off the beat.
    const frames = Math.ceil(audio.duration * fps)
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      const t = i / fps
      if (background instanceof HTMLVideoElement) await seek(background, t)
      paint(ctx, { ...scene, background }, t)
      await video.add(t, Math.min(1 / fps, audio.duration - t))
      if (i % 3 === 0) progress(i / frames)
    }
    await output.finalize()
    return {
      blob: new Blob([output.target.buffer!], { type: format.mimeType }),
      extension: format.fileExtension,
    }
  } catch (error) {
    await output.cancel()
    throw error
  }
}
