const name = 'Monkeys Spinning Monkeys'
const artist = 'Kevin MacLeod'
const source = 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011'
const license = 'https://creativecommons.org/licenses/by/4.0/'

export const musicCredit = {
  name,
  artist,
  license,
  caption: 'incompetech.com  ·  CC BY 4.0  ·  Edited excerpt',
  text: [
    `“${name}” by ${artist} (incompetech.com)`,
    source,
    `CC BY 4.0 · ${license}`,
    'Edited excerpt for Tracebeat (trim, tempo, gain and fades).',
  ].join('\n'),
}

export const soundtracks = {
  cairn: { name: 'Cairn', url: './cairn.mp3', credit: undefined },
  ridgeline: { name: 'Ridgeline', url: './ridgeline.mp3', credit: undefined },
  monkeys: { name, url: './monkeys-spinning-monkeys.mp3', credit: musicCredit },
}

export type Soundtrack = keyof typeof soundtracks
export const defaultTrack: Soundtrack = 'cairn'
export type MusicCredit = typeof musicCredit
export type Song = { name: string; buffer: AudioBuffer; demo?: Soundtrack; credit?: MusicCredit }
