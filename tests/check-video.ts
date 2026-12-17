import { execFileSync } from 'node:child_process'
import { expect } from '@playwright/test'

// Inspect the actual encoded output. The 23 largest luma changes in the
// sky should be the cuts every 15 frames, even on a slow CI runner.
export function checkVideo(path: string) {
  const metadata = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path], {
      encoding: 'utf8',
    }),
  )
  expect(metadata.streams).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        codec_name: 'h264',
        width: 1080,
        height: 1920,
        nb_frames: '360',
        r_frame_rate: '30/1',
      }),
      expect.objectContaining({ codec_name: 'aac', sample_rate: '48000', channels: 2 }),
    ]),
  )
  const frameSize = 180 * 178
  const pixels = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      path,
      '-vf',
      'scale=180:320,crop=180:178:0:0,format=gray',
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: frameSize * 370 },
  )
  const differences = []
  for (let frame = 1; frame < 360; frame++) {
    let score = 0
    const base = frame * frameSize
    for (let i = base; i < base + frameSize; i++)
      score += Math.abs(pixels[i] - pixels[i - frameSize])
    differences.push({ frame, score })
  }
  const cuts = differences
    .sort((a, b) => b.score - a.score)
    .slice(0, 23)
    .map((x) => x.frame)
    .sort((a, b) => a - b)
  expect(cuts).toEqual(Array.from({ length: 23 }, (_, i) => (i + 1) * 15))
}
