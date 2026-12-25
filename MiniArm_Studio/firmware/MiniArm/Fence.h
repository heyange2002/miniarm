#pragma once

#ifdef __wasm__
extern "C" float sinf(float);
extern "C" float cosf(float);
#else
#include <math.h>
#endif

// All distances in mm, joint inputs in degrees. The vertical plane rotates
// with J1. Project fixed housings only at the current azimuth.
namespace fence {
constexpr float radiansPerDegree = 0.01745329252f;
enum Hit { Clear, Floor, Body, Invalid };
struct Pose { float shoulder, elbow, wrist, roll, base, grip; };
struct Point { float x, z; };
struct Box { Point center, along, across; float length, width; };

inline float mag(float x) { return x < 0 ? -x : x; }
inline float smaller(float a, float b) { return a < b ? a : b; }
inline float larger(float a, float b) { return a > b ? a : b; }
inline float dot(Point a, Point b) { return a.x*b.x + a.z*b.z; }
inline Point direction(float angle) {
    return {cosf(angle*radiansPerDegree), sinf(angle*radiansPerDegree)};
}
inline Point advance(Point origin, Point axis, float distance) {
    return {origin.x + distance*axis.x, origin.z + distance*axis.z};
}

inline Box box(Point origin, Point axis, float start, float end, float low, float high) {
    const Point normal = {-axis.z, axis.x};
    Point center = advance(origin, axis, (start+end)*0.5f);
    center = advance(center, normal, (low+high)*0.5f);
    return {center, axis, normal, (end-start)*0.5f, (high-low)*0.5f};
}
inline float radius(const Box& b, Point axis) {
    return mag(dot(axis,b.along))*b.length + mag(dot(axis,b.across))*b.width;
}
inline float gap(const Box& a, const Box& b) {
    // A positive separating-axis gap is a lower bound on 3D clearance.
    const Point delta = {a.center.x-b.center.x, a.center.z-b.center.z};
    const Point axes[] = {a.along, a.across, b.along, b.across};
    float separation = -1000;
    for (Point axis : axes) {
        separation = larger(separation, mag(dot(delta,axis))-radius(a,axis)-radius(b,axis));
    }
    return separation;
}

struct Limits { float floor, body; };
inline Limits defaults(bool v4) { return v4 ? Limits{1,2} : Limits{5,5}; }
enum Pair { ForeTower=1, UpperBase, ForeBase, WristBase, ClawBase,
            WristTower, ClawTower, WristUpper, ClawUpper, ClawFore };
struct Clearance {
    float floor, body;
    Pair pair;
    void consider(float distance, Pair parts) {
        if (distance<body) { body=distance; pair=parts; }
    }
};

// Half excursions in radians about the midpoint of a path segment.
// Relative checks omit joints common to both parts (e.g. J1 for self motion).
inline Clearance measure(Pose p, bool v4, Pose span={}) {
    const Point shoulder = {0,266};
    const float upperLength = v4 ? 220 : 140;
    const float foreLength = v4 ? 240 : 120;
    const float a = (v4 ? 135 : 51) + p.shoulder;
    const float b = a + (v4 ? 80 : 90) + p.elbow;
    const Point upper = direction(a), fore = direction(b), tool = direction(b+67+p.wrist);
    const Point elbow = advance(shoulder,upper,upperLength);
    const Point wrist = advance(elbow,fore,foreLength);
    const Point horizontal = {1,0};
    const Point yaw = direction(p.base);
    const float c = mag(yaw.x), s = mag(yaw.z);
    const Box turret = box(shoulder,horizontal,v4 ? -64 : -88,v4 ? 88 : 64,-98,37);
    const Box arm = box(shoulder,upper,-23,upperLength+25,-25,25);
    const Box lower = box(elbow,fore,-25,foreLength+25,-25,25);
    const Point roll = direction(p.roll), grip = direction(p.grip);
    const float lateral = 37.1f*mag(roll.z);
    // Rounded distal ends of meshes 301/302. Support of the tip arc
    // around each pivot, rounded outwards over J6 = -13..12 degrees.
    const float tip = 136 + 56.02f*grip.x - 1.85f*grip.z + 4.76f;
    const Box hand[] = {
        box(wrist,tool,-19,79.1f,-18.6f,18.6f),
        box(wrist,tool,37.9f,80.1f,-42.1f,15.1f),
        box(wrist,tool,77.4f,97.1f,-27.1f*(roll.x+mag(roll.z)),27.1f*(roll.x+mag(roll.z))),
        box(wrist,tool,96.9f,150.1f,-27.1f*roll.x-lateral,20.1f*roll.x+lateral),
        box(wrist,tool,118.9f,153.1f,13.4f*roll.x-lateral,34.1f*roll.x+lateral),
        box(wrist,tool,119,tip,25.9f*roll.x-lateral,30.1f*roll.x+lateral)
    };
    const float armMove = 250*span.shoulder;
    const float foreMove = 490*span.shoulder+270*span.elbow;
    Clearance result = {smaller(arm.center.z-radius(arm,{0,1})-armMove,
                                lower.center.z-radius(lower,{0,1})-foreMove),
                        gap(lower,turret)-foreMove,ForeTower};
    // Enclosure, fasteners, adapter plate and turntable drive. Also test
    // the fixed X/Y axes so an off-axis corner cannot fill the entire plane.
    // Rounded enclosure plus the side fittings at their mounting points.
    const float shell = smaller(230.7f,larger(170*(c+s),larger(173*c+112*s,135*c+177*s)));
    struct Layer { float x, y, bottom, top, extent; };
    const Layer layers[] = {{173,177,0,104,shell}, {156,156,104,110,156*(c+s)},
                            {120,120,104,121,120*(c+s)}, {100,100,114,174,100*(c+s)}};
    auto baseGap = [&](const Box& part, float depth) {
        const float radial = mag(part.center.x)-radius(part,horizontal);
        float nearest = 1000;
        for (const Layer& layer : layers) {
            const Box housing = box({0,0},horizontal,-layer.extent,layer.extent,layer.bottom,layer.top);
            const float projected = gap(part,housing)-250*span.base;
            const float world = larger(radial*c-depth*s-layer.x,radial*s-depth*c-layer.y)-700*span.base;
            nearest = smaller(nearest,larger(projected,world));
        }
        return nearest;
    };
    result.consider(baseGap(arm,54)-armMove,UpperBase);
    result.consider(baseGap(lower,54)-foreMove,ForeBase);
    for (int i=0; i<6; ++i) {
        const Box& part = hand[i];
        const bool claw = i>=2;
        const float local = 210*span.wrist+(claw ? 55*span.roll : 0)+(i==5 ? 65*span.grip : 0);
        const float relative = 455*span.elbow+local;
        const float move = 680*span.shoulder+relative;
        result.floor = smaller(result.floor,part.center.z-radius(part,{0,1})-move);
        result.consider(baseGap(part,52)-move,claw ? ClawBase : WristBase);
        result.consider(gap(part,turret)-move,claw ? ClawTower : WristTower);
        result.consider(gap(part,arm)-relative,claw ? ClawUpper : WristUpper);
        // The wrist yoke and forearm share a pivot by design.
        if (claw) result.consider(gap(part,lower)-local,ClawFore);
    }
    return result;
}

inline bool valid(Pose p) {
    return mag(p.shoulder)<=45 && p.elbow>=-35 && p.elbow<=15 &&
           p.wrist>=-60 && p.wrist<=20 && mag(p.roll)<=90 &&
           mag(p.base)<=125 && p.grip>=-13 && p.grip<=12;
}

inline Hit segment(Pose from, Pose to, bool v4, Limits limits, bool independent,
                   int depth, int& budget, Pair* pair) {
    if (--budget < 0) return Invalid;
    const Pose mid = {(from.shoulder+to.shoulder)*.5f, (from.elbow+to.elbow)*.5f,
                      (from.wrist+to.wrist)*.5f, (from.roll+to.roll)*.5f,
                      (from.base+to.base)*.5f, (from.grip+to.grip)*.5f};
    auto half = [](float a,float b) { return mag(a-b)*(.5f*radiansPerDegree); };
    const Pose span = {half(from.shoulder,to.shoulder),half(from.elbow,to.elbow),
                       half(from.wrist,to.wrist),half(from.roll,to.roll),
                       half(from.base,to.base),half(from.grip,to.grip)};
    const Clearance bound = measure(mid,v4,span);
    if (bound.floor>limits.floor && bound.body>limits.body) return Clear;
    // Independent servo lag can occupy any combination in the joint interval.
    const Clearance test = independent || depth>=14 ? bound : measure(mid,v4);
    if (test.floor<=limits.floor) return Floor;
    if (test.body<=limits.body) {
        if (pair) *pair=test.pair;
        return Body;
    }
    const Hit first = segment(from,mid,v4,limits,false,depth+1,budget,pair);
    return first==Clear ? segment(mid,to,v4,limits,false,depth+1,budget,pair) : first;
}

inline Hit configuredPath(Pose from, Pose to, bool v4, Limits limits,
                          bool independent=false, Pair* pair=nullptr) {
    if (!valid(from) || !valid(to) || !(limits.floor>=.5f && limits.floor<=20 &&
        limits.body>=.5f && limits.body<=20)) return Invalid;
    int budget = 1024;
    return segment(from,to,v4,limits,independent,0,budget,pair);
}

inline Hit path(Pose from, Pose to, bool v4, bool independent=false) {
    return configuredPath(from,to,v4,defaults(v4),independent);
}
}
