import type { WeaponDef } from './weapon-catalog'

// Original, short non-musical game effects. Impact, transient, room decay and
// mechanical clack are mixed once per prop and cached by the audio context.
type Voice = readonly [
  bodyHz: number,
  bite: number,
  tail: number,
  clackMs: number,
  level: number,
]
const voices: Record<string, Voice> = {
  ak47: [118, 0.91, 0.36, 52, 0.71],
  m16: [158, 0.76, 0.33, 63, 0.61],
  akr12: [143, 0.79, 0.27, 44, 0.64],
  m4: [158, 0.82, 0.29, 41, 0.63],
  m4a1: [170, 0.26, 0.18, 50, 0.39],
  famas: [185, 0.68, 0.26, 35, 0.61],
  galil: [134, 0.75, 0.32, 46, 0.65],
  m249: [103, 0.97, 0.34, 56, 0.69],
  mp5: [184, 0.47, 0.21, 33, 0.52],
  mp7: [225, 0.67, 0.19, 30, 0.5],
  ump45: [142, 0.51, 0.28, 53, 0.6],
  mac10: [167, 0.31, 0.16, 39, 0.43],
  p90: [211, 0.56, 0.2, 29, 0.49],
  awp: [79, 0.95, 0.53, 87, 0.83],
  scout: [126, 0.87, 0.41, 70, 0.71],
  g3sg1: [110, 0.89, 0.38, 66, 0.72],
  nova: [96, 0.72, 0.44, 68, 0.79],
  spas: [82, 0.82, 0.47, 87, 0.81],
  xm1014: [108, 0.78, 0.39, 61, 0.76],
  sawedoff: [75, 0.93, 0.36, 77, 0.82],
  usp: [182, 0.58, 0.24, 42, 0.57],
  quiet: [202, 0.16, 0.15, 48, 0.29],
  p250: [219, 0.65, 0.22, 37, 0.56],
  deagle: [110, 1, 0.41, 65, 0.77],
  dualies: [197, 0.78, 0.24, 36, 0.57],
  revolver: [98, 0.98, 0.46, 24, 0.78],
}
export function shotKey(gun: WeaponDef, silencer: boolean) {
  return gun.id === 'usp' && silencer ? 'quiet' : gun.id
}
export function fillShot(key: string, samples: Float32Array, rate: number) {
  const [base, bite, length, delay, peak] = voices[key]
  let seed = Math.floor(base * 1417)
  const lp = 1 - Math.exp((-2 * Math.PI * (540 + 7580 * bite * bite)) / rate)
  const hp = 1 - Math.exp((-2 * Math.PI * 62) / rate)
  const damp = 1 - Math.exp((-2 * Math.PI * (330 + 380 * bite)) / rate)
  let phase = 0,
    low = 0,
    room = 0,
    dc = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate,
      u = t / length
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += lp * (noise - low)
    room += damp * (low - room)
    dc += hp * (room - dc)
    const snap = (low - room) * Math.exp(-t * (105 - 44 * bite))
    const echo = (room - dc) * Math.exp(-4.3 * u)
    phase +=
      (2 * Math.PI * base * (0.68 + 1.6 * Math.exp(-t * 142) + 0.04 * noise)) /
      rate
    const body =
      (0.43 * Math.sin(phase) + 0.17 * Math.sin(phase * 1.72)) *
      Math.exp(-16 * u)
    const elapsed = t - delay / 1000
    const clack =
      elapsed < 0 ? 0 : (noise - low * 0.67) * Math.exp(-elapsed * 166)
    // Taper both ends so the web audio source can stop with no DC click.
    const fade = Math.min(1, t * 2600, (length - t) * 45)
    samples[i] =
      peak *
      fade *
      Math.tanh(body + 2.53 * echo + (1.15 + bite) * snap + 0.28 * clack)
  }
}
export function shotDuration(key: string) {
  return voices[key][2]
}
