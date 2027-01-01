import { patinaMap, weatherMasonry } from "./masonry";
import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { texture } from "./models";
import { environmentMaps, type EnvironmentSurface } from "./environment-materials";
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
  EnvironmentSurface | "trim" | "dark" | "leaf";
const V = T.Vector3;
const tau = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const tint = {
  sandstone: 0xe7d2b3,
  pale: 0xe8dec9,
  ochre: 0xc3ac91,
  dust: 0xc5b6a4,
  shadow: 0x837568,
  oak: 0xa48963,
  darkWood: 0x675a49,
  teal: 0x436468,
  terra: 0x895744,
};
function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// PBR surface maps are local CC0 assets; geometry remains collision-aligned.
class CityArt {
  private batches = new Map<Finish, T.BufferGeometry[]>();
  private materials = new Map<Finish, T.MeshStandardMaterial>();
  constructor(private scene: T.Scene) {
    const patina = patinaMap();
    for (const kind of [
      "sand",
      "stone",
      "plaster",
      "paving",
      "wood",
      "cloth",
      "trim",
      "dark",
      "leaf", "limestone", "clay", "rubble", "cedar", "cobbles",
    ] as Finish[]) {
      const maps: Partial<ReturnType<typeof environmentMaps>> = kind === "dark" || kind === "leaf" ? {} : environmentMaps(kind === "trim" ? "plaster" : kind);
      if (kind === "trim" && maps.normalScale) maps.normalScale.multiplyScalar(.45);
      const m = new T.MeshStandardMaterial({
        ...maps,
        vertexColors: true,
        roughness: kind === "wood" ? .84 : kind === "cloth" || kind === "sand" ? .97 : .91,
        metalness: 0,
        side: kind === "cloth" || kind === "leaf" ? T.DoubleSide : T.FrontSide,
      });
      if (["plaster", "limestone", "stone", "rubble", "clay"].includes(kind))
        weatherMasonry(m, patina);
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
      // World-scale projection prevents stretched textures across blocks.
      const tileX =
        finish === "limestone"
          ? 2.18
          : finish === "rubble"
            ? 3.6
            : finish === "cobbles"
              ? 2.04
              : finish === "clay"
                ? 4.12
                : finish === "cedar"
                  ? 2
                  : finish === "stone"
                    ? 3
                    : finish === "paving"
                      ? 1.8
                      : finish === "wood"
                        ? 1.4
                        : finish === "cloth"
                          ? 0.8
                          : finish === "plaster" || finish === "trim"
                            ? 2.1
                            : 3.2;
      const tileY = finish === "stone" ? 1.5 : tileX;
      for (let i = 0; i < p.count; i++) {
        const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
        if (ny > Math.max(nx, nz)) uv.setXY(i, p.getX(i) / tileX, p.getZ(i) / tileX);
        else if (nx > nz) uv.setXY(i, p.getZ(i) / tileX, p.getY(i) / tileY);
        else uv.setXY(i, p.getX(i) / tileX, p.getY(i) / tileY);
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
      const side = n.getY(i) > 0.6 ? 1.02 : n.getY(i) < -0.5 ? 0.76 : 0.98;
      const weather = 0.94 + Math.sin(p.getX(i) * .19 + Math.cos(p.getZ(i) * .21)) * .055 + Math.sin(p.getY(i) * .64 + p.getZ(i) * .11) * .038;
      const footDirt = Math.exp(-Math.max(0,p.getY(i)-b.min.y) * 1.5);
      const weatherPatch = (finish === "plaster" && bottomShade > 0) ? (Math.sin(p.getX(i)*1.6+p.getZ(i)*1.3)*.035+Math.cos(p.getY(i)*3.1+p.getX(i)*.67)*.024) : 0;
      const light = side * (weather + weatherPatch) * (1 - bottomShade * Math.max(footDirt, Math.pow(1 - t, 3) * .5));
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
    // Taller architectural solids subdivide only their visible faces so baked
    // grime fades naturally at the wall foot instead of a flat color gradient.
    const weathered = ["stone","plaster","limestone","clay","rubble"].includes(finish) && h > 2.5;
    const subdivisions = (length:number, interval:number)=>weathered ? Math.max(1,Math.min(7,Math.ceil(length/interval))) : 1;
    const g = new T.BoxGeometry(w,h,d,subdivisions(w,2.4),subdivisions(h,.85),subdivisions(d,2.4));
    g.rotateZ(rz);
    g.rotateY(ry);
    g.translate(x, y, z);
    this.add(g, finish, color, false, weathered ? 0.38 : 0);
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
      const geometry=mergeGeometries(gs);
      // Static linear vertex tints and unit normals need less bandwidth
      // than six floats per vertex. Keep position and tiled UV precision.
      const color=geometry.getAttribute("color");
      const normal=geometry.getAttribute("normal");
      const packed=new Uint8Array(color.count*3);
      const normals=new Int16Array(normal.count*3);
      for(let i=0;i<packed.length;i++){
        packed[i]=Math.round(clamp(color.array[i],0,1)*255);
        normals[i]=Math.round(clamp(normal.array[i],-1,1)*32767);
      }
      geometry.setAttribute("color",new T.BufferAttribute(packed,3,true));
      geometry.setAttribute("normal",new T.BufferAttribute(normals,3,true));
      const mesh = new T.Mesh(geometry, this.materials.get(kind)!);
      mesh.matrixAutoUpdate=false;
      mesh.name = "qasr-" + kind;
      // Ground sheets need not take part in the shadow draw pass. Other
      // batches contain only static geometry. No per-block meshes remain.
      mesh.castShadow = kind !== "sand" && kind !== "paving" && kind !== "cobbles" && kind !== "dark";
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
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
      void main(){
        vec3 dir=normalize(v);float h=max(dir.y,0.);
        vec3 c=mix(vec3(.86,.85,.82),vec3(.24,.43,.61),pow(h,.47));
        vec2 uv=dir.xz/(h+.19);
        float cloud=noise(uv*1.6)*.57+noise(uv*4.3)*.28+noise(uv*8.6)*.15;
        c=mix(c,vec3(.92,.9,.85),smoothstep(.48,.78,cloud)*.41*smoothstep(.04,.3,h));
        float sd=max(dot(dir,normalize(vec3(-48.,47.,61.))),0.);
        c+=vec3(.105,.077,.035)*pow(sd,11.);
        c=mix(c,vec3(.99,.95,.8),smoothstep(.99965,.99987,sd));
        gl_FragColor=vec4(c,1.);
      }`,
    }),
  );
  dome.name = "qasr-sky";
  dome.renderOrder = -10;
  scene.add(dome);
}

// Street furniture follows the level solids. All decoration is combined into
// the district batches. Routes, bullet cover and climbing heights stay intact.
function streetCover(a:CityArt,s:QasrSolid){
  const {x,z,w,d,h}=s, y=s.y??0, top=y+h
  if(s.id.endsWith('-cart')){
    // Two axles, recessed iron rims, wooden spokes and a slatted fruit bed.
    const r=Math.min(h*.31,.38)
    const timber=0x9c7951
    a.box(x,y+.314,z,w-.26,.19,d-.12,'cedar',0x735d40)
    a.box(x,y+.46,z,w-.07,.19,d,'cedar',timber)
    for(const side of [-1,1]){
      const xx=x+side*(w*.5-.045)
      for(const end of [-1,1]){
        const zz=z+d*.29*end
        const rim=new T.TorusGeometry(r-.036,.044,5,20)
        rim.rotateY(Math.PI/2);rim.translate(xx,y+r,zz)
        a.add(rim,'dark',0x332d2b)
        const hub=new T.CylinderGeometry(.076,.076,.16,10)
        hub.rotateZ(Math.PI/2);hub.translate(xx,y+r,zz)
        a.add(hub,'trim',0x86684b)
        for(let i=0;i<5;i++){
          const spoke=new T.BoxGeometry(.046,.044,r*1.83)
          spoke.rotateX(i*Math.PI/5);spoke.translate(xx,y+r,zz)
          a.add(spoke,'wood',timber)
        }
        a.box(xx-side*.07,(top+y+.5)/2,z+end*(d/2-.08),.09,h-.5,.09,'wood',tint.darkWood)
      }
      for(let j=0;j<4;j++){
        const rise=(h-.53)/4, yy=y+.51+(j+.5)*rise
        a.box(xx-side*.13,yy,z,.07,rise-.012,d,'cedar',j%2?0xb6a084:0xd9b991)
        a.box(x,yy,z+side*(d/2-.027),w-.32,rise-.012,.067,'cedar',0xccab86)
      }
    }
    a.box(x,top-.085,z,w-.31,.068,d-.08,'wood',0x6a4830)
    // Filled baskets are flush with the climbable top.
    for(let i=-2;i<=2;i++)for(let j=-3;j<=3;j++){
      const g=new T.IcosahedronGeometry(.107,1)
      g.translate(x+i*.203,top-.045+Math.sin(j*2.9+i)*.027,z+j*(d-.18)/7)
      a.add(g,'trim',(i+j)%3?0xb97738:0x856942)
    }
    return true
  }
  if(s.id.endsWith('-jars')||s.id.endsWith('-vats')||s.id.endsWith('-planter')){
    const planter=s.id.endsWith('-planter')
    const r=Math.min(w,d)*.224
    a.box(x,y+.12,z,w,.24,d,'limestone',tint.ochre)
    if(planter){
      a.box(x,y+h*.54,z,w-.07,h*.83,d-.07,'rubble',tint.ochre)
      a.box(x,top-.096,z,w,.16,d,'limestone',0xe8cda3)
      a.box(x,top-.015,z,w-.16,.026,d-.16,'dark',0x534135)
      for(let i=0;i<23;i++){
        const leaf=new T.SphereGeometry(.062,5,4)
        leaf.scale(1,3+(i%7)*.44,1)
        leaf.rotateX(.64+.1*(i%6));leaf.translate(0,.1,.23);leaf.rotateY(i*2.39)
        leaf.translate(x,top,z)
        a.add(leaf,'leaf',i%3?0x48583a:0x858052)
      }
      return true
    }
    for(const dx of [-1,1])for(const dz of [-1,1]){
      const xx=x+dx*w*.236, zz=z+dz*d*.236
      const shape=[[.58,0],[.64,.05],[1,.49],[.99,.64],[.83,.77],[.51,.85],[.49,.94],[.62,.96],[.62,1],[.48,1],[.45,.92],[.2,.72]]
      const jar=new T.LatheGeometry(shape.map(([a,b])=>new T.Vector2(a*r,b*(h-.22))),16)
      jar.translate(xx,y+.22,zz)
      a.add(jar,'clay',dx*dz>0?0xc1a893:0xf6d9bb)
      a.cylinder(xx,top-.135,zz,r*.49,r*.41,.013,12,'dark',0x30271e)
      const band=new T.TorusGeometry(r,.018,4,16)
      band.rotateX(Math.PI/2);band.translate(xx,y+.22+(h-.22)*.57,zz)
      a.add(band,'trim',tint.teal)
    }
    return true
  }
  return false
}

function utilities(a:CityArt,s:QasrSolid,variant:number){
  const {x,z,w,d,h}=s, y=(s.y??0)+h, sign=z<0?-1:1
  const zz=z+sign*(d/2+.055)
  const pipeX=x+w*.42
  a.box(x,.45,z,w+.036,.91,d+.036,'rubble',0xcabdab)
  a.box(x,.936,z,w+.077,.085,d+.077,'limestone',0xd8c6b0)
  // Drain and collars at the external corner.
  a.cylinder(pipeX,y*.5,zz,.059,.059,y+.06,10,'dark',0x4d4641)
  for(let i=0;i<4;i++)a.cylinder(pipeX,.23+i*y*.3,zz,.073,.073,.086,10,'trim',0x897463)
  if (variant%3===0){
    const cx=x-w*.21, cz=z+d*.11
    a.cylinder(cx,y+.84,cz,.69,.76,1.52,20,'dark',0x455158)
    for(const t of [.18,.47,1.18,1.53]) a.cylinder(cx,y+t,cz,.77-.042*t,.77-.042*t,.07,20,'trim',0x586165)
    a.cylinder(cx,y+1.68,cz,.34,.69,.16,20,'dark',0x384248)
    a.cylinder(cx,y+1.79,cz,.3,.3,.09,18,'trim',0x505c5f)
    a.cylinder(cx+.74,y+.51,cz,.046,.046,1.05,9,'trim',0x966f4b)
  } else if(variant%3===1) {
    // Uneven roofline with aerials and small insulated terminals.
    a.cylinder(x,y+1.1,z,.018,.036,2.2,8,'dark',0x373d40)
    for(let j=0;j<3;j++)
      a.box(x,y+1.46+j*.29,z,1.44-j*.27,.033,.036,'dark',0x454947,.84)
  }
  if(w>3.1 && variant%2===0) {
    const cx=x-w*.24,cy=y-1.97
    a.box(cx,cy,zz+sign*.13,1.14,.68,.38,'trim',0xb7af9c)
    const fanZ=zz+sign*.334
    const fan = new T.CylinderGeometry(.278,.278,.047,20)
    fan.rotateX(Math.PI/2);fan.translate(cx-.14,cy,fanZ)
    a.add(fan,'dark',0x242c2e)
    for(const r of [.085,.145,.2,.26]){
      const grille=new T.TorusGeometry(r,.011,4,16)
      grille.translate(cx-.14,cy,fanZ+.026*sign)
      a.add(grille,'trim',0xaaa18d)
    }
    for(let j=0;j<7;j++) a.box(cx+.343,cy-.21+j*.07,fanZ,.29,.03,.021,'dark',0x424440)
    for(const dx of [-.42,.42])a.box(cx+dx,cy-.37,zz+sign*.146,.065,.091,.45,'dark',0x51483c)
  }
}

function crate(art: CityArt, s: QasrSolid) {
  const y = s.y ?? 0,
    top = y + s.h,
    x = s.x,
    z = s.z;
  const { w, h, d } = s;
  art.box(x, y + h / 2, z, w, h, d, "cedar", 0xf3dbbe);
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
  // Recessed weathered shutters and a shallow sandstone sill. The detailed
  // aperture stays essentially flush; no fake door or player obstacle.
  for (let k = 0; k < 4; k++) {
    const u = (k - 1.5) * w * 0.19;
    art.box(
      x + Math.cos(ry) * u + frontX * 0.018,
      y + h * 0.31,
      z - Math.sin(ry) * u + frontZ * 0.018,
      w * 0.145,
      h * 0.55,
      0.014,
      "wood",
      k % 2 ? 0x776b56 : 0x665c4d,
      ry,
    );
  }
  art.box(
    x + frontX * 0.022,
    y + 0.025,
    z + frontZ * 0.022,
    w * 1.24,
    0.104,
    0.18,
    "limestone",
    tint.ochre,
    ry,
  );
}

// Alternate between shuttered arches and deeper casements. Sills, braces
// and balcony rails sit above the walkable space.
function casement(
  art: CityArt,
  x: number,
  y: number,
  z: number,
  ry: number,
  accent: number,
  balcony: boolean,
) {
  function block(
    u: number,
    v: number,
    t: number,
    w: number,
    h: number,
    d: number,
    finish: Finish,
    c: number,
  ) {
    art.box(
      x + Math.cos(ry) * u + Math.sin(ry) * t,
      y + v,
      z - Math.sin(ry) * u + Math.cos(ry) * t,
      w,
      h,
      d,
      finish,
      c,
      ry,
    );
  }
  block(0, 0.55, 0.018, 0.96, 1.29, 0.058, "dark", 0x1b2326);
  block(0, 0.55, 0.06, 0.044, 1.17, 0.048, "cedar", 0x957f6c);
  block(0, 0.85, 0.063, 0.87, 0.047, 0.045, "cedar", 0x957f6c);
  block(0, 1.21, 0.09, 1.25, 0.126, 0.22, "limestone", 0xddd4c3);
  block(0, -0.071, 0.102, 1.33, 0.146, 0.26, "limestone", 0xd6c6ab);
  for (const s of [-1, 1]) {
    block(s * 0.49, 0.56, 0.05, 0.077, 1.22, 0.11, "trim", tint.ochre);
    block(s * 0.77, 0.524, 0.029, 0.44, 1.11, 0.066, "cedar", accent);
    for (let i = 0; i < 6; i++)
      block(
        s * 0.77,
        0.083 + i * 0.171,
        0.069,
        0.34,
        0.112,
        0.058,
        "wood",
        accent,
      );
  }
  if (!balcony) return;
  block(0, -0.1, 0.32, 1.92, 0.17, 0.69, "limestone", 0xcfc0ac);
  block(0, 0.59, 0.65, 1.9, 0.05, 0.058, "dark", 0x363738);
  block(0, 0.13, 0.65, 1.9, 0.025, 0.039, "dark", 0x343338);
  for (const s of [-1, 1]) {
    block(s * 0.89, 0.59, 0.35, 0.052, 0.055, 0.61, "dark", 0x383939);
    block(s * 0.734, -0.227, 0.19, 0.128, 0.213, 0.429, "stone", 0xd3c5ac);
  }
  for (let i = -5; i <= 5; i++)
    block(i * 0.18, 0.29, 0.644, 0.023, 0.61, 0.024, "dark", 0x303335);
}
function streetDoor(
  art: CityArt,
  x: number,
  z: number,
  ry: number,
  accent: number,
) {
  const put = (
    u: number,
    y: number,
    f: number,
    w: number,
    h: number,
    d: number,
    finish: Finish,
    color: number,
  ) =>
    art.box(
      x + Math.cos(ry) * u + Math.sin(ry) * f,
      y,
      z - Math.sin(ry) * u + Math.cos(ry) * f,
      w,
      h,
      d,
      finish,
      color,
      ry,
    );
  put(0, 1.04, 0.04, 1.33, 2.1, 0.085, "dark", 0x231e18);
  for (const s of [-1, 1]) {
    put(0.635 * s, 1.06, 0.08, 0.113, 2.11, 0.135, "limestone", 0xf3e7d8);
    put(0.291 * s, 1.02, 0.089, 0.558, 2.028, 0.051, "cedar", accent);
    for (const y of [0.22, 1.01, 1.84])
      put(s * 0.293, y, 0.125, 0.51, 0.077, 0.054, "wood", accent);
    put(0.121 * s, 1.11, 0.139, 0.043, 0.167, 0.033, "dark", 0x342d21);
  }
  put(0, 2.14, 0.122, 1.58, 0.166, 0.231, "stone", 0xcbc1af);
  put(0, 0.051, 0.086, 1.42, 0.099, 0.156, "limestone", 0xe8cda3);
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
    // Some roofs have a plain parapet. Keep battlements on the older blocks.
    if (s.w < 5.2) {
      for (const sign of [-1, 1]) {
        art.box(
          s.x,
          top + 0.128,
          s.z + sign * (s.d / 2 - trimW),
          s.w,
          0.26,
          trimW * 2,
          "limestone",
          0xdbccba,
        );
        art.box(
          s.x + sign * (s.w / 2 - trimW),
          top + 0.128,
          s.z,
          trimW * 2,
          0.26,
          s.d,
          "limestone",
          0xdbccba,
        );
      }
    } else {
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
  }
  for (const face of [0, 1, 2, 3]) {
    const ry = (face * Math.PI) / 2,
      signX = Math.sin(ry),
      signZ = Math.cos(ry);
    const span = face % 2 ? s.d : s.w,
      thickness = face % 2 ? s.w : s.d;
    const variant = Math.abs(Math.floor(s.x * 2.7 + s.z * 1.7) + face * 5);
    if (
      span > 2.42 &&
      !y &&
      s.h > 3.32 &&
      (variant % 3 === 0 || (s.id === "north-watch" && face === 2))
    )
      streetDoor(
        art,
        s.x + (signX * thickness) / 2,
        s.z + (signZ * thickness) / 2,
        ry,
        variant % 2 ? accent : 0xb49373,
      );
    const rows = s.h > 6.15 ? 2 : 1,
      count = Math.max(1, Math.floor(span / 2.5));
    for (let row = 0; row < rows; row++)
      for (let i = 0; i < count; i++) {
        const u = ((i + 0.5) * span) / count - span / 2;
        const wx = s.x + signX * (thickness / 2 + 0.028) + Math.cos(ry) * u;
        const wz = s.z + signZ * (thickness / 2 + 0.028) - Math.sin(ry) * u;
        const wy =
          y + (rows === 2 ? 2.52 + row * 1.94 : Math.max(2.49, s.h * 0.48));
        const h = Math.min(1.12, top - wy - 0.26);
        if (
          h >= 1.04 &&
          top - wy > 1.82 &&
          (variant + row) % 3 !== 0 &&
          span / count > 2.11
        ) {
          casement(
            art,
            wx,
            wy,
            wz,
            ry,
            accent,
            (variant + i) % 3 === 1 && wy > 2.62,
          );
        } else if (h > 0.5)
          panel(
            art,
            wx,
            wy,
            wz,
            Math.min(0.74, (span / count) * 0.44),
            h,
            ry,
            0x292d2e,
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
  art.box(x+sx*.045,height*.47,z+sz*.045,.024,height*.88,.013,"dark",0x514b44,ry);
  for (const yy of [height*.3,height*.76]) {
    for (let k=0;k<8;k++) {
      const u=(k-3.5)*width*.112;
      art.box(x+ux*u+sx*.075,yy,z+uz*u+sz*.075,.037,.037,.014,"dark",0x4c4940,ry,Math.PI*.25);
    }
  }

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
  for (let i = 1; i < height * 4.3; i++) {
    const p = curve.getPoint(i / (height * 4.3));
    art.cylinder(
      p.x,
      p.y,
      p.z,
      0.18,
      0.145,
      0.16,
      8,
      "cedar",
      i % 2 ? 0xa78f74 : 0x9b8668,
    );
  }
  // Narrow feathered palms instead of uniformly solid banana-like blades.
  // One merged leaf batch: 14 stems and paired leaflets.
  for (let i = 0; i < 14; i++) {
    const theta = i * 2.4 + rng() * 0.3,
      size = 1.69 + rng() * 0.86;
    const dir = new V(Math.cos(theta), 0, Math.sin(theta)),
      side = new V(-dir.z, 0, dir.x);
    const center = (t: number) =>
      tip
        .clone()
        .addScaledVector(dir, t * size)
        .add(
          new V(
            0,
            0.82 * Math.sin(t * Math.PI) + t * t * ((i % 3) * 0.94 - 1.42),
            0,
          ),
        );
    const p: number[] = [],
      uv: number[] = [];
    const tri = (a: T.Vector3, b: T.Vector3, c: T.Vector3) => {
      p.push(...a.toArray(), ...b.toArray(), ...c.toArray());
      uv.push(0, 0, 0.5, 1, 1, 0);
    };
    for (let j = 0; j < 10; j++) {
      const t = j / 10,
        c = center(t),
        next = center((j + 1) / 10),
        w = 0.023 * (1 - t * 0.7);
      const a = c.clone().addScaledVector(side, -w),
        b = c.clone().addScaledVector(side, w),
        d = next.clone().addScaledVector(side, w * 0.9),
        e = next.clone().addScaledVector(side, -w * 0.9);
      tri(a, b, d);
      tri(a, d, e);
      if (!j) continue;
      for (const sign of [-1, 1]) {
        const l = Math.sin(t * Math.PI) * (0.49 + 0.12 * rng()) * (1 - t * 0.3),
          leafTip = c
            .clone()
            .addScaledVector(side, sign * l)
            .addScaledVector(dir, l * 0.45);
        leafTip.y -= l * 0.4;
        const baseA = c.clone().addScaledVector(dir, -0.063),
          baseB = c.clone().addScaledVector(dir, 0.065),
          mid = c.clone().lerp(leafTip, 0.56);
        mid.y += 0.05;
        const midA = mid.clone().addScaledVector(dir, -0.054),
          midB = mid.clone().addScaledVector(dir, 0.066);
        tri(baseA, baseB, midB);
        tri(baseA, midB, midA);
        tri(midA, midB, leafTip);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    art.add(g, "leaf", i % 2 ? 0x5d7144 : 0x788e52, true);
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
      // Stencilled directions let joints and weathering show through.
      c.shadowColor="rgba(38,25,11,.5)"
      c.shadowBlur=4
      c.shadowOffsetY=3
    }
    c.fillStyle = color;
    c.font = `bold ${text.length > 2 ? 60 : 92}px Arial`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    if(!floor){
      c.font="900 117px Arial"
      c.lineWidth=7
      c.strokeStyle="#33231ee0"
      c.strokeText(text, size/2,size/2,size*.81)
    }
    c.fillText(text, size / 2, size / 2, size * 0.81);
    if(!floor) {
      const rng=random(675)
      c.globalCompositeOperation="destination-out"
      c.shadowColor="transparent"
      c.fillStyle="rgba(0,0,0,.62)"
      for(let j=0;j<2250;j++) c.fillRect(rng()*size,rng()*size,1+rng()*2,rng()*3)
    }
  }, 256);
  const mesh = new T.Mesh(
    new T.PlaneGeometry(floor ? 2.5 : 1.86, floor ? 2.5 : 1.86),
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
// New interiors share their exterior footprint with the collision layer.
// Place shutters and rafters above the highest landing, never in the route.
function upperStorey(art:CityArt,s:QasrSolid,accent:number) {
  const y=s.y!, top=y+s.h
  art.box(s.x,y+.12,s.z,s.w+.22,.24,s.d+.22,"limestone",0xfff6df)
  art.box(s.x,top-.08,s.z,s.w+.32,.23,s.d+.32,"limestone",0xfff6df)
  for(let i=0;i<5;i++){
    const z=s.z+(i-2)*s.d/5
    art.box(s.x,y-.1,z,s.w+.48,.22,.21,"cedar",0xcbb9a5)
  }
  for(const sign of [-1,1]){
    for(const z of [-1,0,1]){
      const x=s.x+sign*(s.w/2+.033), mid=s.z+z*s.d*.3
      const center=y+s.h*.49
      art.box(x,center,mid,.1,1.42,1.13,"dark",0x203138)
      art.box(x+sign*.09,center-.76,mid,.36,.15,1.64,"limestone",0xffedd7)
      for(const side of [-1,1]){
        art.box(x+sign*.045,center,mid+side*.88,.12,1.45,.59,"wood",accent)
        for(let l=0;l<6;l++)
          art.box(x+sign*.127,center-.53+l*.21,mid+side*.88,.055,.12,.51,"wood",accent)
        art.box(x+sign*.102,center,mid+side*.27,.043,1.37,.053,"wood",0x754c2a)
      }
    }
    const z=s.z+sign*(s.d/2+.11)
    art.box(s.x,top-.59,z,s.w-.48,.16,.08,"trim",accent)
    for(const side of [-1,1])
      panel(art,s.x+side*s.w*.214,y+s.h*.5,z-.065*sign,.98,1.24,sign===1?0:Math.PI,0x44332a)
  }
  // Glazed geometric border around the ceiling beams.
  const ceiling=y-.012
  for(const side of [-1,1]){
    art.box(s.x+side*s.w*.38,ceiling,s.z,.13,.018,s.d*.8,"trim",accent)
    art.box(s.x,ceiling,s.z+side*s.d*.4,s.w*.76,.018,.13,"trim",accent)
  }
}

// Draped utility cables break up the skyline. Shallow wall anchors and
// ceramic insulators are merged with the static architecture.
function overhead(art:CityArt,a:T.Vector3,b:T.Vector3,drop:number) {
  for(const off of [0,.16]){
    const points=[]
    for(let i=0;i<=12;i++){
      const u=i/12, p=a.clone().lerp(b,u)
      p.y+=off-4*u*(1-u)*(drop+off*1.6)
      p.z+=off*1.4
      points.push(p)
    }
    art.add(new T.TubeGeometry(new T.CatmullRomCurve3(points),14,.023,4),"dark",0x2a2927)
  }
}

// A single soft footprint pass keeps contact shadows visible even on Low,
// where the dynamic shadow map is disabled. Draw once at map construction.
function groundOcclusion(scene:T.Scene) {
  const tex=texture(c=>{
    const scale = c.canvas.width / 100;
    c.scale(scale, scale);
    c.translate(50, 50);
    // Mottled dust accumulation across the walkways and the edges of paving.
    const rng = random(827);
    for (let i = 0; i < 620; i++) {
      const x = rng() * 94 - 47,
        z = rng() * 82 - 41,
        r = 0.3 + rng() * 3.5;
      const stain = c.createRadialGradient(x, z, 0, x, z, r);
      stain.addColorStop(0, "rgba(63,47,38,.148)");
      stain.addColorStop(1, "rgba(63,47,38,0)");
      c.fillStyle = stain;
      c.fillRect(x - r, z - r, r * 2, r * 2);
    }
    for (const [x, z, heading] of [
      [1, -31, 0.9],
      [-4, 33, 1.52],
      [7, 2, 1.4],
      [20, -14, 0.16],
      [-16, 10, 0.89],
    ]) {
      c.save();
      c.translate(x, z);
      c.rotate(heading);
      for (const sign of [-1, 1])
        for (let i = -49; i <= 49; i++) {
          c.fillStyle = "rgba(58,43,33," + (0.055 + rng() * 0.14) + ")";
          c.fillRect(
            i * 0.182,
            sign * 0.71 + 0.02 * rng() + i * i * 0.00027,
            0.112,
            0.166,
          );
        }
      c.restore();
    }
    for (const s of QASR_SOLIDS) {
      if ((s.y ?? 0) > 0.03 || s.kind === "step") continue;
      const depth = s.h > 2.5 ? 1.47 : 0.67;
      for (let j = 1; j <= 9; j++) {
        const pad = depth * (j / 9) ** 2;
        c.fillStyle = "rgba(28,19,14," + (0.11 - j * 0.009) + ")";
        c.fillRect(
          s.x - s.w / 2 - pad,
          s.z - s.d / 2 - pad,
          s.w + pad * 2,
          s.d + pad * 2,
        );
      }
    }
    for (const s of QASR_SOLIDS) {
      if (s.kind !== "arch") continue;
      c.fillStyle = "rgba(28,25,22,.21)";
      c.fillRect(s.x - s.w / 2, s.z - s.d / 2, s.w, s.d);
    }
  },1024)
  tex.flipY=true
  const mesh=new T.Mesh(new T.PlaneGeometry(100,100),new T.MeshBasicMaterial({
    map:tex,transparent:true,opacity:.8,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  }))
  mesh.rotation.x=-Math.PI/2
  mesh.position.y=.027
  mesh.name='qasr-contact-shade'
  scene.add(mesh)
}
// The three central interiors are readable from the entrances. Their painted
// wall panels and ceiling fixtures share the city's existing material batches.
function coveredRooms(art: CityArt) {
  const brass = 0xb88b53,
    ivory = 0xf2dab0,
    walnut = 0x5d3925;
  const pendant = (x: number, y: number, z: number, accent: number) => {
    art.cylinder(x, y - 0.12, z, 0.026, 0.026, 0.24, 6, "dark", walnut);
    art.cylinder(x, y - 0.28, z, 0.07, 0.208, 0.12, 8, "trim", brass);
    art.cylinder(x, y - 0.46, z, 0.172, 0.122, 0.255, 8, "trim", accent);
    art.cylinder(x, y - 0.63, z, 0.155, 0.026, 0.095, 8, "trim", brass);
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8;
      art.box(
        x + 0.15 * Math.sin(a),
        y - 0.46,
        z + 0.15 * Math.cos(a),
        0.018,
        0.28,
        0.018,
        "dark",
        walnut,
        a,
      );
    }
  };
  // Recessed scalloped fanlights, cedar lattice and glazed tile dados.
  function niche(x: number, z: number, angle: number, accent: number) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    function trim(
      dx: number,
      y: number,
      d: number,
      w: number,
      h: number,
      t: number,
      color: number,
      roll = 0,
    ) {
      art.box(
        x + c * dx + s * d,
        y,
        z - s * dx + c * d,
        w,
        h,
        t,
        "trim",
        color,
        angle,
        roll,
      );
    }
    trim(0, 1.56, 0.026, 1.48, 1.15, 0.023, 0x293332);
    const fan = new T.CircleGeometry(0.74, 22, 0, Math.PI);
    fan.rotateY(angle);
    fan.translate(x + 0.038 * s, 2.13, z + 0.038 * c);
    art.add(fan, "dark", 0x293332);
    for (const side of [-1, 1])
      trim(0.78 * side, 1.55, 0.058, 0.103, 1.2, 0.085, ivory);
    for (let i = 0; i < 15; i++) {
      const a = (Math.PI * (i + 0.5)) / 15;
      trim(
        0.78 * Math.cos(a),
        2.13 + 0.78 * Math.sin(a),
        0.067,
        0.133,
        0.16,
        0.076,
        i % 2 ? ivory : accent,
        a,
      );
      trim(
        0.4 * Math.cos(a),
        2.13 + 0.4 * Math.sin(a),
        0.054,
        0.66,
        0.027,
        0.023,
        brass,
        a,
      );
    }
    for (let i = -4; i <= 4; i++)
      trim(0.16 * i, 1.57, 0.052, 0.04, 1.13, 0.038, walnut);
    for (const y of [1.01, 1.24, 1.89, 2.13])
      trim(0, y, 0.07, 1.5, 0.045, 0.055, brass);
    trim(0, 0.955, 0.067, 1.75, 0.081, 0.15, ivory);
    trim(0, 0.52, 0.028, 1.65, 0.71, 0.043, accent);
    for (let i = -2; i <= 2; i++) {
      trim(i * 0.32, 0.52, 0.056, 0.205, 0.205, 0.024, ivory, Math.PI / 4);
      trim(i * 0.32, 0.52, 0.075, 0.121, 0.121, 0.022, accent);
    }
  }
  // A workshop dial above the crates, inlaid in the west wall. The two
  // hands have different lengths and are raised above the hour markers.
  function dial(x: number, y: number, z: number, r: number, clock: boolean) {
    const facing = clock ? 1 : -1;
    const dark = clock ? 0x193a40 : 0x813622;
    const light = clock ? 0x79a39a : 0xcf893f;
    function disc(radius: number, forward: number, color: number) {
      const shape = new T.CircleGeometry(radius * r, 36);
      shape.rotateY(facing * Math.PI / 2);
      shape.translate(x + facing * forward, y, z);
      art.add(shape, "trim", color);
    }
    function bar(
      angle: number,
      radial: number,
      forward: number,
      length: number,
      width: number,
      color: number,
    ) {
      art.box(
        x + facing * forward,
        y + r * radial * Math.sin(angle),
        z - r * radial * Math.cos(angle),
        r * length,
        r * width,
        0.017,
        "trim",
        color,
        Math.PI / 2,
        angle,
      );
    }
    disc(1, 0.018, walnut);
    disc(0.956, 0.022, brass);
    disc(0.911, 0.026, dark);
    disc(0.79, 0.03, light);
    disc(0.749, 0.033, dark);
    const repeats = clock ? 12 : 8;
    for (let i = 0; i < repeats; i++) {
      const a = (i * tau) / repeats;
      bar(a, 0.85, 0.047, 0.09, 0.046, brass);
      bar(a, 0.6, 0.047, clock ? 0.19 : 0.25, clock ? 0.054 : 0.135, ivory);
      if (!clock) bar(a + Math.PI / 8, 0.49, 0.05, 0.33, 0.06, brass);
      if (clock)
        for (let k = 1; k < 5; k++)
          bar(a + (k * tau) / 60, 0.69, 0.044, 0.055, 0.021, light);
    }
    if (clock) {
      bar(2.44, 0.22, 0.07, 0.63, 0.079, ivory);
      bar(0.38, 0.298, 0.092, 0.818, 0.046, brass);
    } else {
      disc(0.33, 0.078, light);
      disc(0.24, 0.083, dark);
    }
    disc(0.084, 0.106, ivory);
  }
  dial(-11.85, 1.98, -15.88, 1.006, true);
  dial(7.75, 2.38, 6.83, 0.891, false);
  for (const z of [-18.16, -13.68]) {
    art.box(-11.816, 1.86, z, 0.052, 1.97, 1.57, "cedar", walnut);
    art.box(-11.78, 1.86, z, 0.04, 1.85, 1.46, "trim", 0x285657);
    for (let k = 0; k < 8; k++) {
      art.box(
        -11.75,
        1.11 + k * 0.214,
        z,
        0.035,
        0.038,
        1.39,
        "cedar",
        0xc68a54,
      );
    }
    for (const edge of [-1, 1])
      art.box(
        -11.737,
        1.86,
        z + 0.51 * edge,
        0.043,
        1.76,
        0.062,
        "cedar",
        walnut,
      );
  }

  for (const x of [8.52, 10.68, 12.84]) niche(x, -20.45, 0, 0x9c4631);
  for (let i = 0; i < 5; i++) {
    art.box(-8.8, 3.23, -18.68 + 2.03 * i, 6.12, 0.21, 0.177, "cedar", walnut);
    art.box(7.62 + 1.55 * i, 3.235, -16.2, 0.17, 0.2, 8.52, "cedar", 0x885834);
    art.box(7.1, 3.88, 5.97 + i * 1.52, 6.34, 0.22, 0.16, "cedar", walnut);
  }
  for (const z of [-18.68, -14.62, -10.56]) pendant(-9.9, 3.15, z, 0x7bc2b5);
  for (const x of [9.17, 12.27]) pendant(x, 3.15, -18.92, 0xffc777);
  for (const z of [6, 9, 12]) pendant(7.1, 3.8, z, 0xe89c4c);
  // Ochre runners mark the two turns on the raised saffron landing.
  for (const sign of [-1, 1]) {
    const x = 7.1 + sign * 0.52;
    art.box(x, 0.728, 9, 0.087, 0.009, 7.36, "trim", 0xb67033);
    for (let i = 0; i < 14; i++)
      art.box(
        x - sign * 0.16,
        0.73,
        5.63 + i * 0.51,
        0.13,
        0.009,
        0.13,
        "trim",
        0x71412d,
        Math.PI / 4,
      );
  }
  // A pair of patinated copper cupolas breaks the customs roofline.
  for (const [x, r] of [
    [9, 1.24],
    [12.68, 0.88],
  ]) {
    art.cylinder(x, 6.44, -17.5, r, r, 0.88, 16, "limestone", 0xdfbe93);
    art.cylinder(x, 6.88, -17.5, r + 0.12, r + 0.04, 0.135, 16, "trim", brass);
    const cap = new T.SphereGeometry(r, 20, 8, 0, tau, 0, Math.PI / 2);
    cap.scale(1, 0.95, 1);
    cap.translate(x, 6.94, -17.5);
    art.add(cap, "trim", 0x40716b);
    art.cylinder(
      x,
      7.06 + 0.95 * r,
      -17.5,
      0.017,
      0.106,
      0.47,
      8,
      "trim",
      brass,
    );
  }
}

function districtArt(art: CityArt) {
  coveredRooms(art);
  overhead(art,new V(-5.3,5.86,-14.5),new V(6.7,5.46,-18.95),1.14)
  overhead(art,new V(-5.3,5.42,-11.9),new V(3.96,5.43,5.5),1.31)
  overhead(art,new V(-2.6,4.12,8),new V(4,5.7,11.3),.84)
  overhead(art,new V(-18,4.52,-16.3),new V(-26.1,5.4,-15.73),.92)
  overhead(art,new V(14.5,5.77,-19.8),new V(24.34,6.42,-21.54),1.38)
  overhead(art,new V(-2.46,5.27,-23.36),new V(8.13,4.97,-26.12),.9)
  overhead(art,new V(-10.23,4.84,39.66),new V(6.31,4.34,34.8),.75)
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
 * by the art pass. Geometry is original; PBR surfaces credited separately. */
export class QasrMap {
  surfaces = new Map<number, Surface>();
  targets: { mesh: T.Mesh; collider: R.Collider }[] = [];
  sun = new T.DirectionalLight(0xfff1de, 3.48);
  constructor(scene: T.Scene, world: R.World) {
    const art = new CityArt(scene);
    scene.fog = new T.Fog(0xc9ccd1, 17, 93);
    sky(scene);
    scene.add(new T.HemisphereLight(0xc0daff, 0xdebaa1, 0.91), this.sun);
    scene.environmentIntensity = 0.219;
    this.sun.position.set(-48, 47, 61);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, {
      left: -64,
      right: 64,
      top: 61,
      bottom: -61,
      near: 0.2,
      far: 190,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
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
    const groundArt = new T.PlaneGeometry(206, 206, 24, 24);
    groundArt.rotateX(-Math.PI / 2);
    art.add(groundArt, "sand", tint.dust);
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
      const crateCover =
        s.kind === "cover" &&
        !/-(planter|vats|jars)$/.test(s.id) &&
        !["ct-cover-w", "t-cover-e"].includes(s.id);
      this.surfaces.set(c.handle, crateCover ? "wood" : "stone");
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
        p.y || p.id.includes("platform") ? "paving" : "cobbles",
        i % 3 === 0 ? 0xf3deca : 0xfff5e1,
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
              : 0xc3b7aa;
      if (s.kind === "cover") {
        if (streetCover(art, s)) continue;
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
      const districtColor =
        s.id.startsWith("indigo") || s.id.startsWith("canal-")
          ? 0xb0b9ba
          : s.id.startsWith("arcade") || s.id.startsWith("caravan-")
            ? 0xd1ae92
            : s.id.startsWith("bathhouse")
              ? 0xc1bba4
              : color;
      const plastered =
        s.kind !== "step" &&
        s.kind !== "terrace" &&
        s.kind !== "well" &&
        s.kind !== "column" &&
        s.kind !== "arch" &&
        s.kind !== "wall" &&
        (variation < 0.79 ||
          s.id === "gatehouse-east" ||
          s.id.startsWith("bathhouse"));
      const upper = s.kind === "arch" && s.h > 2 && s.id.endsWith("-roof");
      const surface: Finish = s.id.startsWith("ridge-")
        ? "rubble"
        : s.id === "saffron-roof" || (plastered && s.x > 12 && variation < 0.4)
          ? "clay"
          : upper || plastered
            ? "plaster"
            : s.kind === "wall" || s.kind === "building"
              ? "limestone"
              : "stone";
      const tintColor =
        surface === "rubble" || surface === "limestone"
          ? 0xe6e1d9
          : surface === "clay"
            ? 0xead6c9
            : districtColor;
      art.box(s.x, y + s.h / 2, s.z, s.w, s.h, s.d, surface, tintColor);
      if (upper) {
        upperStorey(art, s, s.id === "customs-roof" ? tint.terra : tint.teal);
        continue;
      }
      if (/^(clock|customs|saffron)-/.test(s.id) && s.kind === "wall") {
        art.box(
          s.x,
          0.44,
          s.z,
          s.w + 0.024,
          0.88,
          s.d + 0.024,
          "rubble",
          0xc7b29b,
        );
        art.box(
          s.x,
          0.91,
          s.z,
          s.w + 0.049,
          0.084,
          s.d + 0.049,
          "trim",
          s.x > 0 ? tint.terra : tint.teal,
        );
        continue;
      }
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
      utilities(art, s, Math.floor(variation * 1000));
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
      [2.4, -40.0],
    ].entries())
      palm(art, p[0], p[1], 0, 5.9 + (i % 3) * 0.65, 130 + i * 19);
    // Continuous eroded desert skyline beyond the playable perimeter; avoid
    // the repeated faceted cone silhouettes of the early graybox.
    const ridge = new T.BufferGeometry(),
      rp: number[] = [],
      ru: number[] = [],
      ri: number[] = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * tau,
        h =
          4.5 +
          2.6 * Math.sin(a * 3 + 1.6) +
          1.2 * Math.sin(a * 8 - 0.4) +
          0.75 * Math.sin(a * 19);
      for (const [radius, height] of [
        [73, 0],
        [83, Math.max(1.7, h)],
        [99, 0],
      ]) {
        rp.push(Math.cos(a) * radius, height, Math.sin(a) * radius);
        ru.push(i / 128, height / 8);
      }
      if (i)
        for (let k = 0; k < 2; k++) {
          const a = i * 3 + k,
            b = a - 3;
          ri.push(b, a, a + 1, b, a + 1, b + 1);
        }
    }
    ridge.setAttribute("position", new T.Float32BufferAttribute(rp, 3));
    ridge.setAttribute("uv", new T.Float32BufferAttribute(ru, 2));
    ridge.setIndex(ri);
    ridge.computeVertexNormals();
    art.add(ridge, "sand", 0xbba68c);
    districtArt(art);
    // Cloth lines between buildings, with a parabolic sag and uneven hems.
    for (const [x0, z0, x1, z1, y] of [
      [-5.22, -12.3, 6.45, -14.5, 5.62],
      [-9.74, 16.9, 0.51, 18.3, 4.52],
      [-5.21, -21.6, 8.52, -25.1, 5.1],
    ]) {
      const onLine = (t: number) =>
        new V(x0 + (x1 - x0) * t, y - 2.37 * t * (1 - t), z0 + (z1 - z0) * t);
      art.add(
        new T.TubeGeometry(
          new T.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(onLine)),
          14,
          0.019,
          5,
          false,
        ),
        "dark",
        0x35312d,
      );
      for (let j = 0; j < 5; j++) {
        const canvas = new T.PlaneGeometry(1, 1, 7, 5);
        const pts = canvas.attributes.position;
        const height = 0.6 + rng() * 0.53;
        for (let v = 0; v < pts.count; v++) {
          const u = pts.getX(v),
            fall = 0.5 - pts.getY(v),
            at = onLine(0.23 + j * 0.122 + u * 0.094);
          pts.setXYZ(
            v,
            at.x + 0.1 * fall,
            at.y - fall * height,
            at.z +
              fall * 0.26 +
              Math.sin(17 * u + fall) * (0.03 + 0.037 * fall),
          );
        }
        canvas.computeVertexNormals();
        art.add(
          canvas,
          "cloth",
          [0xcfc0a7, 0x805549, 0x736855, 0xb3ada1, 0x526265][j],
          true,
        );
      }
    }
    art.finish();
    groundOcclusion(scene);
    label(scene, "← A", 2.26, 1.66, -26.36, "#f8ae68", Math.PI, false);
    label(scene, "B →", 0.34, 1.66, -26.36, "#83d6e5", Math.PI, false);
    label(scene, "← B", -2.35, 1.56, 13.775, "#83d6e5", 0, false);
    label(scene, "A →", -0.47, 1.56, 13.775, "#f8ae68", 0, false);
    label(scene, "B", -5.19, 1.62, -12.1, "#83d6e5", Math.PI / 2, false);
    label(scene, "A", 6.53, 1.62, -16.8, "#f8ae68", -Math.PI / 2, false);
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
