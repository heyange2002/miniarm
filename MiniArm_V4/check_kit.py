"""Read back the release files independently of the source-model arrays."""
import csv
from html.parser import HTMLParser
import json
import struct
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from assembly import OUT, NAME


class Table(HTMLParser):
    def __init__(self, key):
        super().__init__()
        self.rows=[]
        self.cell=None
        self.key=key
        self.inside=False

    def handle_starttag(self, tag, attrs):
        if tag=='table':
            self.inside=dict(attrs).get('id')==self.key
        if self.inside and tag=='tr':
            self.rows.append([])
        if self.inside and tag=='td':
            self.cell=''

    def handle_endtag(self, tag):
        if tag=='table':
            self.inside=False
        if self.inside and tag=='td':
            self.rows[-1].append(self.cell)
            self.cell=None

    def handle_data(self, data):
        if self.cell is not None:
            self.cell+=data


def read(key):
    with (OUT/f'{NAME}_{key}.csv').open(encoding='utf-8-sig') as stream:
        return list(csv.reader(stream))[1:]


def verify():
    page=(OUT/f'{NAME}.html').read_text(encoding='utf-8')
    for key,table in [('BOM','parts'),('Harness','cables')]:
        parser=Table(table)
        parser.feed(page)
        assert [r for r in parser.rows if r]==read(key),key
    rows=read('BOM')
    qty={r[1]:r[3].split()[0] for r in rows}
    assert len(qty)==len(rows)
    prints=read('Prints')
    total=0
    for name,count,kind,stl,plate in prints:
        key=name if name.startswith('P') else name.split('_')[0]
        assert qty[key]==count,(key,count)
        data=(OUT/stl).read_bytes()
        n,=struct.unpack_from('<I',data,80)
        assert len(data)==84+n*50
        tri=np.ndarray((n,3,3),'<f4',buffer=data,offset=96,strides=(50,12,4))
        assert np.isfinite(tri).all()
        _,indices=np.unique(tri.reshape(-1,3),axis=0,return_inverse=True)
        faces=indices.reshape(-1,3)
        edges=np.column_stack((faces.ravel(),np.roll(faces,-1,axis=1).ravel()))
        _,mult=np.unique(np.sort(edges,axis=1),axis=0,return_counts=True)
        assert np.all(mult==2),name
        with ZipFile(OUT/plate) as z:
            doc=ET.fromstring(z.read('3D/3dmodel.model'))
        items=doc.findall('{*}build/{*}item')
        assert doc.get('unit')=='millimeter' and len(items)==int(count),name
        for item in items:
            shape=doc.find(".//{*}object[@id='"+item.get('objectid')+"']")
            assert len(shape.findall('.//{*}triangle'))==n,name
            v=np.array([[float(a.get(k)) for k in 'xyz'] for a in shape.findall('.//{*}vertex')])
            if 'transform' in item.attrib:
                transform=np.fromstring(item.get('transform'),sep=' ').reshape(4,3)
                v=v@transform[:3]+transform[3]
            assert v.min()>-.01 and v.max()<256.01 and abs(v[:,2].min())<.01,name
        if kind!='试片':
            total+=int(count)
    print(len(rows),'BOM lines;',len(prints),'closed STL and matching 3MF plates;',total,'parts except coupons')
    for suffix in ('','_Exploded'):
        data=(OUT/(NAME+suffix+'.glb')).read_bytes()
        magic,version,size,n,tag=struct.unpack_from('<4sIII4s',data)
        assert magic==b'glTF' and version==2 and len(data)==size and tag==b'JSON'
        scene=json.loads(data[20:20+n])
        names={m['name'] for m in scene['meshes']}
        assert {'QC01_Receiver','QC02_Shoe','QC04_Pin','Shoulder_Frame','Upper_Rail1','Fore_Frame','P07_ControlTub'}<=names
        assert not ({'J5_Plate','J6_Adapter'} & names)
        assert ('N009' in names)==(suffix=='')
    packed=json.JSONDecoder().raw_decode(page.split('const [models,cables]=JSON.parse(')[1])[0]
    models,wires=json.loads(packed)
    for row,wire in zip(read('Routes'),wires,strict=True):
        assert row[0]==wire['id'] and float(row[6])==wire['length']
        if '合并版' in wire['note']:
            actual=np.linalg.norm(np.diff(wire['p'],axis=0),axis=1).sum()
            assert abs(actual-wire['length'])<.051
    for i,j,L in [(162,224,220),(224,244,240)]:
        def axis(k):
            v=np.array(models[k]['v'])[:,[0,2]]
            return .5*(v.max(0)+v.min(0))
        assert abs(np.linalg.norm(axis(i)-axis(j))-L)<.15,(i,j)
    print('GLB, axis distances, harness and route tables OK')


if __name__=='__main__':
    verify()
