#include "../firmware/MiniArm/Fence.h"

// The Studio and replay APIs pass joints in J1..J6 order.
extern "C" int checkPath(int v4, float j1,float j2,float j3,float j4,float j5,float j6,
                         float k1,float k2,float k3,float k4,float k5,float k6) {
    return fence::path({j2,j3,j4,j5,j1,j6}, {k2,k3,k4,k5,k1,k6}, v4 != 0);
}

extern "C" int checkConfigured(int v4, float j1,float j2,float j3,float j4,float j5,float j6,
                               float k1,float k2,float k3,float k4,float k5,float k6,
                               float floor, float body) {
    fence::Pair pair = fence::ForeTower;
    const auto hit = fence::configuredPath({j2,j3,j4,j5,j1,j6}, {k2,k3,k4,k5,k1,k6},
                                           v4 != 0, {floor,body}, false, &pair);
    return hit==fence::Body ? 10+pair : int(hit);
}

extern "C" float clearance(int v4, float j1,float j2,float j3,float j4,float j5,float j6,
                           int field) {
    const auto result = fence::measure({j2,j3,j4,j5,j1,j6}, v4 != 0);
    return field==0 ? result.floor : field==1 ? result.body : float(result.pair);
}
