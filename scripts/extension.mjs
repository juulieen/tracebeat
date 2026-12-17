import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { ZipWriter, Uint8ArrayWriter, Uint8ArrayReader } from '@zip.js/zip.js/index-native.js'

// Package the static studio before the CI demo video is added to the site.
const target = 'dist-extension'
await rm(target, { recursive: true, force: true })
await cp('dist', target, { recursive: true })
await cp('extension', target, { recursive: true })
const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
const entries = await readdir(target, { recursive: true, withFileTypes: true })
for (const file of entries) {
  if (!file.isFile()) continue
  const path = join(file.parentPath, file.name)
  const filename = relative(target, path).split(sep).join('/')
  await zip.add(filename, new Uint8ArrayReader(await readFile(path)))
}
await writeFile('dist/tracebeat-extension.zip', await zip.close())
