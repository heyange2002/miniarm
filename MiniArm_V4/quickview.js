// Independent inspection scene shared by the offline viewer and Studio.
// Only copy mesh instances. Never move the live rig or issue servo commands.
function quickView(spec) {
    const dialog = document.createElement('dialog');
    dialog.id = 'quickDialog';
    dialog.setAttribute('aria-labelledby', 'quickTitle');
    dialog.innerHTML = `
    <style>
    #quickDialog{box-sizing:border-box;width:min(1050px,96vw);max-width:none;max-height:94vh;padding:0;border:0;border-radius:16px;color:#192f40;background:white;box-shadow:0 24px 90px #09203438}
    #quickDialog::backdrop{background:#142c41a1}
    #quickDialog button{font:600 13px/1.5 system-ui,sans-serif;padding:7px 12px;background:white;color:#254253;border:1px solid #d1dde5;border-radius:8px;cursor:pointer}
    #quickDialog button:hover{background:#eff7f6}
    #quickDialog .qc-bar{display:flex;align-items:center;gap:10px;padding:14px 20px}
    #quickTitle{margin:0;font-size:18px}
    #quickDialog .qc-tag{font-size:12px;padding:4px 8px;background:#e4f6f2;border-radius:6px;color:#087267}
    #quickClose{margin-left:auto}
    #quickDialog .qc-content{display:grid;grid-template-columns:minmax(0,1fr) 286px;border-block:1px solid #dce5eb}
    #quickScene{position:relative;background:linear-gradient(#e4edf3,#f5f8fa);min-height:420px;overflow:hidden}
    #quickScene canvas{width:100%;height:100%;position:absolute;inset:0;touch-action:none;cursor:grab}
    #quickDialog .qc-tools{position:absolute;right:14px;top:14px;display:flex;gap:6px}
    #quickDialog .qc-guide{position:absolute;left:15px;bottom:12px;color:#566b78;font-size:12px;pointer-events:none}
    #quickDialog .qc-side{padding:20px;display:flex;flex-direction:column;gap:10px}
    #quickDialog .qc-side p{color:#536979;font-size:13px;line-height:1.6;margin:0}
    #quickDialog .qc-detail{font-size:13px;display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid #e4ebee;padding-bottom:9px}
    #quickDialog .qc-detail b{font-size:13px}
    #quickDialog .qc-side button{display:flex;align-items:center;gap:10px;width:100%;text-align:left}
    #quickDialog .qc-side button[aria-pressed=true]{border-color:#168e82;background:#edf9f6;color:#00685f}
    #quickDialog .qc-side i{display:block;width:10px;height:10px;border-radius:3px}
    #quickDialog .qc-side h3{margin:5px 0 0;font-size:15px}
    #quickDialog #quickPlay{background:#087c72;color:white;border:0;min-width:94px;padding:10px}
    #quickDialog input{flex:1;width:auto;min-width:40px;accent-color:#087c72;cursor:pointer}
    #quickStatus{min-width:126px;text-align:right;font:600 13px/1.4 system-ui,sans-serif}
    @media(max-width:750px){
      #quickDialog .qc-content{display:block}
      #quickDialog .qc-side{display:grid;grid-template-columns:repeat(3,1fr);padding:12px;gap:8px}
      #quickDialog .qc-side p,#quickDialog .qc-side h3,#quickDialog .qc-detail{grid-column:1/-1}
      #quickDialog .qc-side button{justify-content:center;gap:5px;padding:6px 2px}
      #quickDialog .qc-bar{padding:10px;gap:6px}
      #quickDialog #quickScene{min-height:36vh}
      #quickDialog .qc-guide{display:none}
      #quickTitle{font-size:16px}
      #quickStatus{font-size:11px;min-width:88px}
    }
    </style>
    <div class="qc-bar"><h2 id="quickTitle">整机版腕端快拆</h2><span class="qc-tag">独立装配预览</span><button id="quickClose">关闭</button></div>
    <div class="qc-content">
      <div id="quickScene">
        <div class="qc-tools"><button id="quickFocus">仅看接口</button><button id="quickReset">复位视角</button></div>
        <span class="qc-guide">拖动旋转 · 滚轮缩放</span>
      </div>
      <div class="qc-side">
        <div class="qc-detail">接口总厚度<b>15 mm</b></div>
        <div class="qc-detail">导轨单侧间隙<b>${spec.guide.toFixed(2)} mm</b></div>
        <div class="qc-detail">横锁销 / 销孔<b>Ø3 / Ø3.2 mm</b></div>
        <div class="qc-detail">J5 端盖最小间隙<b>${spec.wrist.toFixed(2)} mm</b></div>
        <h3>拆装顺序</h3>
        <p>先卸载、断电并托住夹爪，拔下 J6 三芯插头。腕部与 J5 舵盘留在原位。</p>
        <button data-at="0"><i style="background:#364c61"></i>锁定</button>
        <button data-at="1"><i style="background:#fa941f"></i>退销</button>
        <button data-at="2"><i style="background:#18a497"></i>滑出</button>
        <p id="quickHelp"></p>
      </div>
    </div>
    <div class="qc-bar"><button id="quickPlay">演示拆卸</button><input id="quickSeek" aria-label="快拆进度" type="range" min="0" max="200" value="0"><span id="quickStatus"></span></div>`;
    document.body.append(dialog);
    const get = id => dialog.querySelector('#'+id);
    const stage = get('quickScene');
    const buttons = [...dialog.querySelectorAll('[data-at]')];
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1,1,1,-1,1,1500);
    camera.up.set(0,0,1);
    const parts = {};
    let renderer, progress=0, animation, focus=false, az, elevation, zoom, destination=2;
    const reset = () => { az=.80; elevation=.27; zoom=1; };
    function draw() {
        if (!dialog.open || !renderer) return;
        const w=stage.clientWidth, h=stage.clientHeight;
        const shift=Math.max(0,progress-1)*spec.slide;
        const pull=Math.min(progress,1)*spec.pull;
        parts.shoe.position.y=parts.tool.position.y=shift;
        parts.pin.position.x=parts.detent.position.x=pull;
        // Spring-ball travel is schematic. The locking head moves only after retraction.
        parts.detent.position.z=-.5*Math.min(1,pull/.8);
        parts.tool.visible=parts.wrist.visible=!focus;
        const half=Math.max(focus?55:127, (focus?86:96)*h/w)/zoom;
        Object.assign(camera,{top:half,bottom:-half,left:-half*w/h,right:half*w/h});
        const center=new THREE.Vector3(pull*.30,shift*.5,focus?-95:-91);
        const c=Math.cos(elevation);
        camera.position.set(c*Math.cos(az),c*Math.sin(az),Math.sin(elevation)).multiplyScalar(600).add(center);
        camera.lookAt(center);
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
    }
    function update(value) {
        progress=value;
        get('quickSeek').value=Math.round(value*100);
        get('quickSeek').style.setProperty('--p',value*50+'%');
        buttons.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.at===value)));
        get('quickStatus').textContent=value===0?'已锁定':value===2?'夹爪已分离':
            value<=1?'退销 '+(value*spec.pull).toFixed(1)+' mm':'滑出 '+((value-1)*spec.slide).toFixed(1)+' mm';
        get('quickPlay').textContent=animation?'暂停':value===2?'演示装回':value>0&&destination!==value?'继续演示':'演示拆卸';
        get('quickHelp').textContent=value===0?'深蓝色腕座包住绿色 T 形滑块，橙色横销穿过两侧导轨和滑块。':
            value<1?'沿腕端局部 +X 方向拔出横销。销杆完全退出前，滑块保持原位。':
            value<2?'沿局部 +Y 方向推出夹爪。滑块、J6 舵机和双指一同移出。':
            '装回时推至止挡，对齐偏置销孔并插销。检查定位珠弹出，再接回 J6。';
        draw();
    }
    function pause() {
        cancelAnimationFrame(animation);
        animation=0;
    }
    function go(target) {
        pause();
        destination=target;
        const from=progress, start=performance.now();
        function tick(now) {
            const t=Math.min(1,(now-start)/(1700*Math.abs(target-from)||1));
            animation=t===1?0:requestAnimationFrame(tick);
            update(t===1?target:from+(target-from)*t);
        }
        animation=requestAnimationFrame(tick);
    }
    function setup(nodes) {
        renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
        renderer.setPixelRatio(Math.min(devicePixelRatio,2));
        const canvas=renderer.domElement;
        stage.prepend(canvas);
        for (const key of ['wrist','receiver','shoe','tool','left','right','pin','detent']) {
            const group=parts[key]=new THREE.Group();
            for (const child of nodes[key].children) if(child.isMesh)group.add(child.clone());
            scene.add(group);
        }
        for (const [key, sign] of [['left',-1],['right',1]]) {
            parts[key].position.set(18,16*sign,-136);
            parts.tool.add(parts[key]);
        }
        scene.add(new THREE.HemisphereLight(0xffffff,0xcdd9e5,1.6));
        for (const [x,y,z,intensity] of [[5,2,8,1.9],[-3,6,2,1.1],[1,-4,-3,.7]]) {
            const light=new THREE.DirectionalLight(0xffffff,intensity);
            light.position.set(x,y,z);
            scene.add(light);
        }
        let last;
        canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);last=[e.clientX,e.clientY]};
        canvas.onpointermove=e=>{
            if(!last)return;
            az-=(e.clientX-last[0])*.012;
            elevation=Math.max(-1.54,Math.min(1.54,elevation+(e.clientY-last[1])*.012));
            last=[e.clientX,e.clientY];draw();
        };
        canvas.onlostpointercapture=()=>last=null;
        canvas.onwheel=e=>{e.preventDefault();zoom=Math.max(.5,Math.min(5,zoom*(e.deltaY>0?.9:1.1)));draw()};
        new ResizeObserver(()=>{
            if(!dialog.open)return;
            renderer.setSize(stage.clientWidth,stage.clientHeight,false);draw();
        }).observe(stage);
    }
    buttons.forEach(b=>b.onclick=()=>go(+b.dataset.at));
    get('quickSeek').oninput=e=>{pause();destination=2;update(+e.target.value/100)};
    get('quickPlay').onclick=()=>{if(animation){pause();update(progress)}else go(progress===2?0:progress===0?2:destination===progress?2:destination)};
    get('quickReset').onclick=()=>{reset();draw()};
    get('quickFocus').onclick=()=>{
        focus=!focus;get('quickFocus').textContent=focus?'显示总成':'仅看接口';reset();draw();
    };
    get('quickClose').onclick=()=>dialog.close();
    dialog.onclose=pause;
    return {show(nodes){
        if(!renderer)setup(nodes);
        dialog.showModal();
        renderer.setSize(stage.clientWidth,stage.clientHeight,false);
        reset();update(0);
    }};
}
