// Offline art-only simplification of the two current NPC-class visual props.
// The imported, licensed geometry remains the source. This has no gameplay,
// animation-controller, or physical-model simulation.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

Object.assign(globalThis, { FileReader: class {
  async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend?.() }
} })
await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready])
const dir = 'public/third-party/weapons'
const out = dir + '/npc'
mkdirSync(out, { recursive: true })
const sourceManifest = JSON.parse(readFileSync(dir+'/manifest.json','utf8'))
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const exporter = new GLTFExporter()
const records = []
const material = new T.MeshStandardMaterial({vertexColors:true, roughness:.74, metalness:.24, name:'npc-art-finish'})

function floatAttr(attr, count, fallback) {
  const result = new Float32Array(count*3)
  for(let i=0;i<count;i++)result.set(attr
    ? [attr.getX(i), attr.getY(i), attr.getZ(i)] : fallback, i*3)
  return new T.Float32BufferAttribute(result,3)
}

for (const id of ['ak47','usp']) {
  const input = readFileSync(dir+'/'+id+'.glb')
  const {scene} = await loader.parseAsync(input.buffer.slice(input.byteOffset,input.byteOffset+input.byteLength),'')
  const original=scene.getObjectByName(id)
  if(!original)throw Error('Missing source art '+id)
  original.updateWorldMatrix(true,true)
  const root=new T.Group();root.name=id
  root.userData.visualSupport = original.userData.visualSupport
  const bins={body:[],mag:[]}
  original.traverse(node=>{
    if(!(node instanceof T.Mesh)||!node.geometry.getAttribute('position'))return
    const g=new T.BufferGeometry(), p=node.geometry.getAttribute('position')
    g.setAttribute('position',floatAttr(p,p.count,[0,0,0]))
    const color=floatAttr(node.geometry.getAttribute('color'),p.count,[.10,.10,.10])
    // Keep source color differences visible, subdue high-contrast specks at
    // world-view distance.
    for(let i=0;i<color.count;i++){
      const r=color.getX(i),g=color.getY(i),b=color.getZ(i),lum=.2126*r+.7152*g+.0722*b
      const f=lum>.26?.26/lum:1;color.setXYZ(i,r*f,g*f,b*f)
    }
    g.setAttribute('color',color)
    if(node.geometry.index)g.setIndex(node.geometry.index.clone())
    g.applyMatrix4(node.matrixWorld)
    const expanded=g.index?g.toNonIndexed():g
    if(expanded!==g)g.dispose()
    let part='body'
    for(let n=node;n&&n!==original;n=n.parent)if(n.name==='mag')part='mag'
    bins[part].push(expanded)
  })
  let triangles=0
  for (const [part, geometries] of Object.entries(bins)) {
    if(!geometries.length)continue
    const merged=mergeGeometries(geometries,false)
    geometries.forEach(g=>g.dispose())
    const indexed=mergeVertices(merged,.035)
    merged.dispose()
    const pos=indexed.getAttribute('position'), col=indexed.getAttribute('color')
    const indices=new Uint32Array(indexed.index.array)
    const target=Math.min(indices.length,part==='mag'?360*3:1700*3)
    let [reduced]=MeshoptSimplifier.simplify(indices,pos.array,3,target,.065,['Permissive','Prune'])
    if(reduced.length>target*1.3)[reduced]=MeshoptSimplifier.simplifySloppy(indices,pos.array,3,null,target,.14)
    const remap=new Map(),vertices=[],colors=[],f=[]
    for(const i of reduced){
      let n=remap.get(i)
      if(n===undefined){
        n=vertices.length/3;remap.set(i,n)
        vertices.push(pos.getX(i),pos.getY(i),pos.getZ(i))
        colors.push(col.getX(i),col.getY(i),col.getZ(i))
      }
      f.push(n)
    }
    if(!f.length)throw Error('Empty NPC visual part '+id)
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(f);g.computeVertexNormals();g.computeBoundingBox()
    const group = part==='body'?root:new T.Group()
    if(part==='mag'){
      const center=g.boundingBox.getCenter(new T.Vector3())
      g.translate(-center.x,-center.y,-center.z);group.name='mag';group.position.copy(center);root.add(group)
    }
    group.add(new T.Mesh(g,material));triangles+=f.length/3;indexed.dispose()
  }
  if(triangles>2700)throw Error('NPC visual face budget exceeded '+id+' '+triangles)
  const binary=new Uint8Array(await exporter.parseAsync(root,{binary:true,trs:true}))
  writeFileSync(out+'/'+id+'.glb',binary)
  const source=sourceManifest.assets.find(x=>x.id===id)
  records.push({
    id,file:id+'.glb',triangles,bytes:binary.length,
    sha256:createHash('sha256').update(binary).digest('hex'),
    source:source.source,author:source.author,license:source.license,licenseUrl:source.licenseUrl,
    adaptedFrom:source.file,adaptedSha256:source.sha256,
    changes:'Offline simplification of existing licensed exterior game art for distant NPC rendering; original game pose preserved and static geometry only.',
  })
}
writeFileSync(out+'/manifest.json',JSON.stringify({assets:records},null,2)+'\n')
console.log(records.map(r=>r.id+': '+r.triangles+' triangles, '+r.bytes+' bytes').join('\n'))
