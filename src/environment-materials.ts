import * as T from 'three'

export type EnvironmentSurface = 'stone' | 'plaster' | 'paving' | 'sand' | 'wood' | 'cloth'

const strengths: Record<EnvironmentSurface, number> = {
  stone: .68, plaster: .65, paving: .58, sand: .27, wood: .55, cloth: .28,
}
const neutralAlbedo: Record<EnvironmentSurface, string> = {
  stone: '#cfcbc0', plaster: '#d4d1cb', paving: '#c4c0af', sand: '#c5b990', wood: '#ccbc9c', cloth: '#dededb',
}
// Immediate neutral texel while the local asset loads; no external service
// dependency and no invisible surface when the browser is offline or slow.
function localTexture(kind: EnvironmentSurface, normal: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2
  const c = canvas.getContext('2d')!
  c.fillStyle = normal ? '#8080ff' : neutralAlbedo[kind]
  c.fillRect(0, 0, 2, 2)
  const tex = new T.CanvasTexture(canvas)
  tex.name = `ctr-surface-${kind}-${normal ? 'normal' : 'color'}`
  tex.colorSpace = normal ? T.NoColorSpace : T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  const image = new Image()
  image.onload = () => {
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    c.drawImage(image, 0, 0)
    tex.needsUpdate = true
  }
  image.src = `${import.meta.env.BASE_URL}third-party/environment/${kind}-${normal ? 'normal' : 'color'}.webp`
  return tex
}

/** A new texture pair per surface instance; caller may set repeats independently. */
export function environmentMaps(kind: EnvironmentSurface) {
  return { map: localTexture(kind, false), normalMap: localTexture(kind, true), normalScale: new T.Vector2(strengths[kind], strengths[kind]) }
}
