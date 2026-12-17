import { execFileSync } from 'node:child_process'
import { expect } from '@playwright/test'

// Compare the distribution of orange route pixels in the sky in the
// actual H.264 frames to snapshots taken from the preview canvas.
export type Snapshot = { time: number; mask: number[] }
export function checkVideo(path: string, snapshots: Snapshot[], expectCredit: boolean) {
  const metadata = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], {
      encoding: 'utf8',
    }),
  )
  if (expectCredit) {
    expect(metadata.format.tags.comment).toContain('Monkeys Spinning Monkeys')
    expect(metadata.format.tags.comment).toContain('Kevin MacLeod')
    expect(metadata.format.tags.comment).toContain('https://creativecommons.org/licenses/by/4.0/')
  } else {
    expect(metadata.format.tags.comment).toBeUndefined()
  }
  expect(metadata.streams).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        codec_name: 'h264',
        width: 1080,
        height: 1920,
        nb_frames: '540',
        r_frame_rate: '30/1',
      }),
      expect.objectContaining({ codec_name: 'aac', sample_rate: '48000', channels: 2 }),
    ]),
  )
  for (const { time, mask } of snapshots) {
    const pixels = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-ss',
      time.toFixed(5),
      '-i',
      path,
      '-frames:v',
      '1',
      '-vf',
      'scale=360:640,crop=360:360:0:0,format=rgb24',
      '-f',
      'rawvideo',
      '-',
    ])
    expect(pixels.length).toBe(360 * 360 * 3)
    const actual = Array(144).fill(0)
    for (let i = 0; i < 360 * 360; i++) {
      const red = pixels[3 * i],
        blue = pixels[3 * i + 2]
      if (red > blue + 45 && red > 95)
        actual[Math.floor(i / 10800) * 12 + Math.floor((i % 360) / 30)]++
    }
    const dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0)
    const similarity = dot(actual, mask) / Math.sqrt(dot(actual, actual) * dot(mask, mask))
    expect(similarity, 'preview vs exported sky at ' + time + 's').toBeGreaterThan(0.8)
  }
}
