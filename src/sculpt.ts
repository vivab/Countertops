// QASR's original screen props. Every contour and coordinate here serves the
// fictional first-person rig and paint style, not an actual equipment design.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

import { finishes as materials } from './weapon-finishes'

export type Point = [number, number, number]
export type Paint = 'shell' | 'dark' | 'metal' | 'trim' | 'lens'
export type Palette = Record<Paint, number>
export const neutral: Palette = {
  shell: 0x414347,
  dark: 0x303236,
  metal: 0x6d7074,
  trim: 0x555853,
  lens: 0x243b3d,
}
export type Section = [number, number, number, number]
// Batch by finish rather than painted panel: at most four calls per rigid mesh.
export class Sculpt {
  private bins: T.BufferGeometry[][] = materials.map(() => [])
  constructor(
    readonly palette: Palette = neutral,
    readonly timber = false,
  ) {}
  private add(
    g: T.BufferGeometry,
    color: Paint,
    p: Point = [0, 0, 0],
    rotation: Point = [0, 0, 0],
    tint?: T.Color,
    surface?: number,
  ) {
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    const geom = g.index ? g.toNonIndexed() : g
    if (geom !== g) g.dispose()
    geom.deleteAttribute('uv')
    geom.applyMatrix4(
      new T.Matrix4().compose(
        new T.Vector3(...p),
        new T.Quaternion().setFromEuler(new T.Euler(...rotation)),
        new T.Vector3(1, 1, 1),
      ),
    )
    const pos = geom.getAttribute('position'),
      norm = geom.getAttribute('normal'),
      n = pos.count
    const uv = new Float32Array(2 * n),
      a = new Float32Array(n * 3)
    const base = tint ?? new T.Color(this.palette[color])
    const material =
      surface ??
      (color === 'lens'
        ? 2
        : color === 'trim' && this.timber
          ? 3
          : color === 'dark' || color === 'trim'
            ? 0
            : 1)
    // Project in object units, per triangle rather than per smoothed normal.
    // Neighbouring vertices of a facet always use the same projection, even
    // around radiused edges. Longitudinal grain follows the stock and grip.
    const density = material === 3 ? 0.031 : material === 0 ? 0.12 : 0.057
    for (let f = 0; f < n; f += 3) {
      const nx = Math.abs(norm.getX(f) + norm.getX(f + 1) + norm.getX(f + 2))
      const ny = Math.abs(norm.getY(f) + norm.getY(f + 1) + norm.getY(f + 2))
      const nz = Math.abs(norm.getZ(f) + norm.getZ(f + 1) + norm.getZ(f + 2))
      const vertical = ny > nx && ny > nz,
        end = nz > nx && nz > ny
      for (let i = f; i < f + 3; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          z = pos.getZ(i)
        uv[2 * i] = (end ? x : z) * density
        uv[2 * i + 1] = (vertical ? x : y) * density
        const max = Math.max(
          Math.abs(norm.getX(i)),
          Math.abs(norm.getY(i)),
          Math.abs(norm.getZ(i)),
        )
        const wear = material === 1 ? (1 - max) ** 2 * 0.14 : 0
        const light = 1 - 0.19 * Math.max(0, -norm.getY(i))
        a[3 * i] = base.r * light + wear
        a[3 * i + 1] = base.g * light + wear
        a[3 * i + 2] = base.b * light + wear
      }
    }
    geom.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geom.setAttribute('color', new T.BufferAttribute(a, 3))
    this.bins[material].push(geom)
  }
  // Reuse the project's original 0.1 contours. Preserve animated child
  // transforms and the original tints, and batch only within a rigid part.
  static classic(source: T.Object3D): T.Group {
    const panel = new Sculpt(),
      parts: T.Group[] = []
    for (const obj of source.children) {
      if (!(obj instanceof T.Mesh)) {
        parts.push(Sculpt.classic(obj))
        continue
      }
      const m = obj.material as T.MeshStandardMaterial
      const surface = m.name === 'walnut' ? 3 : m.name === 'rubber' ? 0 : 1
      const tint = m.color.clone()
      if (surface === 3) tint.set(0x814429)
      if (m.name === 'oxide') tint.set(0x282e36)
      if (m.name === 'blued') tint.set(0x414953)
      obj.updateMatrix()
      let g: T.BufferGeometry = obj.geometry
      // Subpixel sight ruler bars don't need the bevel tessellation of the
      // body panels. Preserve their exact dimensions and normal direction.
      if (g instanceof RoundedBoxGeometry) {
        const { width: w, height: h, depth: d } = g.parameters
        if (Math.min(w, h, d) < 0.15) {
          g.dispose()
          g = new T.BoxGeometry(w, h, d)
        }
      }
      panel.add(
        g.applyMatrix4(obj.matrix),
        'metal',
        undefined,
        undefined,
        tint,
        surface,
      )
    }
    const root = panel.finish(source.name)
    root.position.copy(source.position)
    root.quaternion.copy(source.quaternion)
    for (const part of parts) root.add(part)
    return root
  }
  block(c: Paint, p: Point, s: Point, tilt = 0, roundness?: number) {
    const small = Math.min(...s),
      big = Math.max(...s)
    const radius = roundness ?? Math.min(small * 0.16, big * 0.028)
    // Keep tiny stripes and highly flattened graphic panels as cheap boxes.
    const round =
      roundness !== undefined
        ? roundness > 0
        : small / big > 0.075 && small > (big < 0.9 ? 0.012 : 0.65)
    const g = round
      ? new RoundedBoxGeometry(...s, small > 1.15 && big > 2.4 ? 2 : 1, radius)
      : new T.BoxGeometry(...s)
    this.add(g, c, p, [tilt, 0, 0])
  }
  // A soft chamfered visual shell. Twenty contour samples preserve large
  // planar faces while rounded normals highlight narrower painted corners.
  form(c: Paint, sections: Section[], bevelRatio = 0.18) {
    const sorted = sections
      .slice()
      .sort((a, b) => a[0] - b[0])
      .filter((a, i, r) => i === 0 || Math.abs(a[0] - r[i - 1][0]) > 1e-5)
    if (sorted.length < 2) return
    const rings: Section[] = []
    for (const [i, s] of sorted.entries()) {
      const [z, w, h, y] = s
      if (i === 0 || i === sorted.length - 1) {
        const dz = Math.min(
          Math.abs(sorted[i ? i - 1 : 1][0] - z) * 0.35,
          Math.min(w, h) * bevelRatio,
        )
        const end: [number, number, number, number] = [
          z,
          w * (1 - bevelRatio * 0.44),
          h * (1 - bevelRatio * 0.44),
          y,
        ]
        const shoulder: Section = [z + (i ? -dz : dz), w, h, y]
        if (i) rings.push(shoulder, end)
        else rings.push(end, shoulder)
      } else rings.push(s)
    }
    const pts: number[] = [],
      normals: number[] = [],
      inds: number[] = [],
      stride = 20
    for (const [i, [z, w, h, y]] of rings.entries()) {
      const r = Math.min(w, h) * bevelRatio
      const before = rings[Math.max(i - 1, 0)],
        after = rings[Math.min(i + 1, rings.length - 1)]
      const distance = Math.max(1e-6, after[0] - before[0])
      for (const [cx, cy, a] of [
        [w - r, h - r, Math.PI / 2],
        [w - r, -h + r, 0],
        [-w + r, -h + r, -Math.PI / 2],
        [-w + r, h - r, -Math.PI],
      ]) {
        for (let k = 0; k < 5; k++) {
          const theta = a - (k * Math.PI) / 8,
            px = Math.cos(theta),
            py = Math.sin(theta)
          const bx = cx + r * px,
            by = cy + r * py
          pts.push(bx, y + by, z)
          const dz =
            -(
              Math.abs(px) * (after[1] - before[1]) +
              Math.abs(py) * (after[2] - before[2]) +
              py * (after[3] - before[3])
            ) / distance
          const len = Math.hypot(px, py, dz)
          normals.push(px / len, py / len, dz / len)
        }
      }
    }
    for (let i = 1; i < rings.length; i++)
      for (let j = 0; j < stride; j++) {
        const a = stride * (i - 1) + j,
          b = stride * (i - 1) + ((j + 1) % stride)
        inds.push(a, a + stride, b, b, a + stride, b + stride)
      }
    for (const end of [0, rings.length - 1]) {
      const start = pts.length / 3,
        offset = end * stride * 3,
        sign = end ? 1 : -1
      for (let j = 0; j < stride; j++) {
        pts.push(...pts.slice(offset + j * 3, offset + j * 3 + 3))
        normals.push(0, 0, sign)
      }
      for (let j = 1; j < stride - 1; j++) {
        if (end) inds.push(start, start + j + 1, start + j)
        else inds.push(start, start + j, start + j + 1)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    g.setIndex(inds)
    this.add(g, c)
  }
  tube(
    c: Paint,
    p: Point,
    radius: number,
    length: number,
    axis: 'z' | 'x' | 'y' = 'z',
    sides = 12,
  ) {
    const g = new T.CylinderGeometry(
      radius,
      radius,
      length,
      Math.max(12, sides),
    )
    this.add(
      g,
      c,
      p,
      axis === 'z'
        ? [Math.PI / 2, 0, 0]
        : axis === 'x'
          ? [0, 0, Math.PI / 2]
          : [0, 0, 0],
    )
  }
  // Longitudinal prism. Trace one half of the transverse silhouette from
  // top to bottom and mirror it. Each facet retains its own flat normal.
  ridge(
    c: Paint,
    from: number,
    to: number,
    half: [number, number][],
    bevel = 0.045,
  ) {
    const side = half.map(([x, y]) => new T.Vector2(x, y))
    const opposite = side.map(({ x, y }) => new T.Vector2(-x, y)).reverse()
    const g = new T.ExtrudeGeometry(new T.Shape([...side, ...opposite]), {
      depth: to - from - 2 * bevel,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
    })
    this.add(g, c, [0, 0, from + bevel])
  }
  // Shallow relief on both sides of a flat grip. Join the four faces at
  // a raised tip, leaving the hidden base open against the panel.
  checkering(c: Paint, x: number, marks: [number, number][], radius: number) {
    const xyz: number[] = []
    for (const [z, y] of marks) {
      for (const s of [-1, 1]) {
        const a = x * s
        const rise = radius * s
        const rim = [
          [y + rise, z],
          [y, z + radius],
          [y - rise, z],
          [y, z - radius],
        ]
        for (let i = 0; i < 4; i++) {
          xyz.push(a, ...rim[i], a, ...rim[(i + 1) % 4], a + s * 0.033, y, z)
        }
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    this.add(g, c)
  }
  // Hard-surface side silhouettes. Points are (z, y) in the shared wrist rig.
  profile(
    c: Paint,
    path: [number, number][],
    width: number,
    x = 0,
    edge = 0.08,
  ) {
    const shape = new T.Shape(path.map(([z, y]) => new T.Vector2(-z, y)))
    const g = new T.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: edge > 0,
      bevelSize: edge,
      bevelThickness: edge,
      bevelSegments: 1,
      steps: 1,
    })
    this.add(g, c, [x - width / 2, 0, 0], [0, Math.PI / 2, 0])
  }
  ring(c: Paint, p: Point, r: number, t: number) {
    this.add(new T.TorusGeometry(r, t, 6, 20), c, p)
  }
  // Turned contours for scopes, collars and the two suppressor variants.
  turned(c: Paint, y: number, rings: [number, number][]) {
    const path = rings.map(([z, r]) => new T.Vector2(r, z))
    path.unshift(new T.Vector2(0, path[0].y))
    path.push(new T.Vector2(0, path[path.length - 1].y))
    this.add(new T.LatheGeometry(path, 20), c, [0, y, 0], [Math.PI / 2, 0, 0])
  }
  blade(stations: [number, number, number][]) {
    const pts: number[] = []
    for (const s of [-1, 1]) {
      let last: Point[] = []
      for (const [z, top, bottom] of stations) {
        const w = s * Math.min(0.39, (top - bottom) * 0.27)
        const edge: Point[] = [
          [0, top, z],
          [w * 0.73, top, z],
          [w, top - (top - bottom) * 0.17, z],
          [w, top - (top - bottom) * 0.53, z],
          [w * 0.21, bottom + 0.16 * Math.abs(w), z],
          [0, bottom, z],
        ]
        if (last.length)
          for (let i = 0; i < edge.length - 1; i++) {
            const a = last[i],
              b = last[i + 1],
              d = edge[i],
              e = edge[i + 1]
            if (s > 0) pts.push(...a, ...b, ...d, ...d, ...b, ...e)
            else pts.push(...a, ...d, ...b, ...d, ...e, ...b)
          }
        last = edge
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    this.add(g, 'metal')
  }
  // Continuous oval / rounded polygon sections. Unlike a panel bevel the
  // cross-section can swell, flatten and sweep through a curved centreline.
  swell(c: Paint, sections: Section[], power = 0.84, sides = 18) {
    const xyz: number[] = [],
      indices: number[] = []
    const shape = (v: number) => Math.sign(v) * Math.abs(v) ** power
    const cap = ([z, w, h, y]: Section): Section => [
      z,
      w * 0.0001,
      h * 0.0001,
      y,
    ]
    const path = [
      cap(sections[0]),
      ...sections,
      cap(sections[sections.length - 1]),
    ]
    for (const [j, [z, w, h, y]] of path.entries()) {
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides
        xyz.push(w * shape(Math.cos(a)), y + h * shape(Math.sin(a)), z)
        const k = j * sides + i,
          b = j * sides + ((i + 1) % sides)
        if (j) indices.push(k - sides, b - sides, k, b - sides, b, k)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setIndex(indices)
    this.add(g, c)
  }
  wire(c: Paint, r: number, points: Point[], sides = 7) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    this.add(
      new T.TubeGeometry(curve, Math.max(3, points.length * 2), r, sides),
      c,
    )
  }
  // Narrow pierced sidewalls, with true negative space for light to pass.
  pierced(
    c: Paint,
    outline: [number, number][],
    holes: [number, number][][],
    thickness: number,
    x = 0,
    bevel = 0.065,
  ) {
    const rounded = bevel >= 0.25
    const path = (p: [number, number][]) => {
      const polygon = p.map(([z, y]) => new T.Vector2(-z, y))
      if (!rounded) return polygon
      const samples: T.Vector2[] = []
      for (let i = 0; i < polygon.length; i++) {
        const point = polygon[i]
        const towards = (delta: number) => {
          const neighbour =
            polygon[(i + delta + polygon.length) % polygon.length]
          return point
            .clone()
            .lerp(neighbour, Math.min(0.46, 2 / point.distanceTo(neighbour)))
        }
        const arc = new T.QuadraticBezierCurve(towards(-1), point, towards(1))
        samples.push(...arc.getPoints(3))
      }
      return samples
    }
    const shape = new T.Shape(path(outline))
    for (const h of holes) shape.holes.push(new T.Path(path(h)))
    this.add(
      new T.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: rounded ? 2 : 1,
      }),
      c,
      [x - thickness / 2, 0, 0],
      [0, Math.PI / 2, 0],
    )
  }
  globe(c: Paint, p: Point, r: number) {
    this.add(new T.IcosahedronGeometry(r, 2), c, p)
  }
  append(other: Sculpt, angle: number) {
    for (const [index, list] of other.bins.entries())
      for (const g of list) this.bins[index].push(g.rotateX(angle))
    other.bins = materials.map(() => [])
  }
  finish(name: string) {
    const root = new T.Group()
    root.name = name
    for (const [i, geometries] of this.bins.entries())
      if (geometries.length) {
        const combined = mergeGeometries(geometries)!
        geometries.forEach((g) => g.dispose())
        combined.computeBoundingSphere()
        const m = new T.Mesh(combined, materials[i])
        m.name = name + '-surface-' + i
        root.add(m)
      }
    return root
  }
}
