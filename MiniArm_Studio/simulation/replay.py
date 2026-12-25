"""Run a Studio .arm file in MuJoCo. No serial or radio access."""
from pathlib import Path
import argparse,json,time
import numpy as np, mujoco as mj
from fence import require_path
root=Path(__file__).resolve().parent
speed=np.array([15,8,10,12,18,6.])
def parse(path,limits,v4=True):
    start=np.zeros(6)
    for line,text in enumerate(path.read_text(encoding="utf-8-sig").splitlines(),1):
        fields=text.partition("#")[0].split()
        if not fields:continue
        op=fields.pop(0).upper()
        if (op,len(fields)) not in [('WAIT',1),('MOVE',7)]:raise ValueError(f'line {line}: syntax')
        t=int(fields.pop())
        if not 100<=t<=60000:raise ValueError(f'line {line}: duration')
        end=start if op=='WAIT' else np.array(list(map(float,fields)))
        if not np.isfinite(end).all() or (end<limits[:,0]).any() or (end>limits[:,1]).any() or not np.allclose(np.round(end,1),end,rtol=0,atol=1e-9):raise ValueError(f'line {line}: limits')
        require_path(start,end,line=line,v4=v4)
        yield line,op,start,end,max(t/1000,max(abs(end-start)/speed))
        start=end
def execute(model,script,scale,viewer=None,d=None):
    if d is None:d=mj.MjData(model)
    dt=model.opt.timestep
    v4=model.names.split(b"\0",1)[0]==b"MiniArm Final"
    moves=list(parse(script,model.actuator_ctrlrange,v4))
    if not 1<=len(moves)<=256 or sum(x[4] for x in moves)>600:raise ValueError('program size')
    records=[]
    previous=np.degrees(d.qpos[:6])
    require_path(previous,moves[0][2],v4=v4)
    start=time.monotonic()
    for line,op,a,b,dur in moves:
        steps=int(np.ceil(dur/scale/dt))
        settle=0
        for i in range(steps+1601):
            d.ctrl[:]=a+(b-a)*min(1,(i+1)/steps)
            mj.mj_step(model,d)
            actual=np.degrees(d.qpos[:6])
            require_path(previous,actual,line=line,v4=v4)
            previous=actual
            if viewer and i%8==0:
                if not viewer.is_running():return records
                viewer.sync()
                time.sleep(max(0,start+d.time-time.monotonic()))
            if i>=steps-1:
                settle+=1
                if np.max(abs(np.degrees(d.qpos[:6])-b))<.55:break
        if settle>1600 or np.any(d.warning.number) or not np.isfinite(d.qpos).all():raise RuntimeError(f'line {line}: tracking failed')
        mj.mj_forward(model,d)
        records.append(dict(line=line,op=op,t=round(d.time,4),target=b.tolist(),joints_deg=np.degrees(d.qpos).round(4).tolist(),tcp_mm=(d.site('TCP').xpos*1000).round(3).tolist()))
    return records
def verify(m):
    results=[]
    for a in [[0]*6,[15,10,-20,-20,15,-10],[-20,-25,10,5,-10,-5],[18,10,-18,-12,12,-7]]:
        d=mj.MjData(m);d.ctrl[:]=a
        mj.mj_step(m,d,nstep=1800);mj.mj_forward(m,d)
        expect=a+[-a[5],2*a[2],3*a[1]]
        err=max(abs(np.degrees(d.qpos)-expect))
        assert err<.05 and not d.warning.number.any()
        results.append(dict(q=a,tcp=(1000*d.site("TCP").xpos).tolist(),max_error_deg=float(err)))
    return results
if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('file',type=Path,nargs='?',default=root.parent/'demo.arm')
    cli.add_argument('--legacy-v3s',action='store_true',help='use the original short-arm bench')
    cli.add_argument('--view',action='store_true')
    cli.add_argument('--speed',type=float,default=.7)
    cli.add_argument('--out',type=Path)
    opt=cli.parse_args()
    if not .1<=opt.speed<=1:cli.error('speed .1 to 1')
    design='MiniArm_V3S' if opt.legacy_v3s else 'MiniArm_Final'
    m=mj.MjModel.from_xml_path(str(root/(design+'.xml')))
    if opt.view:
        import mujoco.viewer
        d=mj.MjData(m)
        with mujoco.viewer.launch_passive(m,d) as viewer:
            records=execute(m,opt.file,opt.speed,viewer,d)
    else:records=execute(m,opt.file,opt.speed)
    data=json.dumps(dict(model=design,mujoco=mj.__version__,nq=m.nq,nu=m.nu,poses=verify(m),program=records),indent=2)
    if opt.out:opt.out.write_text(data,encoding='utf-8')
    else:print(data)
