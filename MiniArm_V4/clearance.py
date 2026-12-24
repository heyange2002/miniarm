"""Triangle mesh clearances, independently of the rendered camera."""
import fcl
import numpy as np

from geometry import part, pitch


def collision_mesh(indices):
    points, triangles = [], []
    count = 0
    for index in indices:
        _, v, faces, _ = part(index)
        points.append(v)
        triangles.append(faces + count)
        count += len(v)
    model = fcl.BVHModel()
    faces = np.vstack(triangles)
    model.beginModel(len(faces), count)
    model.addSubModel(np.vstack(points), faces)
    model.endModel()
    return fcl.CollisionObject(model)


def distance(a, b):
    return fcl.distance(a, b, fcl.DistanceRequest(), fcl.DistanceResult())


def sweep():
    # Compare separate functional surfaces. Do not test the intended
    # shaft/bearing fit, pulley/belt engagement or fastener seating faces.
    rails = collision_mesh([216, 223])
    wheel = collision_mesh([*range(163, 168), *range(173, 182)])
    support = collision_mesh([*range(112, 135), 136, *range(153, 159)])
    servo = collision_mesh([*range(138, 153), *range(370, 384)])
    drive = collision_mesh([137, *range(168, 173)])
    belt = collision_mesh([182])
    samples = []
    for q in np.linspace(-45, 45, 361):
        for moving in (rails, wheel):
            moving.setRotation(pitch(135 + q))
        drive.setTransform(fcl.Transform(pitch(3 * q), np.array([58.44612108, 0., 0.])))
        values = [distance(rails, fixed) for fixed in (support, servo, drive, belt)]
        values.extend(distance(wheel, fixed) for fixed in (support, servo, drive))
        samples.append([float(q), *values])
    return np.array(samples)
