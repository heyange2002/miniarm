"""Combine the original H2 installation data with the final arm. All units mm."""
import json
import struct

import numpy as np

from geometry import KIT, ROOT, S, E, W, UPPER, FORE, pitch, part
import quick_change

OUT = ROOT.parent / 'MiniArm_Final'
NAME = 'MiniArm_Final'
A, B, C = 135, 215, 12  # link pitch, forearm pitch and wrist-frame orientation
ELBOW = S + UPPER*pitch(A)[:, 0]
WRIST = ELBOW + FORE*pitch(B)[:, 0]
ARM = [*range(100, 314), *range(370, 440)]
ORIGINS = dict(frame=S, output=S, input=S+[58.44612108, 0, 0], upper=S,
               elbowInput=ELBOW-52.75037754*pitch(A)[:, 0], fore=ELBOW,
               tool=WRIST, left=WRIST+pitch(C)@[18,-16,-136], right=WRIST+pitch(C)@[18,16,-136])
ANGLES = dict(frame=0, input=0, output=A, upper=A, elbowInput=A, fore=B, tool=C, left=C, right=C)
QD = [('QC01_Receiver','腕端导轨座',6), ('QC03_Bolts','腕座低头螺钉 ×4',6),
      ('QC02_Shoe','夹爪滑块',7), ('QC04_Pin','快卸销杆',6),
      ('QC04_Grip','快卸销手柄',6), ('QC04_Ball','快卸销定位珠',6)]


def decode(text, prefix):
    return json.JSONDecoder().raw_decode(text.split(prefix, 1)[1])[0]


def source_data():
    text = (KIT/'MiniArm_V3S.html').read_text(encoding='utf-8')
    models, wires = json.loads(decode(text, 'const [models,cables]=JSON.parse('))
    plan = decode(text, 'const rxPlan=')
    assert len(models)==789 and len(wires)==83 and models[289]['name']=='J5_Plate'
    return text, models, wires, plan


def mesh_update(model, vertices, faces):
    model.update(v=np.round(vertices.astype(float), 5).tolist(), f=faces.tolist())


def assemble(models, plan):
    # HTML uses the H2 mounting origin. The GLB exporter restores the 114 mm
    # table offset. Preserve all H2 indices referenced by the cutaway views.
    for i in ARM:
        group, v, f, _ = part(i)
        mesh_update(models[i], v @ pitch(ANGLES[group]).T + ORIGINS[group], f)
        level, d, _, caption = plan[i]
        angle = {4:A-51, 5:B-141, 6:C+62, 7:C+62}.get(level, 0)
        local = pitch(angle)@d
        if level==3:
            local[0]*=-1
        # Whole-machine separation keeps each stage near its mating joint.
        offset = {2:[0,0,316], 3:[0,0,465], 4:[-145,0,510],
                  5:[-338,0,524], 6:[-528,0,495], 7:[-560,48,342]}[level]
        plan[i] = [level, local.round(4).tolist(), (offset+.42*local).round(4).tolist(), caption]
    for j, ((name, label, level), (_, color, v, f)) in enumerate(zip(QD,quick_change.meshes(),strict=True)):
        model = dict(name=name,k='arm',L=3,c=color)
        mesh_update(model, v @ pitch(C).T + WRIST, f)
        local = pitch(C) @ ([0,0,-80] if j==0 else [0,0,-125] if j==1 else
                            [0,65,0] if j==2 else [99,0,-80])
        wide = [-528,0,495] if level==6 else [-560,48,342]
        entry = [level,local.round(4).tolist(),(wide+.42*local).round(4).tolist(),label]
        if j in (0,2):
            idx = 289 if j==0 else 313
            models[idx],plan[idx] = model, entry
        else:
            plan.insert(len(models), entry)
            models.append(model)


def endpoint(joint, point):
    """Move each original plug terminal with its servo housing."""
    p = np.array(point)
    if joint==2:
        return p*[-1,1,1]
    if joint==3:
        return ELBOW+pitch(A-51)@(p-E)
    if joint==4:
        return WRIST+pitch(B-141)@(p-W)
    return WRIST+pitch(C+62)@(p-W)


def tube(points, diameter):
    # Parallel-transport octagonal sections, as used by the wiring viewer.
    p = np.asarray(points)
    tangents = np.gradient(p,axis=0)
    tangents /= np.linalg.norm(tangents,axis=1)[:,None]
    rings, faces = [], []
    u = np.eye(3)[np.argmin(abs(tangents[0]))]
    a = np.arange(8)*np.pi/4
    for i,t in enumerate(tangents):
        v = np.cross(t,u)
        v /= np.linalg.norm(v)
        u = np.cross(v,t)
        rings.append(p[i]+diameter*.5*(np.outer(np.cos(a),u)+np.outer(np.sin(a),v)))
        if i:
            for k in range(8):
                l,r = 8*i+k,8*i+(k+1)%8
                faces.extend([[l-8,r-8,r],[l-8,r,l]])
    n = 8*(len(p)-1)
    for k in range(1,7):
        faces.extend([[0,k+1,k],[n,n+k,n+k+1]])
    return np.vstack(rings),np.asarray(faces)


def rounded_path(points):
    # Preserve terminal positions and tangent directions at each plug.
    points=np.array(points)
    path=[points[0]]
    for prev,corner,nxt in zip(points,points[1:],points[2:]):
        a,b=prev-corner,nxt-corner
        la,lb=np.linalg.norm(a),np.linalg.norm(b)
        if min(la,lb)<.01 or np.dot(a,b)<-.995*la*lb:
            path.append(corner)
            continue
        r=min(32,.44*la,.44*lb)
        path.extend(corner+r*((1-t)**2*a/la+t*t*b/lb) for t in np.linspace(0,1,9))
    path.append(points[-1])
    return np.array(path)


def route(models, wires):
    # Retain the internal power path to the rotating service loop. Route the
    # harness on the outside of the links, with a separate unplug point at P6.
    taps = np.array([[35,85,125], ELBOW+[51,78,-50], WRIST+[27,68,25],
                     WRIST+[-25,52,2], WRIST+[-36,45,-96]])
    for i,tap in enumerate(taps):
        m=models[440+i]
        old=np.array(wires[14+2*i]['p'][0])
        m['v']=(np.asarray(m['v'])-old+tap).round(4).tolist()
    for index in [*range(10),*range(13,23)]:
        w=wires[index]
        old=np.asarray(w['p'])
        if index<10 or index==13:
            # Retain every point below the original exit from the control bay.
            end=int(np.argmax(old[:,2]>100))
            assert end>0
            pts=list(old[:end])
            if index==13:
                pts.append(taps[0])
            else:
                j=index//2+2
                lane=[0,-(index+1)*2.5,0]
                pts.extend(taps[:min(j-1,2)]+lane)
                if j>=4:
                    pts.append(ELBOW+[-2,81,4]+lane)
                    pts.extend(taps[2:j-1]+lane)
        elif index%2:
            pts=[taps[(index-15)//2],taps[(index-15)//2+1]]
            if index==17:
                pts.insert(1,ELBOW+[-2,81,4])
        else:
            j=(index-14)//2+2
            pts=[taps[j-2]]
        if index<10 or index%2==0:
            end=endpoint(j,old[-1])
            # Preserve the insertion direction at the connector.
            approach=endpoint(j,old[-2])-end
            approach *= 14/np.linalg.norm(approach)
            if j==2:
                pts.append([104+index*3,48,135])
            elif j==3:
                pts.extend([ELBOW+[88,45,-28],ELBOW+[86,-55,-29],end+[0,-42,0]])
            elif j==6:
                pts.append(WRIST+[-46,31,-116])
            pts.extend([end+approach,end])
        pts=rounded_path(pts).round(3)
        assert np.isfinite(pts).all()
        w['p']=pts.tolist()
        w['length']=round(float(np.linalg.norm(np.diff(pts,axis=0),axis=1).sum()),1)
        w['note']='合并版参考姿态示意，活动弯环需全行程实测。'+('P6 在快拆前拔下。' if w['kb']=='J6' else '')
        m=models[706+index]
        assert m['name']==w['id']
        mesh_update(m,*tube(pts,w['d']))


def glb(models, plan, wires, exploded):
    # Grouped, indexed triangle meshes. Coordinates are metres, Y up.
    groups=['H2','P07','J1','J2','J3','J4','J5','J6','Harness']
    if exploded:
        groups.pop()  # No harness in the separated mechanical view.
    nodes=[dict(name=g,children=[]) for g in groups]
    scene=dict(asset=dict(version='2.0',generator='MiniArm Final'),scene=0,
               scenes=[dict(nodes=list(range(len(groups))))],nodes=nodes,
               materials=[],meshes=[],bufferViews=[],accessors=[])
    binary=bytearray()
    colors={}
    def attr(data, typ, component, target):
        ix=len(scene['accessors'])
        scene['bufferViews'].append(dict(buffer=0,byteOffset=len(binary),byteLength=data.nbytes,target=target))
        scene['accessors'].append(dict(bufferView=ix,componentType=component,type=typ,count=len(data),
                                       min=data.min(axis=0).reshape(-1).tolist(),max=data.max(axis=0).reshape(-1).tolist()))
        binary.extend(data.tobytes())
        return ix
    dc={'PS1'} | {w['id'] for w in wires if w['mode']=='dc'}
    for m,(level,_,d,_) in zip(models,plan):
        if (level<0 and exploded) or m['k'] in dc:
            continue
        v=np.asarray(m['v'],float)+[0,0,114]
        if exploded:
            v+=d
        v=v[:,[0,2,1]]*[.001,.001,-.001]
        f=np.asarray(m['f'],dtype='<u4')
        normal=np.zeros_like(v)
        triangles=v[f]
        normals=np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0])
        for ids in f.T:
            np.add.at(normal,ids,normals)
        lengths=np.linalg.norm(normal,axis=1)
        normal[lengths==0]=[0,1,0]
        normal/=np.where(lengths==0,1,lengths)[:,None]
        color=m['c']
        if color not in colors:
            colors[color]=len(colors)
            rgb=[x/255 for x in bytes.fromhex(color[1:])]
            scene['materials'].append(dict(doubleSided=True,pbrMetallicRoughness=dict(
                baseColorFactor=rgb+[1],metallicFactor=.11,roughnessFactor=.66)))
        attrs=dict(POSITION=attr(v.astype('<f4'),'VEC3',5126,34962),
                   NORMAL=attr(normal.astype('<f4'),'VEC3',5126,34962))
        prim=dict(attributes=attrs,indices=attr(f.ravel(),'SCALAR',5125,34963),material=colors[color])
        nodes[level if level>=0 else 8]['children'].append(len(nodes))
        nodes.append(dict(name=m['name'],mesh=len(scene['meshes'])))
        scene['meshes'].append(dict(name=m['name'],primitives=[prim]))
    scene['buffers']=[dict(byteLength=len(binary))]
    data=json.dumps(scene,separators=(',',':'),allow_nan=False).encode()
    data+=b' '*(-len(data)%4)
    out=OUT/(NAME+('_Exploded' if exploded else '')+'.glb')
    out.write_bytes(struct.pack('<4sIII4s',b'glTF',2,len(data)+len(binary)+28,len(data),b'JSON')+
                    data+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
    print(out.name,len(scene['meshes']),'meshes')
