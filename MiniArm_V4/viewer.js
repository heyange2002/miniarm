const el = id => document.getElementById(id);
const T = THREE;
const vec = (...coords) => new T.Vector3(...coords);
const rad = Math.PI / 180;
const stage = el("stage");
const scene = new T.Scene();
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
camera.up.set(0, 0, 1);
const groups = {};
const shoulder = vec(...result.shoulder);
const cube = new T.Mesh(new T.BoxGeometry(20, 20, 20),
    new T.MeshStandardMaterial({color: 0x009c8b, roughness: .65}));
cube.add(new T.LineSegments(new T.EdgesGeometry(cube.geometry), new T.LineBasicMaterial({color: 0x006459})));
scene.add(cube);
const grid = new T.GridHelper(1800, 36, 0xb1bec8, 0xb9c9d4);
grid.rotation.x = Math.PI / 2;
grid.material.transparent = true;
grid.material.opacity = .45;
scene.add(grid);
const shadow = new T.Mesh(new T.PlaneGeometry(1200, 1200), new T.ShadowMaterial({opacity: .14}));
shadow.position.set(-150, 0, -.2);
scene.add(shadow);

const dim = new T.Group();
const measureY = 65;
const dimensionMat = new T.LineBasicMaterial({color: 0x008277});
function line(...points) {
    dim.add(new T.Line(new T.BufferGeometry().setFromPoints(points), dimensionMat));
}
for (const [x, sign] of [[-170, -1], [-result.target, 1]]) {
    line(vec(x, 0, 1), vec(x, measureY + 9, 1));
    line(vec(x + 8 * sign, measureY - 4, 1), vec(x, measureY, 1), vec(x + 8 * sign, measureY + 4, 1));
}
line(vec(-170, measureY, 1), vec(-result.target, measureY, 1));
scene.add(dim);

let renderer, animation, scan = false, running = false, position = 0;
let azimuth, elevation, span, center;
const seek = el("seek");
const mm = x => x.toFixed(2) + " mm";
const degrees = n => n.toFixed(2) + "°";

function draw() {
    if (!renderer || !center) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    const half = Math.max(span / 2, span * .64 * h / w);
    Object.assign(camera, {left: -half*w/h, right: half*w/h, top: half, bottom: -half});
    const c = Math.cos(elevation);
    camera.position.copy(center).addScaledVector(vec(Math.cos(azimuth)*c, Math.sin(azimuth)*c, Math.sin(elevation)), 1600);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    dim.visible = !scan && span >= 230 && elevation >= .12;
    renderer.render(scene, camera);
    const p = vec(-(result.target + 170)/2, measureY, 1).project(camera);
    const label = el("label");
    label.hidden = !dim.visible || Math.abs(Math.sin(azimuth)) < .5 ||
        elevation < .12 || Math.abs(p.x) > .84 || Math.abs(p.y) > .84;
    label.style.left = (p.x + 1) * w/2 + "px";
    label.style.top = (1 - p.y) * h/2 + "px";
}

function view(which) {
    azimuth = which === "side" ? Math.PI/2 : 1.98;
    elevation = which === "side" ? 0 : .32;
    center = scan ? vec(-42, 0, 315) : vec(-120, 0, 195);
    span = scan ? 380 : 590;
    if (which === "focus") {
        center = scan ? vec(25, 0, 266) : vec(-370, 0, 57);
        span = scan ? 215 : 152;
        azimuth = scan ? -1.1 : 2.98;
        elevation = .16;
    }
    draw();
}

function rotate(group, pivot, angle) {
    group.position.copy(pivot);
    group.rotation.y = -angle * rad;
}
function advance(pivot, angle, length) {
    return pivot.clone().addScaledVector(vec(Math.cos(angle*rad), 0, Math.sin(angle*rad)), length);
}

function frame() {
    const index = Math.round(position);
    seek.value = index;
    const sample = scan ? result.scan[index] : result.frames[index];
    const [j2, j3, j4, left, right] = scan ? [sample[0], 0, 0, 0, 0] : sample.q;
    const a = 135 + j2, b = a + 80 + j3;
    const elbow = advance(shoulder, a, result.upper);
    const wrist = advance(elbow, b, result.fore);
    rotate(groups.frame, shoulder, 0);
    rotate(groups.output, shoulder, a);
    rotate(groups.upper, shoulder, a);
    rotate(groups.input, advance(shoulder, 0, 58.44612108), 3*j2);
    rotate(groups.elbowInput, advance(elbow, a, -52.75037754), a + 2*j3);
    rotate(groups.fore, elbow, b);
    for (const key of ["wrist", "tool", "receiver", "shoe", "pin", "detent"]) {
        rotate(groups[key], wrist, b + 67 + j4 - 270);
    }
    for (const [group, side, angle] of [[groups.left, -1, left], [groups.right, 1, right]]) {
        group.position.copy(wrist).add(vec(18, side*16, -136));
        group.rotation.x = side * angle * rad;
    }
    if (scan) {
        el("phase").textContent = "肩部局部 · " + (index + 1) + " / " + result.scan.length;
        el("time").textContent = el("angle").textContent = degrees(j2);
        el("support").textContent = mm(sample[1]);
        el("motor").textContent = mm(sample[2]);
    } else {
        cube.position.set(...sample.cube);
        const [w, x, y, z] = sample.quat;
        cube.quaternion.set(x, y, z, w);
        el("phase").textContent = ["下降", "夹紧", "提升", "悬停"][Math.min(3, Math.floor(sample.t/2))];
        el("time").textContent = sample.t.toFixed(2) + " s";
        el("touch").textContent = ["未接触", "单侧接触", "双侧接触"][sample.contacts.filter(Boolean).length];
        el("tip").textContent = mm(sample.tip);
        el("gap").textContent = mm(sample.gap);
        [2, 3, 4, 6].forEach((id, i) => el("q" + id).textContent = degrees(sample.q[i]));
    }
    draw();
}

function pause() {
    cancelAnimationFrame(animation);
    running = false;
    el("play").textContent = position >= +seek.max ? "↻ 重播" : "▶ 播放";
}
function mode(isScan) {
    scan = isScan;
    position = 0;
    seek.max = (scan ? result.scan : result.frames).length - 1;
    pause();
    el("gripPanel").hidden = scan;
    el("scanPanel").hidden = !scan;
    el("sweep").classList.toggle("active", scan);
    el("grasp").classList.toggle("active", !scan);
    el("focus").textContent = scan ? "传动特写" : "夹爪特写";
    el("marks").innerHTML = (scan ? ["−45°", "0°", "+45°"] : ["0 s","2 s","4 s","6 s","8 s"])
        .map(text => "<span>" + text + "</span>").join("");
    for (const obj of [cube, dim, grid, shadow, groups.base, groups.fore, groups.wrist, groups.receiver, groups.shoe, groups.pin, groups.detent, groups.tool, groups.left, groups.right]) {
        obj.visible = !scan;
    }
    view("home");
    frame();
}

function controls() {
    el("grasp").onclick = () => mode(false);
    el("sweep").onclick = () => mode(true);
    for (const id of ["side", "home", "focus"]) el(id).onclick = () => view(id);
    seek.oninput = () => { position = +seek.value; pause(); frame(); };
    let previous = 0;
    function tick() {
        if (!running) return;
        const now = performance.now();
        const dt = now - previous;
        previous = now;
        position = Math.min(+seek.max, position + dt * .05 * parseFloat(el("speed").value));
        frame();
        if (position >= +seek.max) pause();
        else animation = requestAnimationFrame(tick);
    }
    el("play").onclick = () => {
        if (running) return pause();
        if (position >= +seek.max) position = 0;
        running = true;
        el("play").textContent = "Ⅱ 暂停";
        previous = performance.now();
        animation = requestAnimationFrame(tick);
    };
    const canvas = renderer.domElement;
    let last;
    canvas.oncontextmenu = e => e.preventDefault();
    canvas.onpointerdown = e => {
        last = [e.clientX, e.clientY, e.button];
        canvas.setPointerCapture(e.pointerId);
    };
    canvas.onlostpointercapture = () => last = null;
    canvas.onpointermove = e => {
        if (!last) return;
        const dx = e.clientX - last[0], dy = e.clientY - last[1];
        if (last[2] === 2 || e.shiftKey) {
            const scale = 2 * camera.top / stage.clientHeight;
            center.add(vec(-dx * scale, dy * scale, 0).applyQuaternion(camera.quaternion));
        } else {
            azimuth -= dx * .008;
            elevation = Math.min(1.55, Math.max(-.2, elevation + dy * .008));
        }
        last = [e.clientX, e.clientY, last[2]];
        draw();
    };
    canvas.onwheel = e => {
        e.preventDefault();
        span = Math.max(70, Math.min(1600, span * (e.deltaY > 0 ? 1.1 : 1/1.1)));
        draw();
    };
    new ResizeObserver(() => {
        renderer.setSize(stage.clientWidth, stage.clientHeight);
        draw();
    }).observe(stage);
}

async function init() {
    renderer = new T.WebGLRenderer({antialias: true, alpha: true});
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    stage.append(renderer.domElement);
    scene.add(new T.HemisphereLight(0xffffff, 0xbfcfe1, 1.75));
    const sun = new T.DirectionalLight(0xfff8ed, 2.2);
    sun.position.set(-410, 440, 960);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, {top: 660, bottom: -660, left: -660, right: 660, far: 2000});
    sun.shadow.normalBias = .55;
    scene.add(sun);
    const fill = new T.DirectionalLight(0xffffff, 1.15);
    fill.position.set(1, -2, 1);
    scene.add(fill);
    cube.castShadow = true;
    const bytes = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
    const stream = new Blob([bytes(packed)]).stream().pipeThrough(new DecompressionStream("gzip"));
    for (const [name, color, points, faces] of await new Response(stream).json()) {
        if (!groups[name]) {
            groups[name] = new T.Group();
            scene.add(groups[name]);
        }
        const geometry = new T.BufferGeometry();
        geometry.setAttribute("position", new T.BufferAttribute(new Float32Array(bytes(points).buffer), 3));
        geometry.setIndex(new T.BufferAttribute(new Uint32Array(bytes(faces).buffer), 1));
        const material = new T.MeshStandardMaterial({color, flatShading:true, side:T.DoubleSide, roughness:.67, metalness:.12});
        const mesh = new T.Mesh(geometry, material);
        mesh.castShadow = true;
        groups[name].add(mesh);
    }
    el("engine").textContent = "离线仿真回放 · MuJoCo " + result.version;
    el("finalGap").textContent = mm(result.frames.at(-1).gap);
    const names = ["侧板 / 肩架", "侧板 / 舵机组件", "侧板 / 主动轮组件", "侧板 / 同步带",
                   "从动轮组件 / 肩架", "从动轮组件 / 舵机组件", "从动轮组件 / 主动轮组件"];
    const gaps = names.map((_, i) => Math.min(...result.scan.map(row => row[i+1])));
    el("minGap").textContent = mm(Math.min(...gaps));
    el("pairs").innerHTML = names.map((name,i) => '<div class="row">' + name + '<b>' + mm(gaps[i]) + '</b></div>').join("");
    const change = quickView(result.change);
    el("quickChange").onclick = () => {
        pause();
        change.show(groups);
    };
    el("quickChange").disabled = false;
    controls();
    mode(false);
    el("play").disabled = false;
    el("loading").remove();
}
init().catch(error => {
    el("loading").textContent = "模型加载失败，请使用支持 WebGL 的新版 Chrome 或 Edge。";
    console.error(error);
});
