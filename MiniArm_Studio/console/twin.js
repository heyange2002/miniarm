const $=id=>document.getElementById(id),T=THREE,V=(...a)=>new T.Vector3(...a),D=Math.PI/180;
const twin=(()=>{
 let stage=$('stage'),r,scene=new T.Scene(),camera=new T.OrthographicCamera(-300,300,300,-300,1,5000),root=new T.Group(),g=[],zoom=1,az=-1.04,el=.35,ctr=V(0,0,103),dirty=true,dots=[],show=false,screen=false,loaded=false,prev=[],fallback=false,canvas,ctx;
 camera.up.set(0,0,1);scene.add(root);
 // V4 meshes are in link-local frames. The wrist points down at 270°.
 const pitch=[0,-1,0];
 const longRig=[
  {k:'base',p:-1,l:[0,0,0]},
  {k:'frame',p:0,l:v4.shoulder,a:[0,0,1],src:0},
  {k:'upper',p:1,l:[0,0,0],a:pitch,src:1,offset:135},
  {k:'fore',p:2,l:[v4.upper,0,0],a:pitch,src:2,offset:80},
  {k:'wrist',p:3,l:[v4.fore,0,0],a:pitch,src:3,offset:67-270},
  {k:'tool',p:4,l:[0,0,0],a:[0,0,-1],src:4},
  {k:'left',p:5,l:[18,-16,-136],a:[-1,0,0],src:5},
  {k:'right',p:5,l:[18,16,-136],a:[1,0,0],src:5},
  {k:'input',p:1,l:[58.44612108,0,0],a:pitch,src:1,mul:3},
  {k:'elbowInput',p:2,l:[v4.upper-52.75037754,0,0],a:pitch,src:2,mul:2},
  ...['receiver','shoe','pin','detent'].map(k=>({k,p:5,l:[0,0,0]}))
 ];
 function assemble(links){
  const nodes=links.map(()=>new T.Group());
  links.forEach(({l,p},i)=>{
   nodes[i].position.set(...l);
   (p<0?root:nodes[p]).add(nodes[i]);
  });
  return nodes;
 }
 const models={V3S:assemble(rig),V4:assemble(longRig)};
 const floor=new T.Group();
 const block=new T.Mesh(new T.BoxGeometry(20,20,20),new T.MeshStandardMaterial({color:0x009c8b}));
 scene.add(floor,block);
 let isV4=true,links=longRig,previousSample;
 const tcp=V(),track=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x008d83}));scene.add(track);track.frustumCulled=false;track.visible=false;
 function project(v){let p=v.clone().project(camera);return [(p.x+1)*stage.clientWidth/2,(1-p.y)*stage.clientHeight/2]}
 function redraw(){
  let w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
  if(r){r.setSize(w,h,false)}else if(canvas){canvas.width=w;canvas.height=h}
  const half=(isV4?Math.max(338,408*h/w):Math.max(317,292*h/w))/zoom;
  Object.assign(camera,{top:half,bottom:-half,left:-half*w/h,right:half*w/h});
  camera.position.copy(ctr).addScaledVector(V(Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)),1600);
  camera.lookAt(ctr);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  let axis=$('axis');axis.innerHTML=['X','Y','Z'].map((a,i)=>{let b=V().setComponent(i,1).applyQuaternion(camera.quaternion.clone().invert()),x=b.x*23,y=-b.y*23,c=['#da5552','#108776','#377ac6'][i];return '<path stroke="'+c+'" stroke-width="2" d="M35 35l'+x+' '+y+'"/><text font-family="monospace" text-anchor="middle" font-size="10" fill="'+c+'" x="'+(35+x*1.27)+'" y="'+(38+y*1.27)+'">'+a+'</text>'}).join('');dirty=true
 }
 function plain(){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  function poly(list,c,l){ctx.beginPath();list.map(project).forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=c;ctx.lineWidth=l;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke()}
  poly([[-170,-170],[170,-170],[170,170],[-170,170],[-170,-170]].map(([x,y])=>V(x,y,isV4?89:-25)),'#cc4242',10);
  poly(g.slice(0,6).map(b=>b.getWorldPosition(V())),'#314759',19);
  for(let j of [6,7])poly([g[5].getWorldPosition(V()),g[j].getWorldPosition(V()),g[j].localToWorld(isV4?V(10,0,-60):V(-44,j===6?-7:7,-31))],'#ce4845',9);
  if(isV4)poly([block.position,block.position],'#009c8b',14);
  if(show)poly(dots,'#118477',2)
 }
 async function loadModel(packed,nodes,longArm){
  const bytes=str=>Uint8Array.from(atob(str),a=>a.charCodeAt(0));
  const stream=new Blob([bytes(packed)]).stream().pipeThrough(new DecompressionStream('gzip'));
  for(const [key,color,points,indices] of await new Response(stream).json()){
   const geom=new T.BufferGeometry();
   const buffer=bytes(points).buffer;
   const positions=longArm?new Float32Array(buffer):Float32Array.from(new Int16Array(buffer),v=>v/100);
   geom.setAttribute('position',new T.BufferAttribute(positions,3));
   geom.setIndex(new T.BufferAttribute(new Uint32Array(bytes(indices).buffer),1));
   const mat=new T.MeshStandardMaterial({color,metalness:.14,roughness:.68,flatShading:true,side:T.DoubleSide});
   const index=longArm?longRig.findIndex(x=>x.k===(key==='output'?'upper':key)):key;
   nodes[index].add(new T.Mesh(geom,mat));
  }
 }
 async function init(){
  try{
   r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});r.setPixelRatio(Math.min(1.75,devicePixelRatio));canvas=r.domElement;
   scene.add(new T.HemisphereLight(0xffffff,0xcdd8e7,1.93));
   for(let [x,y,z,s]of [[5,-6,10,1.95],[-8,6,6,1.3],[-5,-3,1,.46]]){let a=new T.DirectionalLight(0xffffff,s);a.position.set(x,y,z);scene.add(a)}
   let grid=new T.GridHelper(1450,29,0xadbcc8,0xa5b3c1);grid.rotation.x=Math.PI/2;grid.position.z=-114.5;grid.material.transparent=true;grid.material.opacity=.27;floor.add(grid);
   let tile=document.createElement('canvas');tile.width=tile.height=240;let c=tile.getContext('2d');c.filter='blur(11px)';c.fillStyle='#2438496e';c.fillRect(35,35,170,170);let sh=new T.Mesh(new T.PlaneGeometry(483,483),new T.MeshBasicMaterial({map:new T.CanvasTexture(tile),transparent:true,depthWrite:false}));sh.position.z=-114.2;floor.add(sh);
   await Promise.all([loadModel(v4.packed,models.V4,true),loadModel(model64,models.V3S,false)]);
  }catch(e){console.warn(e);fallback=true;r=null;canvas=document.createElement('canvas');ctx=canvas.getContext('2d');$('modelInfo').textContent='简化骨架 · 无 WebGL 或解压支持'}
  stage.append(canvas);loaded=true;redraw();new ResizeObserver(redraw).observe(stage);
  let last=null;
  canvas.onpointerdown=e=>{last=[e.clientX,e.clientY,e.button];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(!last)return;let x=e.clientX-last[0],y=e.clientY-last[1];last=[e.clientX,e.clientY,last[2]];if(last[2]==2||e.shiftKey){let k=camera.top*2/canvas.clientHeight;ctr.add(V(-x*k,y*k,0).applyQuaternion(camera.quaternion))}else{az-=x*.008;el=Math.max(-1.5,Math.min(1.57,el+y*.007))}redraw()};
  canvas.onlostpointercapture=()=>last=null;canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onwheel=e=>{e.preventDefault();scale(e.deltaY>0?.9:1.11)}
 }
 function scale(v){zoom=Math.max(.42,Math.min(5,zoom*v));redraw()}
 function frame(a,sample){
  if(!loaded)return;
  let changed=sample!==previousSample||a.some((v,i)=>v!==prev[i]);
  if(!changed&&!dirty)return;
  if(changed){
   prev=a.slice();previousSample=sample;
   links.forEach(({a:axis,src,mul=1,offset=0,k},i)=>{
    if(!i||!axis)return;
    const value=sample&&k==='right'?sample.q[4]:a[src];
    g[i].quaternion.setFromAxisAngle(V(...axis),(offset+value*mul)*D);
   });
   if(isV4){
    const pose=sample||v4.frames[0];
    block.position.set(...pose.cube);
    const [w,x,y,z]=pose.quat;
    block.quaternion.set(x,y,z,w);
   }
  }
  root.updateMatrixWorld();let p=g[5].localToWorld(tcp.clone());
  $('xyz').textContent=['X','Y','Z'].map((n,i)=>n+' '+p.getComponent(i).toFixed(1)).join('　');
  if(show&&(!dots.length||dots.at(-1).distanceTo(p)>1)){dots.push(p);if(dots.length>420)dots.shift();track.geometry.dispose();track.geometry=new T.BufferGeometry().setFromPoints(dots);track.visible=dots.length>1}
  if(fallback)plain();else r.render(scene,camera);dirty=false
 }
 function home(a=isV4?1.98:-1.04,e=.35){
  az=a;el=e;zoom=1;
  if(isV4)ctr.set(-120,0,195);else ctr.set(0,0,103);
  redraw();
 }
 function select(model){
  isV4=model==='V4';links=isV4?longRig:rig;g=models[model];
  models.V3S[0].visible=!isV4;models.V4[0].visible=block.visible=isV4;
  floor.position.z=isV4?114:0;
  tcp.set(...(isV4?[28,0,-192]:TCP));
  if(!fallback)$('modelInfo').textContent=isV4?'Final / 220 + 240 mm':'V3S / 5 轴 + 夹爪';
  prev=[];dots=[];track.visible=false;home();
 }
 $('orbit').onclick=()=>home();$('front').onclick=()=>home(isV4?Math.PI/2:-Math.PI/2,0);$('over').onclick=()=>{home(isV4?Math.PI/2:-Math.PI/2,1.5707);zoom=isV4?1:1.25;redraw()};
 $('plus').onclick=()=>scale(1.15);$('minus').onclick=()=>scale(.88);
 $('trail').onclick=()=>{show=!show;$('trail').classList.toggle('on',show);dots=[];track.visible=false;dirty=true};
 $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('view').requestFullscreen().catch(()=>{});
 const change=quickView(v4.change);
 function showChange(){
  if(!loaded||fallback||!isV4)return false;
  change.show(Object.fromEntries(longRig.map(({k},i)=>[k,models.V4[i]])));
  return true;
 }
 select('V4');init();return {frame,select,showChange,clear(){track.visible=false;dots=[];dirty=true},tcp:()=>g[5].localToWorld(tcp.clone()).toArray()}
})();
