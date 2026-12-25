'use strict'
const names=['底座回转','肩部','肘部','腕俯仰','腕旋转','夹爪'],mapNames=['左杆横向','左杆上下','右杆上下','右杆横向','方向键左右','方向键上下'],keys=['AD','SW','KI','JL','QE','FO'],baseLo=[-125,-45,-35,-60,-90,-13],baseHi=[125,45,15,20,90,12],rat=[1,3,2,1,1,1],vel=[15,8,10,12,18,6],Z=()=>Array(6).fill(0),round=x=>Math.round(x*10)/10,clamp=(x,l,h)=>Math.min(h,Math.max(l,x)),all=a=>Array.isArray(a)&&a.length===6&&a.every(Number.isFinite),angle=x=>x.toFixed(1)+'°',now=()=>performance.now();
const texts={BOOT:'主控已启动',IDLE:'待机',PC:'中控台控制',PAD:'手柄控制',STOP:'停止锁定',PC_STOP:'中控台停止',PAD_STOP:'手柄停止',PAD_LOST:'手柄断开',PAD_TIMEOUT:'手柄报告超时',TIMEOUT:'控制心跳超时',READ_ONLY:'监看固件，禁止运动',REJECTED:'指令未执行，检查总线或模式',BAD_CAL:'标定值不合规',NVS_FAIL:'板端存储失败',CAL_OK:'标定已保存至 ESP32',CAL_REQUIRED:'尚未标定',BAD_GOAL:'目标越界',FOLLOW:'跟随误差过大',MODE_TORQUE:'位置模式或扭矩状态异常',BUS_LOST:'舵机反馈不完整',TEMP:'舵机温度超限',VOLTAGE:'电压超限',LIMIT:'当前关节角超出限位',SERVO_ERROR:'舵机状态报警',BUSY:'需先释放控制或关闭配对',PAIR_OPEN:'已开放配对 60 秒',PAIR_END:'配对窗口关闭',VERIFY_PAD:'请核对手柄地址和输入',BOUND_ONLINE:'已绑定手柄上线',PAD_OFFLINE:'手柄离线',BOUND:'手柄已绑定至开发板',UNBOUND:'已清除手柄绑定',NO_OWNER:'未持有控制权',PONG:'主控应答'};
const defaultCfg=()=>({z:Z().fill(2048),dir:Z().fill(1),lo:baseLo.slice(),hi:baseHi.slice()});
let simCfg=defaultCfg(),cfg=simCfg,q=Z(),target=Z(),cmd=Z(),logs=[],history=[],activeTab=0,sub=0,job=null,runManual=false,sim=true,locked=false,pending=0,grant=false,rx=null,port=null,reader=null,writer=null,closing=false,tRx=-1e5,connectedAt=0,held=new Set(),lastLine='',toastId,activeProg=false,stale=false,lastRaw=null,editDirty=false;
const ready=()=>!sim&&!!rx&&now()-tRx<600,poseGood=()=>sim||ready()&&rx.cal&&rx.ok.every(Boolean),can=()=>!locked&&!connecting&&(sim||ready()&&grant&&rx.fence===1&&rx.mode==='PC'&&poseGood()&&rx.block==='NONE');
function say(s,bad=false,flash=true){const stamp=new Date().toLocaleTimeString('zh-CN',{hour12:false});logs.unshift({stamp,s,bad});if(logs.length>500)logs.pop();if(sub===2)drawLogs();if(flash){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastId);toastId=setTimeout(()=>$('toast').hidden=true,3100)}}
function drawLogs(){let a=$('logs');a.replaceChildren();for(let {stamp,s,bad} of logs.slice(0,130)){let d=document.createElement('div'),t=document.createElement('time');t.textContent=stamp;d.append(t,document.createTextNode(s));if(bad)d.className='bad';a.append(d)}}
function file(n,s){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type:'text/plain;charset=utf-8'}));a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function tab(i){if(activeTab===2)held.clear();activeTab=i;document.querySelectorAll('.pane').forEach((e,j)=>e.hidden=i!==j);[...$('panes').children].forEach((e,j)=>e.classList.toggle('on',i===j));if(i===3&&!editDirty)readCfg();paint()}
[...$('panes').children].forEach((e,i)=>e.onclick=()=>tab(i));
[...$('inspect').children].slice(0,3).forEach((e,i)=>e.onclick=()=>{sub=i;document.querySelectorAll('.iv').forEach((p,j)=>p.hidden=j!==i);[...$('inspect').children].forEach((b,j)=>b.classList.toggle('on',i===j));if(sub===2)drawLogs();paint()});
$('guide').onclick=()=>{if(grant)stop();$('help').showModal()};
const sw=[],out=[],rows=[],bar=[];
$('calgrid').innerHTML='<div><b>ID</b><b>零位</b><b>方向</b><b>下限 °</b><b>上限 °</b></div>';
for(let i=0;i<6;i++){
 let item=document.createElement('div');item.className='joint';item.innerHTML='<div class="jheader"><b><i>J'+(i+1)+'</i>'+names[i]+'</b><output>0.0°</output></div><div class="jtrack"><button>−</button><input aria-label="'+names[i]+'" type="range" step=".1" value="0"><button>＋</button></div>';
 sw[i]=item.querySelector('input');out[i]=item.querySelector('output');$('joints').append(item);
 function adjust(x){
  if(!can()||job)return;
  const next=target.slice();
  next[i]=clamp(round(x),cfg.lo[i],cfg.hi[i]);
  manual(next);
 }
 sw[i].oninput=()=>adjust(+sw[i].value);item.querySelectorAll('button').forEach((b,j)=>{b.onclick=()=>adjust(target[i]+(j?1:-1)*Number($('step').value));b.title=names[i]+(j?'增加':'减少')});
 rows[i]=document.createElement('tr');$('records').append(rows[i]);
 $('trace').add(new Option('J'+(i+1)+' '+names[i],i));
 let f=document.createElement('div');f.innerHTML='<b>J'+(i+1)+'</b><input type="number" step="1"><select><option value="1">＋</option><option value="-1">−</option></select><input type="number" step=".1"><input type="number" step=".1">';
 $('calgrid').append(f);
 let t=document.createElement('div');t.className='plevel';t.innerHTML='<span>J'+(i+1)+' '+mapNames[i]+'</span><meter min="0" max="512" value="0"></meter><code>0</code>';$('padLevels').append(t);bar.push(t)
}
function inputs(i){return [...$('calgrid').children[i+1].querySelectorAll('input,select')]}
function rawNow(){return sim?q.map((a,i)=>Math.round(cfg.z[i]+cfg.dir[i]*a*rat[i]*4096/360)):rx?.raw}
function readCfg(){
 let v=!sim&&!rx?.cal?{...defaultCfg(),lo:Z().fill(-2),hi:Z().fill(2)}:cfg;
 for(let i=0;i<6;i++)inputs(i).forEach((el,j)=>el.value=[v.z[i],v.dir[i],v.lo[i],v.hi[i]][j]);
 editDirty=false
}
$('calgrid').oninput=()=>editDirty=true;
$('readCfg').onclick=readCfg;
$('capture').onclick=()=>{
 if(!sim&&(!ready()||!rx.ok.every(Boolean)||rx.mode!=='IDLE'))return say('请先待机并确认六台舵机都有反馈',true);
 let a=rawNow();for(let i=0;i<6;i++)inputs(i)[0].value=a[i];editDirty=true;
 say('已采集六个原码至草稿，核对机械参考位后再应用')
};
function draft(){
 let v={z:[],dir:[],lo:[],hi:[]};
 for(let i=0;i<6;i++){
  let [z,d,l,h]=inputs(i).map(e=>e.value===''?NaN:+e.value),tick=a=>Math.round(z+d*rat[i]*a*4096/360);
  if(!Number.isInteger(z)||z<40||z>4055||Math.abs(d)!==1||!(baseLo[i]<=l&&l<0&&h>0&&h<=baseHi[i])||l!==round(l)||h!==round(h)||Math.min(tick(l),tick(h))<32||Math.max(tick(l),tick(h))>4063)throw Error('J'+(i+1)+' 零位、方向或限位无效，请检查原码边界与小数位');
  v.z.push(z);v.dir.push(d);v.lo.push(l);v.hi.push(h)
 }return v
}
$('apply').onclick=()=>{try{
 if(job||runManual||locked||(!sim&&(!ready()||!rx.ok.every(Boolean)||rx.mode!=='IDLE')))throw Error('停止运动并进入待机后再标定');
 let v=draft(),a=rawNow().map((x,j)=>round((x-v.z[j])*v.dir[j]*360/(4096*rat[j])));
 if(a.some((x,j)=>x<v.lo[j]||x>v.hi[j]))throw Error('按新标定换算的当前姿态越界');
 fence.requirePath(model,q,a);
 if(sim){q=a;cfg=simCfg=v;target=q.slice();cmd=q.slice();editDirty=false;history=[];replay=null;twin.clear();say('仿真标定已应用，未写入硬件')}
 else if(confirm('已支撑臂身、确认零位、方向及安全范围？将写入 ESP32 持久配置。'))send('CAL '+v.z.flatMap((z,i)=>[z,v.dir[i],Math.round(v.lo[i]*10),Math.round(v.hi[i]*10)]).join(' '))
 }catch(e){say(e.message,true)}};
$('calSave').onclick=()=>{try{file('MiniArm-calibration.json',JSON.stringify({model,source:sim?'virtual':'draft',...draft()},null,2))}catch(e){say(e.message,true)}};
const examples={
 V3S:"# 展示回转、肩肘联动、腕部和夹爪\nMOVE  18  10 -18 -12  12  0   2000\nMOVE  18  10 -18 -12  12 -7   1450\nWAIT  400\nMOVE -18   3 -12  -4 -10 -7   2800\nMOVE -18   3 -12  -4 -10  0   1450\nMOVE   0   0   0   0   0  0   1800\n",
 V4:"# Final 桌面取放姿态 · 关节插补\nMOVE 0 16 -19.9 -8 0 8 2600\nMOVE 0 24.5 -22.6 -13.9 0 8 2000\nMOVE 0 24.5 -22.6 -13.9 0 -0.9 1600\nWAIT 500\nMOVE 0 16 -19.9 -8 0 -0.9 2000\n"
};
let model='V4',sample=examples.V4,replay=null,connecting=false,fenceAlarm='';
Object.assign(texts,{FENCE_BODY:'安全围栏 · 本体干涉',FENCE_FLOOR:'安全围栏 · 桌面净空不足',FENCE_INVALID:'安全围栏 · 姿态无效'});
const drafts={};
const fenceDialog=$('fenceDialog');
function writeFence(v){
 $('floorLimit').value=v.floor;
 $('bodyLimit').value=v.body;
 $('lookahead').value=v.ms;
 $('fenceError').textContent='';
}
$('quickChange').onclick=()=>{
 if(model!=='V4'||!sim||job||runManual||connecting)return;
 held.clear();
 if(!twin.showChange())say('请等 Final 三维模型加载完成，并确认 WebGL 可用',true);
};
$('openFence').onclick=()=>{
 if(job||runManual||connecting||grant||pending)return;
 held.clear();
 writeFence(fence.settings(model));
 $('fenceModel').textContent=(model==='V4'?'Final':model)+(sim?' · 仿真':' · 实机');
 $('fenceNote').textContent=sim?'净空范围 0.5–20 mm，手动预测范围 50–500 ms。程序始终检查整段路径。设置按型号保存在当前浏览器，仅用于本地仿真。':'串口模式固定使用 V3S 默认保护参数。仿真设置不会写入开发板。';
 for(const el of fenceDialog.querySelectorAll('input'))el.disabled=!sim;
 $('defaultFence').hidden=$('saveFence').hidden=!sim;
 $('closeFence').textContent=sim?'取消':'关闭';
 fenceDialog.showModal();
 paint();
};
$('defaultFence').onclick=()=>writeFence(fence.defaults(model));
$('closeFence').onclick=()=>fenceDialog.close();
$('fenceForm').onsubmit=e=>{
 e.preventDefault();
 if(!sim||job||runManual||connecting)return;
 try{
  const persisted=fence.save(model,q,{floor:$('floorLimit').valueAsNumber,body:$('bodyLimit').valueAsNumber,ms:$('lookahead').valueAsNumber});
  fenceDialog.close();
  validate();paint();
  say(persisted?model+' 仿真围栏已保存':'浏览器无法保存，设置仅在本页生效',!persisted);
 }catch(error){$('fenceError').textContent=error.message}
};
function selectModel(next){
 if(next===model)return;
 drafts[model]={program:$('code').value,config:simCfg,calibration:Z().map((_,i)=>inputs(i).map(e=>e.value)),editDirty};
 model=next;
 $('model').value=model;
 const saved=drafts[model];
 sample=examples[model];
 $('code').value=saved?.program??sample;
 cfg=simCfg=saved?.config??defaultCfg();
 readCfg();
 if(saved?.editDirty){
  saved.calibration.forEach((row,i)=>inputs(i).forEach((e,j)=>e.value=row[j]));
  editDirty=true;
 }
 q=Z();history=[];replay=null;resetTask();
 twin.select(model);
 validate();paint();
}
$('model').onchange=()=>selectModel($('model').value);
$('code').value=sample;
function parse(s,start){
 let arr=[],p=start.slice(),total=0;
 if(s.length>32768)throw Error('程序超过 32 KB');
 s.split(/\r?\n/).forEach((line,i)=>{
  line=line.split('#')[0].trim();if(!line)return;
  let [op,...tokens]=line.split(/\s+/);op=op.toUpperCase();
  const fail=t=>{throw Error('第 '+(i+1)+' 行 · '+t)};
  if(!((op==='MOVE'&&tokens.length===7)||(op==='WAIT'&&tokens.length===1)))fail('仅支持 MOVE 六角度 时长 或 WAIT 时长');
  if(tokens.some(x=>!/^[-+]?\d+(\.\d+)?$/.test(x)))fail('数字格式有误');
  let values=tokens.map(Number),ms=values.pop();if(!Number.isInteger(ms)||ms<100||ms>60000)fail('时间范围为 100–60000 ms');
  if(op==='MOVE'){values.forEach((x,j)=>{if(!Number.isFinite(x)||x!==round(x)||x<cfg.lo[j]||x>cfg.hi[j])fail('J'+(j+1)+' 应在 '+cfg.lo[j]+' 至 '+cfg.hi[j]+'° 内，至多一位小数')});
   fence.requirePath(model,p,values,i+1);
   ms=Math.max(ms,...values.map((x,j)=>Math.ceil(Math.abs(x-p[j])*1000/vel[j])));p=values}
  total+=ms;arr.push({op,p:p.slice(),ms,line:i+1})
 });
 if(arr.length===0||arr.length>256||total>600000)throw Error('需 1–256 条指令，单次基准时长不超过 10 分钟');return {arr,total}
}
const stepSpeed=()=>+$('speed').value/100;
function validate(executing=false){
 try{
  const v=parse($('code').value,q);
  $('linestate').className='mint';
  $('linestate').textContent='检查通过 · '+v.arr.length+' 步 · 预计 '+(v.total/1000/stepSpeed()).toFixed(1)+' 秒以上';
  return v;
 }catch(e){
  if(executing===true&&e.fence)brake(e.message);
  $('linestate').className='bad';$('linestate').textContent=e.message;return null;
 }
}
$('validate').onclick=()=>validate();$('code').oninput=()=>$('linestate').textContent='程序已修改，请重新检查';
$('blank').onclick=()=>{if($('code').value&&$('code').value!==sample&&!confirm('要清空当前草稿吗？'))return;$('code').value='';$('linestate').textContent='请记录姿态或输入指令';$('code').focus()};
$('example').onclick=()=>{if($('code').value!==sample&&!confirm('载入示例将替换当前编辑内容，继续？'))return;$('code').value=sample;validate()};
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{let f=e.target.files[0];if(!f)return;if(f.size>32768)return say('文件过大',true);$('code').value=await f.text();e.target.value='';validate()};
$('save').onclick=()=>file('MiniArm-motion.arm',$('code').value);
function teach(){if(!poseGood()||job)return;let t=$('code');if(t.value===sample)t.value='';t.value=(t.value.trimEnd()?t.value.trimEnd()+'\n':'')+'MOVE '+q.map(round).join(' ')+'  2000\n';tab(1);t.scrollTop=t.scrollHeight;validate();say('已追加当前反馈姿态')}
$('teach').onclick=$('add').onclick=teach;
function playbackPose(frame){
 return [0,...frame.q.slice(0,3),0,frame.q[3]];
}
function brake(reason){
 fenceAlarm=reason.includes('安全围栏')?reason:'安全围栏 · '+reason;
 stop();
 say(fenceAlarm+' · 已锁停',true);
}
let limitedBy='';
function manual(next){
 limitedBy='';
 const reason=fence.path(model,q,next);
 if(reason){
  // A distant slider goal can be illegal while most of the travel is clear.
  // Only single-axis simulation has a known straight trajectory here.
  const axes=next.map((a,i)=>a!==q[i]?i:-1).filter(i=>i>=0);
  if(!sim||!all(next)||axes.length!==1||fence.path(model,q,q))return brake('目标路径 · '+reason);
  const i=axes[0], sign=Math.sign(next[i]-q[i]);
  const candidate=q.slice();
  const origin=Math.floor(sign*q[i]*10);
  let lo=origin,hi=Math.ceil(sign*next[i]*10);
  while(hi-lo>1){
   const mid=Math.floor((lo+hi)/2);
   candidate[i]=sign*mid/10;
   if(fence.path(model,q,candidate))hi=mid;
   else lo=mid;
  }
  candidate[i]=sign*hi/10;
  limitedBy=fence.path(model,q,candidate)||reason;
  if(lo===origin)return brake(limitedBy);
  candidate[i]=sign*lo/10;
  next=candidate;
  sw[i].value=next[i];
 }
 target=next;runManual=true;sliders();
}
function start(demo=false){
 if(!can()||job||runManual)return;
 if(demo&&sim&&model==='V4'){
  if(v4.frames.some(f=>playbackPose(f).some((a,i)=>a<cfg.lo[i]||a>cfg.hi[i])))
   return say('抓取轨迹超出当前仿真限位',true);
  let from=q;
  for(const frame of v4.frames){
   const next=playbackPose(frame);
   const reason=fence.path(model,from,next);
   if(reason)return brake(reason);
   from=next;
  }
  twin.clear();history=[];
  job={replay:true,ms:0};
  replay=v4.frames[0];
  q=playbackPose(replay);cmd=q.slice();target=q.slice();
  say('开始 Final 桌面抓取回放',false,false);paint();return;
 }
 let v;try{v=demo?parse(sample,q):validate(true)}catch(e){if(e.fence)brake(e.message);else say(e.message,true);return}
 if(!v)return;if(!sim&&(demo||!confirm('这将驱动真实关节。已确认路径、无障碍并备好物理断电开关？')))return;
 target=cmd=q.slice();target=target.slice();job={arr:v.arr,idx:0,ms:0,base:q.slice(),settle:0};say('开始'+(demo?'仿真示例':'动作程序')+' · '+v.arr.length+' 步',false,false);paint()
}
$('run').onclick=()=>start();$('demo').onclick=()=>job?cancel():start(true);
$('home').onclick=()=>{if(can()&&!job&&(sim||confirm('实机将向六轴参考位运动，请确认全程无障碍。')))manual(Z())};
function resetTask(){limitedBy='';job=null;held.clear();runManual=false;target=q.slice();cmd=q.slice();activeProg=false}
function cancel(){if(!sim)return stop();resetTask();$('linestate').textContent='运行已终止';say('仿真已终止');paint()}
$('cancel').onclick=cancel;
function stop(){
 if(!sim)send('STOP');
 locked=true;pending=0;grant=false;resetTask();$('linestate').textContent='已停止';say(sim?'仿真已停止':'已请求停止，请核对主控回报。必要时物理断电',true);paint()
}
$('stop').onclick=stop;
$('unlock').onclick=()=>{
 if((sim||fenceAlarm||rx?.alarm?.startsWith('FENCE_'))&&(!poseGood()||fence.path(model,q,q)))return say('先确认有效反馈和当前姿态处于围栏内',true);
 if(sim){locked=false;say('仿真停止锁已复位')}
 else if(ready()&&rx.mode==='STOP')send('RESET');
 else if(ready()&&rx.mode==='IDLE'){locked=false;say('已确认待机，需重新申请控制')}
 if(!locked)fenceAlarm='';
 paint();
};
$('speed').oninput=()=>{$('pct').textContent=$('speed').value+'%';$('speed').style.setProperty('--p',($('speed').value-10)/.9+'%')};$('speed').oninput();
let lastSend=0,prevFrame=now(),lastRefresh=0;
function step(t){
 let gap=t-prevFrame,dt=clamp(gap,0,65);prevFrame=t;
 if(!sim&&grant&&gap>240)stop();if(pending&&t>pending){pending=0;say('控制权申请超时，请检查状态后重试',true)}
 if(!sim&&rx&&!ready()&&!stale){stale=true;if(grant)stop();grant=false;resetTask();say('反馈超时，姿态冻结。请检查串口与供电',true)}
 if(can()){
  if(sim&&activeTab===2&&!job&&held.has(' ')){
   const jog=ms=>keys.map((pair,i)=>{
    const axis=Number(held.has(pair[1]))-Number(held.has(pair[0]));
    return clamp(target[i]+axis*vel[i]*.5*ms/1000,cfg.lo[i],cfg.hi[i]);
   });
   const reason=fence.path(model,q,jog(dt+fence.settings(model).ms));
   if(reason)brake(reason);
   else{target=jog(dt);runManual=true}
  }
  let ds=dt*stepSpeed();
  if(job?.replay){
   job.ms+=Math.max(0,gap)*stepSpeed();
   const index=Math.min(Math.floor(job.ms/20),v4.frames.length-1);
   const next=playbackPose(v4.frames[index]);
   const reason=fence.path(model,q,next);
   if(reason)brake(reason);
   else{
    replay=v4.frames[index];
    q=next;target=q.slice();cmd=q.slice();
   }
   if(job&&index===v4.frames.length-1){
    job=null;$('linestate').textContent='抓取回放完成';say('抓取回放完成 · 离桌 '+replay.gap.toFixed(2)+' mm');
   }
  }else if(job){
   replay=null;
   let s=job.arr[job.idx];job.ms+=ds;
   target=s.p.map((a,i)=>job.base[i]+(a-job.base[i])*Math.min(job.ms/s.ms,1));
   if(job.ms>=s.ms){
    if(q.every((a,i)=>Math.abs(a-s.p[i])<.55)&&cmd.every((a,i)=>Math.abs(a-s.p[i])<.2)){
     job.idx++;job.base=s.p.slice();job.ms=job.settle=0;
     if(job.idx>=job.arr.length){job=null;$('linestate').textContent='运行完成';say('程序运行完成')}
    }else if((job.settle+=dt)>3200){stop();say('关节未到位，程序停止',true)}
   }
  }
  if(runManual)replay=null;
  if(can()&&!job?.replay){
   const next=cmd.map((a,i)=>a+clamp(target[i]-a,-vel[i]*ds/1000,vel[i]*ds/1000));
   const changed=next.some((x,i)=>x!==cmd[i]);
   let reason='';
   if(changed||!sim){
    reason=fence.path(model,cmd,next);
    if(!reason&&!sim)reason=fence.path(model,q,next.map(round));
    if(!reason&&runManual){
     // Independent jog axes can reach their targets at different times.
     const seconds=fence.settings(model).ms/1000;
     const ahead=next.map((a,i)=>a+clamp(target[i]-a,-vel[i]*seconds,vel[i]*seconds));
     reason=fence.path(model,next,ahead);
    }
   }
   if(reason)brake(reason);
   else{
    cmd=next;
    if(sim)q=cmd.slice();
    if(runManual&&cmd.every((a,i)=>Math.abs(a-target[i])<.01)&&q.every((a,i)=>Math.abs(a-target[i])<.6)){
     runManual=false;
     if(limitedBy)brake(limitedBy);
    }
    if(!sim&&t-lastSend>=60){lastSend=t;send('G '+cmd.map(a=>Math.round(a*10)).join(' '))}
   }
  }
 }
 twin.frame(q,replay);
 if(t-lastRefresh>100){lastRefresh=t;if(poseGood()){history.push({t,q:q.slice(),target:shown().slice(),stamp:new Date().toISOString(),extra:sim?[...rawNow(),...Array(18).fill(''),'SIM']:[...rx.raw,...rx.u.map(x=>x/10),...rx.t,...rx.i,rx.mode]});if(history.length>2000)history.shift()}paint()}
 requestAnimationFrame(step)
}
const decoder=new TextDecoder(),enc=new TextEncoder();
let writing=0,lastPacket=0,gotConfig=false;
function send(line){
 if(!writer||closing)return;
 if(writing>0&&line.startsWith('G '))return;
 writing++;
 writer.write(enc.encode(line+'\n')).catch(()=>{if(!closing)lost()}).finally(()=>writing--)
}
function lost(){if(closing||sim)return;grant=false;locked=true;tRx=-1e5;resetTask();say('串口已断开，保持最后姿态，禁止操作',true);paint()}
function packet(s){
 if(s.startsWith('!')){let key=s.slice(1).trim();if(key==='CAL_OK'){gotConfig=false;editDirty=false;twin.clear();history=[]}
  say(texts[key]||key,/FAIL|BAD_|STOP|LOST|REJECT|TIMEOUT|LIMIT|ERROR/.test(key),!['PC','PAD','PONG'].includes(key));return}
 if(!s.startsWith('{'))return;
 let f;try{f=JSON.parse(s)}catch{return}
 if(f.v!==1||!['IDLE','PAD','PC','STOP'].includes(f.mode)||!['q','raw','target','t','u','ok','axis','torque','err','i','sm'].every(k=>all(f[k]))||f.cal&&!['z','dir','lo','hi'].every(k=>all(f[k])))return;
 if(f.ok.some((b,j)=>b&&(f.raw[j]<0||f.raw[j]>4095)))return;
 let old=rx,ts=now();if(old&&old.seq===f.seq)return;
 if(!old||f.seq<old.seq||stale){say('收到主控遥测 · '+(f.motion?'运动版':'只读版'),false,false);gotConfig=false;grant=false;pending=0;resetTask()}
 if(old&&f.block!==old.block&&f.block!=='NONE')say(texts[f.block]||f.block,true,false);
 if(old&&old.mode!==f.mode)say('控制状态 → '+texts[f.mode],false,false);
 rx=f;tRx=ts;stale=false;
 if(f.cal){cfg={z:f.z,dir:f.dir,lo:f.lo.map(a=>a/10),hi:f.hi.map(a=>a/10)};if(!gotConfig){if(!editDirty)readCfg();gotConfig=true}}
 else cfg=defaultCfg();
 if(poseGood())q=f.q.map(x=>x/10);
 if(old&&old.ok.join()!==f.ok.join())say('在线舵机 '+f.ok.map((b,i)=>b?'J'+(i+1):'').filter(Boolean).join('、')+' ('+f.ok.filter(Boolean).length+'/6)',!f.ok.every(Boolean),false);
 if(f.mode==='STOP'){locked=true;pending=0}
 if(old?.mode==='STOP'&&f.mode==='IDLE'){locked=false;pending=0;fenceAlarm=''}
 if(['PC','PAD'].includes(f.mode)){
  const reason=f.fence!==1?'板端围栏未启用':!poseGood()?'反馈无效':fence.path(model,q,f.target.map(x=>x/10));
  if(reason){if(!locked)brake(reason);return}
 }
 if(f.mode!=='PC'||!f.motion||!poseGood()||f.block!=='NONE'){if(grant)resetTask();grant=false}
 if(f.mode==='PC'&&!grant&&pending>ts&&!locked&&poseGood()&&f.motion&&f.block==='NONE'){grant=true;pending=0;resetTask()}
 if(!grant){target=q.slice();cmd=q.slice()}
}
async function openBoard(){
 if(!navigator.serial)return say('当前浏览器不支持 Web Serial，请用桌面版 Chrome 或 Edge',true);
 if(job||runManual||locked)return say('先结束仿真运动并复位',true);
 if(connecting||!confirm('连接后使用 V3S 模型。打开串口可能使 ESP32 重启。请先切断舵机动力并支撑臂身。USB 与主板外部 5V 供电已互斥？'))return;
 connecting=true;paint();
 let p;
 try{
  p=await navigator.serial.requestPort();await p.open({baudRate:115200,bufferSize:8192});
  connecting=false;selectModel('V3S');
  port=p;writer=p.writable.getWriter();reader=p.readable.getReader();sim=false;grant=false;locked=false;pending=0;rx=null;gotConfig=editDirty=false;stale=false;history=[];resetTask();cfg=defaultCfg();readCfg();twin.clear();connectedAt=now();paint();say('串口已打开，等待 MiniArm 协议 v1',false,false);
  let buf='';while(!closing&&port===p){
   let {value,done}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});let lines=buf.split('\n');buf=lines.pop();if(buf.length>2048)buf='';
   for(let l of lines)if(l.length<2048&&!closing)packet(l.trim())
  }
 }catch(e){if(!port){if(e.name!=='NotFoundError')say('串口无法打开 · '+e.message,true)}else if(!closing)say(e.message,true)}
 finally{connecting=false;if(port===p&&p&&!closing)lost();paint()}
}
async function closeBoard(){
 if(closing)return;
 if(grant||pending||rx?.mode==='PC'){stop();await new Promise(r=>setTimeout(r,130))}
 if(ready()&&rx.mode==='PAD')return say('先按 B 锁停并支撑臂身，再断开串口。',true);
 closing=true;
 try{await reader?.cancel()}catch{}try{reader?.releaseLock()}catch{}try{writer?.releaseLock()}catch{}try{await port?.close()}catch{}
 reader=writer=port=rx=null;sim=true;closing=false;locked=grant=stale=editDirty=false;pending=0;history=[];cfg=simCfg;q=Z();resetTask();twin.clear();readCfg();say('返回独立仿真，实机状态不再显示');paint()
}
$('connect').onclick=()=>sim?openBoard():closeBoard();
$('claim').onclick=()=>{if(grant){send('RELEASE');grant=false;resetTask();pending=0;return}
 if(!ready()||rx.fence!==1||rx.mode!=='IDLE'||rx.block!=='NONE'||!rx.motion||locked)return;
 if(confirm('接管后滑杆与程序能驱动实机。已验证零位、方向、限位、物理断电及工作区无人？')){pending=now()+1400;send('CLAIM')}};
$('pair').onclick=()=>send('PAIR');
$('bind').onclick=()=>{if(confirm('仅绑定当前手柄 '+rx.addr+'？请确认摇杆和肩键响应属于自己的手柄。'))send('BIND')};
$('unbind').onclick=()=>{if(confirm('清除 ESP32 中的手柄绑定与蓝牙配对记录？'))send('UNBIND')};
function shown(){return !sim&&rx?.mode==='PAD'?rx.target.map(x=>x/10):target}
function sliders(){
 let t=shown();
 for(let i=0;i<6;i++){
  let a=sw[i];a.min=cfg.lo[i];a.max=cfg.hi[i];if(document.activeElement!==a||!runManual)a.value=t[i];
  a.style.setProperty('--p',clamp((t[i]-cfg.lo[i])/(cfg.hi[i]-cfg.lo[i])*100,0,100)+'%');out[i].textContent=poseGood()?angle(t[i]):'—';a.title=cfg.lo[i]+'° … '+cfg.hi[i]+'°';
  sw[i].closest('.jtrack').querySelectorAll('button,input').forEach(el=>el.disabled=!can()||!!job)
 }
}
function plot(){
 let c=$('plot'),w=c.clientWidth,h=c.clientHeight;if(!w)return;c.width=w*2;c.height=h*2;
 let a=c.getContext('2d'),idx=+$('trace').value,ts=now();a.scale(2,2);a.font='11px monospace';
 let range=history.filter(v=>ts-v.t<15000),peak=Math.max(5,...range.flatMap(v=>[Math.abs(v.q[idx]),Math.abs(v.target[idx])])),max=Math.ceil(peak/5)*5;
 for(let i=-2;i<=2;i++){let y=h*.5-i*(h-32)/4;a.fillStyle='#6f8499';a.fillText(i*max/2,0,y+4);a.fillRect(40,y,w-45,.35)}
 for(let k of ['target','q']){a.beginPath();a.strokeStyle=k==='q'?'#008778':'#8a96a9';a.lineWidth=k==='q'?2:1.6;a.setLineDash(k==='q'?[]:[6,4]);let last=0;
 for(let v of range){a[v.t-last>400?'moveTo':'lineTo'](w-5-(ts-v.t)*(w-45)/15000,h*.5-v[k][idx]/max*(h-32)/2);last=v.t}a.stroke()}
}
function paint(){
 let r=ready(),good=poseGood(),t=shown(),disabled=!can()||!!job,wait=!sim&&!r,live=!sim&&r;
 $('quickChange').hidden=!sim||model!=='V4';
 $('quickChange').disabled=connecting||!!job||runManual;
 $('openFence').disabled=connecting||!!job||runManual||grant||!!pending;
 $('model').disabled=!sim||connecting||!!job||runManual||locked;
 $('connect').disabled=connecting;
 $('connect').textContent=sim?(model==='V4'?'连接 V3S 开发板':'连接开发板'):'断开串口';
 $('source').className='chip'+(!sim?' warn':'');$('source').textContent=sim?'●　 本地仿真':r?'●　 ESP32 实机':'●　 无遥测';
 $('phase').textContent=wait?rx?'反馈中断':now()-connectedAt>4000?'无应答 · 检查固件':'等待主控':locked?'已停止':job?.replay?'抓取回放 '+replay.t.toFixed(1)+' s':job?'运行 '+(job.idx+1)+' / '+job.arr.length:runManual?'运动中':sim?'就绪':texts[rx.mode];
 $('bus').textContent=sim?'6 个虚拟关节':r?rx.ok.filter(Boolean).length+'/6 在线 · 帧 '+rx.seq:'—';
 $('padstate').textContent=sim?'手柄演练可用':!r?'':rx.pad===2?'已绑定手柄在线':rx.pad?'手柄待绑定':'手柄离线';
 $('owner').textContent=sim?'仿真控制':r?(rx.motion?'运动固件':'只读固件'):'';
 $('claim').hidden=!live||!rx.motion||locked;$('claim').disabled=!r||rx.fence!==1||!grant&&(rx.mode!=='IDLE'||rx.block!=='NONE'||rx.pair||pending>now());
 $('claim').textContent=grant?'释放控制':'申请控制';
 $('unlock').hidden=!locked;$('unlock').disabled=!sim&&!r;
 $('dataSource').textContent=sim?'本地运动学 · 非实机反馈':good?'六轴编码器反馈 · 实机映射':'无有效姿态 · 模型冻结';
 $('tip').hidden=!locked&&good&&(!live||rx.block==='NONE');
 $('tip').textContent=sim?'仿真停止锁定':!r?'无主控遥测 · 禁止运动':locked?(texts[rx.alarm]||'停止锁定'):(texts[rx.block]||'无有效姿态');
 if(locked&&fenceAlarm)$('tip').textContent=fenceAlarm+' · 已锁停';
 $('stage').style.opacity=good?1:.37;$('xyz').parentElement.style.visibility=good?'visible':'hidden';
 $('jogHint').textContent=sim?'拖动滑杆或点按 ± 调整目标。可将姿态追加到动作程序。':!r?'等待真实反馈，未连接时不能控制。':!rx.motion?'当前为只读固件，可监看、标定、配对。':grant?'正在控制实机，切出窗口触发停止。':'手柄和中控台互斥，待机时可申请控制。';
 sliders();
 $('speed').disabled=!can();$('home').disabled=disabled;$('teach').disabled=$('add').disabled=!good||!!job;
 if(model==='V4'){
  $('jogHint').textContent=replay?'方块离桌 '+replay.gap.toFixed(2)+' mm · 指尖离桌 '+replay.tip.toFixed(2)+' mm · '+(replay.contacts.every(Boolean)?'双侧接触':'未夹紧'):'方块中心距底座外沿 200 mm。播放抓取可查看夹指接触和提升高度。';
 }
 if(live&&rx.motion&&rx.fence!==1)$('jogHint').textContent='当前固件未报告板端安全围栏，更新固件后可申请控制。';
 if(sim)$('owner').textContent=locked?'停止锁定':limitedBy?'已限位 · '+limitedBy:'围栏已启用';
 const gap=good?fence.measure(model,q):null;
 const mm=x=>x.toFixed(2)+' mm';
 if(sim)$('dataSource').textContent=gap?'估算净空 · 桌面 '+mm(gap.floor)+' · 本体 '+mm(gap.body):'围栏不可用 · 禁止运动';
 if(fenceDialog.open){
  $('floorNow').textContent=gap?mm(gap.floor):'—';
  $('bodyNow').textContent=gap?mm(gap.body):'—';
  $('nearPair').textContent=gap?'本体最近部件 · '+gap.pair:'无有效姿态';
  if(gap&&model==='V4'){
   const row=v4.scan[Math.round((q[1]+45)*4)];
   $('nearPair').textContent+='　肩部装配间隙（独立扫描）'+mm(Math.min(...row.slice(1)));
  }
 }
 $('demo').textContent=job?'■　终止运行':model==='V4'?'▶　播放桌面抓取':'▶　运行仿真示例';$('demo').hidden=!sim;$('demo').disabled=locked||runManual||connecting;
 $('blank').disabled=$('code').disabled=$('import').disabled=$('example').disabled=!!job;$('run').disabled=disabled||runManual;$('cancel').disabled=!job;
 if(job?.replay)$('linestate').textContent='Final 桌面抓取回放中';
 else if(job){$('linestate').className='mint';$('linestate').textContent='执行第 '+job.arr[job.idx].line+' 行　·　'+(job.idx+1)+' / '+job.arr.length}
 if(activeTab===2){
  let a=sim?keys.map(k=>512*(Number(held.has(k[1]))-Number(held.has(k[0])))):r?rx.axis:Z();
  $('ls').setAttribute('transform','translate('+a[0]/50+' '+(-a[1]/50)+')');$('rs').setAttribute('transform','translate('+a[3]/50+' '+(-a[2]/50)+')');
  $('gl').style.fill=(sim?held.has(' '):r&&rx.lb)?'#0ea48a':'#546376';$('gr').style.fill=r&&rx.rb?'#0ea48a':'#546376';$('gb').style.fill=r&&rx.b?'#ff3222':'#be5c56';
  bar.forEach((b,i)=>{b.children[1].value=Math.abs(a[i]);b.lastChild.textContent=a[i];b.firstChild.textContent='J'+(i+1)+' '+mapNames[i]+(sim?' · '+keys[i]:'')});
  $('pairs').hidden=sim;$('pair').disabled=!r||rx.mode!=='IDLE'||rx.pair;$('bind').disabled=!r||!rx.pair||!rx.pad;$('unbind').disabled=!r||rx.mode!=='IDLE';
  $('padTag').textContent=sim?'演练':!r?'离线':rx.pair?'配对中':rx.pad===2?'已绑定':rx.pad?'待确认':'待连接';
  $('padInfo').textContent=sim?'空格使能 · 配合下方按键':r&&rx.pad?rx.addr+(rx.live?' · 已使能':' · 未使能'):'未检测到直连手柄';
  $('gameHelp').textContent=sim?'此处用键盘演练六个通道。实际手柄由 ESP32 接收，电脑不参与蓝牙转发。':'先开放配对，手柄进入兼容蓝牙模式。核对地址与按键后确认绑定。所有操作须在待机时进行。';
  $('padNote').textContent='实机保持摇杆居中，按 LB + RB 1.5 秒后松开，再单独按住 LB 点动。松开 LB 停止推进，B 锁停。方向键上开下合。以实际逻辑按键回报为准。'
 }
 if(activeTab===3){
  $('apply').disabled=$('capture').disabled=!!job||locked||runManual||!sim&&(!r||rx.mode!=='IDLE'||!rx.ok.every(Boolean));
  $('apply').textContent=sim?'应用仿真标定':'写入 ESP32';
  $('calNote').textContent=sim?'仿真配置和实机隔离，刷新后复原。':!r?'板端未连接。':rx.cal?'主控已有配置，草稿改动需写入才生效。':'未标定，建议初始仅 ±2°。先将六个关节置于模型参考姿态。'
 }
 if(sub===0){let raw=rawNow();rows.forEach((tr,i)=>{
  let fresh=sim||r&&rx.ok[i],s=sim?'仿真':!fresh?'离线':rx.err[i]?'故障 '+rx.err[i]:rx.sm[i]?'非位置':!rx.torque[i]?'未使能':rx.t[i]>=60?'高温':rx.u[i]<90||rx.u[i]>126?'电压异常':rx.cal?'在线':'待标定';
  tr.className=sim||s==='在线'?'':'bad';let row=['J'+(i+1)+'　'+names[i],good?angle(q[i]):'—',good&&(sim||['PC','PAD'].includes(rx.mode))?angle(t[i]):'—',fresh?raw[i]:'—',!sim&&fresh?(rx.u[i]/10).toFixed(1)+' V':'—',!sim&&fresh?rx.t[i]+' °C':'—',!sim&&fresh?rx.i[i]:'—',s].map(x=>'<td>'+x+'</td>').join('');if(tr._row!==row){tr.innerHTML=row;tr._row=row}
 })}else if(sub===1)plot()
}
$('dump').onclick=()=>{
 let quote=x=>'"'+String(x).replace(/"/g,'""')+'"';
 if(sub===2)file('MiniArm-log.csv','\uFEFF时间,类型,事件\n'+logs.map(l=>[l.stamp,l.bad?'WARN':'INFO',l.s].map(quote).join(',')).join('\n'));
 else file('MiniArm-trace.csv','\uFEFF时间,来源,J1,J2,J3,J4,J5,J6,T1,T2,T3,T4,T5,T6,Raw1,Raw2,Raw3,Raw4,Raw5,Raw6,V1,V2,V3,V4,V5,V6,Temp1,Temp2,Temp3,Temp4,Temp5,Temp6,Iraw1,Iraw2,Iraw3,Iraw4,Iraw5,Iraw6,Owner\n'+history.map(h=>[h.stamp,sim?'SIM':'STS',...h.q.map(round),...h.target.map(round),...h.extra].join(',')).join('\n'))
};
window.addEventListener('keydown',e=>{if(sim&&(fenceDialog.open||$('quickDialog').open))return;if(e.key==='Escape'){stop();return}
 let k=e.key.toUpperCase();if(!sim||activeTab!==2||job||locked||$('help').open||e.ctrlKey||e.metaKey||e.altKey)return;
 if(k===' '||keys.join('').includes(k)){e.preventDefault();held.add(k)}});
window.addEventListener('keyup',e=>{held.delete(e.key.toUpperCase());if(activeTab===2&&sim&&!job&&!fenceDialog.open&&!$('quickDialog').open){resetTask()}});
function blurStop(){held.clear();if(grant||pending)stop();else if(sim&&activeTab===2&&!job)resetTask()}
window.addEventListener('blur',blurStop);document.addEventListener('visibilitychange',()=>{if(document.hidden)blurStop()});window.addEventListener('pagehide',blurStop);
say('Studio 已启动 · 本地运动学 / ESP32 未连接',false,false);readCfg();validate();paint();requestAnimationFrame(step);
