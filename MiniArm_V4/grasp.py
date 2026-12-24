"""Prescribed vertical wrist trajectory with free, frictional cube dynamics."""
import numpy as np
import mujoco as mj

from geometry import TARGET, WRIST_X, part, solve

DT = 0.001
Z_LOW = 199.
TRAVEL = 50.
OPEN = 8.
CLOSE = -4.


def finger_meshes(index):
    # Extrude the actual distal face triangles. A single convex hull would
    # fill the finger's concavity and create contacts in empty space.
    _, vertices, faces, _ = part(index)
    triangles = vertices[faces]
    outside = np.min(triangles[:, :, 0], axis=1) > 11.99
    distal = np.min(triangles[:, :, 2], axis=1) < -34
    for j, tri in enumerate(triangles[outside & distal]):
        prism = np.vstack([tri, tri - [4, 0, 0]])
        coords = " ".join(f"{x:.10f}" for x in prism.ravel() / 1000)
        yield f'<mesh name="f{index}_{j}" vertex="{coords}"/>'


def model():
    assets = []
    jaws = []
    for index, side in [(301, -1), (302, 1)]:
        meshes = list(finger_meshes(index))
        assert meshes
        assets.extend(meshes)
        shapes = "".join(f'<geom type="mesh" mesh="f{index}_{j}" contype="2" conaffinity="1"/>'
                         for j in range(len(meshes)))
        jaws.append(f"""
          <body name="jaw{index}" pos=".018 {side * .016} -.136">
            <inertial pos=".01 0 -.03" mass=".01" diaginertia="2e-5 2e-5 2e-6"/>
            <joint name="j{index}" axis="{side} 0 0" damping=".012"/>
            {shapes}
          </body>""")
    xml = f"""
    <mujoco>
      <compiler angle="radian"/>
      <option timestep="{DT}" cone="elliptic" impratio="10" iterations="80"/>
      <default><geom friction=".65 .002 .0001" solref=".004 1" solimp=".95 .99 .001"/></default>
      <asset>{''.join(assets)}</asset>
      <worldbody>
        <geom name="table" type="plane" size="1 1 .01"/>
        <body name="wrist" gravcomp="1" pos="{WRIST_X / 1000} 0 0">
          <inertial pos="0 0 0" mass="1" diaginertia=".01 .01 .01"/>
          <joint name="lift" type="slide" axis="0 0 1"/>
          {''.join(jaws)}
        </body>
        <body name="block" pos="{-TARGET / 1000} 0 .01">
          <freejoint/>
          <geom name="cube" type="box" size=".01 .01 .01" mass=".010"/>
        </body>
      </worldbody>
      <equality><joint joint1="j302" joint2="j301" solref=".003 1"/></equality>
      <actuator>
        <position joint="j301" kp="1.2" forcelimited="true" forcerange="-.08 .08"/>
        <position joint="lift" kp="5000" kv="140"/>
      </actuator>
    </mujoco>"""
    return mj.MjModel.from_xml_string(xml)


def ease(x):
    x = min(1., max(0., x))
    return x * x * (3 - 2 * x)


def height(t):
    return Z_LOW + TRAVEL * (1 - ease(t / 2) + ease((t - 4) / 2))


def run(close=CLOSE):
    m = model()
    data = mj.MjData(m)
    data.qpos[0] = height(0) / 1000
    data.qpos[1:3] = np.radians(OPEN)
    cube = m.geom("cube").id
    table = m.geom("table").id
    jaws = [m.body(f"jaw{i}").id for i in (301, 302)]
    frames = []
    tips = [part(i)[1] for i in (301, 302)]
    for step in range(8001):
        t = step * DT
        data.ctrl[1] = height(t) / 1000
        data.ctrl[0] = np.radians(OPEN + (close - OPEN) * ease((t - 2) / 1.5))
        mj.mj_step1(m, data)
        touching = set()
        for contact in data.contact:
            a, b = contact.geom
            if cube in (a, b):
                touching.add(m.geom_bodyid[b if a == cube else a])
            elif table in (a, b):
                raise AssertionError("Finger touched table")
        if step % 20 == 0:
            q = solve(data.qpos[0] * 1000)
            angles = data.qpos[1:3]
            bottom = min((v @ data.xmat[j].reshape(3, 3)[2]).min() + 1000 * data.xpos[j, 2]
                         for j, v in zip(jaws, tips))
            xyz = data.qpos[3:6] * 1000
            quat = data.qpos[6:10]
            frames.append(dict(t=round(t, 3), q=np.r_[q, np.degrees(angles)].round(6).tolist(),
                               cube=xyz.round(5).tolist(), quat=quat.round(8).tolist(),
                               tip=round(float(bottom), 4), contacts=[j in touching for j in jaws],
                               onTable=0 in touching))
        mj.mj_step2(m, data)
    assert not data.warning.number.any()
    return frames
