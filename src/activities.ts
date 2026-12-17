export const maxRoutes = 120
export const sports = {
  run: ['Run', 'TrailRun'],
  bike: [
    'Ride',
    'GravelRide',
    'MountainBikeRide',
    'EBikeRide',
    'EMountainBikeRide',
    'Handcycle',
    'Velomobile',
  ],
  walk: ['Walk', 'Hike'],
  all: [],
}
export type Sport = keyof typeof sports
export function matches(sport: Sport, type: string) {
  return sport === 'all' || sports[sport].includes(type)
}
