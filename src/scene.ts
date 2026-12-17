import { interval, routeAt, type Timing } from './timing.ts'
import type { Route } from './routes.ts'

export type Backdrop = HTMLImageElement | HTMLVideoElement
export type Style = { color: string; size: number; height: number; distance: boolean }
export type Scene = { routes: Route[]; background: Backdrop; timing: Timing; style: Style }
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

export function paint(ctx: CanvasRenderingContext2D, scene: Scene, time: number) {
  const { background, style, timing, routes } = scene
  const video = background instanceof HTMLVideoElement
  const w = video ? background.videoWidth : background.naturalWidth
  const h = video ? background.videoHeight : background.naturalHeight
  const cover = Math.max(width / w, height / h)
  ctx.save()
  ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height)
  ctx.fillStyle = '#101012'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(background, (width - w * cover) / 2, (height - h * cover) / 2, w * cover, h * cover)
  const index = routeAt(time, timing, routes.length)
  const route = routes[index]
  const sinceCut = time - index * interval(timing)
  const pulse = Math.exp(-sinceCut * 14)
  const size = (width * style.size) / 100
  ctx.translate(width / 2, (height * style.height) / 100)
  ctx.strokeStyle = style.color
  ctx.lineWidth = 16 + 2 * pulse
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.shadowColor = 'rgba(12,9,17,.22)'
  ctx.shadowBlur = (9 * ctx.canvas.width) / width
  ctx.shadowOffsetY = (3 * ctx.canvas.width) / width
  ctx.beginPath()
  const scale = size * (1 + 0.045 * pulse)
  for (const path of route.paths) {
    path.forEach(([x, y], i) => {
      if (i) ctx.lineTo(x * scale, y * scale)
      else ctx.moveTo(x * scale, y * scale)
    })
  }
  ctx.stroke()
  if (style.distance) {
    ctx.fillStyle = '#fff'
    ctx.font = 'italic 700 87px "Barlow Condensed"'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(route.km.toFixed(2) + ' km', 0, 0.4 * size + 102)
  }
  ctx.restore()
}
