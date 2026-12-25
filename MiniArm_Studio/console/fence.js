// Same geometry kernel as the controller. Simulation preferences never
// replace the controller's limits or the fixed checks on a serial connection.
const fence = (() => {
 const pairs = ['', '小臂与肩座', '大臂与底座', '小臂与底座', '腕部与底座', '夹爪与底座',
                '腕部与肩座', '夹爪与肩座', '腕部与大臂', '夹爪与大臂', '夹爪与小臂'];
 const invalid = '姿态无效或无法确认整段路径安全';
 const defaults = model => model==='V4' ? {floor:1,body:2,ms:150} : {floor:5,body:5,ms:150};
 const key = model => 'miniarm.fence.v1.'+model;
 const saved = {};
 let api;
 try {
  const bytes = Uint8Array.from(atob(fenceBytes), c => c.charCodeAt(0));
  api = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 } catch (error) {
  console.error('围栏模块加载失败', error);
 }
 function valid(v) {
  return v && [v.floor,v.body].every(x=>Number.isFinite(x)&&x>=.5&&x<=20&&round(x)===x)
         && Number.isInteger(v.ms)&&v.ms>=50&&v.ms<=500;
 }
 function settings(model) {
  if(!sim)return defaults(model);
  if(!saved[model]){
   let v;
   try { v=JSON.parse(localStorage.getItem(key(model))); } catch {}
   saved[model]=valid(v)&&!path(model,Z(),Z(),v) ? v : defaults(model);
  }
  return saved[model];
 }
 function path(model, start, end, limits=settings(model)) {
  if (!api || !all(start) || !all(end) || !valid(limits)) return invalid;
  try {
   const hit=api.checkConfigured(model==='V4',...start,...end,limits.floor,limits.body);
   if(hit===0)return '';
   if(hit===1)return '桌面净空不足';
   if(pairs[hit-10])return pairs[hit-10]+'净空不足';
  } catch {}
  return invalid;
 }
 function measure(model, pose) {
  if(!api||!all(pose))return null;
  const read=i=>api.clearance(model==='V4',...pose,i);
  return {floor:read(0),body:read(1),pair:pairs[read(2)]};
 }
 function save(model, pose, limits) {
  if(!sim || !valid(limits))throw Error('请检查净空距离和预测时间的范围');
  for(const [name,p] of [['当前姿态',pose],['参考位',Z()]]){
   const issue=path(model,p,p,limits);
   if(issue)throw Error(name+'不满足新设置，'+issue);
  }
  saved[model]={...limits};
  try { localStorage.setItem(key(model),JSON.stringify(limits)); return true; }
  catch { return false; }
 }
 function requirePath(model, start, end, line) {
  const reason = path(model,start,end);
  if (reason) {
   const error = new Error((line ? '第 '+line+' 行 · ' : '') + '安全围栏 · ' + reason);
   error.fence = true;
   throw error;
  }
 }
 return {path, requirePath, settings, defaults, save, measure};
})();
