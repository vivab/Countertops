import * as T from 'three'

// Neutral tint and tangent-space normal strength. The medina set also has
// scanned roughness, while the original six surfaces keep their fixed values.
const medina = {
  limestone: ['#c7af91', 0.76],
  rubble: ['#b29d82', 0.65],
  clay: ['#ad7360', 0.52],
  cobbles: ['#b9aa97', 0.62],
  cedar: ['#896549', 0.53],
} as const
const surfaces = {
  stone: ['#cfcbc0', 0.68],
  plaster: ['#d4d1cb', 0.65],
  paving: ['#c4c0af', 0.58],
  sand: ['#c5b990', 0.27],
  wood: ['#ccbc9c', 0.55],
  cloth: ['#dededb', 0.28],
  ...medina,
} as const
export type EnvironmentSurface = keyof typeof surfaces

function localTexture(
  kind: EnvironmentSurface,
  role: 'color' | 'normal' | 'rough',
) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2
  const c = canvas.getContext('2d')!
  c.fillStyle =
    role === 'normal'
      ? '#8080ff'
      : role === 'rough'
        ? '#eeeeee'
        : surfaces[kind][0]
  c.fillRect(0, 0, 2, 2)
  const tex = new T.Texture<HTMLCanvasElement | HTMLImageElement>(canvas)
  tex.needsUpdate = true
  tex.name = `ctr-surface-${kind}-${role}`
  tex.colorSpace = role === 'color' ? T.SRGBColorSpace : T.NoColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  const image = new Image()
  image.onload = () => {
    // A cold connection can leave the 2x2 fallback on the GPU for many
    // frames. WebGL2 texture storage is immutable once uploaded. Release it
    // before replacing the source, preserving the material's texture handle.
    tex.dispose()
    tex.image = image
    tex.needsUpdate = true
  }
  const folder = kind in medina ? 'medina' : 'environment'
  image.src = `${import.meta.env.BASE_URL}third-party/${folder}/${kind}-${role}.webp`
  return tex
}

export function environmentMaps(kind: EnvironmentSurface) {
  const strength = surfaces[kind][1]
  return {
    map: localTexture(kind, 'color'),
    normalMap: localTexture(kind, 'normal'),
    normalScale: new T.Vector2(strength, strength),
    ...(kind in medina ? { roughnessMap: localTexture(kind, 'rough') } : {}),
  }
}
