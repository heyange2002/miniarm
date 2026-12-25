"""Generate self-contained MJCF from the exact mesh batches consumed by Studio."""
import base64
import gzip
import json
import xml.etree.ElementTree as ET

import numpy as np

from geometry import ROOT, UPPER, FORE, SHOULDER

SIM = ROOT.parent/'MiniArm_Studio'/'simulation'


def xyz(v):
    return ' '.join(f'{x/1000:.10g}' for x in v)


def generate(packed):
    xml = ET.parse(SIM/'MiniArm_V3S.xml')
    root = xml.getroot()
    root.set('model','MiniArm Final')
    root.find('compiler').attrib.pop('meshdir')
    root.find('statistic').attrib.update(center='-.12 0 .19',extent='.82')
    root.find('.//geom[@name="bench"]').set('pos','0 0 -.0001')
    asset=root.find('asset')
    for elem in asset.findall('mesh'):
        asset.remove(elem)
    bodies={b.get('name'):b for b in root.iter('body')}
    for b in bodies.values():
        for g in b.findall('geom'):
            b.remove(g)

    # Keep the original servo/equality test bench. Masses and diagonal
    # inertias are approximations, not load ratings or motor identification.
    specs={
        'turntable':(SHOULDER,0,[12,0,-32]),'upper_arm':([0,0,0],135,[110,0,0]),
        'forearm':([UPPER,0,0],80,[120,8,0]),'wrist':([FORE,0,0],67-270,[-8,0,-52]),
        'tool':([0,0,0],0,[2,-5,-117]),'jaw_A':([18,-16,-136],0,[10,-4,-25]),
        'jaw_B':([18,16,-136],0,[10,4,-25]),
        'input24':([58.44612108,0,0],0,[0,-46,0]),
        'elbow_pulley':([UPPER-52.75037754,0,0],0,[0,33.55,0])}
    for key,(p,ang,center) in specs.items():
        b=bodies[key]
        b.set('pos',xyz(p))
        b.set('euler',f'0 {-ang} 0')
        b.find('inertial').set('pos',xyz(center))
    bodies['tool'].find('joint').set('axis','0 0 -1')
    for name in ('jaw_A','jaw_B'):
        bodies[name].find('joint').set('axis','-1 0 0')
    root.find('.//site[@name="TCP"]').set('pos',xyz([28,0,-192]))
    for key in list(root.find('keyframe')):
        if key.get('name')!='Home':
            root.find('keyframe').remove(key)
    dest=dict(base='base',frame='turntable',input='input24',upper='upper_arm',output='upper_arm',
              elbowInput='elbow_pulley',fore='forearm',wrist='wrist',tool='tool',left='jaw_A',
              right='jaw_B',receiver='tool',pin='tool',shoe='tool',detent='tool')
    for group,color,points,indices in json.loads(gzip.decompress(base64.b64decode(packed))):
        name=group+'_'+color[1:]
        v=np.frombuffer(base64.b64decode(points),dtype='<f4')
        f=np.frombuffer(base64.b64decode(indices),dtype='<u4')
        ET.SubElement(asset,'mesh',name=name,scale='.001 .001 .001',inertia='convex',
                      vertex=' '.join(f'{n:.7g}' for n in v),face=' '.join(map(str,f)))
        rgba=' '.join(f'{x/255:.5g}' for x in bytes.fromhex(color[1:]))+' 1'
        ET.SubElement(bodies[dest[group]],'geom',type='mesh',mesh=name,rgba=rgba,
                      mass='0',conaffinity='0',contype='0')
    ET.indent(root)
    xml.write(SIM/'MiniArm_Final.xml',encoding='utf-8')
