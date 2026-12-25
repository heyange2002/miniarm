"""V4 mesh coordinates in mm. Z=0 is the desktop, reach is along -X."""
from pathlib import Path
import json
import struct

import numpy as np

ROOT = Path(__file__).resolve().parent
KIT = ROOT.parent / "MiniArm_V3S_Kit"
UPPER, FORE = 220, 240
SHOULDER = np.array([0., 0., 266.])
TARGET = 170 + 200
WRIST_X = -(TARGET + 28)
# Original GLB vertices are in assembly coordinates, before the glTF Y-up transform.
S = np.array([0., 0., 152.])
E = np.array([88.10485475, 0., 260.8004346])
W = np.array([-5.15266062, 0., 336.31888153])


def pitch(deg):
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    return np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])


with (KIT / "MiniArm_V3S.glb").open("rb") as stream:
    stream.seek(12)
    length, kind = struct.unpack("<I4s", stream.read(8))
    assert kind == b"JSON"
    scene = json.loads(stream.read(length))
    stream.read(8)
    binary = stream.read()


def array(index):
    a = scene["accessors"][index]
    view = scene["bufferViews"][a["bufferView"]]
    offset = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]
    n = a["count"] * (3 if a["type"] == "VEC3" else 1)
    return np.frombuffer(binary, dtype, n, offset).reshape(-1, 3)


def source(i):
    prim = scene["meshes"][i]["primitives"][0]
    v = array(prim["attributes"]["POSITION"]).astype(float)
    return v, array(prim["indices"]).astype(np.int32), prim["material"]


# Local frames follow the original link axes. Shift only beyond a straight
# section, preserving bearing bores and the J3 input-to-output spacing.
def part(i):
    v, faces, color = source(i)
    if i < 100 or i >= 440 or 314 <= i < 370:
        group = "base"
        v[:, 2] += 114
    elif i < 183 or 370 <= i < 384:
        v -= S
        group = "frame"
        if i in (134, 137, 182) or 138 <= i <= 152 or 168 <= i <= 172 or i >= 370:
            v[:, 0] *= -1
            faces = faces[:, ::-1]
        # Widen the root by 2 mm on either side. Extend both spacers
        # and the axle, and keep the belt and both pulleys coplanar.
        if 159 <= i <= 167 or 173 <= i <= 182:
            v[:, 1] += 2 * np.sign(v[:, 1]) * (np.abs(v[:, 1]) > 36.1)
        elif 168 <= i <= 172:
            v[v[:, 1] < -47, 1] -= 2
        if i == 137 or 168 <= i <= 172:
            group = "input"
            v[:, 0] -= 58.44612108
        elif 159 <= i <= 167 or 173 <= i <= 181:
            group = "output"
            v = v @ pitch(51)
    elif 183 <= i <= 223 or i == 234 or 384 <= i < 398:
        group = "upper"
        v = (v - S) @ pitch(51)
        if i in (216, 223):
            root = np.abs(v[:, 1]) > 40
            v[root, 1] += 2 * np.sign(v[root, 1])
            v[v[:, 0] > 28, 0] += UPPER - 140
        else:
            v[:, 0] += UPPER - 140
        if i in (183, 188, 197, 198, 199, 200):
            group = "elbowInput"
            v[:, 0] -= UPPER - 52.75037754
    elif (224 <= i <= 248 and i != 244) or 398 <= i < 412:
        group = "fore"
        v = (v - E) @ pitch(141)
        if i == 243:
            v[v[:, 0] > 33, 0] += FORE - 120
        elif i >= 235:
            v[:, 0] += FORE - 120
    else:
        group = "tool"
        v = (v - W) @ pitch(-62)
        if i in (293, 294):
            # Slide only the two nuts out over the 3.2 mm mounting ear.
            v[(v[:, 0] < -20) & (v[:, 0] > -24), 0] -= 3.2
        if i in (290, 299, 301, 305, 307, 309, 311):
            group = "left"
            v -= [18, -16, -136]
        elif i in (300, 302, 306, 308, 310, 312):
            group = "right"
            v -= [18, 16, -136]
    return group, v, faces, color


def solve(height):
    """Vertical tool path. Return J2–J4 commands and absolute link angles."""
    dz = height - SHOULDER[2]
    bend = np.arccos((WRIST_X**2 + dz**2 - UPPER**2 - FORE**2) / (2 * UPPER * FORE))
    rise = np.arctan2(dz, -WRIST_X) + np.arctan2(FORE * np.sin(bend), UPPER + FORE * np.cos(bend))
    a = 180 - np.degrees(rise)
    b = a + np.degrees(bend)
    q = np.array([a - 135, b - a - 80, 270 - b - 67])
    assert np.all(q >= [-45, -35, -60]) and np.all(q <= [45, 15, 20])
    wrist = SHOULDER + UPPER * pitch(a)[:, 0] + FORE * pitch(b)[:, 0]
    np.testing.assert_allclose(wrist, [WRIST_X, 0, height], atol=1e-6)
    return q
