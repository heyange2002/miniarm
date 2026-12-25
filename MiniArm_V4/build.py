"""Recompute the V4 validation and bundle the offline WebGL viewer."""
import base64
import gzip
import json
import sys
from collections import defaultdict

import mujoco as mj
import numpy as np

from clearance import sweep
from geometry import ROOT, UPPER, FORE, SHOULDER, TARGET, part, scene
from grasp import OPEN, run

sys.path.insert(0, str(ROOT.parent / 'MiniArm_Studio' / 'simulation'))
from fence import require_path


def encode(array, dtype):
    return base64.b64encode(np.asarray(array, dtype=dtype).tobytes()).decode()


def meshes(*, studio=False):
    batches = defaultdict(list)
    # Exterior components only. No wiring from the shorter V3S arm.
    for index in [*range(314), *range(356, 440), 564, 565, 566, 567, 571, 572, 573]:
        group, vertices, faces, material = part(index)
        # The standalone replay holds J5 at zero. Studio needs the wrist
        # housing and yoke separated from the rotating flange and fingers.
        if studio and (index == 244 or 249 <= index <= 265 or
                       267 <= index <= 288 or 412 <= index <= 425):
            group = "wrist"
        rgb = scene["materials"][material]["pbrMetallicRoughness"]["baseColorFactor"][:3]
        color = "#" + "".join(f"{round(255*c):02x}" for c in rgb)
        batches[group, color].append((vertices, faces))
    items = []
    for (group, color), parts in batches.items():
        points, triangles = [], []
        count = 0
        for vertices, faces in parts:
            points.append(vertices)
            triangles.append(faces + count)
            count += len(vertices)
        items.append([group, color, encode(np.vstack(points), "<f4"), encode(np.vstack(triangles), "<u4")])
    blob = gzip.compress(json.dumps(items).encode(), compresslevel=5, mtime=0)
    return base64.b64encode(blob).decode()


def verify():
    clearance = sweep()
    minimum = clearance[:, 1:].min(axis=0)
    print("J2 minimum distances (mm)", minimum)
    assert np.isfinite(clearance).all() and minimum.min() > 0
    assert minimum[0] >= 3
    # Between samples each moving surface can travel at most radius * angle.
    # The input turns three times as fast as the output.
    def radius(ids):
        return max(np.linalg.norm(part(i)[1][:, [0, 2]], axis=1).max() for i in ids)

    reach = radius([216, 223, *range(163, 168), *range(173, 182)])
    drive = radius([137, *range(168, 173)])
    half_step = np.radians(np.diff(clearance[:, 0]).max() / 2)
    bound = minimum.min() - (reach + 3 * drive) * half_step
    assert bound > 0
    print("Conservative clearance bound between samples (mm)", bound)
    frames = run()
    previous = [0.] * 6
    for frame in frames:
        current = [0., *frame['q'][:3], 0., frame['q'][3]]
        require_path(previous, current, v4=True)
        previous = current
    # Control: the same lift with an open jaw must leave the block on the table.
    control = run(close=OPEN)
    assert all(f["onTable"] and not any(f["contacts"]) for f in control)
    assert max(abs(f["cube"][2] - 10) for f in control) < .1
    assert all(f["tip"] > 0 for f in frames)
    assert all(all(f["contacts"]) and not f["onTable"] for f in frames if f["t"] >= 4.2)
    assert all(f["cube"][2] > 58 for f in frames if f["t"] >= 6)
    assert all(-13 <= angle <= 12 for f in frames for angle in f["q"][3:])
    for f in frames:
        matrix = np.empty(9)
        mj.mju_quat2Mat(matrix, np.array(f["quat"]))
        f["gap"] = round(max(0., f["cube"][2] - 10 * np.abs(matrix[6:]).sum()), 4)
    assert min(f["gap"] for f in frames if f["t"] >= 6) > 48
    print("Tip minimum, block gap at 6 and 8 s (mm)",
          min(f["tip"] for f in frames), frames[300]["gap"], frames[-1]["gap"])
    print("Open-grip control stayed on table")
    return dict(upper=UPPER, fore=FORE, shoulder=SHOULDER.tolist(), target=TARGET,
                scan=clearance.round(5).tolist(), frames=frames, version=mj.__version__)


def studio_rig(data):
    payload = dict(data, packed=meshes(studio=True))
    script = "const v4 = " + json.dumps(payload, separators=(",", ":")) + ";\n"
    (ROOT / "studio-rig.js").write_text(script, encoding="utf-8")


def bundle(data):
    console = ROOT.parent / "MiniArm_Studio" / "console"
    license_text = (console / "THREE-LICENSE.txt").read_text(encoding="utf-8")
    three = (console / "three.min.js").read_text(encoding="utf-8")
    code = (ROOT / "viewer.js").read_text(encoding="utf-8")
    page = (ROOT / "viewer.template").read_text(encoding="utf-8")
    scripts = [f"/*{license_text}*/\n{three}", "const result=" + json.dumps(data) + ";",
               "const packed='" + meshes() + "';", code]
    script = "\n".join(scripts).replace("</script>", "<\\/script>")
    output = page.replace("<!-- viewer -->", "<script>" + script + "</script>")
    (ROOT / "MiniArm_V4.html").write_text(output, encoding="utf-8")


if __name__ == "__main__":
    results = verify()
    bundle(results)
    studio_rig(results)
