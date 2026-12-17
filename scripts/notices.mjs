// Bundle attribution alongside the static site without copying whole packages.
import { readFile, writeFile } from 'node:fs/promises'
import { musicCredit } from '../src/soundtracks.ts'
const notices = [
  'Demo soundtracks',
  'Cairn uses samples from Versilian Studios Chamber Orchestra Community Edition (CC0).',
  'https://versilian-studios.com/vsco-community/',
  'https://creativecommons.org/publicdomain/zero/1.0/',
  '',
  musicCredit.text,
  '',
  'Third-party software used by Tracebeat',
  'Mediabunny and its AAC encoder are distributed under MPL-2.0.',
  'Source and rebuild instructions for the FFmpeg AAC encoder (LGPL-2.1+) are available at',
  'https://github.com/Vanilagy/mediabunny/tree/v1.66.8/packages/aac-encoder',
  'https://github.com/FFmpeg/FFmpeg/tree/60a2818f76dcd1fee3155b1791304af104a0fc1b',
  'The compiled website is built from https://github.com/juulieen/tracebeat.',
]
notices.push(
  'fft.js',
  (await readFile('node_modules/fft.js/README.md', 'utf8')).split('#### LICENSE').at(-1),
)
for (const name of [
  '@zip.js/zip.js',
  'papaparse',
  'fit-file-parser',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource/barlow-condensed',
  '@fontsource-variable/inter',
  'mediabunny',
  '@mediabunny/aac-encoder',
]) {
  const license = await readFile('node_modules/' + name + '/LICENSE', 'utf8')
  notices.push('\n' + name + '\n', license)
}
for (const file of ['COPYING.LGPLv2.1', 'LICENSE.md'])
  notices.push(
    await readFile('node_modules/@mediabunny/aac-encoder/licenses/ffmpeg/' + file, 'utf8'),
  )
await writeFile('dist/third-party.txt', notices.join('\n'))
