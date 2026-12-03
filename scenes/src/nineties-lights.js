// Source of scenes/nineties-lights.v1.js (theme key 'frost').
// Not shipped. Rebuild with the timr-background skill: node ~/.claude/skills/timr-background/tools/build-three.mjs <folder holding this file as scene3d.js> --timr frost
// then copy timr-frost.js to scenes/nineties-lights.vN.js with a NEW N (nginx caches .js files for 7 days) and update the path in index.html.
// 90s Christmas Lights in real 3D (three.js). Same outside shape as Timr's SEASONAL_SCENES entries:
// window.SCENE = { resize(width, height), draw(context, width, height, seconds, deltaSeconds) }.
// Big painted C9 bulbs on twisted green wire, tinsel, bubble lights and out-of-focus strands behind,
// all running through the old 8-function controller modes. Everything is built in code; no image files.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

function seeded(seed) {
    let state = seed >>> 0;
    return function next() {
        state = (state + 0x6D2B79F5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}
const random = seeded(1990);
const between = (low, high) => low + random() * (high - low);

// The classic strand order, with the odd warm white.
const BULB_COLOURS = ['#ff2a18', '#1ed048', '#2a5cff', '#ff9a14', '#ff3aa8'].map(hex => new THREE.Color(hex));
const WARM_WHITE = new THREE.Color('#fff0c8');
function strandColour(index) {
    if (index % 11 === 7) return WARM_WHITE;
    return BULB_COLOURS[index % BULB_COLOURS.length];
}

// ---------- painted textures ----------

function canvasTexture(width, height, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    paint(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
}

// Dark wood panelling, the 90s rec-room kind: vertical boards with grooves and grain.
function panelTexture() {
    return canvasTexture(1024, 512, (context, width, height) => {
        let x = 0;
        while (x < width) {
            const board = between(70, 130);
            const tone = between(0.8, 1.15);
            context.fillStyle = `rgb(${Math.round(74 * tone)},${Math.round(44 * tone)},${Math.round(24 * tone)})`;
            context.fillRect(x, 0, board, height);
            for (let grain = 0; grain < 26; grain++) {
                const grainX = x + random() * board;
                context.strokeStyle = `rgba(${random() < 0.5 ? '30,16,6' : '110,70,40'},${between(0.15, 0.4)})`;
                context.lineWidth = between(0.6, 2.2);
                context.beginPath();
                context.moveTo(grainX, 0);
                for (let y = 0; y <= height; y += 32) {
                    context.lineTo(grainX + Math.sin(y * 0.02 + grain) * between(1, 4), y);
                }
                context.stroke();
            }
            context.fillStyle = 'rgba(8,4,2,0.9)';
            context.fillRect(x + board - 4, 0, 4, height);
            context.fillStyle = 'rgba(140,96,60,0.25)';
            context.fillRect(x + board, 0, 1.5, height);
            x += board;
        }
    });
}

// ---------- renderer ----------

const scene = new THREE.Scene();
scene.background = new THREE.Color('#050302');
const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 60);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.5, 0.72);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- the room ----------

{
    const map = panelTexture();
    map.repeat.set(3, 1.2);
    const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 15),
        new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0, color: '#8a7a70' }),
    );
    wall.position.z = -6;
    scene.add(wall);
}
scene.add(new THREE.HemisphereLight('#4a2e1a', '#0a0604', 0.35));

// ---------- strands ----------
// A strand swags between hooks: within each swag the wire hangs in a shallow curve.
function swagPath({ fromX, toX, hookY, sag, swags, z, steps = 600 }) {
    const width = (toX - fromX) / swags;
    const points = [];
    for (let step = 0; step <= steps; step++) {
        const x = fromX + (step / steps) * (toX - fromX);
        const within = ((x - fromX) / width) % 1;
        const across = within * 2 - 1;
        const hang = (Math.cosh(across * 1.4) - Math.cosh(1.4)) / (1 - Math.cosh(1.4));
        points.push(new THREE.Vector3(x, hookY - sag * hang, z + Math.sin(x * 0.7) * 0.12));
    }
    return new THREE.CatmullRomCurve3(points);
}

// Two strands of green wire twisted round each other.
const wireMaterial = new THREE.MeshStandardMaterial({ color: '#0f2a14', roughness: 0.45, metalness: 0.05 });
function addTwistedWire(path) {
    const samples = 900;
    const length = path.getLength();
    const turns = length * 9;
    for (const offsetAngle of [0, Math.PI]) {
        const points = [];
        for (let step = 0; step <= samples; step++) {
            const along = step / samples;
            const point = path.getPointAt(along);
            const tangent = path.getTangentAt(along);
            const across = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 0, 1)).normalize();
            const outward = new THREE.Vector3().crossVectors(tangent, across).normalize();
            const angle = along * turns * Math.PI * 2 + offsetAngle;
            points.push(point.clone().addScaledVector(across, Math.cos(angle) * 0.011).addScaledVector(outward, Math.sin(angle) * 0.011));
        }
        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), samples, 0.0075, 5), wireMaterial);
        scene.add(tube);
    }
}

// ---------- C9 bulbs ----------

function bulbGeometry() {
    const profile = [
        [0.044, 0], [0.058, 0.025], [0.07, 0.065], [0.071, 0.11], [0.063, 0.17],
        [0.047, 0.235], [0.027, 0.285], [0.009, 0.312], [0, 0.32],
    ].map(([radius, height]) => new THREE.Vector2(radius * 1.15, height * 1.15 + 0.09));
    const lathe = new THREE.LatheGeometry(profile, 10).toNonIndexed();
    lathe.computeVertexNormals();
    return lathe;
}
function socketGeometry() {
    const socket = new THREE.CylinderGeometry(0.044, 0.038, 0.095, 8);
    socket.translate(0, 0.047, 0);
    return socket;
}

const bulbs = [];
const BULB_LIMIT = 160;
const bulbColours = new Float32Array(BULB_LIMIT * 3);
const bulbGlows = new Float32Array(BULB_LIMIT);
const bulbGeometryShared = bulbGeometry();
bulbGeometryShared.setAttribute('aColor', new THREE.InstancedBufferAttribute(bulbColours, 3));
bulbGeometryShared.setAttribute('aGlow', new THREE.InstancedBufferAttribute(bulbGlows, 1));
const bulbMaterial = new THREE.ShaderMaterial({
    vertexShader: `
        attribute vec3 aColor;
        attribute float aGlow;
        varying vec3 vNormal;
        varying vec3 vView;
        varying float vHeight;
        varying vec3 vColor;
        varying float vGlow;
        void main() {
            vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
            vView = normalize(cameraPosition - world.xyz);
            vHeight = position.y;
            vColor = aColor;
            vGlow = aGlow;
            gl_Position = projectionMatrix * viewMatrix * world;
        }`,
    fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vView;
        varying float vHeight;
        varying vec3 vColor;
        varying float vGlow;
        void main() {
            float facing = abs(dot(normalize(vNormal), normalize(vView)));
            float filament = exp(-pow((vHeight - 0.2) / 0.08, 2.0));
            float body = 0.3 + 0.7 * facing;
            vec3 lit = vColor * vGlow * (body * 0.75 + filament * 1.3);
            vec3 unlit = vColor * (0.05 + 0.12 * pow(1.0 - facing, 2.0));
            gl_FragColor = vec4(lit + unlit, 1.0);
        }`,
});
const bulbMesh = new THREE.InstancedMesh(bulbGeometryShared, bulbMaterial, BULB_LIMIT);
const socketMesh = new THREE.InstancedMesh(socketGeometry(), wireMaterial, BULB_LIMIT);
bulbMesh.count = 0;
socketMesh.count = 0;
bulbMesh.frustumCulled = false;
socketMesh.frustumCulled = false;
scene.add(bulbMesh, socketMesh);

const placement = new THREE.Object3D();
const upAxis = new THREE.Vector3(0, 1, 0);
function addStrandBulbs(path, spacing, pointing, startIndex) {
    const length = path.getLength();
    const count = Math.floor(length / spacing);
    for (let step = 0; step < count; step++) {
        const index = bulbs.length;
        if (index >= BULB_LIMIT) return;
        const point = path.getPointAt((step + 0.5) / count);
        const direction = new THREE.Vector3(between(-0.4, 0.4), pointing, between(0.1, 0.55)).normalize();
        placement.position.copy(point);
        placement.quaternion.setFromUnitVectors(upAxis, direction);
        placement.scale.setScalar(between(0.95, 1.05));
        placement.updateMatrix();
        bulbMesh.setMatrixAt(index, placement.matrix);
        socketMesh.setMatrixAt(index, placement.matrix);
        const colour = strandColour(startIndex + step);
        colour.toArray(bulbColours, index * 3);
        bulbs.push({ position: point.clone(), colour, strandIndex: startIndex + step, glow: 0, twinkleOn: random() < 0.5, twinkleTimer: random(), phase: random() * 100 });
    }
    bulbMesh.count = bulbs.length;
    socketMesh.count = bulbs.length;
}

// Top: one strand close to us and one a little further back, hanging down. Bottom: one strand on the garland, pointing up.
const topNear = swagPath({ fromX: -6, toX: 6, hookY: 2.3, sag: 0.55, swags: 3, z: 1.5 });
const topBack = swagPath({ fromX: -6.6, toX: 6.4, hookY: 2.75, sag: 0.6, swags: 4, z: 0.1 });
const bottomNear = swagPath({ fromX: -6, toX: 6, hookY: -1.35, sag: 0.42, swags: 3, z: 2.0 });
[topNear, topBack, bottomNear].forEach(addTwistedWire);
addStrandBulbs(topNear, 0.33, -1, 0);
addStrandBulbs(topBack, 0.38, -1, 2);
addStrandBulbs(bottomNear, 0.34, 1, 4);
bulbMesh.instanceMatrix.needsUpdate = true;
socketMesh.instanceMatrix.needsUpdate = true;

// The bulb that's always a bit dodgy: near the top right.
const dodgyBulb = bulbs.reduce((best, bulb) => (Math.abs(bulb.position.x - 2.3) + Math.abs(bulb.position.z - 1.5) < Math.abs(best.position.x - 2.3) + Math.abs(best.position.z - 1.5) ? bulb : best), bulbs[0]);
const dodgy = { factor: 1, timer: 4, sputtering: 0, flickTimer: 0 };

// ---------- tinsel ----------

function addTinsel(path, colour, count, radius, yShift, zShift) {
    const strip = new THREE.PlaneGeometry(0.009, 0.12);
    const material = new THREE.MeshStandardMaterial({ color: colour, metalness: 0.85, roughness: 0.28, side: THREE.DoubleSide, emissive: colour, emissiveIntensity: 0.1 });
    const tinsel = new THREE.InstancedMesh(strip, material, count);
    for (let index = 0; index < count; index++) {
        const point = path.getPointAt(random());
        const direction = new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize();
        placement.position.copy(point).add(new THREE.Vector3(0, yShift, zShift)).addScaledVector(direction, radius * Math.sqrt(random()));
        placement.quaternion.setFromUnitVectors(upAxis, direction);
        placement.rotateY(between(0, Math.PI));
        placement.scale.setScalar(between(0.7, 1.2));
        placement.updateMatrix();
        tinsel.setMatrixAt(index, placement.matrix);
    }
    tinsel.frustumCulled = false;
    scene.add(tinsel);
}
addTinsel(swagPath({ fromX: -6, toX: 6, hookY: -1.4, sag: 0.42, swags: 3, z: 1.85 }), '#c9ccd8', 5200, 0.15, 0, 0);
addTinsel(swagPath({ fromX: -6.3, toX: 6.3, hookY: 2.45, sag: 0.4, swags: 3, z: 1.1 }), '#d8a640', 4200, 0.12, 0, 0);

// ---------- glass ornaments ----------

[[-3.9, 1.3, 1.0, '#b01818'], [3.85, 1.2, 1.2, '#c89020']].forEach(([x, y, z, colour]) => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 24), new THREE.MeshStandardMaterial({ color: colour, metalness: 0.75, roughness: 0.12 }));
    ball.position.set(x, y, z);
    scene.add(ball);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 12), new THREE.MeshStandardMaterial({ color: '#b8b8b8', metalness: 0.9, roughness: 0.3 }));
    cap.position.set(x, y + 0.235, z);
    scene.add(cap);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.2, 4), wireMaterial);
    string.position.set(x, y + 0.86, z);
    scene.add(string);
});

// ---------- bubble lights ----------

const bubbleLights = [];
const BUBBLES_PER_LIGHT = 7;
const LIQUIDS = ['#ff4fa0', '#3a8cff', '#3cff7a', '#ffb02a', '#b04bff', '#ff3a2a'];
const bubbleMesh = (() => {
    const count = 9;
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.008, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.3, 1.3), transparent: true, opacity: 0.95 }), count * BUBBLES_PER_LIGHT);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    const baseProfile = [[0, 0], [0.06, 0], [0.066, 0.02], [0.05, 0.05], [0.056, 0.08], [0.042, 0.11], [0.034, 0.135], [0, 0.135]]
        .map(([radius, height]) => new THREE.Vector2(radius, height));
    const baseGeometry = new THREE.LatheGeometry(baseProfile, 10).toNonIndexed();
    baseGeometry.computeVertexNormals();
    for (let index = 0; index < count; index++) {
        const liquid = new THREE.Color(LIQUIDS[index % LIQUIDS.length]);
        const group = new THREE.Group();
        group.position.set(-3.45 + index * 0.86 + between(-0.08, 0.08), -1.93, 2.6 + between(-0.1, 0.1));
        group.scale.setScalar(1.25);
        group.rotation.z = between(-0.06, 0.06);
        const base = new THREE.Mesh(baseGeometry, new THREE.MeshStandardMaterial({ color: liquid, emissive: liquid, emissiveIntensity: 0.25, roughness: 0.5 }));
        group.add(base);
        const vialMaterial = new THREE.MeshBasicMaterial({ color: liquid.clone(), transparent: true, opacity: 0.92, depthWrite: false });
        const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.04, 0.36, 16), vialMaterial);
        vial.position.y = 0.135 + 0.18;
        group.add(vial);
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 10), vialMaterial);
        top.position.y = 0.135 + 0.36;
        group.add(top);
        scene.add(group);
        const bubbles = [];
        for (let bubble = 0; bubble < BUBBLES_PER_LIGHT; bubble++) {
            bubbles.push({ height: random() * 0.34, speed: between(0.16, 0.3), wobble: random() * 10, size: between(0.7, 1.4) });
        }
        // Like real ones, one bubble light takes a while to warm up and start bubbling.
        bubbleLights.push({ group, vialMaterial, liquid, bubbles, warmUp: index === 4 ? 14 : between(0, 2), phase: random() * 10 });
    }
    scene.add(mesh);
    return mesh;
})();

// ---------- out-of-focus strands behind ----------

const bokehUniforms = { uScale: { value: 1 } };
const bokehLights = [];
const bokehMesh = (() => {
    const paths = [
        swagPath({ fromX: -9, toX: 9, hookY: 1.7, sag: 0.9, swags: 3, z: -3.6 }),
        swagPath({ fromX: -9.5, toX: 9.5, hookY: 0.2, sag: 0.8, swags: 4, z: -4.4 }),
        swagPath({ fromX: -9, toX: 9, hookY: -0.9, sag: 0.7, swags: 3, z: -3.8 }),
    ];
    const positions = [];
    const colours = [];
    const sizes = [];
    paths.forEach((path, pathIndex) => {
        const count = Math.floor(path.getLength() / 0.55);
        for (let step = 0; step < count; step++) {
            const point = path.getPointAt((step + 0.5) / count);
            positions.push(point.x + between(-0.12, 0.12), point.y + between(-0.32, 0.32), point.z + between(-0.8, 0.8));
            const colour = strandColour(step + pathIndex * 3);
            colours.push(colour.r, colour.g, colour.b);
            sizes.push(between(44, 84));
            bokehLights.push({ strandIndex: step + pathIndex * 3, glow: 0, twinkleOn: random() < 0.5, twinkleTimer: random(), phase: random() * 100 });
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colours, 3));
    geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    geometry.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(bokehLights.length), 1));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
        uniforms: bokehUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aGlow;
            uniform float uScale;
            varying vec3 vColor;
            varying float vGlow;
            void main() {
                vColor = aColor;
                vGlow = aGlow;
                gl_PointSize = aSize * uScale;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            varying vec3 vColor;
            varying float vGlow;
            void main() {
                float radius = length(gl_PointCoord - 0.5) * 2.0;
                float disc = smoothstep(1.0, 0.88, radius);
                float rim = smoothstep(0.62, 0.94, radius) * disc;
                float light = disc * 0.5 + rim * 0.5;
                gl_FragColor = vec4(vColor * vGlow * light * 0.13, 1.0);
            }`,
    }));
    points.frustumCulled = false;
    points.renderOrder = 1;
    scene.add(points);
    return points;
})();

// ---------- light spill ----------
// Six lights stand in for the bulbs' glow on wire, tinsel, ornaments and the wall.
const spills = [
    [-3.6, 1.7, 2.3], [0, 1.65, 2.3], [3.6, 1.7, 2.3],
    [-3.6, -1.3, 2.8], [0, -1.3, 2.8], [3.6, -1.3, 2.8],
].map(([x, y, z]) => {
    const light = new THREE.PointLight('#ffffff', 0, 0, 1.1);
    light.position.set(x, y, z);
    scene.add(light);
    const nearby = bulbs.filter(bulb => Math.abs(bulb.position.x - x) < 2.2 && Math.abs(bulb.position.y - y) < 1.2);
    return { light, nearby };
});

// ---------- the controller ----------
// The old 8-function box: steady, slow fade, chasing, twinkle, alternating and waves, about 16 s each.
const MODES = ['steady', 'fade', 'chase', 'twinkle', 'alternate', 'waves', 'steady', 'slowglow'];
const MODE_SECONDS = 16;
const BLEND_SECONDS = 1.5;

function modeTarget(mode, light, time) {
    const index = light.strandIndex;
    const circuit = index % 2;
    switch (mode) {
        case 'fade':
            return 0.55 + 0.45 * Math.sin(time * 1.1 + circuit * Math.PI);
        case 'slowglow':
            return 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(time * 0.6));
        case 'chase':
            return (index + Math.floor(time * 5)) % 4 === 0 ? 1 : 0.06;
        case 'twinkle':
            return light.twinkleOn ? 1 : 0.05;
        case 'alternate':
            return Math.floor(time * 1.25) % 2 === circuit ? 1 : 0.04;
        case 'waves':
            return 0.5 + 0.5 * Math.sin(time * 2.4 - index * 0.5);
        default:
            return 1;
    }
}

function updateLight(light, time, deltaSeconds, modeNow, modeNext, blend) {
    light.twinkleTimer -= deltaSeconds;
    if (light.twinkleTimer <= 0) {
        light.twinkleTimer = between(0.12, 0.7);
        light.twinkleOn = random() < 0.55;
    }
    let target = modeTarget(modeNow, light, time) * (1 - blend) + modeTarget(modeNext, light, time) * blend;
    if (light === dodgyBulb) target *= dodgy.factor;
    // Filaments heat quickly and cool a little slower.
    const rate = target > light.glow ? 14 : 8;
    light.glow += (target - light.glow) * Math.min(1, deltaSeconds * rate);
    return light.glow * (0.975 + 0.025 * Math.sin(time * 47 + light.phase));
}

function updateDodgy(deltaSeconds) {
    dodgy.timer -= deltaSeconds;
    if (dodgy.sputtering > 0) {
        dodgy.sputtering -= deltaSeconds;
        dodgy.flickTimer -= deltaSeconds;
        if (dodgy.flickTimer <= 0) {
            dodgy.flickTimer = between(0.03, 0.12);
            dodgy.factor = random() < 0.45 ? between(0, 0.15) : between(0.5, 1);
        }
        if (dodgy.sputtering <= 0) dodgy.factor = random() < 0.25 ? 0 : 1;
        return;
    }
    if (dodgy.timer <= 0) {
        dodgy.timer = between(3, 9);
        dodgy.sputtering = between(0.4, 1.6);
    } else if (dodgy.factor === 0 && random() < deltaSeconds * 0.5) {
        dodgy.factor = 1;
    }
}

// ---------- motion ----------

const bubbleMatrix = new THREE.Object3D();
function updateBubbles(elapsed, deltaSeconds) {
    bubbleLights.forEach((light, lightIndex) => {
        const warm = Math.min(1, Math.max(0, elapsed - light.warmUp) / 3);
        light.vialMaterial.color.copy(light.liquid).multiplyScalar(0.45 + 0.4 * warm + 0.05 * Math.sin(elapsed * 3 + light.phase));
        light.group.updateMatrixWorld();
        light.bubbles.forEach((bubble, bubbleIndex) => {
            const slot = lightIndex * BUBBLES_PER_LIGHT + bubbleIndex;
            if (warm < 1) {
                bubbleMatrix.scale.setScalar(0.0001);
            } else {
                bubble.height += bubble.speed * deltaSeconds;
                if (bubble.height > 0.35) bubble.height -= 0.35;
                bubbleMatrix.scale.setScalar(bubble.size * (0.7 + bubble.height * 1.5));
            }
            bubbleMatrix.position.set(Math.sin(elapsed * 6 + bubble.wobble) * 0.01, 0.14 + bubble.height, 0.02);
            bubbleMatrix.updateMatrix();
            bubbleMatrix.matrix.premultiply(light.group.matrixWorld);
            bubbleMesh.setMatrixAt(slot, bubbleMatrix.matrix);
        });
    });
    bubbleMesh.instanceMatrix.needsUpdate = true;
}

const lookTarget = new THREE.Vector3(0, 0, 0);
function updateCamera(seconds) {
    const sway = Math.sin((seconds / 38) * Math.PI * 2);
    const bob = Math.sin((seconds / 27) * Math.PI * 2);
    camera.position.set(sway * 0.45, bob * 0.08, 8);
    camera.lookAt(lookTarget);
}

let viewWidth = 0;
let viewHeight = 0;
let elapsed = 0;
const spillColour = new THREE.Color();

window.SCENE = {
    resize(width, height) {
        viewWidth = width;
        viewHeight = height;
        const renderScale = Math.min(1, 1600 / Math.max(width, 1));
        const renderWidth = Math.max(1, Math.round(width * renderScale));
        const renderHeight = Math.max(1, Math.round(height * renderScale));
        renderer.setSize(renderWidth, renderHeight, false);
        composer.setSize(renderWidth, renderHeight);
        camera.aspect = width / height;
        // Keep both strands in view on narrow screens.
        camera.fov = camera.aspect < 1.6 ? 40 * Math.min(1.35, 1.6 / camera.aspect) : 40;
        camera.updateProjectionMatrix();
        bokehUniforms.uScale.value = Math.max(0.5, renderHeight / 720);
    },
    draw(context, width, height, seconds, deltaSeconds) {
        if (width !== viewWidth || height !== viewHeight) this.resize(width, height);
        elapsed += deltaSeconds;
        const time = elapsed;
        const cycle = time / MODE_SECONDS;
        const modeIndex = Math.floor(cycle) % MODES.length;
        const intoMode = (cycle % 1) * MODE_SECONDS;
        const blend = Math.max(0, (intoMode - (MODE_SECONDS - BLEND_SECONDS)) / BLEND_SECONDS);
        const modeNow = MODES[modeIndex];
        const modeNext = MODES[(modeIndex + 1) % MODES.length];
        updateDodgy(deltaSeconds);
        bulbs.forEach((bulb, index) => {
            bulbGlows[index] = updateLight(bulb, time, deltaSeconds, modeNow, modeNext, blend);
        });
        bulbGeometryShared.attributes.aGlow.needsUpdate = true;
        const bokehGlow = bokehMesh.geometry.attributes.aGlow;
        bokehLights.forEach((light, index) => {
            bokehGlow.array[index] = updateLight(light, time, deltaSeconds, modeNow, modeNext, blend);
        });
        bokehGlow.needsUpdate = true;
        spills.forEach(({ light, nearby }) => {
            spillColour.setRGB(0, 0, 0);
            nearby.forEach(bulb => {
                spillColour.r += bulb.colour.r * bulb.glow;
                spillColour.g += bulb.colour.g * bulb.glow;
                spillColour.b += bulb.colour.b * bulb.glow;
            });
            const strength = nearby.length ? (spillColour.r + spillColour.g + spillColour.b) / nearby.length : 0;
            if (strength > 0) light.color.copy(spillColour).multiplyScalar(1 / Math.max(spillColour.r, spillColour.g, spillColour.b));
            light.intensity = 1.7 * strength;
        });
        updateBubbles(elapsed, deltaSeconds);
        updateCamera(seconds);
        composer.render(deltaSeconds);
        context.drawImage(renderer.domElement, 0, 0, width, height);
        // Calm the middle so Timr's white digits read clearly.
        context.save();
        context.translate(width / 2, height * 0.5);
        context.scale(width * 0.36, height * 0.22);
        const calm = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        calm.addColorStop(0, 'rgba(6,3,1,0.45)');
        calm.addColorStop(1, 'rgba(6,3,1,0)');
        context.fillStyle = calm;
        context.beginPath();
        context.arc(0, 0, 1, 0, Math.PI * 2);
        context.fill();
        context.restore();
    },
};
