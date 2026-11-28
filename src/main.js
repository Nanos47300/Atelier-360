import './style.css';
import './install.js';
import {polygonPoints,profileContains} from './profiles.js';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {initialize,planes,rebuild,edgeDescriptors,faceDescriptors} from './cad.js';
const $=id=>document.getElementById(id),copy=o=>JSON.parse(JSON.stringify(o));
const viewport=$('view'),panel=$('panel'),notice=$('notice'),status=$('status'),canvas=$('sketchCanvas'),ctx=canvas.getContext('2d');
const scene=new THREE.Scene();scene.background=new THREE.Color(0xdfe4ea);
const camera=new THREE.PerspectiveCamera(42,1,.05,100000);camera.up.set(0,0,1);camera.position.set(125,-165,125);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio));viewport.append(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,0,0);controls.mouseButtons={LEFT:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.PAN};
scene.add(new THREE.HemisphereLight(0xffffff,0x657484,2.4));const sun=new THREE.DirectionalLight(0xffffff,2.0);sun.position.set(150,-100,200);scene.add(sun);
const grid=new THREE.GridHelper(1000,100,0x8597a7,0xb7c3ce);grid.rotation.x=Math.PI/2;scene.add(grid);
const axes=new THREE.AxesHelper(80);scene.add(axes);
const bodyGroup=new THREE.Group(),edgeGroup=new THREE.Group();scene.add(bodyGroup,edgeGroup);
let ops=[],solid=null,mesh=null,edgeInfo=[],faceInfo=[],selected=new Set(),state='loading',draft=null,editIndex=-1,ready=false,down=null,sketchMap=null;
const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
const sketchPreview=new THREE.LineLoop(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0x1268bd,depthTest:false,transparent:true}));
sketchPreview.visible=false;
sketchPreview.renderOrder=10;
scene.add(sketchPreview);
const modelCenter=new THREE.Vector3();
const centerMarker=new THREE.Points(
 new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),
 new THREE.PointsMaterial({color:0xe07819,size:9,sizeAttenuation:false,depthTest:false,transparent:true})
);
centerMarker.visible=false;
centerMarker.renderOrder=11;
scene.add(centerMarker);
let sketch3d=false,sketchDrag=null;
function message(s=''){notice.textContent=s}
function fmt(v){return +Number(v).toFixed(2)}
function fail(e){message('Erreur : '+(e?.message||String(e)));status.textContent='Opération refusée'}
function disposeGroup(g){for(const x of [...g.children]){x.geometry?.dispose();x.material?.dispose();g.remove(x)}}
function label(op){if(op.kind==='revolve')return (op.mode==='cut'?'Découpe par révolution ':'Révolution ')+op.angle+'°';return op.kind==='extrude'?(op.mode==='add'?'Extrusion +':'Découpe')+' '+op.depth+' mm':(op.kind==='fillet'?'Congé R':'Chanfrein ')+op.size+' mm'}
function sync(){
 const tree=$('tree'),tl=$('timeline');tree.replaceChildren();tl.replaceChildren();ops.forEach((op,i)=>{for(const root of [tree,tl]){const b=document.createElement('button');b.textContent=(i+1)+' · '+label(op);b.onclick=()=>edit(i);root.append(b)}});
 $('bodyTree').textContent=solid?'Modèle actif':'Aucun corps';for(const id of ['step','stl','fillet','chamfer'])$(id).disabled=!ready||!solid;
 $('extrude').disabled=$('revolve-tool').disabled=!ready||!draft||state!=='sketch';$('sketch').disabled=!ready;$('undo').disabled=!ready||!ops.length;
}
function renderSolid(){
 disposeGroup(bodyGroup);disposeGroup(edgeGroup);mesh=null;edgeInfo=[];faceInfo=[];selected.clear();
 centerMarker.visible=Boolean(solid);
 if(!solid){sync();return}
 const f=solid.mesh({tolerance:.05,angularTolerance:.12}),e=solid.meshEdges({tolerance:.05,angularTolerance:.12});
 edgeInfo=edgeDescriptors(solid);faceInfo=faceDescriptors(solid);
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(f.vertices,3));geometry.setIndex(f.triangles);if(f.normals.length===f.vertices.length)geometry.setAttribute('normal',new THREE.Float32BufferAttribute(f.normals,3));else geometry.computeVertexNormals();
 mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:0x819bb7,metalness:.15,roughness:.65,side:THREE.DoubleSide}));mesh.userData.groups=f.faceGroups;bodyGroup.add(mesh);
 new THREE.Box3().setFromObject(bodyGroup).getCenter(modelCenter);
 centerMarker.position.copy(modelCenter);
 for(const g of e.edgeGroups){const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(e.lines.slice(g.start*3,(g.start+g.count)*3),3));const line=new THREE.LineSegments(geom,new THREE.LineBasicMaterial({color:0x293d54}));line.userData.id=g.edgeId;edgeGroup.add(line)}
 sync();
}
function transact(next,fit=false){
 let candidate=null;try{candidate=rebuild(next);if(candidate){candidate.mesh();candidate.meshEdges()}const prev=solid;solid=candidate;ops=copy(next);if(prev)prev.delete();cancel();renderSolid();if(fit)fitView();status.textContent='Noyau CAO prêt · '+ops.length+' opération(s)';message('');return true}catch(e){if(candidate&&candidate!==solid)candidate.delete();fail(e);return false}
}
function resize(){const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();if(state==='sketch'||state==='extrude')drawSketch()}
new ResizeObserver(resize).observe(viewport);
function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera)}animate();
function fitView(dir=null){
 const box=new THREE.Box3().setFromObject(bodyGroup),c=box.isEmpty()?new THREE.Vector3():box.getCenter(new THREE.Vector3()),size=box.isEmpty()?100:box.getSize(new THREE.Vector3()).length();const v=dir?new THREE.Vector3(...dir):camera.position.clone().sub(controls.target).normalize();if(v.length()<.1)v.set(1,-1,1);
 controls.target.copy(c);camera.position.copy(c).add(v.normalize().multiplyScalar(Math.max(10,size*1.65)));camera.lookAt(c);controls.update()
}
const views={iso:[1,-1,1],top:[0,0,1],bottom:[0,0,-1],front:[0,-1,0],back:[0,1,0],left:[-1,0,0],right:[1,0,0]};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{if((state==='sketch'||state==='extrude')&&!sketch3d)return;fitView(views[b.dataset.view])});
$('fit').onclick=()=>fitView();$('grid').onclick=()=>{grid.visible=!grid.visible;axes.visible=grid.visible};
function cancel(){sketch3d=false;sketchDrag=null;sketchPreview.visible=false;state=ready?'idle':'loading';draft=null;editIndex=-1;selected.clear();$('overlay').hidden=true;controls.enabled=true;panel.innerHTML='<p>Choisis un outil dans la barre supérieure.</p>';paintEdges();sync()}
function paintEdges(){for(const l of edgeGroup.children)l.material.color.set(selected.has(l.userData.id)?0xe57d14:0x293d54)}
function choosePlane(){if(!ready)return;cancel();state='plane';panel.innerHTML='<h3>Créer une esquisse</h3><p>Sélectionne un plan d’origine ou clique sur une face plane du modèle.</p><div class="row"><button id="xy">XY</button><button id="xz">XZ</button><button id="yz">YZ</button></div><button id="cancel">Annuler</button>';for(const name of Object.keys(planes))$(name.toLowerCase()).onclick=()=>beginSketch(planes[name]);$('cancel').onclick=cancel;message('Sélectionner un plan ou une face plane.')}
function beginSketch(plane,profile={type:'rectangle',u:0,v:0,w:60,d:40},reference=null){
 state='sketch';draft={plane:copy(plane),profile:copy(profile),reference};$('overlay').hidden=false;controls.enabled=false;
 panel.innerHTML='<h3>Esquisse</h3><label>Forme<select id="shape"><option value="rectangle">Rectangle</option><option value="circle">Cercle</option><option value="triangle">Triangle</option><option value="diamond">Losange</option><option value="hexagon">Hexagone</option></select></label><label>Centre U (mm)<input id="u" type="number" step=".1"></label><label>Centre V (mm)<input id="v" type="number" step=".1"></label><label><span id="wl">Largeur</span> (mm)<input id="w" type="number" min=".1" step=".1"></label><label id="dl">Longueur (mm)<input id="d" type="number" min=".1" step=".1"></label><button id="sketch3d" type="button">Placer en 3D</button> <button id="align-center" type="button" hidden>Aligner au centre de la pièce</button> <button id="finishSketch">Terminer l’esquisse</button> <button id="revolve">Révolution</button> <button id="cancel">Annuler</button>';
 $('shape').value=profile.type;for(const k of ['u','v','w','d'])$(k).value=profile[k];
 function update(){draft.profile={type:$('shape').value,u:Number($('u').value),v:Number($('v').value),w:Number($('w').value),d:Number($('d').value)};$('wl').textContent=draft.profile.type==='circle'?'Diamètre':'Largeur';$('dl').hidden=draft.profile.type==='circle';drawSketch()}
 for(const k of ['shape','u','v','w','d'])$(k).oninput=update;$('sketch3d').onclick=()=>{sketch3d=!sketch3d;updateSketchView()};
 $('align-center').hidden=!solid;
 $('align-center').onclick=()=>{
  const center=projectModelCenter();
  if(!center)return;
  $('u').value=center[0];
  $('v').value=center[1];
  update();
 };
 updateSketchView();update();$('finishSketch').onclick=()=>{
  const existing=ops[editIndex];
  if(existing?.kind==='revolve')revolvePanel(existing);
  else extrudePanel(existing);
 };
 $('revolve').onclick=openRevolvePanel;
 $('cancel').onclick=cancel;sync()
}
function sketchBasis(){
 const x=new THREE.Vector3(...draft.plane.x);
 const normal=new THREE.Vector3(...draft.plane.n);
 return {x,y:normal.clone().cross(x),normal,origin:new THREE.Vector3(...draft.plane.origin)};
}

function projectModelCenter(){
 if(!solid)return null;
 const {x,y,origin}=sketchBasis();
 const offset=modelCenter.clone().sub(origin);
 return [offset.dot(x),offset.dot(y)].map(value=>Math.round(value*1e6)/1e6);
}

function drawCenterMark(x,y,color){
 ctx.beginPath();
 ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);
 ctx.moveTo(x,y-5);ctx.lineTo(x,y+5);
 ctx.strokeStyle=color;
 ctx.lineWidth=2;
 ctx.stroke();
}

function updateSketchView(){
 $('overlay').hidden=sketch3d;
 controls.enabled=sketch3d;
 $('sketch3d').textContent=sketch3d?'Revenir à la grille 2D':'Placer en 3D';
 message(sketch3d?'Glisse le tracé pour le déplacer ou glisse à côté pour tourner la pièce.':'Clique sur une cote pour la modifier ou sur la grille pour déplacer la forme.');
 drawSketch();
}

function drawSketchPreview(){
 const {profile:p}=draft;
 sketchPreview.visible=[p.u,p.v,p.w,p.d].every(Number.isFinite)&&p.w>0&&p.d>0;
 if(!sketchPreview.visible)return;
 const {x,y,origin}=sketchBasis();
 const outline=p.type==='circle'
  ?Array.from({length:64},(_,i)=>{
    const angle=i*2*Math.PI/64;
    return [Math.cos(angle)*p.w/2,Math.sin(angle)*p.w/2];
   })
  :polygonPoints(p);
 const points=outline.map(([u,v])=>origin.clone().addScaledVector(x,p.u+u).addScaledVector(y,p.v+v));
 sketchPreview.geometry.dispose();
 sketchPreview.geometry=new THREE.BufferGeometry().setFromPoints(points);
}

function sketchPointAt(event){
 const rect=renderer.domElement.getBoundingClientRect();
 pointer.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
 ray.setFromCamera(pointer,camera);
 const {x,y,normal,origin}=sketchBasis();
 const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,origin);
 const hit=ray.ray.intersectPlane(plane,new THREE.Vector3());
 if(!hit)return null;
 hit.sub(origin);
 return [hit.dot(x),hit.dot(y)];
}

const sketchSurface=renderer.domElement;
// Claim only drags that start inside the profile so OrbitControls gets the rest.
sketchSurface.addEventListener('pointerdown',event=>{
 if(!sketch3d||state!=='sketch'||event.button!==0||sketchDrag)return;
 const point=sketchPointAt(event);
 if(!point)return;
 const p=draft.profile;
 const du=point[0]-p.u,dv=point[1]-p.v;
 const inside=profileContains(p,du,dv);
 if(!inside)return;
 event.stopImmediatePropagation();
 sketchDrag={id:event.pointerId,du,dv};
 sketchSurface.setPointerCapture(event.pointerId);
},true);
sketchSurface.addEventListener('pointermove',event=>{
 if(sketchDrag?.id!==event.pointerId)return;
 const point=sketchPointAt(event);
 if(!point)return;
 $('u').value=fmt(point[0]-sketchDrag.du);
 $('v').value=fmt(point[1]-sketchDrag.dv);
 $('u').oninput();
});
for(const eventName of ['pointerup','pointercancel','lostpointercapture']){
 sketchSurface.addEventListener(eventName,event=>{
  if(sketchDrag?.id===event.pointerId)sketchDrag=null;
 });
}

function projectSketchFace(group,plane){
 const {position}=mesh.geometry.attributes;
 const indices=mesh.geometry.index;
 const x=new THREE.Vector3(...plane.x);
 const y=new THREE.Vector3(...plane.n).cross(x);
 const origin=new THREE.Vector3(...plane.origin);
 const point=new THREE.Vector3();
 const vertices=new Map();
 const boundary=new Map();
 const triangles=[];
 let extent=0;

 for(let i=group.start;i<group.start+group.count;i+=3){
  const ids=[indices.getX(i),indices.getX(i+1),indices.getX(i+2)];
  triangles.push(ids.map(id=>{
   if(!vertices.has(id)){
    point.fromBufferAttribute(position,id).sub(origin);
    const projected=[point.dot(x),point.dot(y)];
    vertices.set(id,projected);
    extent=Math.max(extent,...projected.map(Math.abs));
   }
   return vertices.get(id);
  }));
  ids.forEach((id,j)=>{
   const next=ids[(j+1)%3];
   const key=id<next?id+':'+next:next+':'+id;
   if(boundary.has(key))boundary.delete(key);
   else boundary.set(key,[vertices.get(id),vertices.get(next)]);
  });
 }
 return {triangles,boundary:[...boundary.values()],extent};
}

function drawSketchFace(reference,s,cx,cy){
 function trace(points){
  points.forEach(([u,v],index)=>{
   if(index===0)ctx.moveTo(cx+u*s,cy-v*s);
   else ctx.lineTo(cx+u*s,cy-v*s);
  });
 }
 ctx.beginPath();
 for(const triangle of reference.triangles){trace(triangle);ctx.closePath()}
 ctx.fillStyle='#819bb766';
 ctx.fill();
 ctx.beginPath();
 for(const edge of reference.boundary)trace(edge);
 ctx.strokeStyle='#536d87';
 ctx.lineWidth=1.5;
 ctx.stroke();
 ctx.lineWidth=1;
}

const dimensionNames={u:'Centre U',v:'Centre V',w:'Largeur',d:'Longueur'};
const dimensionButtons={};
for(const [key,name] of Object.entries(dimensionNames)){
 const button=document.createElement('button');
 button.type='button';
 button.className='sketch-dimension';
 button.id='dimension-'+key;
 button.hidden=true;
 button.onclick=()=>{
  const input=$(key);
  if(state!=='sketch'||!input)return;
  const title=key==='w'&&draft.profile.type==='circle'?'Diamètre':name;
  const entry=prompt(title+' (mm)',input.value);
  if(entry===null)return;
  const value=Number(entry.trim().replace(',','.'));
  if(!entry.trim()||!Number.isFinite(value)||(['w','d'].includes(key)&&value<=0)){
   message('Entre une cote valide en millimètres. Les dimensions doivent être positives.');
   return;
  }
  input.value=value;
  input.oninput();
  message('Clique sur une cote pour la modifier ou sur la grille pour déplacer la forme.');
 };
 $('overlay').append(button);
 dimensionButtons[key]=button;
}

function drawDimension(key,a,b,line,vertical,text,width,height){
 const button=dimensionButtons[key];
 button.hidden=false;
 button.textContent=text;
 button.setAttribute('aria-label',text+' · Modifier');
 ctx.strokeStyle=key==='u'||key==='v'?'#78408a':'#244c71';
 ctx.lineWidth=1;
 ctx.beginPath();
 const edge=(value,cross)=>vertical?ctx.lineTo(cross,value):ctx.lineTo(value,cross);
 const move=(value,cross)=>vertical?ctx.moveTo(cross,value):ctx.moveTo(value,cross);
 for(const [value,anchor] of [a,b]){
  move(value,anchor);
  edge(value,line);
 }
 move(a[0],line);
 edge(b[0],line);
 const direction=Math.sign(b[0]-a[0]);
 if(Math.abs(b[0]-a[0])>=10){
  for(const [value,sign] of [[a[0],direction],[b[0],-direction]]){
   move(value+sign*5,line-3);
   edge(value,line);
   edge(value+sign*5,line+3);
  }
 }
 ctx.stroke();
 const midpoint=(a[0]+b[0])/2;
 const x=vertical?line:midpoint;
 const y=vertical?midpoint:line;
 const half=button.offsetWidth/2;
 button.style.left=Math.max(half+3,Math.min(width-half-3,x))+'px';
 button.style.top=Math.max(14,Math.min(height-16,y))+'px';
}

function drawSketchDimensions(profile,x,y,cx,cy,s,width,height){
 const circle=profile.type==='circle';
 const halfW=profile.w*s/2,halfH=(circle?profile.w:profile.d)*s/2;
 const value=number=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:4}).format(number)+' mm';
 const dimension=(key,a,b,line,vertical,text)=>drawDimension(key,a,b,line,vertical,text,width,height);
 dimension('u',[cx,cy],[x,y],y-halfH-23,false,'U '+value(profile.u));
 dimension('v',[cy,cx],[y,x],x-halfW-28,true,'V '+value(profile.v));
 dimension('w',[x-halfW,y+halfH],[x+halfW,y+halfH],y+halfH+23,false,(circle?'⌀ ':'')+value(profile.w));
 if(!circle)dimension('d',[y-halfH,x+halfW],[y+halfH,x+halfW],x+halfW+28,true,value(profile.d));
}

function drawSketch(){
 for(const button of Object.values(dimensionButtons))button.hidden=true;
 if(!draft)return;
 if(sketch3d){drawSketchPreview();return}
 sketchPreview.visible=false;
 const r=canvas.getBoundingClientRect(),W=r.width,H=r.height;if(W<1||H<1)return;const dpr=Math.min(2,devicePixelRatio);canvas.width=W*dpr;canvas.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
 const axis=$('axis')?.value,offset=$('axis-offset')?.valueAsNumber;
 const center=projectModelCenter();
 const centerExtent=center?2*Math.max(...center.map(Math.abs)):0;
 const p=draft.profile,s=Math.min(W,H)*.65/Math.max(100,centerExtent,Number.isFinite(offset)?2*Math.abs(offset):0,Math.abs(p.u)*2+p.w,Math.abs(p.v)*2+p.d,2*(draft.reference?.extent??0)),cx=W/2,cy=H/2;sketchMap={s,cx,cy};ctx.fillStyle='#e8edf2';ctx.fillRect(0,0,W,H);
 if(draft.reference)drawSketchFace(draft.reference,s,cx,cy);
 const gridSpacing=10*Math.max(1,Math.ceil(6/(10*s)));
 const step=gridSpacing*s;ctx.strokeStyle='#cbd4df';ctx.lineWidth=1;for(let x=cx%step;x<W;x+=step){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke()}for(let y=cy%step;y<H;y+=step){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
 ctx.strokeStyle='#c55858';ctx.beginPath();ctx.moveTo(0,cy);ctx.lineTo(W,cy);ctx.stroke();ctx.strokeStyle='#419859';ctx.beginPath();ctx.moveTo(cx,0);ctx.lineTo(cx,H);ctx.stroke();
 if(Number.isFinite(offset)){
  ctx.strokeStyle='#8542aa';ctx.lineWidth=2;ctx.setLineDash([7,4]);ctx.beginPath();
  if(axis==='u'){ctx.moveTo(0,cy-offset*s);ctx.lineTo(W,cy-offset*s)}
  else{ctx.moveTo(cx+offset*s,0);ctx.lineTo(cx+offset*s,H)}
  ctx.stroke();ctx.setLineDash([]);
 }
 const x=cx+p.u*s,y=cy-p.v*s;ctx.beginPath();if(p.w>0&&p.d>0&&[x,y,p.w,p.d].every(Number.isFinite)){if(p.type==='circle')ctx.arc(x,y,p.w*s/2,0,2*Math.PI);else {
  polygonPoints(p).forEach(([u,v],index)=>{
   if(index===0)ctx.moveTo(x+u*s,y-v*s);
   else ctx.lineTo(x+u*s,y-v*s);
  });
  ctx.closePath();
 }ctx.fillStyle='#5e99cd55';ctx.fill();ctx.strokeStyle='#276eac';ctx.lineWidth=2;ctx.stroke();
  drawCenterMark(x,y,'#276eac');
  if(state==='sketch')drawSketchDimensions(p,x,y,cx,cy,s,W,H);
 }
 if(center)drawCenterMark(cx+center[0]*s,cy-center[1]*s,'#be5d0d');
 ctx.fillStyle='#38495b';ctx.font='14px system-ui';ctx.fillText('Esquisse · grille '+gridSpacing+' mm',12,H-15)
}
canvas.addEventListener('pointerup',e=>{if(state!=='sketch'||!sketchMap)return;let r=canvas.getBoundingClientRect(),{s,cx,cy}=sketchMap;$('u').value=fmt((e.clientX-r.left-cx)/s);$('v').value=fmt((cy-e.clientY+r.top)/s);$('u').oninput()});
function sketchOperationPanel(title,fields,existing,readOperation){
 if(!draft)return;
 state='extrude';
 panel.innerHTML='<h3>'+title+'</h3><label>Opération<select id="mode"><option value="add">Ajouter / joindre</option><option value="cut">Retirer de la matière</option></select></label>'+fields+'<button id="apply">Appliquer</button> <button id="back">Retour à l’esquisse</button> <button id="cancel">Annuler</button>';
 $('mode').value=existing?.mode||'add';
 $('apply').onclick=()=>{
  const op={...readOperation(),plane:copy(draft.plane),profile:copy(draft.profile),mode:$('mode').value};
  const next=ops.slice();
  if(editIndex>=0)next[editIndex]=op;
  else next.push(op);
  transact(next,!solid);
 };
 $('back').onclick=()=>beginSketch(draft.plane,draft.profile,draft.reference);
 $('cancel').onclick=cancel;
 drawSketch();
 sync();
}

function extrudePanel(existing=null){
 if(!draft)return;
 sketchOperationPanel('Extrusion','<label>Sens<select id="direction"><option value="default">Habituel</option><option value="reverse">Inversé</option><option value="symmetric">Symétrique</option></select></label><label><span id="depth-label">Distance</span> (mm)<input id="depth" type="number" min=".1" step=".1"></label>',existing,
  ()=>({kind:'extrude',depth:$('depth').valueAsNumber,direction:$('direction').value}));
 $('depth').value=existing?.depth??20;
 $('direction').value=existing?.direction??'default';
 const describeDirection=()=>{
  const symmetric=$('direction').value==='symmetric';
  $('depth-label').textContent=symmetric?'Distance totale':'Distance';
  message(symmetric?'La moitié de la distance est appliquée de chaque côté de l’esquisse.':'Définir la distance, le sens et le type d’extrusion.');
 };
 $('direction').onchange=describeDirection;
 describeDirection();
}

function openRevolvePanel(){
 const existing=ops[editIndex];
 revolvePanel(existing?.kind==='revolve'?existing:null);
}

function revolvePanel(existing=null){
 if(!draft)return;
 sketchOperationPanel('Révolution','<label>Axe dans l’esquisse<select id="axis"><option value="u">Parallèle à U (horizontal)</option><option value="v">Parallèle à V (vertical)</option></select></label><label>Position de l’axe sur <span id="axis-coordinate"></span> (mm)<input id="axis-offset" type="number" step="any"></label><label>Angle (°)<input id="angle" type="number" max="360" step="any"></label>',existing,
  ()=>({kind:'revolve',axis:$('axis').value,offset:$('axis-offset').valueAsNumber,angle:$('angle').valueAsNumber}));
 $('axis').value=existing?.axis??'v';
 $('axis-offset').value=existing?.offset??0;
 $('angle').value=existing?.angle??360;
 const updateAxis=()=>{
  $('axis-coordinate').textContent=$('axis').value==='u'?'V':'U';
  drawSketch();
 };
 $('axis').onchange=updateAxis;
 $('axis-offset').oninput=updateAxis;
 updateAxis();
 message('Place l’axe au bord ou à l’extérieur du profil, puis règle l’angle.');
}
function edgeTool(kind){
 if(!solid)return;cancel();state=kind;panel.innerHTML='<h3>'+(kind==='fillet'?'Congé':'Chanfrein')+'</h3><p>Cliquer les arêtes en 3D ou utiliser la liste.</p><div class="row"><button id="all">Tout</button><button id="none">Aucune</button></div><p id="count"></p><div class="edge-list" id="edges"></div><label>'+(kind==='fillet'?'Rayon':'Distance')+' (mm)<input id="size" type="number" min=".1" step=".1" value="2"></label><button id="apply">Appliquer</button> <button id="cancel">Annuler</button>';
 $('all').onclick=()=>{selected=new Set(edgeInfo.map(e=>e.id));edgeButtons()};$('none').onclick=()=>{selected.clear();edgeButtons()};$('apply').onclick=()=>{const keys=edgeInfo.filter(e=>selected.has(e.id)).map(e=>e.key);if(!keys.length){message('Sélectionne au moins une arête.');return}transact([...ops,{kind,size:Number($('size').value),edges:keys}])};$('cancel').onclick=cancel;edgeButtons();message('Sélection multiple des arêtes.')
}
function edgeButtons(){if(!['fillet','chamfer'].includes(state))return;const root=$('edges');root.replaceChildren();edgeInfo.forEach((e,i)=>{const b=document.createElement('button');b.textContent=i+1;b.classList.toggle('active',selected.has(e.id));b.onclick=()=>toggle(e.id);root.append(b)});$('count').textContent=selected.size+' arête(s)';$('apply').disabled=!selected.size;paintEdges()}
function toggle(id){if(selected.has(id))selected.delete(id);else selected.add(id);edgeButtons()}
renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]});
renderer.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);ray.setFromCamera(pointer,camera);
 if(state==='plane'&&mesh){const hit=ray.intersectObject(mesh)[0];if(hit){const g=mesh.userData.groups.find(g=>hit.faceIndex*3>=g.start&&hit.faceIndex*3<g.start+g.count),face=faceInfo.find(f=>f.id===g?.faceId);if(face?.plane)beginSketch(face.plane,undefined,projectSketchFace(g,face.plane));else message('Choisir une face plane.')}}else if(['fillet','chamfer'].includes(state)){ray.params.Line.threshold=camera.position.distanceTo(controls.target)*.009;const hit=ray.intersectObjects(edgeGroup.children)[0];if(hit)toggle(hit.object.userData.id)}
});
function edit(i){const op=ops[i];if(op.kind!=='extrude'&&op.kind!=='revolve'){message('Pour modifier cette finition, annule-la puis sélectionne de nouveau les arêtes.');return}cancel();editIndex=i;beginSketch(op.plane,op.profile)}
function download(name,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('revolve-tool').onclick=openRevolvePanel;
$('sketch').onclick=choosePlane;$('extrude').onclick=()=>extrudePanel();$('fillet').onclick=()=>edgeTool('fillet');$('chamfer').onclick=()=>edgeTool('chamfer');
document.querySelectorAll('[data-plane]').forEach(b=>b.onclick=()=>{if(ready){cancel();beginSketch(planes[b.dataset.plane])}});
$('undo').onclick=()=>transact(ops.slice(0,-1));$('new').onclick=()=>{if(ready&&(!ops.length||confirm('Créer un projet vide sans enregistrer ?')))transact([],true)};
$('save').onclick=()=>download('projet.atelier360',new Blob([JSON.stringify({format:'atelier360',version:1,ops},null,2)],{type:'application/json'}));
$('open').onclick=()=>$('file').click();$('file').onchange=async e=>{try{if(!ready)throw Error('Noyau en cours de chargement');const o=JSON.parse(await e.target.files[0].text());if(o.format!=='atelier360'||o.version!==1||!Array.isArray(o.ops))throw Error('Format non reconnu');transact(o.ops,true)}catch(err){fail(err)}finally{e.target.value=''}};
$('step').onclick=()=>{try{if(solid)download('piece.step',solid.blobSTEP())}catch(e){fail(e)}};$('stl').onclick=()=>{try{if(solid)download('piece.stl',solid.blobSTL())}catch(e){fail(e)}};
sync();resize();
initialize().then(()=>{ready=true;cancel();status.textContent='OpenCascade prêt';message('Créer une esquisse pour commencer.');window.atelier360Ready=true}).catch(fail);
