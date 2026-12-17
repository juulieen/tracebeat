import { sample, type Music } from './music.ts'
import { startOf, type Timing } from './timing.ts'
import type { MusicCredit } from './soundtracks.ts'
import { formation, type arrange, ease } from './choreography.ts'
import type { Route } from './routes.ts'
import { routeAt, type rotation } from './rotation.ts'

export type Backdrop = HTMLImageElement | HTMLVideoElement
export type Style = {
  color: string
  size: number
  height: number
  distance: boolean
  night: boolean
}
export type Scene = {
  background: Backdrop
  timing: Timing
  style: Style
  tiles: HTMLCanvasElement[]
  plan: ReturnType<typeof arrange>
  slots: ReturnType<typeof rotation>
  music: Music
  credit?: MusicCredit
}
export const width = 1080,
  height = 1920,
  fps = 30

export async function loadBackdrop(url: string, video = false): Promise<Backdrop> {
  if (!video) {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  }
  const clip = document.createElement('video')
  clip.muted = true
  clip.loop = true
  clip.playsInline = true
  clip.preload = 'auto'
  const ready = waitFor(clip, 'loadeddata')
  clip.src = url
  await ready
  if (!Number.isFinite(clip.duration) || !clip.duration || !clip.videoWidth)
    throw new Error('Empty video')
  return clip
}

function waitFor(clip: HTMLVideoElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer)
      clip.removeEventListener(event, onReady)
      clip.removeEventListener('error', onError)
    }
    const onReady = () => {
      cleanup()
      resolve()
    }
    const onError = () => {
      cleanup()
      reject(new Error('Cannot read video'))
    }
    const timer = setTimeout(onError, 15000)
    clip.addEventListener(event, onReady)
    clip.addEventListener('error', onError)
  })
}

export async function seek(clip: HTMLVideoElement, time: number) {
  const target = time % clip.duration
  if (!clip.seeking && Math.abs(clip.currentTime - target) < 0.0001) return
  const ready = waitFor(clip, 'seeked')
  clip.currentTime = target
  await ready
}

// Rasterize the original GPX only once per style. Every copy stays upright
// and keeps its distance label as the constellation turns.
export function tile(route: Route, color: string, distance: boolean, resolution: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = resolution
  const ctx = canvas.getContext('2d')!
  ctx.scale(resolution / 160, resolution / 160)
  ctx.translate(80, distance ? 59 : 80)
  ctx.strokeStyle = color
  ctx.lineWidth = 9
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.shadowColor = 'rgba(4,5,20,.62)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 3
  const scale = distance ? 119 : 135
  ctx.beginPath()
  for (const path of route.paths) {
    path.forEach(([x, y], i) => {
      if (i) ctx.lineTo(x * scale, y * scale)
      else ctx.moveTo(x * scale, y * scale)
    })
  }
  ctx.stroke()
  if (distance) {
    ctx.fillStyle = '#fff'
    ctx.font = 'italic 700 34px "Barlow Condensed"'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(route.km.toFixed(2) + ' km', 0, 74, 148)
  }
  return canvas
}

function backdrop(ctx: CanvasRenderingContext2D, scene: Scene, time: number) {
  const { background, timing, style } = scene
  const video = background instanceof HTMLVideoElement
  const w = video ? background.videoWidth : background.naturalWidth
  const h = video ? background.videoHeight : background.naturalHeight
  const cover = Math.max(width / w, height / h)
  ctx.fillStyle = '#101012'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(background, (width - w * cover) / 2, (height - h * cover) / 2, w * cover, h * cover)
  if (!style.night) return
  const night = ease(0.72, 1.02, time / timing.cues[0].seconds)
  const shade = ctx.createLinearGradient(0, 0, 0, height)
  shade.addColorStop(0, '#00071a')
  shade.addColorStop(0.42, '#010f2b')
  shade.addColorStop(0.57, '#1c194dcd')
  shade.addColorStop(0.68, '#110e2a72')
  shade.addColorStop(1, '#00092097')
  ctx.globalAlpha = 0.16 + 0.72 * night
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, width, height)
  ctx.globalAlpha = 1
}

function timingIntro(timing: Timing, time: number, id: number) {
  const first = timing.cues[0]
  if (first.figure !== 'drift' || time > 1.2) return 1
  const delay = ((id * 17) % 23) / 46
  return 0.22 + 0.78 * ease(delay - 0.3, delay + 0.5, time / Math.min(1.2, first.seconds * 0.55))
}

export function paint(ctx: CanvasRenderingContext2D, scene: Scene, time: number) {
  const { tiles, plan, style, music } = scene
  ctx.save()
  ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height)
  backdrop(ctx, scene, time)
  const half = (width * style.size) / 200
  ctx.save()
  ctx.translate(width / 2, (height * style.height) / 100)
  const bass = sample(music.bass, time)
  const hit = sample(music.attack, time)
  const energy = sample(music.energy, time)
  const build = sample(music.build, time)
  const presence = ease(0.005, 0.25, energy)
  // Keep the entire shape on one smooth pulse. Only the tile sizes and
  // brightness carry the delayed wave, so adjacent rows stay aligned.
  const scale = half * (0.91 + 0.055 * energy + 0.022 * bass + 0.04 * hit - 0.09 * build)
  for (const card of formation(plan, time)) {
    if (card.opacity <= 0.001) continue
    const { index, dip } = routeAt(scene.slots, card.id, time)
    const tile = tiles[index]
    const radius = Math.hypot(card.x, card.y)
    const sparkle = sample(music.light, time - 0.104 * radius)
    const ripple = sample(music.attack, time - 0.13 * radius)
    const side =
      card.scale *
      half *
      (0.93 + 0.045 * sparkle + 0.085 * ripple - 0.07 * build) *
      (1 - 0.24 * dip)
    const reveal = timingIntro(scene.timing, time, card.id)
    ctx.globalAlpha =
      card.opacity * reveal * (0.5 + 0.5 * presence) * (0.91 + 0.09 * sparkle) * (1 - 0.45 * dip)
    ctx.drawImage(tile, card.x * scale - side / 2, card.y * scale - side / 2, side, side)
  }
  ctx.restore()
  if (scene.credit) {
    const { cues } = scene.timing
    endCredit(ctx, scene.credit, startOf(cues, cues.length), time)
  }
  ctx.restore()
}

// Keep the credit visible even when social platforms strip file metadata.
function endCredit(
  ctx: CanvasRenderingContext2D,
  credit: MusicCredit,
  duration: number,
  time: number,
) {
  if (time < duration - 4) return
  ctx.globalAlpha = duration <= 4 ? 1 : ease(duration - 4, duration - 3.55, time)
  const shade = ctx.createLinearGradient(0, height - 250, 0, height)
  shade.addColorStop(0, 'transparent')
  shade.addColorStop(0.65, '#080913bf')
  shade.addColorStop(1, '#080913df')
  ctx.fillStyle = shade
  ctx.fillRect(0, height - 250, width, 250)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  ctx.font = '600 35px Inter, sans-serif'
  ctx.fillText(`${credit.name} · ${credit.artist}`, width / 2, height - 100)
  ctx.font = '28px Inter, sans-serif'
  ctx.fillText(credit.caption, width / 2, height - 54)
}
