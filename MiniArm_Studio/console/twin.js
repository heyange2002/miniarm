const $=id=>document.getElementById(id),T=THREE,V=(...a)=>new T.Vector3(...a),D=Math.PI/180;
const twin=(()=>{
 let stage=$('stage'),r,scene=new T.Scene(),camera=new T.OrthographicCamera(-300,300,300,-300,1,5000),root=new T.Group(),g=[],zoom=1,az=-1.04,el=.35,ctr=V(0,0,103),dirty=true,dots=[],show=false,screen=false,loaded=false,prev=[],fallback=false,canvas,ctx;
 camera.up.set(0,0,1);scene.add(root);
 for(let x of rig){let b=new T.Group();b.position.set(...x.l);(x.p<0?root:g[x.p]).add(b);g.push(b)}
 const tcp=V(...TCP),track=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x008d83}));scene.add(track);track.frustumCulled=false;track.visible=false;
 function project(v){let p=v.clone().project(camera);return [(p.x+1)*stage.clientWidth/2,(1-p.y)*stage.clientHeight/2]}
 function redraw(){
  let w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
  if(r){r.setSize(w,h,false)}else if(canvas){canvas.width=w;canvas.height=h}
  const half=Math.max(317,292*h/w)/zoom;
  Object.assign(camera,{top:half,bottom:-half,left:-half*w/h,right:half*w/h});
  camera.position.copy(ctr).addScaledVector(V(Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)),1600);
  camera.lookAt(ctr);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  let axis=$('axis');axis.innerHTML=['X','Y','Z'].map((a,i)=>{let b=V().setComponent(i,1).applyQuaternion(camera.quaternion.clone().invert()),x=b.x*23,y=-b.y*23,c=['#da5552','#108776','#377ac6'][i];return '<path stroke="'+c+'" stroke-width="2" d="M35 35l'+x+' '+y+'"/><text font-family="monospace" text-anchor="middle" font-size="10" fill="'+c+'" x="'+(35+x*1.27)+'" y="'+(38+y*1.27)+'">'+a+'</text>'}).join('');dirty=true
 }
 function plain(){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  function poly(list,c,l){ctx.beginPath();list.map(project).forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=c;ctx.lineWidth=l;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke()}
  poly([[-170,-170],[170,-170],[170,170],[-170,170],[-170,-170]].map(([x,y])=>V(x,y,-25)),'#cc4242',10);
  poly(g.slice(0,6).map(b=>b.getWorldPosition(V())),'#314759',19);
  for(let j of [6,7])poly([g[5].getWorldPosition(V()),g[j].getWorldPosition(V()),g[j].localToWorld(V(-44,j===6?-7:7,-31))],'#ce4845',9);
  if(show)poly(dots,'#118477',2)
 }
 async function init(){
  try{
   r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});r.setPixelRatio(Math.min(1.75,devicePixelRatio));canvas=r.domElement;
   scene.add(new T.HemisphereLight(0xffffff,0xcdd8e7,1.93));
   for(let [x,y,z,s]of [[5,-6,10,1.95],[-8,6,6,1.3],[-5,-3,1,.46]]){let a=new T.DirectionalLight(0xffffff,s);a.position.set(x,y,z);scene.add(a)}
   let grid=new T.GridHelper(1450,29,0xadbcc8,0xa5b3c1);grid.rotation.x=Math.PI/2;grid.position.z=-114.5;grid.material.transparent=true;grid.material.opacity=.27;scene.add(grid);
   let tile=document.createElement('canvas');tile.width=tile.height=240;let c=tile.getContext('2d');c.filter='blur(11px)';c.fillStyle='#2438496e';c.fillRect(35,35,170,170);let sh=new T.Mesh(new T.PlaneGeometry(483,483),new T.MeshBasicMaterial({map:new T.CanvasTexture(tile),transparent:true,depthWrite:false}));sh.position.z=-114.2;scene.add(sh);
   let bytes=str=>Uint8Array.from(atob(str),a=>a.charCodeAt(0));
   let stream=new Blob([bytes(model64)]).stream().pipeThrough(new DecompressionStream('gzip'));
   for(let [i,color,points,indices]of await new Response(stream).json()){
    let geom=new T.BufferGeometry(),a=Float32Array.from(new Int16Array(bytes(points).buffer),v=>v/100);geom.setAttribute('position',new T.BufferAttribute(a,3));geom.setIndex(new T.BufferAttribute(new Uint32Array(bytes(indices).buffer),1));geom.computeVertexNormals();
    let mat=new T.MeshStandardMaterial({color,metalness:.14,roughness:.68,flatShading:true,side:T.DoubleSide});
    let obj=new T.Mesh(geom,mat);g[i].add(obj)
   }
  }catch(e){console.warn(e);fallback=true;r=null;canvas=document.createElement('canvas');ctx=canvas.getContext('2d');$('modelInfo').textContent='简化骨架 · 无 WebGL 或解压支持'}
  stage.append(canvas);loaded=true;redraw();new ResizeObserver(redraw).observe(stage);
  let last=null;
  canvas.onpointerdown=e=>{last=[e.clientX,e.clientY,e.button];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(!last)return;let x=e.clientX-last[0],y=e.clientY-last[1];last=[e.clientX,e.clientY,last[2]];if(last[2]==2||e.shiftKey){let k=camera.top*2/canvas.clientHeight;ctr.add(V(-x*k,y*k,0).applyQuaternion(camera.quaternion))}else{az-=x*.008;el=Math.max(-1.5,Math.min(1.57,el+y*.007))}redraw()};
  canvas.onlostpointercapture=()=>last=null;canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onwheel=e=>{e.preventDefault();scale(e.deltaY>0?.9:1.11)}
 }
 function scale(v){zoom=Math.max(.42,Math.min(5,zoom*v));redraw()}
 function frame(a){
  if(!loaded)return;
  let changed=a.some((v,i)=>v!==prev[i]);
  if(!changed&&!dirty)return;
  if(changed){prev=a.slice();rig.forEach(({a:axis,src,mul},i)=>{if(i)g[i].quaternion.setFromAxisAngle(V(...axis),a[src]*D*mul)})}
  root.updateMatrixWorld();let p=g[5].localToWorld(tcp.clone());
  $('xyz').textContent=['X','Y','Z'].map((n,i)=>n+' '+p.getComponent(i).toFixed(1)).join('　');
  if(show&&(!dots.length||dots.at(-1).distanceTo(p)>1)){dots.push(p);if(dots.length>420)dots.shift();track.geometry.dispose();track.geometry=new T.BufferGeometry().setFromPoints(dots);track.visible=dots.length>1}
  if(fallback)plain();else r.render(scene,camera);dirty=false
 }
 function home(a=-1.04,e=.35){az=a;el=e;zoom=1;ctr.set(0,0,103);redraw()}
 $('orbit').onclick=()=>home();$('front').onclick=()=>home(-Math.PI/2,0);$('over').onclick=()=>{home(-Math.PI/2,1.5707);zoom=1.25;redraw()};
 $('plus').onclick=()=>scale(1.15);$('minus').onclick=()=>scale(.88);
 $('trail').onclick=()=>{show=!show;$('trail').classList.toggle('on',show);dots=[];track.visible=false;dirty=true};
 $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('view').requestFullscreen().catch(()=>{});
 init();return {frame,clear(){track.visible=false;dots=[];dirty=true},tcp:()=>g[5].localToWorld(tcp.clone()).toArray()}
})();
