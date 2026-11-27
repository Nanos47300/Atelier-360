import initOC from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import {setOC, Plane, sketchRectangle, sketchCircle} from 'replicad';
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
function tool(op){
 const {plane,profile,depth,mode}=op;if(!plane||![...plane.origin,...plane.x,...plane.n].every(Number.isFinite)||!Number.isFinite(depth)||depth<=0)throw Error('Plan ou profondeur invalide.');
 if(!profile||![profile.u,profile.v,profile.w,profile.d].every(Number.isFinite)||profile.w<=0||profile.d<=0||!['rectangle','circle'].includes(profile.type))throw Error('Cotes d’esquisse invalides.');
 const y=cross(plane.n,plane.x),origin=plus(plus(plane.origin,plane.x,profile.u),y,profile.v);
 const p=new Plane(origin,plane.x,plane.n);
 try{const sk=profile.type==='circle'?sketchCircle(profile.w/2,{plane:p}):sketchRectangle(profile.w,profile.d,{plane:p});return sk.extrude(mode==='cut'?-depth:depth)}finally{p.delete()}
}
export function rebuild(ops){
 let shape=null;
 try{
 for(const op of ops){
  let next;
  if(op.kind==='extrude'){
   if(!['add','cut'].includes(op.mode)||(!shape&&op.mode==='cut'))throw Error('Créer un corps avant de découper.');
   const t=tool(op);
   if(!shape)next=t;else{try{next=op.mode==='cut'?shape.cut(t):shape.fuse(t)}finally{t.delete()}}
  }else if(op.kind==='fillet'||op.kind==='chamfer'){
   if(!shape||!Number.isFinite(op.size)||op.size<=0)throw Error('Dimension de finition invalide.');
   const es=edgeDescriptors(shape),wanted=new Set(op.edges),chosen=es.filter(e=>wanted.has(e.key));
   if(!wanted.size||chosen.length!==wanted.size)throw Error('Arêtes modifiées ou ambiguës : sélectionner de nouveau après modification de la géométrie.');
   const ids=new Set(chosen.map(e=>e.id));next=shape[op.kind](op.size,f=>f.when(({element})=>ids.has(element.hashCode)));
  }else throw Error('Opération inconnue.');
  if(!next||next.isNull)throw Error('Le noyau a retourné un volume vide.');
  if(shape&&shape!==next)shape.delete();shape=next;
 }
 return shape;
 }catch(e){if(shape)shape.delete();throw e}
}
