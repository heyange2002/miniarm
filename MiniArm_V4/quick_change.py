"""V4 wrist / J6 change plate. J5 local coordinates in mm, depth along -Z."""
from functools import lru_cache
from pathlib import Path
import struct

from manifold3d import Manifold as Solid
import numpy as np
import fcl

from clearance import collision_mesh, distance

PIN_Y, PIN_DEPTH = 9, 88.5
PULL, SLIDE = 52, 66
MOUNT = [(7, 0), (-7, 0), (0, 7), (0, -7)]
EAR = (-32.8, .8)


def box(x0, x1, y0, y1, top, bottom):
    return Solid.cube((x1-x0, y1-y0, bottom-top)).translate((x0, y0, -bottom))


def cylinder(x, y, top, bottom, radius):
    return Solid.cylinder(bottom-top, radius, circular_segments=48).translate((x, y, -bottom))


def cross(x0, x1, radius, y=PIN_Y, depth=PIN_DEPTH):
    shaft = Solid.cylinder(x1-x0, radius, circular_segments=48)
    return shaft.rotate((0, 90, 0)).translate((x0, y, -depth))


def plate(x0, x1, y0, y1, top, bottom, r):
    return Solid.batch_hull([cylinder(x, y, top, bottom, r)
                             for x in (x0+r, x1-r) for y in (y0+r, y1-r)])


@lru_cache
def components():
    # Retain the 82..97 stack. The rail entrance faces +Y. The closed end
    # limits insertion; the eccentric cross hole prevents reversed locking.
    # The stationary J5 cover (mesh 268) reaches the horn face. Relieve
    # everything outside the rotating boss rather than rubbing on that cover.
    receiver = plate(-21, 21, -24, 22, 82.8, 93.8, 3)
    receiver += cylinder(0, 0, 82, 82.8, 10.5)
    receiver -= box(-17, 17, -21, 24, 85.8, 91.2)
    receiver -= box(-13, 13, -21, 24, 91, 95)
    receiver -= cylinder(0, 0, 81, 87, 3.5)
    bolts = []
    for x, y in MOUNT:
        receiver -= cylinder(x, y, 81, 87, 1.7)
        receiver -= cylinder(x, y, 84, 87, 3)
        bolt = cylinder(x, y, 84, 85.6, 2.8) + cylinder(x, y, 79.6, 84, 1.46)
        socket = Solid.cylinder(1.2, 1.16, circular_segments=6).translate((x, y, -85.7))
        bolts.append(bolt-socket)

    # A single shoe with an integral side ear under the upper pair of J6 nuts.
    shoe = plate(-16.8, 16.8, -21, 21, 86, 91, 1.2)
    shoe += plate(-12.8, 12.8, -21, 21, 91, 94, 1)
    shoe += plate(-23.8, 21, -22, 22, 94, 97, 2.5)
    shoe += box(-23.8, -20.6, -37, 5, 97, 111)
    for y in EAR:
        shoe -= cross(-25, -19, 1.7, y, 106)
    bore = cross(-25, 25, 1.6)
    receiver -= bore
    shoe -= bore
    # Pin is a purchased-part envelope. Retractable ball is shown separately.
    pin = cross(-23.5, 21.1, 1.5)
    pin -= cylinder(-22.4, PIN_Y, 86, 89, .84)
    knob = cross(21.1, 22.2, 3.8) + cross(22.2, 25.6, 2.9) + cross(25.6, 26.9, 3.8)
    for x in (22.6, 23.6, 24.6):
        knob += cross(x, x+.45, 3.35)
    ball = Solid.sphere(.78, 32).translate((-22.4, PIN_Y, -PIN_DEPTH+1.15))
    return [('receiver', '#364c61', receiver), ('receiver', '#aebac7', Solid.compose(bolts)),
            ('shoe', '#18a497', shoe), ('pin', '#c3ccd5', pin), ('pin', '#fa941f', knob),
            ('detent', '#e3eaf2', ball)]


def meshes():
    for name, color, shape in components():
        data = shape.to_mesh()
        yield name, color, data.vert_properties[:, :3], data.tri_verts


def export_stl():
    folder = Path(__file__).parent / 'quick_change'
    folder.mkdir(exist_ok=True)
    for name, _, shape in (components()[0], components()[2]):
        data = shape.to_mesh()
        triangles = data.vert_properties[data.tri_verts, :3]
        with (folder / (name+'.stl')).open('wb') as output:
            output.write(struct.pack('<80sI', b'MiniArm V4 fit prototype, mm', len(triangles)))
            for a, b, c in triangles:
                n = np.cross(b-a, c-a)
                norm = np.linalg.norm(n)
                assert norm > 0
                output.write(struct.pack('<12fH', *(n/norm), *a, *b, *c, 0))


def wrist_gap():
    """Check the two closest rotating parts against the static J5 housing."""
    wrist = collision_mesh([244, *range(249, 266), *range(267, 289), *range(412, 426)])
    samples = []
    for name, _, vertices, faces in meshes():
        if name != 'receiver':
            continue
        model = fcl.BVHModel()
        model.beginModel(len(faces), len(vertices))
        model.addSubModel(vertices.astype(float), faces.astype(np.int32))
        model.endModel()
        rotating = fcl.CollisionObject(model)
        for theta in np.radians(np.arange(-90, 91)):
            c, s = np.cos(theta), np.sin(theta)
            rotating.setRotation(np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]]))
            samples.append(distance(wrist, rotating))
    return min(samples)


def verify():
    receiver, bolts, shoe, pin, knob, ball = [s for _, _, s in components()]
    for solid in (receiver, shoe, pin, knob, ball):
        assert len(solid.decompose()) == 1 and solid.volume() > 0
    # The removable shoe must not slide past the installed pin.
    assert (shoe.translate((0, 1, 0)) ^ pin).volume() > 0
    # The existing fence encloses all new parts, including the offset ear.
    for _, _, solid in components():
        points = solid.to_mesh().vert_properties
        assert np.max(np.abs(points[:, 0])) <= 27
        assert np.max(np.abs(points[:, 1])) <= 37
        assert np.max(np.abs(points[points[:, 2]>-97, 1])) <= 27
        assert np.all(points[points[:, 2]<-97, 0]<=20)
        assert points[:, 2].min()>=-150 and points[:, 2].max()<=-77.4
    fixed = receiver + bolts
    # At Y=0 the rear shoulder seats against the stop. The first 0.5 mm
    # moves away from that face. Thereafter both guides are parallel.
    assert (fixed ^ shoe).volume() < 1.e-6
    assert (fixed ^ shoe.translate((0, -.1, 0))).volume() > 0
    guide_gap = min(fixed.min_gap(shoe.translate((0, y, 0)), 1) for y in np.arange(.5, SLIDE+.1, .5))
    seated = fixed + shoe
    pin_gap = min(seated.min_gap(pin.translate((x, 0, 0)), 1)
                  for x in np.arange(0, PULL+.1, 1))
    assert guide_gap > .19 and pin_gap > .09
    assert seated.min_gap(knob, 1) > .09
    assert seated.min_gap(ball, 1) > .5
    assert seated.min_gap(ball.translate((0, 0, -.5)), 1) > .5
    assert (ball.translate((0, 0, -.5)) ^ pin).volume() < 1.e-6
    assert (pin+knob).translate((PULL,0,0)).min_gap(shoe, 20)>7
    assert shoe.translate((0, SLIDE, 0)).min_gap(receiver, 20)>5
    wrist = wrist_gap()
    assert wrist > .79
    print('J5 minimum mounting clearance (mm)', wrist)
    print('V4 change plate: rail / pin mesh gaps (mm)', guide_gap, pin_gap)
    return dict(pull=PULL, slide=SLIDE, guide=round(guide_gap, 3), wrist=round(wrist, 3))


if __name__ == '__main__':
    verify()
    export_stl()
