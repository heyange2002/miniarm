"""Produce the unified hardware package, using the same geometry as Studio."""
from collections import Counter
import csv
import html
import json
import shutil
import struct
from zipfile import ZipFile, ZIP_DEFLATED

import numpy as np

from assembly import (NAME, OUT, KIT, ELBOW, assemble, glb, route,
                      source_data, part, quick_change)

# Source mesh, stable drawing number, description, nominal fit.
STRUCTURE = [
    (99,'A01','回转底盘','J1'), (135,'A02','驱动圆盘','J1'), (136,'A03','回转平台','J1'),
    (134,'A04','后置肩座','J2 舵机移至 +X 侧'), (149,'A05','肩部轴承托架','J2'),
    (122,'A06','左轴承压盖','J2'), (133,'A07','右轴承压盖','J2'),
    (216,'A08','大臂左侧板','肩肘距 220 mm，根部外移 2 mm'),
    (223,'A09','大臂右侧板','肩肘距 220 mm，根部外移 2 mm'),
    (187,'A10','肘部轴承托架','J3'), (214,'A11','肘部左压盖','J3'), (221,'A12','肘部右压盖','J3'),
    (243,'A13','一体小臂','肘腕距 240 mm'), (278,'A14','腕叉左板','J4'),
    (287,'A15','腕叉右板','J4'), (264,'A16','腕部轴承端盖','J4'),
    (288,'A17','腕部桥架','J5'), (297,'A18','夹爪安装板','J6'),
    (298,'A19','夹爪隔套','J6'), (299,'A20','主动齿轮','J6'), (300,'A21','从动齿轮','J6'),
    (301,'A22','主动夹指','J6'), (302,'A23','从动夹指','J6'), (303,'A24','从动垫片','J6'),
    (289,'QC01','腕端导轨座','J5 舵盘，中心凸台 Ø21 × 0.8 mm，分度圆 Ø14 mm'),
    (313,'QC02','夹爪滑块','J6 上排两螺栓，孔距 33.6 mm，安装耳厚 3.2 mm')]
PURCHASE = [
    ('QC03','M3 低头螺钉','4 颗','QC01 与 J5 舵盘','沉孔 Ø6 × 1.8 mm，模型头高 1.6 mm，按舵盘实测有效螺纹选长度。'),
    ('QC04','带定位珠的快卸销总成','1 套','QC01 穿过 QC02','杆 Ø3 mm，孔 Ø3.2 mm，夹持跨度 42 mm，珠心超出 1.4 mm。含手柄及定位珠，外形待实物核对。'),
    ('J2-AX','肩部主轴','1 根','J2 同轴，Ø8 × 124 mm','轴端、台阶及配合按实物复核，不能直接沿用短轴。'),
    ('J2-SP','肩部轴套和调整垫','1 套','中套 58 mm ×1，两侧 6.1 mm ×2','按轴承内圈和轴向间隙复核。'),
    ('J2-TR','肩部同步传动组','1 套','主动轮、从动轮、同步带、锁紧环各 1','传动比 3:1，主动轮轴距约 58.45 mm。复核镜像、带宽、齿形、张力与两侧轮面。'),
    ('J3-TR','肘部同步传动组','1 套','主动轮、从动轮与同步带各 1','传动比 2:1，轴距约 52.75 mm，按实物核齿形及张力。'),
    ('J3-AX','肘部主轴组件','1 套','主轴、横栓螺母各 1，内隔套与调整垫各 2','按两侧轴承及 A13 复核，金属件。'),
    ('J4-AX','腕部短轴组件','1 套','轴、隔套、垫圈、驱动盘、枢轴螺栓与螺母各 1','复核端盖和腕叉。'),
    ('BR-608','608 轴承','4 只','J2、J3 各 2','按整只采购，不按网格内外圈重复计数。'),
    ('BR-6804','6804 轴承','2 只','J2、J3 各 1','核对实际轴承座。'),
    ('BR-625','625 轴承','1 只','J4 非驱动侧','复核短轴。'),
    ('HORN','舵盘','6 件','J1–J6 各 1','优先核对随舵机附件，避免重复采购。'),
    ('J1-FX','回转及肩座紧固件','1 组','底盘 8 对、舵机拉杆 4 对、转盘 4 对、舵盘螺钉 4 颗、肩脚 6 对','按实物孔径、厚度、螺纹和防松方式复核。'),
    ('J2-FX','肩部紧固件','1 组','压盖螺钉 8、舵盘螺钉 4、夹紧 4 对、轮栓 4 对、轴端螺钉与垫片各 2','检查加宽后的轴端露牙和带轮净空。'),
    ('J3-FX','大臂紧固件','1 组','拉杆 4 对、压盖螺钉 8、舵盘螺钉 4、轴端螺钉与垫片各 2','配 A08、A09。'),
    ('J4-FX','腕叉及桥架紧固件','1 组','拉杆 4 对、驱动螺钉 4、端盖 2 对、连接螺栓 8 对','复核 J4 和 J5 装配。'),
    ('J6-FX','夹爪紧固及从动轴组','1 组','横向拉杆含螺母 4 对、从动轴 1、双齿轮螺钉各 4','上排两对穿过 QC02，螺母外移 3.2 mm，按实物确认有效长度。')]
BASE_NAMES = ['左前底壳','左后底壳','右前底壳','右后底壳','左前盖','左后盖','右前盖','右后盖','跨接板','拼接条','控制仓','中心板']


def source_csv(key):
    with (KIT/f'MiniArm_V3S_{key}.csv').open(encoding='utf-8-sig',newline='') as inp:
        return list(csv.reader(inp))


def output_csv(key, rows):
    with (OUT/f'{NAME}_{key}.csv').open('w',encoding='utf-8-sig',newline='') as out:
        csv.writer(out,lineterminator='\n').writerows(rows)


def make_tables(models, wires):
    bom=source_csv('BOM')
    harness=source_csv('Harness')
    routes=source_csv('Routes')
    for row in bom:
        if row[1]=='复用候选':
            row[2:]=['控制仓顶盖、主控板、舵机','按实物','仅复用匹配件','肩座、长臂、轴系和快拆按合并版明细。取消旧 J5 法兰与 J6 垫座。']
        if row[1]=='P00–P08':
            row[1:]=['P00_FitTest','M5 试片','1 片','校核配合','不装入整机。P01–P08 见分项。']
        if row[1]=='H4':
            row[5]+=' 按 220 / 240 mm 长臂全行程实测，P6 保持独立可拔。'
    files=sorted((KIT/'STL').glob('*.stl'))
    counts={f.stem:(4 if f.stem.startswith('P06') else 2 if f.stem[:3] in ['P09','P10','P11','P12','P13']
                    else 3 if f.stem.startswith('P17') else 1) for f in files}
    for f,label in zip(files[1:13],BASE_NAMES,strict=True):
        bom.append(['H2 打印',f.stem,label,f'{counts[f.stem]} 件','底仓或控制仓','按 STL 数量复制或使用对应单盘 3MF。'])
    for ix,code,label,fit in STRUCTURE:
        name=code+'_'+models[ix]['name'].removeprefix(code+'_')
        counts[name]=1
        bom.append(['结构试配',code,label,'1 件',fit,name+'，仅供几何试配，承力、材质和公差另核。'])
    bom.extend([['机械采购',*row] for row in PURCHASE])
    for row in harness:
        if row[0] in ['P2','P3','P4','P5','P6']:
            row[3]+=' 后置肩座及长臂全行程实测后定长。'
            if row[0]=='P6':
                row[3]+=' 随夹爪拆卸前手动断开三芯头，保留手指操作空间。'
    for row,w in zip(routes[1:],wires,strict=True):
        assert row[0]==w['id']
        row[6]=str(w['length'])
        if '合并版' in w['note']:
            row[5]=w['note']
    assert len({row[1] for row in bom})==len(bom)
    for key,rows in [('BOM',bom),('Routes',routes),('Harness',harness),('Holes',source_csv('Holes'))]:
        output_csv(key,rows)
    output_csv('Changes',[['部位','来源','合并版','复核事项'],
        ['控制仓','V3S H2','保持原孔位及 31 件底座用量','原电气候选仍需复核'],
        ['肩部','V3S 前置','J2 后置，根部外移 2 mm/侧','轴、垫片、带轮与线束'],
        ['连杆','140 / 120 mm','220 / 240 mm','两侧板及一体小臂换型'],
        ['腕端','固定法兰及垫座','QC01–QC04，安装高度 15 mm','P6 需手动拔插'],
        ['走线','短臂','J2–J6 及信号干线重排','参考线长禁止直接下料']])
    return bom,harness,counts


def print_files(models, counts):
    for ext in ['STL','3MF']:
        (OUT/ext).mkdir(exist_ok=True)
        for p in (KIT/ext).glob('*.'+ext.lower()):
            shutil.copyfile(p,OUT/ext/p.name)
    for (ix,_,_,_),name in zip(STRUCTURE,list(counts)[23:],strict=True):
        if ix in (289,313):
            _,_,v,f=list(quick_change.meshes())[0 if ix==289 else 2]
        else:
            _,v,f,_=part(ix)
        v=v.astype(float)
        # Put the thin dimension vertical and lay the long links diagonally.
        order=np.argsort(-np.ptp(v,axis=0))
        v=v[:,order]
        if np.linalg.det(np.eye(3)[order])<0:
            v[:,0]*=-1
        if np.ptp(v[:,0])>240:
            v=v@np.array([[1,1,0],[-1,1,0],[0,0,2**.5]])/2**.5
        v=(v-v.min(0)).round(5)
        assert max(v.max(0))<240, (name,v.max(0))
        vertices,inv=np.unique(v,axis=0,return_inverse=True)
        f=inv.reshape(-1)[f]
        edges=Counter((a,b) for tri in f for a,b in zip(tri,np.roll(tri,-1)))
        assert all(n==1 and edges[b,a]==1 for (a,b),n in edges.items()),name
        tri=vertices[f]
        if np.einsum('ij,ij->',np.cross(tri[:,0],tri[:,1]),tri[:,2])<0:
            f=f[:,::-1]
        write_stl(OUT/'STL'/(name+'.stl'),vertices,f)
        write_plate(OUT/'3MF'/(name+'.3mf'),vertices,f)
    report=[['零件','每套数量','用途','STL 单件','3MF 单盘']]
    for name,n in counts.items():
        role='试片' if name[:3] in ('P00','P18') else '底仓' if name.startswith('P') else '机械试配'
        report.append([name,n,role,'STL/'+name+'.stl','3MF/'+name+'.3mf'])
    output_csv('Prints',report)


def write_stl(path,vertices,faces):
    tri=vertices[faces].astype('<f4')
    normal=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    scale=np.linalg.norm(normal,axis=1)
    assert np.all(scale>0),path
    rows=np.zeros(len(faces),dtype=[('normal','<3f4'),('triangle','<9f4'),('attribute','<u2')])
    rows['triangle']=tri.reshape(-1,9)
    rows['normal']=normal/scale[:,None]
    path.write_bytes(struct.pack('<80sI',b'MiniArm Final',len(rows))+rows.tobytes())


def write_plate(path,v,f):
    x,y=128-v.max(0)[:2]/2
    points=''.join(f'<vertex x="{a}" y="{b}" z="{c}"/>' for a,b,c in v)
    triangles=''.join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a,b,c in f)
    doc=f'''<model unit="millimeter" xml:lang="zh-CN" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
    <resources><object id="1" type="model" name="{path.stem}"><mesh><vertices>{points}</vertices>
    <triangles>{triangles}</triangles></mesh></object></resources>
    <build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 {x} {y} 0"/></build></model>'''
    with ZipFile(path,'w',ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
        z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        z.writestr('3D/3dmodel.model',doc)


def replace_data(text,prefix,data):
    start=text.index(prefix)+len(prefix)
    _,end=json.JSONDecoder().raw_decode(text,start)
    return text[:start]+json.dumps(data,ensure_ascii=False,separators=(',',':'))+text[end:]


def viewer(text, models, wires, plan, bom, harness):
    # Keep electrical schematics, picking, cutaway views and BOM links intact.
    text=replace_data(text,'const [models,cables]=JSON.parse(',
                      json.dumps([models,wires],ensure_ascii=False,separators=(',',':')))
    text=replace_data(text,'const rxPlan=',plan)
    for key,rows in [('parts',bom),('cables',harness)]:
        start=text.index('<tbody>',text.index(f'id="{key}"'))+7
        end=text.index('</tbody>',start)
        body=''.join('<tr>'+''.join('<td>'+html.escape(c)+'</td>' for c in row)+'</tr>' for row in rows[1:])
        text=text[:start]+body+text[end:]
    text=text.replace('id="kind">','id="kind"><option value="">全部明细</option><option>结构试配</option><option>机械采购</option>').replace(
        '<option>机械采购</option><option value="">全部明细</option>', '<option>机械采购</option>')
    text=text.replace('MiniArm V3S','MiniArm Final').replace('<small>V3S</small>','<small>Final</small>')
    text=text.replace('MiniArm_V3S_',NAME+'_').replace('>V3S</text>','>H2</text>')
    text=text.replace('<nav><a href="#three">','''<nav><a href="../MiniArm_Studio/MiniArm_Studio.html">运动控制台</a><a href="../MiniArm_V4/MiniArm_V4.html">抓取与快拆</a><a href="#three">''',1)
    text=text.replace('<div id="three">','''<div id="three"><div style="padding:10px 15px;background:#e5f4f1;color:#155853"><b>整机合并版</b>　H2 底仓 · 后置肩座 · 大臂 220 mm · 小臂 240 mm · 腕端横销快拆　<a href="MiniArm_Final_BOM.csv" download>整机 BOM ↓</a>　<a href="MiniArm_Final_Prints.csv" download>试配清单 ↓</a></div>''')
    text=text.replace('<button onclick="window.print()">打印图与表</button>',
                      '<a href="MiniArm_Final_PS1_Wiring.svg" target="_blank" rel="noopener" style="color:#006c62;font-weight:700">PS1 整机接线图 ↗</a><a href="MiniArm_Final_PS1_Wiring.pdf" download style="color:#006c62">A2 PDF ↓</a>'
                      '<a href="MiniArm_Final_H2_Wiring.svg" target="_blank" rel="noopener" style="color:#006c62;font-weight:700">H2 电路接线图 ↗</a><a href="MiniArm_Final_H2_Wiring.pdf" download style="color:#006c62">A3 PDF ↓</a>'
                      '<button onclick="window.print()">打印图与表</button>', 1)
    text=text.replace('<button id="enlarge">放大图纸</button></div>',
                      '<button id="enlarge">放大图纸</button></div>'
                      '<p class="note" style="flex-basis:100%"><b>PS1 串口核对</b>　旧图和线束表中 N028、N030 的 U2 端与微雪 25514 说明冲突。PS1 新图按 A 位 TX 接 TX、RX 接 RX 绘制，制线前须核对实物版本和电平。</p>', 1)
    text=text.replace('hasWire=[0,4,5].includes(i)','hasWire=[4,5].includes(i)')
    text=text.replace('setOptions();fit();rxSwitch(0,.85,"all");','setOptions();fit();go(0);')
    text=text.replace('[0,0,116],[.56,1,.47],565,555','[-110,0,96],[-.42,1,.4],580,688')
    text=text.replace('[0,0,199],[.42,1,.24],433,400','[-153,0,150],[-.22,1,.25],440,565')
    text=text.replace('J5_Plate','QC01_Receiver').replace('J6_Adapter','QC02_Shoe')
    text=text.replace("'QC01_Receiver','J5_Rear'", "'QC01_Receiver','QC03_Bolts','QC04_Grip','J5_Rear'")
    text=text.replace('桥架固定舵机，舵盘与末端法兰同轴。法兰与 J6 转接座对接。','后置肩座搭配 220 / 240 mm 连杆。J5 舵盘固定 QC01 导轨座，快卸销横向锁定滑块。')
    text=text.replace('夹爪座连接腕部法兰。','QC02 滑块与 J6 一同滑出。先断电并拔下 P6。')
    # Guide endpoints use the actual part centroids in the new assembly.
    start=text.index("  rxGuide('J3_axle','Fore_Frame'")
    end=text.index('\n}',text.index(' if(scope===7)for(let s',start))
    mid=text[text.index(' if(scope===0||scope<0)',start):text.index(' if(scope===3){rxGuide',start)]
    text=text[:start]+"""  rxGuide('J3_axle','Fore_Frame',"""+json.dumps(ELBOW.tolist())+""")
  rxGuide('Wrist_Yoke1','J5_Bridge',rxNames.get('J5_Bridge').userData.anchor.toArray())
  rxGuide('QC01_Receiver','QC02_Shoe',rxNames.get('QC01_Receiver').userData.anchor.toArray())
 }
"""+mid+""" const pairs={
  3:[['J2_EndBolt-1','J2_EndBolt1'],['J2_HornBolt0','J2_Housing']],
  4:[['J3_EndBoltL','J3_EndBoltR'],['J3_Housing','J3_HornBolt0'],['J3_CrossNut','J3_CrossBolt']],
  5:[['J4_DriveBolt0','J4_PivotScrew']],
  6:[['J5_Rear','QC01_Receiver'],['QC04_Pin','QC04_Grip']],
  7:[['J6_B01_Mount','J6_B05_Finger'],['J6_B01_Mount','J6_B06_Finger']]};
 for(const [a,b] of pairs[scope]||[])rxGuide(a,b,rxNames.get(a).userData.anchor.toArray(),rxNames.get(b).userData.anchor.toArray())"""+text[end:]
    (OUT/(NAME+'.html')).write_text(text,encoding='utf-8')


def generate():
    OUT.mkdir(exist_ok=True)
    text,models,wires,plan=source_data()
    assemble(models,plan)
    route(models,wires)
    bom,harness,counts=make_tables(models,wires)
    print_files(models,counts)
    for exploded in (False,True):
        glb(models,plan,wires,exploded)
    viewer(text,models,wires,plan,bom,harness)
    shutil.copyfile(KIT/'MiniArm_V3S_Mount.png',OUT/(NAME+'_Mount.png'))
    print(len(bom)-1,'BOM rows,',len(counts),'plate types,',len(wires),'cables')


if __name__=='__main__':
    generate()
