import initOC from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import {setOC, Plane, sketchRectangle, sketchCircle, draw} from 'replicad';
import {polygonPoints,profileTypes} from './profiles.js';
export async function initialize(){setOC(await initOC({locateFile:()=>wasmUrl}));}
export const planes={XY:{origin:[0,0,0],x:[1,0,0],n:[0,0,1]},XZ:{origin:[0,0,0],x:[1,0,0],n:[0,-1,0]},YZ:{origin:[0,0,0],x:[0,1,0],n:[1,0,0]}};
const round=x=>Math.round(x*1e5)/1e5;
const arr=v=>{let a=v.toTuple();v.delete();return a};
const plus=(a,b,k=1)=>a.map((v,i)=>v+k*b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function facePlane(face){
 if(face.geomType!=='PLANE')throw Error('Choisir une face plane.');
 const origin=arr(face.center),n=arr(face.normalAt()),ref=Math.abs(n[0])<.9?[1,0,0]:[0,1,0],dot=ref.reduce((s,v,i)=>s+v*n[i],0),x=plus(ref,n,-dot),l=Math.hypot(...x);
 return {origin,x:x.map(v=>v/l),n};
}
export function edgeSignature(e){const a=arr(e.startPoint).map(round),b=arr(e.endPoint).map(round),m=arr(e.pointAt(.5)).map(round);return JSON.stringify([e.geomType,[a,b].sort((a,b)=>String(a).localeCompare(String(b))),m,round(e.length)])}
export function edgeDescriptors(shape){const edges=shape.edges;try{return edges.map(e=>({id:e.hashCode,key:edgeSignature(e)}))}finally{edges.forEach(e=>e.delete())}}
export function faceDescriptors(shape){const faces=shape.faces;try{return faces.map(f=>({id:f.hashCode,plane:f.geomType==='PLANE'?facePlane(f):null}))}finally{faces.forEach(f=>f.delete())}}
function makeProfileSketch(profile,plane){
 if(profile.type==='circle')return sketchCircle(profile.w/2,{plane});
 if(profile.type==='rectangle')return sketchRectangle(profile.w,profile.d,{plane});
 const [first,...rest]=polygonPoints(profile);
 const pen=draw(first);
 for(const point of rest)pen.lineTo(point);
 return pen.close().sketchOnPlane(plane);
}

function tool(op){
 const {plane,profile,depth,mode}=op;
 if(!plane||![...plane.origin,...plane.x,...plane.n].every(Number.isFinite))throw Error('Plan invalide.');
 if(op.kind==='extrude'&&(!Number.isFinite(depth)||depth<=0))throw Error('Profondeur invalide.');
 if(!profile||![profile.u,profile.v,profile.w,profile.d].every(Number.isFinite)||profile.w<=0||profile.d<=0||!profileTypes.includes(profile.type))throw Error('Cotes d’esquisse invalides.');
 const y=cross(plane.n,plane.x),origin=plus(plus(plane.origin,plane.x,profile.u),y,profile.v);
 let axisDirection,axisOrigin;
 if(op.kind==='revolve'){
  const {axis,offset,angle}=op;
  if(!['u','v'].includes(axis)||!Number.isFinite(offset))throw Error('Axe de révolution invalide.');
  if(!Number.isFinite(angle)||angle<=0||angle>360)throw Error('Choisis un angle supérieur à 0° et inférieur ou égal à 360°.');
  const alongU=axis==='u';
  const center=alongU?profile.v:profile.u;
  const span=alongU&&profile.type!=='circle'?profile.d:profile.w;
  if(Math.abs(center-offset)<span/2-1e-7)throw Error('L’axe traverse le profil. Déplace l’axe ou l’esquisse pour le placer au bord ou à l’extérieur.');
  axisDirection=alongU?plane.x:y;
  axisOrigin=plus(plane.origin,alongU?y:plane.x,offset);
 }
 const direction=op.direction??'default';
 if(op.kind==='extrude'&&!['default','reverse','symmetric'].includes(direction))throw Error('Sens d’extrusion invalide.');
 const symmetric=op.kind==='extrude'&&direction==='symmetric';
 const start=symmetric?plus(origin,plane.n,-depth/2):origin;
 const p=new Plane(start,plane.x,plane.n);
 try{const sk=makeProfileSketch(profile,p);if(op.kind==='extrude')return sk.extrude(symmetric?depth:depth*(mode==='cut'?-1:1)*(direction==='reverse'?-1:1));
  try{return sk.revolve(axisDirection,{origin:axisOrigin,angle:op.angle})}
  catch{sk.delete();throw Error('Révolution impossible. Vérifie l’axe et le profil.')}}finally{p.delete()}
}
function unfinishedEdge(key, originalEdges) {
 const exact=originalEdges.filter(edge=>edge.key===key);
 if(exact.length) return exact.length===1?exact[0]:null;

 const [type, endpoints]=JSON.parse(key);
 if(type!=='LINE') return null;
 const candidates=originalEdges.filter(({key:originalKey})=>{
  const [originalType,[start,end]]=JSON.parse(originalKey);
  if(originalType!=='LINE') return false;
  const direction=plus(end,start,-1);
  const length=Math.hypot(...direction);
  if(length<1e-4) return false;
  const unit=direction.map(value=>value/length);
  return endpoints.every(point=>{
   const offset=plus(point,start,-1);
   const distance=offset.reduce((sum,value,i)=>sum+value*unit[i],0);
   return distance>=-1e-4&&distance<=length+1e-4&&Math.hypot(...plus(offset,unit,-distance))<=1e-4;
  });
 });
 return candidates.length===1?candidates[0]:null;
}

function retryFilletRun(ops, index) {
 let start=index;
 while(start>0&&ops[start-1].kind==='fillet') start--;
 if(start===index) return null;

 const base=rebuild(ops.slice(0,start));
 try {
  const edges=edgeDescriptors(base);
  const radii=new Map();
  for(const {edges:keys,size} of ops.slice(start,index+1)){
   for(const key of new Set(keys)){
    const edge=unfinishedEdge(key,edges);
    if(!edge||radii.has(edge.id)) return null;
    radii.set(edge.id,size);
   }
  }
  return base.fillet(edge=>radii.get(edge.hashCode)??0);
 } finally {
  base.delete();
 }
}

export function rebuild(ops){
 let shape=null;
 try{
 for(const [index,op] of ops.entries()){
  let next;
  if(op.kind==='extrude'||op.kind==='revolve'){
   if(!['add','cut'].includes(op.mode)||(!shape&&op.mode==='cut'))throw Error('Créer un corps avant de découper.');
   const t=tool(op);
   if(!shape)next=t;else{try{next=op.mode==='cut'?shape.cut(t):shape.fuse(t)}finally{t.delete()}}
  }else if(op.kind==='fillet'||op.kind==='chamfer'){
   if(!shape||!Number.isFinite(op.size)||op.size<=0)throw Error('Dimension de finition invalide.');
   const es=edgeDescriptors(shape),wanted=new Set(op.edges),chosen=es.filter(e=>wanted.has(e.key));
   if(!wanted.size||chosen.length!==wanted.size)throw Error('Arêtes modifiées ou ambiguës : sélectionner de nouveau après modification de la géométrie.');
   const ids=new Set(chosen.map(e=>e.id));
   try {
    next=shape[op.kind](op.size,f=>f.when(({element})=>ids.has(element.hashCode)));
   } catch {
    if(op.kind==='fillet'){
     // Rebuild the corner together when a trimmed edge cannot be rounded on its own.
     try { next=retryFilletRun(ops,index); } catch { /* The kernel rejected the combined corner. */ }
    }
    if(!next) throw Error(op.kind==='fillet'
     ? 'Congé impossible sur cette sélection. Essaie un rayon plus petit ou sélectionne une arête vive.'
     : 'Chanfrein impossible sur cette sélection. Vérifie les arêtes et la distance.');
   }
  }else throw Error('Opération inconnue.');
  if(!next||next.isNull)throw Error('Le noyau a retourné un volume vide.');
  if(shape&&shape!==next)shape.delete();shape=next;
 }
 return shape;
 }catch(e){if(shape)shape.delete();throw e}
}
