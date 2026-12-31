import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { texture, grain, weather, V } from './models'
import { environmentMaps } from './environment-materials'
export type Surface = 'wood' | 'steel' | 'stone' | 'target'
export class Range {
  surfaces = new Map<number, Surface>()
  targets: { mesh: T.Mesh; collider: R.Collider }[] = []
  sun = new T.DirectionalLight(0xffedda, 2.75)
  constructor(scene: T.Scene, world: R.World) {
    scene.fog = new T.FogExp2(0xaeb8be, 0.019)
    const clouds = texture((c) => {
      c.fillStyle = '#808080'
      c.fillRect(0, 0, 512, 512)
      weather(c, 0.81)
    })
    clouds.colorSpace = T.NoColorSpace
    const sky = new T.Mesh(
      new T.SphereGeometry(110, 40, 40),
      new T.ShaderMaterial({
        side: T.BackSide,
        uniforms: { clouds: { value: clouds } },
        vertexShader:
          'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `
          varying vec3 v;
          uniform sampler2D clouds;
          void main(){
            vec3 dir=normalize(v);
            float h=max(dir.y,0.);
            vec2 uv=dir.xz/(h+.16);
            float cloud=texture2D(clouds,.129*uv+.46).r*.74+texture2D(clouds,.51*uv).r*.26;
            vec3 sky=mix(vec3(.79,.81,.81),vec3(.21,.32,.41),pow(h,.45));
            sky=mix(sky,vec3(.74,.76,.76),smoothstep(.26,.86,cloud)*.76);
            sky+=vec3(.31,.22,.11)*pow(max(dot(dir,normalize(vec3(-15.,16.,-10.))),0.),6.);
            gl_FragColor=vec4(sky,1.);
          }`,
      }),
    )
    scene.add(sky, new T.HemisphereLight(0xc9d9e8, 0xa39c89, 0.84), this.sun)
    scene.environmentIntensity = 0.27
    this.sun.position.set(-15, 16, -10)
    this.sun.castShadow = true
    Object.assign(this.sun.shadow.camera, {
      left: -19,
      right: 19,
      bottom: -19,
      top: 19,
      near: 0.2,
      far: 65,
    })
    this.sun.shadow.camera.updateProjectionMatrix()
    this.sun.shadow.normalBias = 0.021
    this.sun.shadow.bias = -0.00015
    const rough = grain('metal')
    const plaster = environmentMaps('plaster'),
      wood = environmentMaps('wood')
    const concrete = plaster.map,
      timber = wood.map
    const surfaceMaps = new Map<T.Texture, ReturnType<typeof environmentMaps>>([
      [concrete, plaster],
      [timber, wood],
    ])
    const batches = new Map<T.Texture, T.BufferGeometry[]>()
    function block(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      l: number,
      color: number,
      map: T.Texture = rough,
      angle = 0,
    ) {
      const g = new T.BoxGeometry(w, h, l)
      const uv = g.attributes.uv
      g.rotateZ(angle)
      g.translate(x, y, z)
      // World-scale UVs keep surface grain on neighbouring geometry continuous,
      // even across stacked barriers. Major surfaces retain real-world scale.
      if (map === concrete || map === timber) {
        const pp = g.attributes.position,
          nn = g.attributes.normal
        const repeat = map === concrete ? 2.1 : 1.55
        for (let i = 0; i < uv.count; i++) {
          const px = pp.getX(i),
            py = pp.getY(i),
            pz = pp.getZ(i)
          const nx = Math.abs(nn.getX(i)),
            ny = Math.abs(nn.getY(i)),
            nz = Math.abs(nn.getZ(i))
          if (ny > Math.max(nx, nz)) uv.setXY(i, px / repeat, pz / repeat)
          else if (nx > nz) uv.setXY(i, pz / repeat, py / repeat)
          else uv.setXY(i, px / repeat, py / repeat)
        }
      }
      const rgb = new T.Color(color)
      g.setAttribute(
        'color',
        new T.Float32BufferAttribute(
          Array.from({ length: 24 }, (_, i) => {
            // Dirt darkens the lower edges of exposed vertical panels.
            const base = map === timber ? 0.59 : map === concrete ? 0.69 : 0.79
            return rgb
              .clone()
              .multiplyScalar(
                h > 0.65 && g.attributes.position.getY(i) < y ? base : 1,
              )
              .toArray()
          }).flat(),
          3,
        ),
      )
      if (!batches.has(map)) batches.set(map, [])
      batches.get(map)!.push(g)
    }
    const solid = (
      type: Surface,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      l: number,
    ) => {
      const c = world.createCollider(
        R.ColliderDesc.cuboid(w / 2, h / 2, l / 2).setTranslation(x, y, z),
      )
      this.surfaces.set(c.handle, type)
      return c
    }
    const stone = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      l: number,
    ) => {
      solid('stone', x, y, z, w, h, l)
      block(x, y, z, w, h, l, h < 1 ? 0xaaa8a1 : 0xc3c2b9, concrete)
    }
    stone(0, -0.25, 0, 28, 0.5, 34)
    // Slightly dark slab joints; batched geometry with no additional physics.
    for (let x = -12; x <= 12; x += 3)
      block(x, 0.0014, 0, 0.016, 0.002, 33, 0x777670)
    for (let z = -15; z <= 15; z += 3)
      block(0, 0.0015, z, 27.5, 0.002, 0.016, 0x777670)
    const iron = 0x304355,
      yellow = 0xb49b58
    for (let s of [-1, 1]) {
      stone(0, 2, s * 16, 28, 4, 0.6)
      stone(s * 13.4, 2, 0, 0.7, 4, 32)
      for (let n = 0; n < 2; n++) {
        const wall = (
          pos: number,
          y: number,
          w: number,
          h: number,
          depth: number,
          color: number,
        ) => {
          if (n) block(s * 12.98, y, pos, depth, h, w, color)
          else block(pos, y, s * 15.65, w, h, depth, color)
        }
        wall(0, 0.66, 32, 1.32, 0.2, 0x314955)
        wall(0, 1.42, 32, 0.13, 0.2, yellow)
        wall(0, 4, 32, 0.22, 0.52, iron)
        for (let j = -15; j <= 15; j += 5)
          if (j !== 0) wall(j, 3.02, 0.22, 6, 0.45, iron)
        for (let j = 0; j < 5; j++)
          wall(0, 4.35 + j * 0.36, 32, 0.029, 0.035, iron)
      }
      for (let i = 0; i < 16; i++) {
        const a = i * 0.4,
          r = 34 + Math.random() * 15
        const ridge = new T.SphereGeometry(16, 12, 8)
        const v = ridge.attributes.position
        for (let k = 0; k < v.count; k++)
          v.setY(
            k,
            v.getY(k) * 0.61 +
              Math.sin(v.getX(k) * 0.47) * 2 +
              Math.cos(v.getZ(k) * 0.55) * 1.6,
          )
        const mountain = new T.Mesh(
          ridge,
          new T.MeshStandardMaterial({ color: 0x788b91, flatShading: true }),
        )
        mountain.position.set(r * Math.cos(a), 0, r * Math.sin(a))
        scene.add(mountain)
      }
      for (let j = -12; j <= 11; j += 2)
        block(s * 2.35, 0.007, j, 0.08, 0.008, 1.12, yellow)
    }
    for (let i = -1; i <= 1; i++)
      block(0, 0.008, 4 + i * 0.19, 4.8, 0.008, 0.085, 0xd59732)
    function crate(x: number, z: number, y = 0, d = 1.42) {
      solid('wood', x, y + d / 2, z, d, d, d)
      block(x, y + d / 2, z, d - 0.08, d - 0.08, d - 0.08, 0x876b4c, timber)
      for (const s of [-1, 1]) {
        for (const u of [-1, 1]) {
          block(
            x + (s * (d - 0.14)) / 2,
            y + d / 2,
            z + (u * (d - 0.14)) / 2,
            0.14,
            d,
            0.14,
            0x987c5c,
            timber,
          )
          block(
            x,
            y + d / 2 + (s * (d - 0.14)) / 2,
            z + (u * (d - 0.14)) / 2,
            d,
            0.14,
            0.15,
            0x8e7358,
            timber,
          )
          block(
            x + (u * (d - 0.14)) / 2,
            y + d / 2 + (s * (d - 0.14)) / 2,
            z,
            0.15,
            0.14,
            d,
            0x8e7358,
            timber,
          )
        }
        block(
          x,
          y + d / 2,
          z + (s * (d - 0.08)) / 2,
          (d - 0.28) * 1.32,
          0.13,
          0.062,
          0xa38663,
          timber,
          0.785,
        )
        for (let i = -2; i <= 2; i++)
          block(
            x + (i * d) / 6,
            y + d / 2,
            z + (s * (d - 0.08)) / 2,
            0.011,
            d - 0.25,
            0.01,
            0x694425,
          )
      }
    }
    crate(-4, 0)
    crate(-5.46, 0)
    crate(-5.46, 0, 1.42)
    crate(3, 1, 0, 0.86)
    crate(4, -1)
    crate(7, -7)
    crate(-9, 6)
    crate(-8, 7.3, 0, 0.72)
    function container(x: number, z: number, color: number) {
      solid('steel', x, 1.35, z, 6, 2.7, 2.6)
      block(x, 1.35, z, 6, 2.68, 2.48, color)
      for (let s of [-1, 1]) {
        for (let i = -13; i <= 13; i++)
          block(x + i * 0.21, 1.35, z + s * 1.25, 0.1, 2.51, 0.1, color)
        for (let y of [0.09, 2.61])
          block(x, y, z + s * 1.29, 6, 0.18, 0.12, iron)
        for (let j = -1; j <= 1; j += 2)
          block(x + s * 3, 1.35, z + j * 0.68, 0.09, 2.7, 0.06, 0x899190)
      }
    }
    container(-7, -8, 0x3e5557)
    container(7.5, -4, 0x75483a)
    container(6, 10, 0x3b5961)
    stone(-10.6, 1.35, -8, 3, 2.7, 6)
    for (let i = 0; i < 14; i++) {
      const h = (2.7 * (i + 1)) / 14
      stone(-10.6, h / 2, -0.95 - i * 0.3, 3, h, 0.3)
      block(-10.6, h + 0.004, -0.82 - i * 0.3, 3, 0.016, 0.045, yellow)
    }
    // Range control room, observation windows and lane markings
    block(3, 4, -18, 14, 8, 4, 0xa9a59a, concrete)
    for (let i = 0; i < 8; i++)
      block(-2.6 + i * 1.58, 6, -15.99, 1.51, 1.69, 0.2, 0x223e4d)
    block(3, 7.98, -18, 14.7, 0.28, 5.3, iron)
    block(3, 4.75, -16, 14, 0.32, 0.6, yellow)
    for (const x of [-10, 10]) {
      block(x, 5, -12, 0.14, 10, 0.14, iron)
      block(x, 10, -12, 2, 1.1, 0.24, iron)
      for (let j = -2; j <= 2; j++)
        for (let y of [9.78, 10.22])
          block(x + j * 0.36, y, -11.86, 0.28, 0.31, 0.06, 0xffffff)
    }
    const cable = new T.CatmullRomCurve3([
      new V(-10, 9, -12),
      new V(-1, 7.85, -12),
      new V(10, 9, -12),
    ])
    scene.add(
      new T.Mesh(
        new T.TubeGeometry(cable, 30, 0.027, 5),
        new T.MeshStandardMaterial({ color: iron }),
      ),
    )
    function sign(x: number, y: number, z: number, label: string, w: number) {
      const map = texture((c) => {
        c.fillStyle = '#192e35'
        c.fillRect(0, 0, 512, 512)
        c.fillStyle = '#ffae28'
        c.fillRect(0, 0, 20, 512)
        c.fillStyle = '#ddd9c6'
        c.font = '900 260px Arial'
        c.textAlign = 'center'
        c.fillText(label, 256, 345, 430)
        weather(c, 0.18)
      })
      const o = new T.Mesh(
        new T.PlaneGeometry(w, w * 0.54),
        new T.MeshBasicMaterial({ map }),
      )
      scene.add(o)
      o.position.set(x, y, z)
    }
    sign(0, 3, -15.47, '01', 3.3)
    sign(-6.07, 1.84, -6.68, 'A', 1.45)
    sign(7, 1.88, -2.67, 'B', 1.45)
    const map = texture((c) => {
      for (let j = 5; j >= 1; j--) {
        c.fillStyle = j <= 2 ? '#ff6435' : '#202829'
        c.strokeStyle = '#ffeacb'
        c.lineWidth = 6
        c.beginPath()
        c.arc(256, 256, j * 48, 0, 7)
        c.fill()
        c.stroke()
      }
    })
    for (const [x, z, y] of [
      [0, -6, 1.62],
      [-5, -4, 1.6],
      [4, -12, 1.6],
      [8, -4, 3.6],
      [-7, -8, 3.64],
      [1, 12, 1.62],
    ]) {
      block(x, y / 2, z, 0.092, y, 0.09, iron)
      block(x, 0.042, z, 0.78, 0.08, 0.56, iron)
      const mesh = new T.Mesh(
        new T.CylinderGeometry(0.49, 0.49, 0.09, 32),
        new T.MeshStandardMaterial({ map }),
      )
      mesh.rotation.x = Math.PI / 2
      mesh.position.set(x, y, z)
      scene.add(mesh)
      const collider = world.createCollider(
        R.ColliderDesc.cylinder(0.045, 0.49)
          .setTranslation(x, y, z)
          .setRotation(mesh.quaternion),
      )
      this.surfaces.set(collider.handle, 'target')
      this.targets.push({ mesh, collider })
    }
    for (const [map, gs] of batches) {
      const detail = surfaceMaps.get(map)
      const m = new T.MeshStandardMaterial({
        map,
        ...detail,
        vertexColors: true,
        roughness: map === rough ? 0.78 : 0.93,
        metalness: map === rough ? 0.14 : 0,
      })
      const o = new T.Mesh(mergeGeometries(gs), m)
      o.castShadow = o.receiveShadow = true
      scene.add(o)
    }
  }
  reset() {
    for (const t of this.targets) {
      t.mesh.visible = true
      t.collider.setEnabled(true)
    }
  }
}
