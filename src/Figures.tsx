import {
  Sun,
  Bird,
  CircleOff,
  Clock3,
  Eye,
  Galaxy,
  Grid3X3,
  Heart,
  Hourglass,
  Sparkle,
  Wind,
} from 'lucide-react'
import type { Figure } from './timing.ts'

export function FigureIcon({ figure }: { figure: Figure }) {
  const Icon = {
    drift: Wind,
    wall: Grid3X3,
    star: Sparkle,
    eye: Eye,
    glass: Hourglass,
    clock: Clock3,
    spiral: Galaxy,
    wings: Bird,
    burst: Sun,
    heart: Heart,
    clear: CircleOff,
  }[figure]
  return <Icon size={16} aria-hidden />
}
