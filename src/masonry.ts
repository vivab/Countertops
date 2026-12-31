import * as T from 'three'

// One shared, periodic field at three scales. The channels describe eroded
// limewash, narrow rain tracks and grain. The city has already been batched
// in world coordinates, so a streak continues across joins in the masonry.
export function patinaMap() {
  let seed = 7243421
  const side = 512
  const pixels = new Uint8Array(side * side * 4)
  const field = (w: number, h: number) => {
    const table = new Float32Array(w * h)
    for (let i = 0; i < table.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      table[i] = seed / 4294967296
    }
    const ease = (x: number) => x * x * (3 - 2 * x)
    return (u: number, v: number) => {
      const col = Math.floor(u * w),
        row = Math.floor(v * h)
      const right = (col + 1) % w,
        next = (row + 1) % h
      const x = ease(u * w - col),
        y = ease(v * h - row)
      return (
        (1 - y) *
          ((1 - x) * table[row * w + col] + x * table[row * w + right]) +
        y * ((1 - x) * table[next * w + col] + x * table[next * w + right])
      )
    }
  }
  const broad = field(8, 9),
    medium = field(36, 41),
    fine = field(154, 173),
    rain = field(144, 5),
    rills = field(68, 4),
    flecks = field(511, 511)
  for (let i = 0; i < side * side; i++) {
    const u = (i % side) / side,
      v = Math.floor(i / side) / side
    const grain = flecks(u, v)
    pixels[4 * i] =
      255 *
      (0.45 * broad(u, v) +
        0.29 * medium(u, v) +
        0.18 * fine(u, v) +
        0.08 * grain)
    pixels[4 * i + 1] = 255 * (0.58 * rain(u, v) + 0.42 * rills(u, v))
    pixels[4 * i + 2] = 255 * grain
    pixels[4 * i + 3] = 255
  }
  const map = new T.DataTexture(pixels, side, side)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

export function weatherMasonry(
  material: T.MeshStandardMaterial,
  map: T.Texture,
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPatina = { value: map }
    const varying = 'varying vec3 vMasonry;\n'
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vMasonry=vec3(position.x+position.z,position.y,1.-abs(normal.y));',
      )
    shader.fragmentShader =
      varying +
      'uniform sampler2D uPatina;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec3 patina=texture2D(uPatina,vMasonry.xy*vec2(.172,.201)).rgb;
        float dust=1.-smoothstep(.08,1.64,vMasonry.y+(patina.r-.5)*1.46);
        float crumbled=1.-smoothstep(.255,.307,patina.r-.13*dust);
        float streaks=smoothstep(.57,.98,patina.g-.18*patina.r);
        vec3 wash=mix(vec3(.79,.76,.71),vec3(1.15),patina.r);
        wash*=1.0-.33*streaks+.12*(patina.b-.5);
        wash*=mix(vec3(1.),vec3(.55,.48,.41),crumbled);
        wash*=mix(vec3(1.),vec3(.73,.67,.61),dust);
        diffuseColor.rgb*=mix(vec3(1.),wash,vMasonry.z);
      `,
      )
  }
}
