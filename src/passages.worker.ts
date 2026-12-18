import { searchPassages, type Search } from './passages.ts'

// Pull a single block at a time. The editor keeps its original AudioBuffer
// for playback and can terminate this worker on any change of track.
self.onmessage = async ({ data }: MessageEvent<Search>) => {
  try {
    const passages = await searchPassages(
      data,
      (offset, length) =>
        new Promise((resolve) => {
          self.onmessage = ({ data }) => resolve(data)
          self.postMessage({ offset, length })
        }),
    )
    self.postMessage({ passages })
  } catch {
    self.postMessage({ passages: null })
  }
}
