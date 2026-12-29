import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { texture } from "./models";
import type { Surface } from "./range";
import {
  QASR_BOUNDS,
  QASR_BOOSTS,
  QASR_SOLIDS,
  QASR_WALKWAYS,
  QASR_ZONES,
  type QasrSolid,
} from "./qasr-layout";

type Finish =
  "sand" | "stone" | "paving" | "wood" | "cloth" | "trim" | "dark" | "leaf";
const V = T.Vector3;
const tau = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const tint = {
  sandstone: 0xf0cd9d,
  pale: 0xf5dfb9,
  ochre: 0xd9aa76,
  dust: 0xdfbb8b,
  shadow: 0x9a7957,
  oak: 0x9a6f42,
  darkWood: 0x69543d,
  teal: 0x376b70,
  terra: 0xa1513c,
};
function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Original procedural tiling, not a texture copied from another game. The
// color and shading are already present in the tiles and static vertices;
// only a modest dynamic sun shadow pass is needed.
function tile(kind: "sand" | "stone" | "paving" | "wood" | "cloth") {
  const rng = random(
    { sand: 81, stone: 57, paving: 39, wood: 24, cloth: 13 }[kind],
  );
  return texture((c) => {
    const size = c.canvas.width;
    const gray = (l: number) => `rgb(${l | 0},${l | 0},${l | 0})`;
    c.fillStyle = gray(kind === "sand" ? 223 : 181);
    c.fillRect(0, 0, size, size);
    if (kind === "stone" || kind === "paving") {
      const nx = kind === "stone" ? 2 : 5;
      const ny = kind === "stone" ? 4 : 5;
      const w = size / nx,
        h = size / ny;
      const mortar = kind === "stone" ? 2.7 : 3.8;
      for (let j = 0; j < ny; j++)
        for (let i = -1; i <= nx; i++) {
          const x = (i + (j % 2 ? 0.5 : 0)) * w,
            y = j * h;
          const l = 206 + rng() * 37;
          c.fillStyle = gray(l);
          c.fillRect(x + mortar, y + mortar, w - mortar * 2, h - mortar * 2);
          c.fillStyle = "#ffffff27";
          c.fillRect(x + mortar, y + mortar, w - mortar * 2, 1.9);
          c.fillStyle = "#2c1e111e";
          c.fillRect(x + mortar, y + h - mortar - 2, w - mortar * 2, 2);
          for (let k = 0; k < 15; k++) {
            c.fillStyle = k % 2 ? "#ffffff09" : "#3528180d";
            c.fillRect(
              x + mortar + rng() * (w - mortar * 2),
              y + mortar + rng() * (h - mortar * 2),
              rng() * 13 + 1,
              rng() * 3 + 1,
            );
          }
        }
    } else if (kind === "wood") {
      for (let i = 0; i < 5; i++) {
        c.fillStyle = gray(203 + rng() * 30);
        c.fillRect((i * size) / 5 + 2, 1, size / 5 - 4, size - 2);
      }
      for (let i = 0; i < 200; i++) {
        const x = rng() * size;
        c.strokeStyle = i % 4 === 0 ? "#3d30203e" : "#ffffff1a";
        c.lineWidth = rng() * 1.1 + 0.5;
        c.beginPath();
        c.moveTo(x, 0);
        c.bezierCurveTo(x + 5, size * 0.35, x - 5, size * 0.67, x, size);
        c.stroke();
      }
    } else if (kind === "cloth") {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = gray(i % 2 ? 230 : 190);
        c.fillRect((i * size) / 8, 0, size / 8, size);
      }
    }
    const marks = kind === "sand" ? 8000 : 4200;
    for (let i = 0; i < marks; i++) {
      c.fillStyle = i % 3 === 0 ? "#39261918" : "#ffffff20";
      c.fillRect(
        rng() * size,
        rng() * size,
        1 + rng() * 2.2,
        0.6 + rng() * 1.5,
      );
    }
    for (let i = 0; i < 30; i++) {
      const x = rng() * size,
        y = rng() * size,
        r = 9 + rng() * 23;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i % 2 ? "#ffffff12" : "#34240f13");
      g.addColorStop(1, "#ffffff00");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, 256);
}

class CityArt {
  private batches = new Map<Finish, T.BufferGeometry[]>();
  private materials = new Map<Finish, T.MeshStandardMaterial>();
  constructor(private scene: T.Scene) {
    for (const kind of [
      "sand",
      "stone",
      "paving",
      "wood",
      "cloth",
      "trim",
      "dark",
      "leaf",
    ] as Finish[]) {
      const map =
        kind === "trim" || kind === "dark" || kind === "leaf"
          ? null
          : tile(kind);
      const m = new T.MeshStandardMaterial({
        map,
        vertexColors: true,
        roughness: kind === "cloth" || kind === "sand" ? 0.95 : 0.83,
        metalness: 0,
        side: kind === "cloth" || kind === "leaf" ? T.DoubleSide : T.FrontSide,
      });
      this.materials.set(kind, m);
    }
  }
  add(
    g: T.BufferGeometry,
    finish: Finish,
    color: number,
    localUV = false,
    bottomShade = 0,
  ) {
    let gg = g.index ? g.toNonIndexed() : g;
    if (!gg.getAttribute("normal")) gg.computeVertexNormals();
    gg.computeBoundingBox();
    const b = gg.boundingBox!;
    const p = gg.getAttribute("position"),
      n = gg.getAttribute("normal");
    const uv =
      gg.getAttribute("uv") ||
      new T.Float32BufferAttribute(new Float32Array(p.count * 2), 2);
    if (!localUV) {
      const size =
        finish === "stone"
          ? 2.4
          : finish === "paving"
            ? 2.8
            : finish === "wood"
              ? 1.4
              : 5.2;
      for (let i = 0; i < p.count; i++) {
        const nx = Math.abs(n.getX(i)),
          ny = Math.abs(n.getY(i)),
          nz = Math.abs(n.getZ(i));
        if (ny > Math.max(nx, nz))
          uv.setXY(i, p.getX(i) / size, p.getZ(i) / size);
        else if (nx > nz) uv.setXY(i, p.getZ(i) / size, p.getY(i) / size);
        else uv.setXY(i, p.getX(i) / size, p.getY(i) / size);
      }
    }
    gg.setAttribute("uv", uv);
    const colors = new Float32Array(p.count * 3);
    const c = new T.Color(color);
    for (let i = 0; i < p.count; i++) {
      const t = clamp(
        (p.getY(i) - b.min.y) / Math.max(0.01, b.max.y - b.min.y),
        0,
        1,
      );
      const side = n.getY(i) > 0.6 ? 1.03 : n.getY(i) < -0.5 ? 0.82 : 1;
      const light = side * (1 - bottomShade * (1 - t));
      colors[i * 3] = c.r * light;
      colors[i * 3 + 1] = c.g * light;
      colors[i * 3 + 2] = c.b * light;
    }
    gg.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    for (const attr of Object.keys(gg.attributes))
      if (!["position", "normal", "uv", "color"].includes(attr))
        gg.deleteAttribute(attr);
    if (!this.batches.has(finish)) this.batches.set(finish, []);
    this.batches.get(finish)!.push(gg);
    if (gg !== g) g.dispose();
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    finish: Finish,
    color: number,
    ry = 0,
    rz = 0,
  ) {
    const g = new T.BoxGeometry(w, h, d);
    g.rotateZ(rz);
    g.rotateY(ry);
    g.translate(x, y, z);
    this.add(g, finish, color, false, finish === "stone" && h > 1 ? 0.2 : 0);
  }
  cylinder(
    x: number,
    y: number,
    z: number,
    radiusTop: number,
    radiusBottom: number,
    h: number,
    sides: number,
    finish: Finish,
    color: number,
  ) {
    const g = new T.CylinderGeometry(radiusTop, radiusBottom, h, sides);
    g.translate(x, y, z);
    this.add(g, finish, color, false, 0.12);
  }
  finish() {
    for (const [kind, gs] of this.batches) {
      if (!gs.length) continue;
      const mesh = new T.Mesh(mergeGeometries(gs), this.materials.get(kind)!);
      mesh.name = "qasr-" + kind;
      // Ground sheets need not take part in the shadow draw pass. Other
      // batches contain only static geometry. No per-block meshes remain.
      mesh.castShadow = kind !== "sand" && kind !== "paving" && kind !== "dark";
      mesh.receiveShadow = kind !== "leaf";
      this.scene.add(mesh);
      for (const g of gs) g.dispose();
    }
  }
}

function sky(scene: T.Scene) {
  const dome = new T.Mesh(
    new T.SphereGeometry(130, 24, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        "varying vec3 v;void main(){v=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=vec4(p.xy,p.w*.9999,p.w);}",
      fragmentShader: `varying vec3 v;
      void main(){
        vec3 dir=normalize(v);float h=max(dir.y,0.);
        vec3 c=mix(vec3(.86,.78,.62),vec3(.39,.66,.82),pow(h,.48));
        float mist=sin(dir.x*7.+dir.z*4.)*.5+.5;
        c=mix(c,vec3(.95,.88,.72),pow(1.-h,5.)*(.21+mist*.12));
        c+=vec3(.22,.15,.06)*pow(max(dot(dir,normalize(vec3(-.6,.65,-.4))),0.),14.);
        gl_FragColor=vec4(c,1.);
      }`,
    }),
  );
  dome.name = "qasr-sky";
  dome.renderOrder = -10;
  scene.add(dome);
}

function crate(art: CityArt, s: QasrSolid) {
  const y = s.y ?? 0,
    top = y + s.h,
    x = s.x,
    z = s.z;
  const { w, h, d } = s;
  art.box(x, y + h / 2, z, w, h, d, "wood", tint.oak);
  const rail = Math.min(0.12, w * 0.075, d * 0.075, h * 0.1);
  const accent = 0xb48c59;
  if (rail < 0.02) return;
  for (const sy of [-1, 1]) {
    art.box(
      x,
      y + h / 2,
      z + sy * (d / 2 - rail / 2),
      w,
      h,
      rail * 0.65,
      "wood",
      tint.darkWood,
    );
    for (const side of [-1, 1]) {
      art.box(
        x + side * (w / 2 - rail / 2),
        y + h / 2,
        z + sy * (d / 2 - rail / 4),
        rail,
        h,
        rail / 2,
        "wood",
        accent,
      );
      art.box(
        x,
        sy === 1 ? top - rail / 2 : y + rail / 2,
        z + side * (d / 2 - rail / 4),
        w,
        rail,
        rail / 2,
        "wood",
        accent,
      );
    }
    const span = Math.hypot(w - rail * 2, h - rail * 2);
    art.box(
      x,
      y + h / 2,
      z + sy * (d / 2 - rail * 0.12),
      span,
      rail,
      rail * 0.25,
      "wood",
      accent,
      0,
      Math.atan2(h - rail * 2, w - rail * 2),
    );
  }
  for (const sx of [-1, 1])
    for (const yy of [y + rail / 2, top - rail / 2])
      art.box(
        x + sx * (w / 2 - rail / 4),
        yy,
        z,
        rail / 2,
        rail,
        d,
        "wood",
        accent,
      );
}

// A market stall sits on exactly the authored cover volume. Decorative
// poles are within that footprint and the striped cloth is overhead, so there
// are no unexpected street obstructions.
function marketStall(art: CityArt, s: QasrSolid, color: number) {
  const y = s.y ?? 0,
    top = y + s.h,
    x = s.x,
    z = s.z;
  art.box(x, y + s.h / 2, z, s.w, s.h, s.d, "wood", 0xa58253);
  art.box(x, top - 0.1, z, s.w, 0.2, s.d, "trim", tint.darkWood);
  const roofY = Math.max(y + 2.94, top + 1.3);
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      art.box(
        x + a * (s.w * 0.5 - 0.09),
        top + (roofY - top) * 0.5,
        z + b * (s.d * 0.5 - 0.09),
        0.13,
        roofY - top,
        0.13,
        "wood",
        tint.darkWood,
      );
  const w = s.w + 0.62,
    d = s.d + 0.58,
    bands = 8;
  for (let i = 0; i < bands; i++) {
    const p: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    for (let j = 0; j <= 8; j++) {
      const v = j / 8,
        zz = (v - 0.5) * d;
      const yy = roofY + 0.27 * Math.sin(v * Math.PI) - 0.17 * v;
      for (let k = 0; k < 2; k++) {
        const u = (i + k) / bands;
        p.push(
          x + (u - 0.5) * w,
          yy + 0.045 * Math.cos(u * bands * tau),
          z + zz,
        );
        uv.push(u, v);
      }
      if (j) {
        const k = j * 2;
        idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    art.add(g, "cloth", i % 2 ? tint.pale : color, true);
    art.box(
      x + ((i + 0.5) / bands - 0.5) * w,
      roofY - 0.16,
      z + d * 0.5,
      (w / bands) * 0.99,
      0.16,
      0.03,
      "cloth",
      i % 2 ? tint.pale : color,
    );
  }
}
// A facade detail is placed against the collider's visible surface. These
// windows are sealed decorative recesses, not fake openings in a route.
function panel(
  art: CityArt,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  ry: number,
  color: number,
) {
  const shape = new T.Shape();
  const r = w * 0.5,
    rise = Math.min(w * 0.5, h * 0.46);
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, h - rise);
  shape.quadraticCurveTo(r, h, 0, h);
  shape.quadraticCurveTo(-r, h, -r, h - rise);
  shape.closePath();
  const geom = new T.ShapeGeometry(shape, 7);
  geom.rotateY(ry);
  geom.translate(x, y, z);
  art.add(geom, "dark", color);
  const scale = 1.13;
  const trimGeom = new T.ShapeGeometry(shape, 7);
  trimGeom.scale(scale, scale, 1);
  trimGeom.translate(0, -h * (scale - 1) * 0.5, -0.011);
  trimGeom.rotateY(ry);
  trimGeom.translate(x, y, z);
  art.add(trimGeom, "trim", tint.pale);
  const frontX = Math.sin(ry),
    frontZ = Math.cos(ry);
  art.box(
    x + frontX * 0.02,
    y + h * 0.38,
    z + frontZ * 0.02,
    w * 0.08,
    h * 0.7,
    0.024,
    "wood",
    tint.darkWood,
    ry,
  );
  art.box(
    x + frontX * 0.021,
    y + h * 0.43,
    z + frontZ * 0.021,
    w * 0.83,
    0.055,
    0.025,
    "wood",
    tint.darkWood,
    ry,
  );
}

function facade(art: CityArt, s: QasrSolid, accent: number) {
  const y = s.y ?? 0,
    top = y + s.h;
  const trimW = Math.min(0.16, s.w * 0.04, s.d * 0.04);
  // Trim is shallow and stays on the building skin. The solid itself is the
  // source of truth for both the walkable graybox and the shaded world.
  art.box(
    s.x,
    y + Math.min(0.24, s.h * 0.22),
    s.z,
    s.w + 0.04,
    0.25,
    s.d + 0.04,
    "stone",
    tint.ochre,
  );
  art.box(
    s.x,
    top - 0.12,
    s.z,
    s.w + 0.05,
    0.21,
    s.d + 0.05,
    "stone",
    tint.pale,
  );
  if (s.h < 2.8) return;
  if (s.h > 4.5) {
    art.box(
      s.x,
      top - 0.55,
      s.z,
      s.w + 0.035,
      0.11,
      s.d + 0.035,
      "trim",
      accent,
    );
    if (s.w > 5.5 && s.d > 5.5) {
      art.box(
        s.x - s.w * 0.18,
        top + 0.47,
        s.z + s.d * 0.19,
        s.w * 0.32,
        0.94,
        s.d * 0.3,
        "stone",
        tint.pale,
      );
      art.box(
        s.x - s.w * 0.18,
        top + 0.91,
        s.z + s.d * 0.19,
        s.w * 0.33,
        0.13,
        s.d * 0.31,
        "trim",
        tint.ochre,
      );
    }
    // Rooftop battlement silhouettes, entirely above the architectural volume.
    const nx = Math.max(2, Math.floor(s.w / 1.7)),
      nz = Math.max(2, Math.floor(s.d / 1.7));
    for (let i = 0; i < nx; i++)
      for (const k of [-1, 1])
        art.box(
          s.x - s.w * 0.5 + (i + 0.5) * (s.w / nx),
          top + 0.14,
          s.z + k * (s.d * 0.5 - trimW),
          (s.w / nx) * 0.63,
          0.3,
          trimW * 2,
          "stone",
          tint.ochre,
        );
    for (let i = 0; i < nz; i++)
      for (const k of [-1, 1])
        art.box(
          s.x + k * (s.w * 0.5 - trimW),
          top + 0.14,
          s.z - s.d * 0.5 + (i + 0.5) * (s.d / nz),
          trimW * 2,
          0.3,
          (s.d / nz) * 0.63,
          "stone",
          tint.ochre,
        );
  }
  for (const face of [0, 1, 2, 3]) {
    const ry = (face * Math.PI) / 2,
      signX = Math.sin(ry),
      signZ = Math.cos(ry);
    const span = face % 2 ? s.d : s.w,
      thickness = face % 2 ? s.w : s.d;
    const rows = s.h > 5.1 ? 2 : 1,
      count = Math.max(1, Math.floor(span / 2.5));
    for (let row = 0; row < rows; row++)
      for (let i = 0; i < count; i++) {
        const u = ((i + 0.5) * span) / count - span / 2;
        const wx = s.x + signX * (thickness / 2 + 0.028) + Math.cos(ry) * u;
        const wz = s.z + signZ * (thickness / 2 + 0.028) - Math.sin(ry) * u;
        const wy =
          y + (rows === 2 ? 2.45 + row * 2.15 : Math.max(1.95, s.h * 0.48));
        const h = Math.min(1.12, top - wy - 0.26);
        if (h > 0.5)
          panel(
            art,
            wx,
            wy,
            wz,
            Math.min(0.74, (span / count) * 0.44),
            h,
            ry,
            0x514b44,
          );
      }
  }
}

// The arch roof and facade moldings are decorative meshes over the shared
// rectangular collision lintel. Its clear height is never reduced.
function archTrim(art: CityArt, s: QasrSolid, mouthAlongX = s.w >= s.d) {
  const y = s.y ?? 0,
    alongX = mouthAlongX,
    span = alongX ? s.w : s.d,
    depth = alongX ? s.d : s.w;
  const rot = alongX ? 0 : Math.PI / 2;
  const r = span * 0.37,
    rise = Math.max(0.22, s.h * 0.57),
    band = Math.min(0.18, s.h * 0.25);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI,
        b = ((i + 1) / 11) * Math.PI;
      const shape = new T.Shape();
      shape.moveTo(Math.cos(a) * r, Math.sin(a) * rise);
      shape.lineTo(Math.cos(b) * r, Math.sin(b) * rise);
      shape.lineTo(Math.cos(b) * (r + band), Math.sin(b) * (rise + band));
      shape.lineTo(Math.cos(a) * (r + band), Math.sin(a) * (rise + band));
      shape.closePath();
      const g = new T.ShapeGeometry(shape, 3);
      g.translate(0, 0, depth / 2 + 0.045);
      g.rotateY(rot + (side < 0 ? Math.PI : 0));
      g.translate(s.x, y + 0.018, s.z);
      art.add(g, "trim", i === 5 ? tint.ochre : tint.pale);
    }
  }
}

// A recognizable domed pavilion, built as roof sculpture above the existing
// pavilion-cap graybox solid. Its four columns and roof volume stay separate
// so the space underneath remains open to the game controller.
function pavilionDome(art: CityArt, s: QasrSolid) {
  const top = (s.y ?? 0) + s.h,
    r = Math.min(s.w, s.d) * 0.43;
  art.cylinder(s.x, top + 0.13, s.z, r, r * 1.04, 0.26, 24, "stone", tint.pale);
  const g = new T.SphereGeometry(r, 24, 10, 0, tau, 0, Math.PI / 2);
  g.scale(1, 0.73, 1);
  g.translate(s.x, top + 0.24, s.z);
  art.add(g, "trim", 0x67807c, false, 0.14);
  for (const [radius, height] of [
    [r, top + 0.24],
    [r * 0.89, top + 0.24 + r * 0.32],
    [r * 0.64, top + 0.24 + r * 0.56],
  ]) {
    const ring = new T.TorusGeometry(radius, 0.045, 4, 36);
    ring.rotateX(-Math.PI / 2);
    ring.translate(s.x, height, s.z);
    art.add(ring, "trim", tint.pale);
  }
  art.cylinder(
    s.x,
    top + 0.24 + r * 0.73 + 0.12,
    s.z,
    0.07,
    0.17,
    0.24,
    10,
    "trim",
    tint.ochre,
  );
}

// Closed ornamental gate on the visible face of the fortress boundary. This
// is a shallow architectural panel, not a navigable doorway.
function gateFacade(
  art: CityArt,
  x: number,
  z: number,
  ry: number,
  width: number,
  height: number,
  accent: number,
) {
  const r = width * 0.5,
    rise = Math.min(r, height * 0.42);
  const door = new T.Shape();
  door.moveTo(-r, 0);
  door.lineTo(r, 0);
  door.lineTo(r, height - rise);
  door.quadraticCurveTo(r, height, 0, height);
  door.quadraticCurveTo(-r, height, -r, height - rise);
  door.closePath();
  const face = new T.ShapeGeometry(door, 16);
  face.rotateY(ry);
  face.translate(x, 0.03, z);
  art.add(face, "wood", tint.darkWood);
  const mould = new T.ShapeGeometry(door, 16);
  mould.scale(1.13, 1.08, 1);
  mould.translate(0, 0, -0.013);
  mould.rotateY(ry);
  mould.translate(x, 0.03, z);
  art.add(mould, "trim", tint.pale);
  const sx = Math.sin(ry),
    sz = Math.cos(ry),
    ux = Math.cos(ry),
    uz = -Math.sin(ry);
  for (const u of [-0.5, 0.5]) {
    const d = u * (width + width * 0.11);
    art.box(
      x + ux * d + sx * 0.035,
      height * 0.48,
      z + uz * d + sz * 0.035,
      0.18,
      height * 0.98,
      0.045,
      "trim",
      accent,
      ry,
    );
  }
  art.box(
    x + sx * 0.04,
    height * 0.76,
    z + sz * 0.04,
    width * 1.07,
    0.15,
    0.06,
    "trim",
    accent,
    ry,
  );
  art.box(
    x + sx * 0.04,
    height * 0.3,
    z + sz * 0.04,
    width * 0.9,
    0.12,
    0.065,
    "wood",
    tint.oak,
    ry,
  );
}

function awning(art: CityArt, s: QasrSolid, ry: number, color: number) {
  const signX = Math.sin(ry),
    signZ = Math.cos(ry),
    width = ry ? s.d : s.w,
    depth = ry ? s.w : s.d;
  const span = Math.min(width * 0.8, 6.6),
    over = 1.5;
  const y = Math.min((s.y ?? 0) + s.h - 0.35, (s.y ?? 0) + 3.7);
  if (y < 3.12 || span < 1.6) return;
  const p: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const n = 20,
    m = 5;
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        v = j / m;
      const sideways = (u - 0.5) * span;
      p.push(
        s.x + signX * (depth / 2 + over * v + 0.045) + Math.cos(ry) * sideways,
        y -
          v * 0.29 -
          Math.sin(v * Math.PI) * 0.17 +
          0.052 * Math.cos(u * 6 * tau),
        s.z + signZ * (depth / 2 + over * v + 0.045) - Math.sin(ry) * sideways,
      );
      uv.push(u, v);
      if (i && j) {
        const k = j * (n + 1) + i;
        idx.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  art.add(g, "cloth", color, true);
  for (let i = 0; i < 6; i++) {
    const u = (i + 0.5) / 6,
      sideways = (u - 0.5) * span;
    art.box(
      s.x + signX * (depth / 2 + over) + Math.cos(ry) * sideways,
      y - over * 0.194 - 0.1,
      s.z + signZ * (depth / 2 + over) - Math.sin(ry) * sideways,
      (span / 6) * 0.98,
      0.14,
      0.035,
      "cloth",
      i % 2 ? tint.pale : color,
      ry,
    );
  }
}

function palm(
  art: CityArt,
  x: number,
  z: number,
  y: number,
  height: number,
  seed: number,
) {
  const rng = random(seed),
    lean = (rng() - 0.5) * 1.0,
    leanZ = (rng() - 0.5) * 0.8;
  const base = new V(x, y, z),
    tip = new V(x + lean, y + height, z + leanZ);
  const curve = new T.CatmullRomCurve3([
    base,
    base
      .clone()
      .lerp(tip, 0.35)
      .add(new V(-0.15, 0, 0.13)),
    base.clone().lerp(tip, 0.72),
    tip,
  ]);
  art.add(
    new T.TubeGeometry(curve, 10, 0.16, 7, false),
    "wood",
    0x927249,
    true,
  );
  for (let i = 0; i < 8; i++) {
    const theta = (i * tau) / 8 + rng() * 0.3,
      size = 1.4 + rng() * 0.75;
    const dir = new V(Math.cos(theta), 0, Math.sin(theta)),
      side = new V(-dir.z, 0, dir.x);
    const p: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10,
        width = Math.sin(Math.PI * t) * 0.34 * (1 - t * 0.23);
      const c = tip.clone().addScaledVector(dir, t * size);
      c.y += 0.75 * Math.sin(t * Math.PI) - t * t * 0.65;
      for (const s of [-1, 0, 1]) {
        const v = c.clone().addScaledVector(side, s * width);
        if (s !== 0) v.y -= 0.1 * Math.sin(t * Math.PI);
        p.push(...v.toArray());
        uv.push((s + 1) / 2, t);
      }
      if (j) {
        const k = j * 3;
        idx.push(
          k - 3,
          k,
          k - 2,
          k - 2,
          k,
          k + 1,
          k - 2,
          k + 1,
          k - 1,
          k - 1,
          k + 1,
          k + 2,
        );
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    art.add(g, "leaf", i % 2 ? 0x536d35 : 0x708c44, true);
  }
}

function label(
  scene: T.Scene,
  text: string,
  x: number,
  y: number,
  z: number,
  color: string,
  ry = 0,
  floor = true,
) {
  const map = texture((c) => {
    const size = c.canvas.width;
    c.fillStyle = "rgba(0,0,0,0)";
    c.clearRect(0, 0, size, size);
    if (floor) {
      c.strokeStyle = color;
      c.lineWidth = 7;
      c.beginPath();
      c.arc(size / 2, size / 2, size * 0.41, 0, tau);
      c.stroke();
      c.strokeStyle = "#7f71502e";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(size / 2, size / 2, size * 0.36, 0, tau);
      c.stroke();
    } else {
      c.fillStyle = "#594d3b";
      c.fillRect(8, 50, size - 16, size - 100);
      c.strokeStyle = "#d3b587";
      c.lineWidth = 5;
      c.strokeRect(12, 54, size - 24, size - 108);
    }
    c.fillStyle = color;
    c.font = `bold ${text.length > 2 ? 60 : 92}px Arial`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, size / 2, size / 2, size * 0.81);
  }, 256);
  const mesh = new T.Mesh(
    new T.PlaneGeometry(floor ? 2.5 : 2.1, floor ? 2.5 : 2.1),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  if (floor) mesh.rotation.set(-Math.PI / 2, 0, ry);
  else mesh.rotation.y = ry;
  mesh.position.set(x, y, z);
  mesh.renderOrder = 1;
  scene.add(mesh);
}

// A handful of recognizable landmarks share the existing eight material
// batches: copper clocks above the cistern, blue cloth in the dyers' hall
// and a striped customs loggia. No new lights or per-frame animation.
function districtArt(art: CityArt) {
  const blue = 0x345f83,
    clay = 0xb26048,
    ivory = 0xf5dfaa,
    mint = 0x458184,
    brass = 0xca9950;
  // Expanded canal souk: blue glazed ceramic bands and shaded cloth under
  // a walkable wing of the city. The thin beams sit against the roof.
  for(let i=0;i<5;i++){
    const z=-2.3+i*2.6;
    art.box(-37.1,3.83,z,7.7,.18,.22,"wood",0x6a4930);
    art.box(-40.72,1.45,z,.04,1.65,1.60,"cloth",i%2?mint:blue);
    for(let k=0;k<3;k++)art.box(-40.68,.78+k*.21,z,.025,.065,1.55,"cloth",ivory);
  }
  // The new copper caravansary has warm enamel pillars and directional
  // arches. Decoration is flush with the solid walls or above head height.
  for(let i=0;i<5;i++){
    const z=-4.95+i*2.97;
    art.box(37.5,4.24,z,6.9,.18,.21,"wood",0x684737);
    for(const x of [34.31,40.69]){
      art.box(x,3.73,z,.115,.85,.23,"trim",clay);
      art.box(x,3.32,z,.15,.13,.32,"stone",ivory);
    }
  }
  // Original geometric tile medallion on the raised orange-gold garden.
  for(let i=0;i<28;i++){
    const a=i/28*tau;
    art.box(28.7+Math.sin(a)*2.65,.553,14.7+Math.cos(a)*2.65,.17,.008,.38,"trim",i%3?clay:ivory,a);
  }
  for(let i=0;i<8;i++){
    const a=i/8*tau;
    art.box(28.7+Math.sin(a)*1.13,.554,14.7+Math.cos(a)*1.13,.37,.009,.37,"trim",i%2?mint:brass,Math.PI/4+a);
  }
  // The souk's opaque partition bears a small glazed geometric mosaic on both
  // faces; the wall is the actual collision solid, not a decorative fake.
  for (const sign of [-1, 1]) {
    const z = 13.5 + sign * 0.252,
      ry = sign > 0 ? 0 : Math.PI;
    art.box(-1.42, 1.65, z, 3.32, 0.92, 0.018, "trim", blue, ry);
    for (let i = 0; i < 6; i++) {
      const px = -1.42 + (i - 2.5) * 0.51;
      art.box(
        px,
        1.65,
        z + sign * 0.012,
        0.35,
        0.35,
        0.011,
        "trim",
        ivory,
        0,
        Math.PI / 4,
      );
      art.box(
        px,
        1.65,
        z + sign * 0.02,
        0.16,
        0.16,
        0.011,
        "trim",
        mint,
        0,
        Math.PI / 4,
      );
    }
    for (const dy of [-0.51, 0.51])
      art.box(
        -1.42,
        1.65 + dy,
        z + sign * 0.009,
        3.38,
        0.085,
        0.022,
        "trim",
        brass,
        ry,
      );
  }
  // Open-faced clock and a fluted roof make this tower readable from both spawns.
  const tx = -8.8,
    tz = -14.5,
    y = 6.6;
  for (const [dy, w, h] of [
    [0.23, 3.8, 0.46],
    [1.56, 2.7, 2.22],
    [2.86, 3.15, 0.42],
  ]) {
    art.box(tx, y + dy, tz, w, h, w, "stone", dy > 2 ? ivory : 0xe9ba83);
  }
  for (let face = 0; face < 4; face++) {
    const ry = (face * Math.PI) / 2,
      dx = Math.sin(ry),
      dz = Math.cos(ry),
      cx = tx + dx * 1.365,
      cz = tz + dz * 1.365;
    for (const [r, offset, c] of [
      [0.89, 0, brass],
      [0.75, 0.008, 0x263e48],
      [0.64, 0.016, 0xe8c98c],
    ]) {
      const g = new T.CircleGeometry(r, 24);
      g.rotateY(ry);
      g.translate(cx + dx * offset, y + 1.6, cz + dz * offset);
      art.add(g, "trim", c);
    }
    for (let h = 0; h < 12; h++) {
      const a = (h * tau) / 12,
        ux = Math.cos(ry),
        uz = -Math.sin(ry),
        d = 0.55 * Math.sin(a);
      art.box(
        cx + dx * 0.032 + ux * d,
        y + 1.6 + 0.55 * Math.cos(a),
        cz + dz * 0.032 + uz * d,
        0.06,
        0.12,
        0.025,
        "wood",
        0x604e36,
        ry,
      );
    }
    art.box(
      cx + dx * 0.055,
      y + 1.79,
      cz + dz * 0.055,
      0.07,
      0.45,
      0.04,
      "trim",
      0x2d4552,
      ry,
    );
    art.box(
      cx + dx * 0.055 + Math.cos(ry) * 0.14,
      y + 1.6,
      cz + dz * 0.055 - Math.sin(ry) * 0.14,
      0.36,
      0.065,
      0.04,
      "trim",
      0x2d4552,
      ry,
    );
  }
  const spire = new T.ConeGeometry(2.15, 2.65, 8);
  spire.translate(tx, y + 4.4, tz);
  art.add(spire, "trim", mint);
  art.cylinder(tx, y + 5.88, tz, 0.05, 0.13, 0.52, 8, "trim", brass);
  // Zigzag eaves and vents on the dye hall; hung textiles are confined to its walls.
  for (let i = 0; i < 5; i++) {
    const z = 3.55 + i * 2.15;
    art.box(-27.25, 4.0, z, 6.65, 0.18, 1.48, "wood", 0x76513b, 0);
    art.box(-27.25, 4.31, z + 0.64, 6.5, 0.57, 0.17, "trim", blue);
    for (let n = 0; n < 3; n++)
      art.box(
        -29.35 + n * 2.1,
        4.31,
        z + 0.74,
        1.24,
        0.32,
        0.05,
        "dark",
        0x42565a,
      );
    art.box(-30.21, 1.84, z, 0.055, 2.45, 1.35, "cloth", i % 2 ? mint : blue);
    for (let k = 0; k < 3; k++)
      art.box(
        -30.17,
        0.82 + k * 0.17,
        z + 0.02,
        0.034,
        0.064,
        1.3,
        "cloth",
        ivory,
      );
  }
  // Vaults above head height (main roof solid remains authoritative) and
  // enamel bands turn the covered building into a different spatial room.
  for (let i = 0; i < 4; i++) {
    const z = 0.65 + i * 2.93;
    art.box(17.25, 4.01, z, 6.0, 0.22, 0.21, "wood", 0x634737);
    for (const x of [14.55, 19.96]) {
      art.box(x, 3.8, z, 0.12, 0.62, 0.27, "trim", clay);
      art.box(x, 3.53, z, 0.18, 0.13, 0.38, "stone", ivory);
    }
  }
  // Recessed court mosaics are flat, original geometry; landmarks are not
  // pasted minimap art and stay fully visible from the first-person camera.
  const disc = (
    x: number,
    z: number,
    r: number,
    y: number,
    color: number,
    n = 12,
  ) => {
    const g = new T.CircleGeometry(r, n);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    art.add(g, "trim", color);
  };
  for (const [x, z, r, yy, c] of [
    [-21, -13, 3.6, 0.017, blue],
    [21, -16, 3.43, 0.74, clay],
    [0, 0, 3.16, 0.031, mint],
  ]) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * tau,
        rad = r - 0.13;
      art.box(
        x + Math.sin(a) * rad,
        yy,
        z + Math.cos(a) * rad,
        0.23,
        0.009,
        0.46,
        "trim",
        i % 3 ? c : ivory,
        a,
      );
    }
    for (let k = 0; k < 4; k++) {
      const a = (Math.PI * k) / 2 + Math.PI / 4;
      disc(
        x + Math.sin(a) * (r - 0.58),
        z + Math.cos(a) * (r - 0.58),
        0.24,
        yy + 0.013,
        c,
        4,
      );
    }
  }
  for (const b of QASR_BOOSTS) {
    const ang = Math.atan2(b.landing.x - b.x, b.landing.z - b.z);
    for (let i = 0; i < 2; i++)
      for (const s of [-1, 1]) {
        const x = b.x + (Math.cos(ang) * s * 0.2 - Math.sin(ang) * i * 0.38);
        const z = b.z + (-Math.sin(ang) * s * 0.2 - Math.cos(ang) * i * 0.38);
        art.box(
          x,
          0.018,
          z,
          0.12,
          0.018,
          0.54,
          "trim",
          0x476f67,
          ang + s * 0.88,
        );
      }
  }
  // Balcony rails against the long outside edges; open shortcut faces stay clear.
  for (let k = 0; k < 5; k++)
    art.box(-13.68, 2.27, 1.55 + k * 1.45, 0.07, 0.49, 0.07, "wood", 0x74513d);
  art.box(-13.68, 2.5, 4.45, 0.08, 0.08, 6.1, "wood", 0x74513d);
  // Braced lattice screens have transparent-looking bays but a clear continuous
  // knee-high base, so the visual and the physical boundary read the same.
}
function fencedScreen(art: CityArt, s: QasrSolid) {
  const longX = s.w > s.d,
    len = Math.max(s.w, s.d),
    n = Math.max(2, Math.ceil(len / 0.53)),
    ry = longX ? 0 : Math.PI / 2;
  art.box(s.x, 0.18, s.z, s.w, 0.36, s.d, "stone", 0xd1ae82);
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) * len) / n - len / 2;
    art.box(
      s.x + (longX ? u : 0),
      s.h * 0.52,
      s.z + (longX ? 0 : u),
      0.13,
      s.h * 0.94,
      0.16,
      "wood",
      0x805b43,
      ry,
    );
  }
  art.box(s.x, s.h - 0.11, s.z, len, 0.19, 0.19, "wood", 0x734d36, ry);
  art.box(s.x, s.h * 0.6, s.z, len, 0.105, 0.15, "wood", 0x966d4c, ry);
}

/** A static desert-city stage, generated from the same pure solids used by
 * the graybox / navigation checks. No extra collision obstacles are invented
 * by the art pass. All texture maps and geometry are original. */
export class QasrMap {
  surfaces = new Map<number, Surface>();
  targets: { mesh: T.Mesh; collider: R.Collider }[] = [];
  sun = new T.DirectionalLight(0xffe6bc, 3.25);
  constructor(scene: T.Scene, world: R.World) {
    const art = new CityArt(scene);
    scene.fog = new T.Fog(0xc9bd9f, 58, 125);
    sky(scene);
    scene.add(new T.HemisphereLight(0xd0e9fa, 0xbba37b, 1.16), this.sun);
    scene.environmentIntensity = 0.37;
    this.sun.position.set(-53, 65, -38);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, {
      left: -64,
      right: 64,
      top: 61,
      bottom: -61,
      near: 0.2,
      far: 190,
    });
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.bias = -0.0002;
    const b = QASR_BOUNDS,
      w = b.maxX - b.minX,
      d = b.maxZ - b.minZ;
    const ground = world.createCollider(
      R.ColliderDesc.cuboid(w / 2, 0.25, d / 2).setTranslation(
        (b.minX + b.maxX) / 2,
        -0.25,
        (b.minZ + b.maxZ) / 2,
      ),
    );
    this.surfaces.set(ground.handle, "stone");
    // One uninterrupted dune plane, so the irregular playable walls do not
    // sit on a telltale square plinth in overhead or elevated views.
    art.box(0, -0.25, 0, 206, 0.5, 206, "sand", tint.dust);
    // Graybox first: every rectangular level solid becomes exactly one
    // physics collider, located independently of the visual decoration.
    for (const s of QASR_SOLIDS) {
      const c = world.createCollider(
        R.ColliderDesc.cuboid(s.w / 2, s.h / 2, s.d / 2).setTranslation(
          s.x,
          (s.y ?? 0) + s.h / 2,
          s.z,
        ),
      );
      this.surfaces.set(c.handle, s.kind === "cover" ? "wood" : "stone");
    }
    // Paved central plaza, courtyards, elevated market and the walkways
    // are laid over the sand; thin floor sheets are not colliders.
    for (const [i, p] of QASR_WALKWAYS.entries())
      art.box(
        p.x,
        (p.y ?? 0) + 0.002 + (i % 7) * 0.001,
        p.z,
        p.w,
        0.003,
        p.d,
        "paving",
        i % 3 === 0 ? 0xc6b091 : 0xd9c2a0,
      );
    art.box(0, 0.018, 0, 14, 0.008, 9, "paving", 0xd6c6ab);
    const rng = random(914);
    for (const s of QASR_SOLIDS) {
      const y = s.y ?? 0,
        top = y + s.h;
      const variation = rng(),
        color =
          variation < 0.3
            ? tint.pale
            : variation < 0.65
              ? tint.sandstone
              : 0xe9c291;
      if (s.kind === "cover") {
        if (s.id.includes("stall"))
          marketStall(art, s, s.x < 0 ? tint.teal : tint.terra);
        else if (["ct-cover-w", "t-cover-e"].includes(s.id)) {
          art.box(s.x, y + s.h / 2, s.z, s.w, s.h, s.d, "stone", tint.ochre);
          art.box(s.x, top - 0.08, s.z, s.w, 0.16, s.d, "trim", tint.pale);
          art.box(
            s.x,
            top + 0.005,
            s.z,
            s.w * 0.8,
            0.01,
            s.d * 0.8,
            "sand",
            0x90714d,
          );
          palm(art, s.x, s.z, top, 5.25, s.id === "ct-cover-w" ? 597 : 608);
        } else crate(art, s);
        continue;
      }
      if (s.id.includes("fence") || s.id.endsWith("-screen")) {
        fencedScreen(art, s);
        continue;
      }
      const districtColor = s.id.startsWith("indigo") || s.id.startsWith("canal-")
        ? 0xa9bbc0
        : s.id.startsWith("arcade") || s.id.startsWith("caravan-")
          ? 0xe8b58d
          : s.id.startsWith("bathhouse")
            ? 0xc1bba4
            : color;
      art.box(s.x, y + s.h / 2, s.z, s.w, s.h, s.d, "stone", districtColor);
      if (s.kind === "step") {
        art.box(s.x, top + 0.004, s.z, s.w, 0.008, s.d, "paving", tint.pale);
        continue;
      }
      if (s.kind === "terrace") {
        art.box(s.x, top + 0.003, s.z, s.w, 0.006, s.d, "paving", 0xd3c0a3);
        continue;
      }
      if (s.kind === "well") {
        const r = Math.min(s.w, s.d) * 0.43;
        art.cylinder(s.x, top - 0.06, s.z, r, r, 0.12, 16, "trim", tint.shadow);
        art.cylinder(
          s.x,
          top + 0.012,
          s.z,
          r * 0.76,
          r * 0.76,
          0.024,
          18,
          "dark",
          0x4a4234,
        );
        const ring = new T.TorusGeometry(r * 0.88, 0.09, 6, 24);
        ring.rotateX(-Math.PI / 2);
        ring.translate(s.x, top + 0.025, s.z);
        art.add(ring, "stone", tint.pale);
        continue;
      }
      if (s.kind === "column") {
        art.box(
          s.x,
          y + 0.11,
          s.z,
          s.w + 0.06,
          0.22,
          s.d + 0.06,
          "trim",
          tint.ochre,
        );
        art.box(
          s.x,
          top - 0.1,
          s.z,
          s.w + 0.06,
          0.2,
          s.d + 0.06,
          "trim",
          tint.pale,
        );
        continue;
      }
      if (s.id.includes("pavilion-cap")) {
        pavilionDome(art, s);
        continue;
      }
      if (s.kind === "arch") {
        // Long covered side streets open at their north/south ends. Their
        // roof's longer axis is depth rather than the entrance's width.
        archTrim(art, s, s.id.endsWith("-roof") || s.w >= s.d);
        if (s.id.includes("gate"))
          art.box(
            s.x,
            top - 0.12,
            s.z,
            s.w + 0.03,
            0.17,
            s.d + 0.03,
            "trim",
            s.z < 0 ? tint.teal : tint.terra,
          );
        continue;
      }
      if (s.kind === "wall") {
        art.box(
          s.x,
          top - 0.13,
          s.z,
          s.w + 0.04,
          0.24,
          s.d + 0.04,
          "stone",
          tint.pale,
        );
        const alongX = s.w >= s.d,
          len = alongX ? s.w : s.d;
        // Covered corridors use the stone side walls without parapets.
        if (
          s.id.startsWith("indigo-") ||
          s.id.startsWith("arcade-") ||
          s.id.startsWith("bathhouse-") ||
          s.id.startsWith("canal-") ||
          s.id.startsWith("caravan-")
        ) {
          art.box(
            s.x,
            0.66,
            s.z,
            s.w + 0.015,
            0.24,
            s.d + 0.015,
            "trim",
            s.id.startsWith("indigo") || s.id.startsWith("canal-")
              ? 0x4c6f87
              : s.id.startsWith("arcade") || s.id.startsWith("caravan-")
                ? 0xb87352
                : 0x648080,
          );
          continue;
        }
        if (s.h > 2.6 && len > 3) {
          const count = Math.floor(len / 1.6);
          for (let i = 0; i < count; i++) {
            const u = ((i + 0.5) * len) / count - len / 2;
            art.box(
              s.x + (alongX ? u : 0),
              top + 0.18,
              s.z + (alongX ? 0 : u),
              alongX ? (len / count) * 0.66 : s.w,
              0.36,
              alongX ? s.d : (len / count) * 0.66,
              "stone",
              tint.sandstone,
            );
          }
        }
        continue;
      }
      const zoneAccent = s.z < 0 ? tint.teal : tint.terra;
      facade(art, s, zoneAccent);
      if (s.z > 8 && s.h > 3.9 && s.w > 3.2) awning(art, s, 0, tint.terra);
      else if (s.x > 10 && s.z < -4 && s.h > 3.9 && s.w > 3.2)
        awning(art, s, 0, tint.terra);
      else if (s.x < -10 && s.z < -8 && s.h > 3.9 && s.d > 3.2)
        awning(art, s, Math.PI / 2, tint.teal);
    }
    for (const sign of [-1, 1]) {
      const boundary = QASR_SOLIDS.find(
        (s) =>
          s.kind === "wall" &&
          Math.abs(s.x) < s.w * 0.5 &&
          sign * s.z > 25 &&
          s.h > 3,
      );
      if (boundary) {
        const z = boundary.z - sign * (boundary.d / 2 + 0.065);
        const ry = sign < 0 ? 0 : Math.PI;
        gateFacade(
          art,
          0,
          z,
          ry,
          Math.min(5.1, boundary.w * 0.8),
          Math.min(4.4, boundary.h - 0.12),
          sign < 0 ? tint.teal : tint.terra,
        );
      }
    }
    // The palms are scenery at the exterior edge (no hidden collision),
    // with an authentic silhouette above the city roofs and courtyard walls.
    for (const [i, p] of [
      [-43.7, -29.8],
      [-50.5, -10.0],
      [-50.2, 15.0],
      [49.5, -24.0],
      [46.7, -5.0],
      [50.3, 12.0],
      [-32.8, 41.0],
      [22.0, 38.0],
      [-10.0, 47.0],
      [2.4,-40.0],
    ].entries())
      palm(art, p[0], p[1], 0, 5.9 + (i % 3) * 0.65, 130 + i * 19);
    // Distant low-poly desert ridges around the city perimeter.
    for (let i = 0; i < 20; i++) {
      const a = (i * tau) / 20,
        dist = 78 + (i % 3) * 6;
      const g = new T.ConeGeometry(9 + (i % 4) * 2, 6 + (i % 5) * 1.6, 6);
      g.scale(1.6, 0.75, 1);
      g.rotateY(a + 0.25);
      g.translate(Math.cos(a) * dist, 1, Math.sin(a) * dist);
      art.add(g, "sand", i % 2 ? 0xc4a47f : 0xceae8a);
    }
    districtArt(art);
    art.finish();
    for (const zone of QASR_ZONES) {
      if (!["a", "b", "ct", "t", "mid"].includes(zone.id)) continue;
      let groundY = 0;
      for (const s of QASR_SOLIDS)
        if (
          (s.kind === "terrace" || s.kind === "step") &&
          Math.abs(zone.x - s.x) < s.w / 2 &&
          Math.abs(zone.z - s.z) < s.d / 2
        )
          groundY = Math.max(groundY, (s.y ?? 0) + s.h);
      label(
        scene,
        zone.id.toUpperCase(),
        zone.x,
        groundY + 0.04,
        zone.z + (zone.id === "mid" ? 2.8 : 0),
        "#735d41",
      );
    }
  }
  reset() {}
}
