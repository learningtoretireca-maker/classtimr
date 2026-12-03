// Source of scenes/elf-workshop.v1.js (theme key 'window').
// Not shipped. Rebuild with the timr-background skill: node ~/.claude/skills/timr-background/tools/build-three.mjs <folder holding this file as scene3d.js> --timr window
// then copy timr-window.js to scenes/elf-workshop.vN.js with a NEW N (nginx caches .js files for 7 days) and update the path in index.html.
// Elf Workshop in real 3D (three.js). Same outside shape as Timr's SEASONAL_SCENES entries:
// window.SCENE = { resize(width, height), draw(context, width, height, seconds, deltaSeconds) }.
// Santa's workshop at night: lamplight, a frosted window with snow outside, and toy-sized elves up to mischief.
// Everything is built and painted in code; there are no image files.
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
const random = seeded(11);
const between = (low, high) => low + random() * (high - low);
const ease = amount => amount * amount * (3 - 2 * amount);
const clamp01 = value => Math.min(1, Math.max(0, value));

const BENCH_TOP = 0.9;
const BENCH = { left: -3.8, right: 3.8, back: 3.45, front: 4.5 };
const ROOM = { halfWidth: 5.5, back: -5, front: 8, height: 4.4 };
const WINDOW = { halfWidth: 1.3, bottom: 1.2, spring: 2.9 };
const SHELF_DEPTH = 0.5;
const SHELF_HEIGHTS = [1.0, 1.8, 2.6];

// ---------- painted textures ----------

function canvasTexture(width, height, paint, isColour = true) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    paint(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    if (isColour) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    return texture;
}

function shadeOf(tone, shade) {
    const channel = value => Math.round(Math.min(255, value * shade));
    return `rgb(${channel(tone[0])},${channel(tone[1])},${channel(tone[2])})`;
}

function plankTexture(tone, boards) {
    return canvasTexture(512, 512, (context, width, height) => {
        const boardHeight = height / boards;
        for (let board = 0; board < boards; board++) {
            const top = board * boardHeight;
            context.fillStyle = shadeOf(tone, 0.78 + random() * 0.38);
            context.fillRect(0, top, width, boardHeight);
            for (let line = 0; line < 16; line++) {
                const y = top + random() * boardHeight;
                context.strokeStyle = `rgba(40,20,8,${between(0.08, 0.26)})`;
                context.lineWidth = between(0.6, 2.2);
                context.beginPath();
                context.moveTo(0, y);
                context.bezierCurveTo(width * 0.3, y + between(-6, 6), width * 0.65, y + between(-6, 6), width, y + between(-3, 3));
                context.stroke();
            }
            if (random() < 0.55) {
                const knotX = random() * width;
                const knotY = top + boardHeight * between(0.3, 0.7);
                for (let ring = 3; ring > 0; ring--) {
                    context.fillStyle = `rgba(45,22,8,${0.18 * ring})`;
                    context.beginPath();
                    context.ellipse(knotX, knotY, 4 + ring * 4, 2 + ring * 1.5, 0, 0, Math.PI * 2);
                    context.fill();
                }
            }
            context.fillStyle = 'rgba(14,7,3,0.9)';
            context.fillRect(0, top, width, 3);
            context.fillRect(random() * width, top, 3, boardHeight);
        }
    });
}

function outsideTexture() {
    return canvasTexture(1024, 768, (context, width, height) => {
        const sky = context.createLinearGradient(0, 0, 0, height * 0.65);
        sky.addColorStop(0, '#070c26');
        sky.addColorStop(1, '#1d2d5e');
        context.fillStyle = sky;
        context.fillRect(0, 0, width, height);
        for (let star = 0; star < 160; star++) {
            context.fillStyle = `rgba(230,235,255,${between(0.25, 0.8)})`;
            const size = random() < 0.08 ? 2.2 : 1.2;
            context.fillRect(random() * width, random() * height * 0.55, size, size);
        }
        const hill = (base, amplitude, colour) => {
            context.fillStyle = colour;
            context.beginPath();
            context.moveTo(0, height);
            for (let x = 0; x <= width; x += 16) {
                context.lineTo(x, base + Math.sin(x * 0.006 + amplitude) * amplitude * 9 + Math.sin(x * 0.017) * 6);
            }
            context.lineTo(width, height);
            context.fill();
        };
        hill(height * 0.6, 3, '#56679e');
        const pines = (count, baseY, low, high, colour) => {
            for (let index = 0; index < count; index++) {
                const x = random() * width;
                const tall = between(low, high);
                const y = baseY + between(-6, 6);
                context.fillStyle = colour;
                context.beginPath();
                context.moveTo(x, y - tall);
                context.lineTo(x - tall * 0.28, y);
                context.lineTo(x + tall * 0.28, y);
                context.fill();
                context.strokeStyle = 'rgba(200,215,255,0.35)';
                context.lineWidth = 1.5;
                for (let tier = 1; tier < 4; tier++) {
                    const tierY = y - tall + (tall * tier) / 4;
                    context.beginPath();
                    context.moveTo(x - (tall * 0.28 * tier) / 4, tierY);
                    context.lineTo(x + (tall * 0.28 * tier) / 4, tierY);
                    context.stroke();
                }
            }
        };
        pines(40, height * 0.61, 30, 70, '#16204a');
        hill(height * 0.68, 5, '#7f90c4');
        pines(14, height * 0.7, 60, 140, '#0e1534');
        context.fillStyle = '#3a2a2e';
        context.fillRect(width * 0.72, height * 0.6, 70, 44);
        context.fillStyle = '#dfe6ff';
        context.beginPath();
        context.moveTo(width * 0.72 - 10, height * 0.6);
        context.lineTo(width * 0.72 + 35, height * 0.6 - 34);
        context.lineTo(width * 0.72 + 80, height * 0.6);
        context.fill();
        context.fillStyle = '#ffb060';
        context.fillRect(width * 0.72 + 14, height * 0.6 + 14, 14, 12);
        context.fillRect(width * 0.72 + 42, height * 0.6 + 14, 14, 12);
        hill(height * 0.78, 2, '#97a6d6');
    });
}

function frostTexture() {
    return canvasTexture(512, 512, (context, width, height) => {
        context.fillStyle = 'rgba(220,232,255,0.05)';
        context.fillRect(0, 0, width, height);
        const branch = (x, y, angle, length, depth) => {
            const endX = x + Math.cos(angle) * length;
            const endY = y + Math.sin(angle) * length;
            context.strokeStyle = `rgba(235,242,255,${0.12 + depth * 0.08})`;
            context.lineWidth = 0.6 + depth * 0.5;
            context.beginPath();
            context.moveTo(x, y);
            context.lineTo(endX, endY);
            context.stroke();
            if (depth === 0) return;
            for (let child = 0; child < 3; child++) {
                branch(x + (endX - x) * (0.3 + child * 0.25), y + (endY - y) * (0.3 + child * 0.25), angle + (child % 2 ? 0.9 : -0.9), length * 0.45, depth - 1);
            }
        };
        for (let crystal = 0; crystal < 110; crystal++) {
            const side = Math.floor(random() * 3);
            let x;
            let y;
            let angle;
            if (side === 0) {
                x = random() * width;
                y = height - random() * 30;
                angle = -Math.PI / 2 + between(-0.7, 0.7);
            } else {
                x = side === 1 ? random() * 26 : width - random() * 26;
                y = height * between(0.25, 1);
                angle = (side === 1 ? 0 : Math.PI) + between(-0.8, 0.8);
            }
            branch(x, y, angle, between(20, 70), 2);
        }
    });
}

const WRAPS = [
    ['#b8262e', '#f4e9d0', 'stripes'], ['#1f6b3a', '#e8c25a', 'dots'], ['#23407a', '#f2f2f2', 'stars'],
    ['#d9a93a', '#b8262e', 'stripes'], ['#efe8dc', '#c8282e', 'dots'], ['#6a2a6e', '#e8c25a', 'stars'],
];
function wrapTexture([base, accent, pattern]) {
    return canvasTexture(128, 128, (context, width) => {
        context.fillStyle = base;
        context.fillRect(0, 0, width, width);
        context.fillStyle = accent;
        context.strokeStyle = accent;
        if (pattern === 'stripes') {
            context.lineWidth = 9;
            for (let offset = -width; offset < width * 2; offset += 28) {
                context.beginPath();
                context.moveTo(offset, 0);
                context.lineTo(offset + width, width);
                context.stroke();
            }
        } else if (pattern === 'dots') {
            for (let row = 0; row < 6; row++) {
                for (let column = 0; column < 6; column++) {
                    context.beginPath();
                    context.arc(column * 22 + (row % 2) * 11 + 6, row * 22 + 8, 4.5, 0, Math.PI * 2);
                    context.fill();
                }
            }
        } else {
            for (let index = 0; index < 9; index++) {
                const centreX = (index % 3) * 43 + 21;
                const centreY = Math.floor(index / 3) * 43 + 21;
                context.beginPath();
                for (let point = 0; point < 10; point++) {
                    const radius = point % 2 ? 4 : 10;
                    const angle = (point / 10) * Math.PI * 2 - Math.PI / 2;
                    context.lineTo(centreX + Math.cos(angle) * radius, centreY + Math.sin(angle) * radius);
                }
                context.fill();
            }
        }
    });
}

function letterTexture(letter, base, ink) {
    return canvasTexture(128, 128, (context, width) => {
        context.fillStyle = base;
        context.fillRect(0, 0, width, width);
        context.strokeStyle = 'rgba(255,255,255,0.55)';
        context.lineWidth = 8;
        context.strokeRect(8, 8, width - 16, width - 16);
        context.fillStyle = ink;
        context.font = 'bold 84px Georgia, serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(letter, width / 2, width / 2 + 6);
    });
}

function drumTexture() {
    return canvasTexture(256, 128, (context, width, height) => {
        context.fillStyle = '#b3222a';
        context.fillRect(0, 0, width, height);
        context.fillStyle = '#e8c25a';
        context.fillRect(0, 0, width, 14);
        context.fillRect(0, height - 14, width, 14);
        context.strokeStyle = '#f4ecd8';
        context.lineWidth = 4;
        context.beginPath();
        for (let step = 0; step <= 8; step++) {
            context.lineTo((step / 8) * width, step % 2 ? height - 16 : 16);
        }
        context.stroke();
    });
}

function rugTexture() {
    return canvasTexture(512, 512, (context, width) => {
        const colours = ['#7a1e22', '#c9a24a', '#24503a', '#7a1e22', '#e8dcc0', '#24503a', '#7a1e22'];
        colours.forEach((colour, index) => {
            context.fillStyle = colour;
            context.beginPath();
            context.arc(width / 2, width / 2, width / 2 - index * 34, 0, Math.PI * 2);
            context.fill();
        });
        for (let fleck = 0; fleck < 3000; fleck++) {
            context.fillStyle = `rgba(0,0,0,${between(0.03, 0.12)})`;
            context.fillRect(random() * width, random() * width, 2, 2);
        }
    });
}

function softDotTexture() {
    return canvasTexture(64, 64, (context, width) => {
        const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
        glow.addColorStop(0, 'rgba(255,255,255,1)');
        glow.addColorStop(0.5, 'rgba(255,255,255,0.5)');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        context.fillStyle = glow;
        context.fillRect(0, 0, width, width);
    });
}

// ShapeGeometry and ExtrudeGeometry use shape coordinates as UVs; this maps them onto 0..1 (or onto metres / scale).
function remapUv(geometry, metresPerRepeat) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const positions = geometry.attributes.position;
    const uvs = new Float32Array(positions.count * 2);
    for (let index = 0; index < positions.count; index++) {
        const x = positions.getX(index);
        const y = positions.getY(index);
        if (metresPerRepeat) {
            uvs[index * 2] = x / metresPerRepeat;
            uvs[index * 2 + 1] = y / metresPerRepeat;
        } else {
            uvs[index * 2] = (x - box.min.x) / (box.max.x - box.min.x);
            uvs[index * 2 + 1] = (y - box.min.y) / (box.max.y - box.min.y);
        }
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geometry;
}

// ---------- renderer ----------

const scene = new THREE.Scene();
scene.background = new THREE.Color('#120a06');
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 60);
const lookTarget = new THREE.Vector3(0, 1.95, -5);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function mesh(geometry, material, x = 0, y = 0, z = 0) {
    const made = new THREE.Mesh(geometry, material);
    made.position.set(x, y, z);
    return made;
}
const standard = (colour, roughness = 0.75, extra = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness: 0, ...extra });
const goldMaterial = standard('#e0b850', 0.35, { metalness: 0.5 });

// ---------- the room ----------

const wallPlanks = plankTexture([118, 72, 42], 8);
const darkPlanks = plankTexture([70, 42, 24], 6);
const floorPlanks = plankTexture([96, 58, 32], 7);
const benchPlanks = plankTexture([150, 100, 60], 5);
const wallMaterial = standard('#ffffff', 0.85, { map: wallPlanks });

{
    const wallShape = new THREE.Shape();
    wallShape.moveTo(-ROOM.halfWidth, 0);
    wallShape.lineTo(ROOM.halfWidth, 0);
    wallShape.lineTo(ROOM.halfWidth, ROOM.height);
    wallShape.lineTo(-ROOM.halfWidth, ROOM.height);
    wallShape.lineTo(-ROOM.halfWidth, 0);
    const hole = new THREE.Path();
    archPath(hole, WINDOW.halfWidth, WINDOW.bottom, WINDOW.spring);
    wallShape.holes.push(hole);
    const backWall = mesh(remapUv(new THREE.ShapeGeometry(wallShape, 24), 2), wallMaterial, 0, 0, ROOM.back);
    scene.add(backWall);

    const sideLength = ROOM.front - ROOM.back;
    [-1, 1].forEach(side => {
        const planks = wallPlanks.clone();
        planks.repeat.set(sideLength / 2, ROOM.height / 2);
        planks.needsUpdate = true;
        const wall = mesh(new THREE.PlaneGeometry(sideLength, ROOM.height), standard('#ffffff', 0.85, { map: planks }), side * ROOM.halfWidth, ROOM.height / 2, (ROOM.back + ROOM.front) / 2);
        wall.rotation.y = -side * Math.PI / 2;
        scene.add(wall);
    });

    floorPlanks.repeat.set(5.5, 6.5);
    floorPlanks.rotation = Math.PI / 2;
    const floor = mesh(new THREE.PlaneGeometry(ROOM.halfWidth * 2, sideLength), standard('#ffffff', 0.8, { map: floorPlanks }), 0, 0, (ROOM.back + ROOM.front) / 2);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const rug = mesh(new THREE.CircleGeometry(1.9, 48), standard('#ffffff', 0.95, { map: rugTexture() }), 0, 0.006, -1.6);
    rug.rotation.x = -Math.PI / 2;
    rug.scale.y = 0.75;
    scene.add(rug);

    darkPlanks.repeat.set(5.5, 6.5);
    const ceiling = mesh(new THREE.PlaneGeometry(ROOM.halfWidth * 2, sideLength), standard('#ffffff', 0.9, { map: darkPlanks }), 0, ROOM.height, (ROOM.back + ROOM.front) / 2);
    ceiling.rotation.x = Math.PI / 2;
    scene.add(ceiling);

    const beamMaterial = standard('#5a351c', 0.85, { map: darkPlanks.clone() });
    [-3.6, -1.2, 1.2, 3.6, 6].forEach(z => scene.add(mesh(new THREE.BoxGeometry(ROOM.halfWidth * 2, 0.28, 0.24), beamMaterial, 0, ROOM.height - 0.14, z)));
    [-1, 1].forEach(side => {
        [-4.85, -1.2].forEach(z => scene.add(mesh(new THREE.BoxGeometry(0.24, ROOM.height, 0.24), beamMaterial, side * (ROOM.halfWidth - 0.12), ROOM.height / 2, z)));
    });
}

function archPath(path, halfWidth, bottom, spring) {
    path.moveTo(-halfWidth, bottom);
    path.lineTo(halfWidth, bottom);
    path.lineTo(halfWidth, spring);
    path.absarc(0, spring, halfWidth, 0, Math.PI, false);
    path.lineTo(-halfWidth, bottom);
}

// ---------- the window ----------

const snowflakes = [];
let snowPoints = null;
{
    const frameShape = new THREE.Shape();
    archPath(frameShape, WINDOW.halfWidth + 0.15, WINDOW.bottom - 0.12, WINDOW.spring);
    const inner = new THREE.Path();
    archPath(inner, WINDOW.halfWidth, WINDOW.bottom, WINDOW.spring);
    frameShape.holes.push(inner);
    const frameMaterial = standard('#3d2414', 0.7);
    const frame = mesh(new THREE.ExtrudeGeometry(frameShape, { depth: 0.2, bevelEnabled: false, curveSegments: 24 }), frameMaterial, 0, 0, ROOM.back - 0.08);
    scene.add(frame);
    scene.add(mesh(new THREE.BoxGeometry(0.07, WINDOW.spring + WINDOW.halfWidth - WINDOW.bottom, 0.09), frameMaterial, 0, (WINDOW.spring + WINDOW.halfWidth + WINDOW.bottom) / 2, ROOM.back));
    scene.add(mesh(new THREE.BoxGeometry(WINDOW.halfWidth * 2, 0.07, 0.09), frameMaterial, 0, WINDOW.spring, ROOM.back));
    scene.add(mesh(new THREE.BoxGeometry(WINDOW.halfWidth * 2, 0.05, 0.09), frameMaterial, 0, 2.05, ROOM.back));
    scene.add(mesh(new THREE.BoxGeometry(WINDOW.halfWidth * 2 + 0.6, 0.08, 0.38), standard('#4a2c18', 0.7), 0, WINDOW.bottom - 0.12, ROOM.back + 0.12));

    const glassShape = new THREE.Shape();
    archPath(glassShape, WINDOW.halfWidth, WINDOW.bottom, WINDOW.spring);
    const glass = mesh(remapUv(new THREE.ShapeGeometry(glassShape, 24)), new THREE.MeshBasicMaterial({ map: frostTexture(), transparent: true, depthWrite: false, color: '#d6e2ff' }), 0, 0, ROOM.back - 0.02);
    glass.renderOrder = 2;
    scene.add(glass);

    const outside = mesh(new THREE.PlaneGeometry(10, 7), new THREE.MeshBasicMaterial({ map: outsideTexture() }), 0, 2.4, -8.5);
    scene.add(outside);

    const count = 320;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index++) {
        const flake = { x: between(-2.6, 2.6), y: between(0.6, 5.2), z: between(-5.4, -8), speed: between(0.25, 0.6), sway: between(0, 6) };
        snowflakes.push(flake);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    snowPoints = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.045, map: softDotTexture(), transparent: true, depthWrite: false, color: '#dfe8ff', opacity: 0.85 }));
    snowPoints.frustumCulled = false;
    scene.add(snowPoints);
}

// ---------- garland with twinkling bulbs along the top of the back wall ----------

const bulbs = { mesh: null, colours: [], phases: [], rates: [] };
{
    const hooks = [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4];
    const points = [];
    for (let index = 0; index < hooks.length - 1; index++) {
        for (let step = 0; step < 8; step++) {
            const fraction = step / 8;
            const x = hooks[index] + (hooks[index + 1] - hooks[index]) * fraction;
            points.push(new THREE.Vector3(x, 4.28 - Math.sin(fraction * Math.PI) * 0.32, ROOM.back + 0.12));
        }
    }
    points.push(new THREE.Vector3(hooks[hooks.length - 1], 4.28, ROOM.back + 0.12));
    const garlandCurve = new THREE.CatmullRomCurve3(points);
    const tuftCount = 620;
    const tufts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.055, 0), standard('#ffffff', 0.9, { flatShading: true }), tuftCount);
    const dummy = new THREE.Object3D();
    const green = new THREE.Color();
    for (let index = 0; index < tuftCount; index++) {
        const point = garlandCurve.getPointAt(index / tuftCount);
        dummy.position.set(point.x + between(-0.05, 0.05), point.y + between(-0.06, 0.06), point.z + between(-0.04, 0.06));
        dummy.rotation.set(random() * 6, random() * 6, random() * 6);
        dummy.scale.setScalar(between(0.7, 1.3));
        dummy.updateMatrix();
        tufts.setMatrixAt(index, dummy.matrix);
        tufts.setColorAt(index, green.setHSL(between(0.33, 0.4), 0.55, between(0.1, 0.2)));
    }
    scene.add(tufts);
    const palette = ['#ff3030', '#30ff60', '#3070ff', '#ffc020', '#ff7020'].map(colour => new THREE.Color(colour));
    const bulbCount = 42;
    bulbs.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), bulbCount);
    for (let index = 0; index < bulbCount; index++) {
        const point = garlandCurve.getPointAt((index + 0.5) / bulbCount);
        dummy.position.set(point.x, point.y - 0.07, point.z + 0.06);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1.4, 1);
        dummy.updateMatrix();
        bulbs.mesh.setMatrixAt(index, dummy.matrix);
        bulbs.colours.push(palette[index % palette.length]);
        bulbs.phases.push(random() * 10);
        bulbs.rates.push(between(0.6, 1.6));
        bulbs.mesh.setColorAt(index, palette[index % palette.length]);
    }
    scene.add(bulbs.mesh);
}

// ---------- lanterns ----------

const lanterns = [];
function addLantern(x, z, dropTo, intensity) {
    const pivot = new THREE.Group();
    pivot.position.set(x, ROOM.height - 0.28, z);
    scene.add(pivot);
    const metal = standard('#2a1d14', 0.5, { metalness: 0.4 });
    const chainLength = ROOM.height - 0.28 - dropTo;
    pivot.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, chainLength, 5), metal, 0, -chainLength / 2, 0));
    const body = new THREE.Group();
    body.position.y = -chainLength;
    pivot.add(body);
    const glass = new THREE.MeshStandardMaterial({ color: '#ffdca0', emissive: '#ffa040', emissiveIntensity: 2.6, roughness: 0.3 });
    body.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 12), glass, 0, -0.13, 0));
    body.add(mesh(new THREE.ConeGeometry(0.12, 0.1, 12), metal, 0, -0.01, 0));
    body.add(mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.03, 12), metal, 0, -0.245, 0));
    for (let bar = 0; bar < 4; bar++) {
        const angle = (bar / 4) * Math.PI * 2 + Math.PI / 4;
        body.add(mesh(new THREE.BoxGeometry(0.012, 0.21, 0.012), metal, Math.cos(angle) * 0.08, -0.13, Math.sin(angle) * 0.08));
    }
    const light = new THREE.PointLight('#ffad5c', intensity, 11, 1.4);
    light.position.y = -0.13;
    body.add(light);
    lanterns.push({ pivot, glass, light, intensity, phase: random() * 10 });
}
addLantern(-2.9, 0.6, 3.15, 12);
addLantern(2.9, 0.6, 3.15, 12);
addLantern(0, 3.15, 3.35, 7);

scene.add(new THREE.HemisphereLight('#ffd6a8', '#3a2414', 0.6));
const windowLight = new THREE.PointLight('#7090ff', 5, 8, 1.4);
windowLight.position.set(0, 2.6, ROOM.back + 0.4);
scene.add(windowLight);
const frontFill = new THREE.PointLight('#ffcf9a', 9, 8, 1.4);
frontFill.position.set(0, 2.3, 6.5);
scene.add(frontFill);

// ---------- props ----------

const wrapMaterials = WRAPS.map(wrap => standard('#ffffff', 0.6, { map: wrapTexture(wrap) }));
const ribbonMaterials = ['#e8c25a', '#f4f0e6', '#c0202a', '#2a8a46'].map(colour => standard(colour, 0.35, { metalness: 0.1 }));

function makePresent(width, height, depth, wrapIndex, ribbonIndex) {
    const group = new THREE.Group();
    group.add(mesh(new THREE.BoxGeometry(width, height, depth), wrapMaterials[wrapIndex % wrapMaterials.length]));
    const band = Math.min(width, depth) * 0.16;
    const ribbon = ribbonMaterials[ribbonIndex % ribbonMaterials.length];
    group.add(mesh(new THREE.BoxGeometry(width + 0.004, height + 0.004, band), ribbon));
    group.add(mesh(new THREE.BoxGeometry(band, height + 0.004, depth + 0.004), ribbon));
    const loop = new THREE.TorusGeometry(band * 0.9, band * 0.28, 6, 14);
    [-1, 1].forEach(side => {
        const bow = mesh(loop, ribbon, side * band * 0.75, height / 2 + band * 0.7, 0);
        bow.rotation.y = side * 0.5;
        group.add(bow);
    });
    group.add(mesh(new THREE.SphereGeometry(band * 0.4, 8, 6), ribbon, 0, height / 2 + band * 0.2, 0));
    group.userData.height = height;
    return group;
}

function randomPresent(maxSize) {
    const size = between(maxSize * 0.55, maxSize);
    return makePresent(size * between(0.8, 1.25), size * between(0.7, 1.1), size * between(0.8, 1.2), Math.floor(random() * 6), Math.floor(random() * 4));
}

function makeSoldier(scale, coatColour) {
    const soldier = new THREE.Group();
    const navy = standard('#1c2238', 0.6);
    const gold = standard('#e0b850', 0.35, { metalness: 0.5 });
    soldier.add(mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.08, 10), navy, 0, 0.04, 0));
    soldier.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 12), standard(coatColour, 0.5), 0, 0.12, 0));
    soldier.add(mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.01, 12), gold, 0, 0.1, 0));
    soldier.add(mesh(new THREE.SphereGeometry(0.024, 12, 10), standard('#f0c39d', 0.6), 0, 0.185, 0));
    soldier.add(mesh(new THREE.CylinderGeometry(0.024, 0.027, 0.06, 12), standard('#141414', 0.5), 0, 0.235, 0));
    soldier.add(mesh(new THREE.SphereGeometry(0.008, 8, 6), gold, 0, 0.255, 0.024));
    soldier.scale.setScalar(scale);
    return soldier;
}

const drumGeometry = new THREE.CylinderGeometry(0.14, 0.14, 0.17, 24);
const drumMaterials = [standard('#ffffff', 0.55, { map: drumTexture() }), standard('#f1e8d6', 0.7), standard('#f1e8d6', 0.7)];
function makeDrum() {
    const drum = new THREE.Group();
    drum.add(mesh(drumGeometry, drumMaterials, 0, 0.085, 0));
    return drum;
}

function makeBall(radius, colourA, colourB) {
    const texture = canvasTexture(128, 64, (context, width, height) => {
        context.fillStyle = colourA;
        context.fillRect(0, 0, width, height);
        context.fillStyle = colourB;
        for (let stripe = 0; stripe < 4; stripe++) context.fillRect(stripe * 32, 0, 16, height);
    });
    return mesh(new THREE.SphereGeometry(radius, 18, 14), standard('#ffffff', 0.35, { map: texture }), 0, radius, 0);
}

function makeBlock(letter, base, ink, size = 0.08) {
    return mesh(new THREE.BoxGeometry(size, size, size), standard('#ffffff', 0.6, { map: letterTexture(letter, base, ink) }), 0, size / 2, 0);
}

function place(object, x, y, z, turn = 0) {
    object.position.set(x, y, z);
    object.rotation.y = turn;
    scene.add(object);
    return object;
}

// The workbench across the front.
{
    const top = benchPlanks.clone();
    top.repeat.set(4, 0.5);
    top.needsUpdate = true;
    const benchWidth = BENCH.right - BENCH.left;
    const benchDepth = BENCH.front - BENCH.back;
    const benchZ = (BENCH.front + BENCH.back) / 2;
    scene.add(mesh(new THREE.BoxGeometry(benchWidth, 0.1, benchDepth), standard('#ffffff', 0.7, { map: top }), 0, BENCH_TOP - 0.05, benchZ));
    const front = benchPlanks.clone();
    front.repeat.set(4, 0.45);
    front.needsUpdate = true;
    scene.add(mesh(new THREE.BoxGeometry(benchWidth, BENCH_TOP - 0.1, 0.06), standard('#c8a080', 0.75, { map: front }), 0, (BENCH_TOP - 0.1) / 2, BENCH.front - 0.05));
    const drawerMaterial = standard('#d8b088', 0.7, { map: benchPlanks.clone() });
    for (let drawer = 0; drawer < 6; drawer++) {
        const x = BENCH.left + 0.75 + drawer * ((benchWidth - 1.5) / 5);
        scene.add(mesh(new THREE.BoxGeometry(0.95, 0.24, 0.03), drawerMaterial, x, BENCH_TOP - 0.3, BENCH.front + 0.0));
        scene.add(mesh(new THREE.SphereGeometry(0.025, 10, 8), goldMaterial, x, BENCH_TOP - 0.3, BENCH.front + 0.025));
    }
    scene.add(mesh(new THREE.BoxGeometry(benchWidth + 0.1, 0.06, 0.08), standard('#3d2414', 0.7), 0, 0.03, BENCH.front - 0.03));
}

// Shelves on both side walls.
const shelfX = side => side * (ROOM.halfWidth - SHELF_DEPTH / 2);
const shelfEdgeX = side => side * (ROOM.halfWidth - SHELF_DEPTH);
{
    const boardMaterial = standard('#6a4226', 0.75, { map: benchPlanks.clone() });
    [-1, 1].forEach(side => {
        SHELF_HEIGHTS.forEach(height => {
            scene.add(mesh(new THREE.BoxGeometry(SHELF_DEPTH, 0.05, 6), boardMaterial, shelfX(side), height, -1));
        });
    });
    const shelfTop = height => height + 0.025;
    const leftX = shelfX(-1);
    for (let index = 0; index < 6; index++) place(makeSoldier(1, index % 2 ? '#b3222a' : '#2a6a3a'), leftX + 0.05, shelfTop(1.0), -3.7 + index * 0.17, Math.PI / 2);
    place(makeDrum(), leftX, shelfTop(1.0), -1.8);
    place(makeBall(0.07, '#c0202a', '#f4f0e6'), leftX, shelfTop(1.0), -1.3);
    place(randomPresent(0.2), leftX, shelfTop(1.0) + 0.08, -0.6);
    place(randomPresent(0.18), leftX, shelfTop(1.0) + 0.07, 0.4);
    place(makeDrum(), leftX + 0.02, shelfTop(1.8), -0.5);
    ['A', 'B', 'C'].forEach((letter, index) => place(makeBlock(letter, ['#c0202a', '#2a6ab0', '#2a8a46'][index], '#fff4dc', 0.1), leftX + 0.04, shelfTop(1.8) + index * 0.1, -2.35, index * 0.25));
    place(makeBall(0.06, '#2a6ab0', '#e8c25a'), leftX, shelfTop(1.8), 0.6);
    place(randomPresent(0.22), leftX, shelfTop(2.6) + 0.09, -2.8);
    place(randomPresent(0.2), leftX, shelfTop(2.6) + 0.08, -1.6);
    place(makeDrum(), leftX, shelfTop(2.6), 0.2);

    const rightX = shelfX(1);
    for (let index = 0; index < 3; index++) place(makeSoldier(1.7, '#b3222a'), rightX - 0.05, shelfTop(1.0), -3.3 + index * 0.4, -Math.PI / 2);
    place(randomPresent(0.22), rightX, shelfTop(1.0) + 0.09, -1.4);
    place(makeBall(0.08, '#2a8a46', '#f4f0e6'), rightX, shelfTop(1.0), -0.5);
    place(randomPresent(0.2), rightX, shelfTop(1.0) + 0.08, 0.5);
    place(randomPresent(0.2), rightX, shelfTop(1.8) + 0.08, -3.0);
    place(makeDrum(), rightX, shelfTop(1.8), -2.2);
    place(randomPresent(0.16), rightX, shelfTop(1.8) + 0.06, 0.3);
    place(randomPresent(0.24), rightX, shelfTop(2.6) + 0.1, -2.2);
    place(makeBall(0.07, '#e8c25a', '#c0202a'), rightX, shelfTop(2.6), -0.9);
    place(randomPresent(0.2), rightX, shelfTop(2.6) + 0.08, 0.4);
}

// Presents piled in the back corners and Santa's sack.
{
    for (let index = 0; index < 9; index++) {
        const present = randomPresent(0.5);
        const layer = index < 5 ? 0 : 1;
        const height = present.userData.height;
        place(present, 4.4 + between(-0.6, 0.5), height / 2 + layer * 0.35, -4.3 + between(-0.4, 0.5), between(-0.5, 0.5));
    }
    const sackProfile = [];
    for (let step = 0; step <= 12; step++) {
        const along = step / 12;
        sackProfile.push(new THREE.Vector2(Math.max(0.01, Math.sin(along * Math.PI * 0.92) * 0.5 + (along > 0.85 ? (along - 0.85) * 1.2 : 0)), along * 1.0));
    }
    const sack = place(mesh(new THREE.LatheGeometry(sackProfile, 18), standard('#7a2a1e', 0.95)), -4.4, 0, -4.2);
    sack.scale.set(1, 1, 0.85);
    place(mesh(new THREE.TorusGeometry(0.12, 0.025, 6, 16), standard('#c9a24a', 0.8)), -4.4, 0.88, -4.2).rotation.x = Math.PI / 2;
    place(randomPresent(0.3), -4.35, 1.0, -4.15, 0.4).rotation.z = 0.3;
}

// ---------- elves ----------

const elfGeometry = {
    leg: new THREE.CylinderGeometry(0.011, 0.012, 0.05, 8),
    boot: new THREE.SphereGeometry(0.014, 10, 8),
    toe: new THREE.ConeGeometry(0.007, 0.024, 6),
    tunic: new THREE.LatheGeometry([
        new THREE.Vector2(0.001, 0), new THREE.Vector2(0.05, 0), new THREE.Vector2(0.046, 0.02),
        new THREE.Vector2(0.036, 0.05), new THREE.Vector2(0.03, 0.075), new THREE.Vector2(0.001, 0.08),
    ], 16),
    belt: new THREE.CylinderGeometry(0.042, 0.044, 0.012, 16),
    buckle: new THREE.BoxGeometry(0.016, 0.014, 0.006),
    head: new THREE.SphereGeometry(0.034, 18, 14),
    ear: new THREE.ConeGeometry(0.008, 0.03, 8),
    eye: new THREE.SphereGeometry(0.0045, 8, 6),
    cheek: new THREE.SphereGeometry(0.007, 8, 6),
    brim: new THREE.TorusGeometry(0.031, 0.008, 8, 20),
    hatLower: new THREE.CylinderGeometry(0.016, 0.031, 0.06, 16),
    hatUpper: new THREE.ConeGeometry(0.016, 0.06, 12),
    pompom: new THREE.SphereGeometry(0.011, 10, 8),
    arm: new THREE.CapsuleGeometry(0.009, 0.035, 4, 8),
    mitten: new THREE.SphereGeometry(0.011, 10, 8),
};
const skinMaterial = standard('#f0c39d', 0.6);
const trimMaterial = standard('#f4ecdc', 0.8);
const bootMaterial = standard('#4a2c18', 0.6);
const eyeMaterial = standard('#1a1010', 0.3);
const cheekMaterial = standard('#ee9a88', 0.7);
const ELF_PALETTES = [
    { tunic: '#2e8b3e', hat: '#c8282e' }, { tunic: '#c8282e', hat: '#2e8b3e' },
    { tunic: '#2d5fa8', hat: '#c8282e' }, { tunic: '#2e8b3e', hat: '#e0b040' }, { tunic: '#8a2a8a', hat: '#2e8b3e' },
];

// An elf is a painted wooden figurine about 30 cm tall. Its origin is between its feet and it faces +z.
function makeElf(palette) {
    const tunicMaterial = standard(palette.tunic, 0.6);
    const hatMaterial = standard(palette.hat, 0.6);
    const elf = new THREE.Group();
    const legs = [-1, 1].map(side => {
        const leg = new THREE.Group();
        leg.position.set(side * 0.016, 0.05, 0);
        leg.add(mesh(elfGeometry.leg, hatMaterial, 0, -0.025, 0));
        leg.add(mesh(elfGeometry.boot, bootMaterial, 0, -0.045, 0.004));
        const toe = mesh(elfGeometry.toe, bootMaterial, 0, -0.042, 0.02);
        toe.rotation.x = Math.PI / 2 + 0.6;
        leg.add(toe);
        elf.add(leg);
        return leg;
    });
    const body = new THREE.Group();
    body.position.y = 0.05;
    elf.add(body);
    body.add(mesh(elfGeometry.tunic, tunicMaterial));
    body.add(mesh(elfGeometry.belt, eyeMaterial, 0, 0.022, 0));
    body.add(mesh(elfGeometry.buckle, goldMaterial, 0, 0.022, 0.043));
    const arms = [-1, 1].map(side => {
        const arm = new THREE.Group();
        arm.position.set(side * 0.034, 0.066, 0);
        arm.rotation.z = side * 0.25;
        arm.add(mesh(elfGeometry.arm, tunicMaterial, 0, -0.024, 0));
        arm.add(mesh(elfGeometry.mitten, trimMaterial, 0, -0.05, 0));
        body.add(arm);
        return arm;
    });
    const head = new THREE.Group();
    head.position.y = 0.105;
    body.add(head);
    head.add(mesh(elfGeometry.head, skinMaterial));
    [-1, 1].forEach(side => {
        const ear = mesh(elfGeometry.ear, skinMaterial, side * 0.034, 0.006, -0.002);
        ear.rotation.z = -side * (Math.PI / 2 - 0.55);
        head.add(ear);
        head.add(mesh(elfGeometry.eye, eyeMaterial, side * 0.012, 0.006, 0.031));
        head.add(mesh(elfGeometry.cheek, cheekMaterial, side * 0.02, -0.008, 0.026));
    });
    const hat = new THREE.Group();
    hat.position.y = 0.022;
    hat.rotation.x = -0.15;
    head.add(hat);
    const brim = mesh(elfGeometry.brim, trimMaterial);
    brim.rotation.x = Math.PI / 2;
    hat.add(brim);
    hat.add(mesh(elfGeometry.hatLower, hatMaterial, 0, 0.03, 0));
    const hatTip = new THREE.Group();
    hatTip.position.y = 0.058;
    hat.add(hatTip);
    hatTip.add(mesh(elfGeometry.hatUpper, hatMaterial, 0, 0.028, 0));
    hatTip.add(mesh(elfGeometry.pompom, trimMaterial, 0, 0.058, 0));
    elf.userData = { body, head, hatTip, arms, legs, hatPhase: random() * 10, hatRate: between(3, 5) };
    return elf;
}

function walkPose(elf, phase, amount = 1) {
    const { legs, body, arms } = elf.userData;
    legs[0].rotation.x = Math.sin(phase) * 0.6 * amount;
    legs[1].rotation.x = -Math.sin(phase) * 0.6 * amount;
    arms[0].rotation.x = -Math.sin(phase) * 0.5 * amount;
    arms[1].rotation.x = Math.sin(phase) * 0.5 * amount;
    body.position.y = 0.05 + Math.abs(Math.sin(phase)) * 0.006 * amount;
}
function standPose(elf) {
    walkPose(elf, 0, 0);
}
function bobHat(elf, seconds, extra = 0) {
    const { hatTip, hatPhase, hatRate } = elf.userData;
    hatTip.rotation.z = Math.sin(seconds * hatRate + hatPhase) * (0.22 + extra);
    hatTip.rotation.x = Math.cos(seconds * hatRate * 0.7 + hatPhase) * 0.12;
}

// ---------- the toy train on the bench ----------

const TRACK = { centreX: 0, centreZ: 3.97, radiusX: 0.95, radiusZ: 0.3 };
const trackCurve = (() => {
    const points = [];
    for (let step = 0; step < 64; step++) {
        const angle = (step / 64) * Math.PI * 2;
        points.push(new THREE.Vector3(TRACK.centreX + Math.cos(angle) * TRACK.radiusX, BENCH_TOP + 0.012, TRACK.centreZ + Math.sin(angle) * TRACK.radiusZ));
    }
    return new THREE.CatmullRomCurve3(points, true);
})();
const trackLength = trackCurve.getLength();
{
    const railMaterial = standard('#9aa0a8', 0.35, { metalness: 0.7 });
    [-0.03, 0.03].forEach(offset => {
        const points = [];
        for (let step = 0; step < 96; step++) {
            const angle = (step / 96) * Math.PI * 2;
            points.push(new THREE.Vector3(TRACK.centreX + Math.cos(angle) * (TRACK.radiusX + offset), BENCH_TOP + 0.016, TRACK.centreZ + Math.sin(angle) * (TRACK.radiusZ + offset)));
        }
        scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 192, 0.004, 5, true), railMaterial));
    });
    const sleeperCount = 70;
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.01, 0.022), standard('#5a3820', 0.8), sleeperCount);
    const dummy = new THREE.Object3D();
    for (let index = 0; index < sleeperCount; index++) {
        const u = index / sleeperCount;
        const point = trackCurve.getPointAt(u);
        const tangent = trackCurve.getTangentAt(u);
        dummy.position.copy(point);
        dummy.position.y = BENCH_TOP + 0.005;
        dummy.rotation.set(0, Math.atan2(-tangent.z, tangent.x) + Math.PI / 2, 0);
        dummy.updateMatrix();
        sleepers.setMatrixAt(index, dummy.matrix);
    }
    scene.add(sleepers);
}

const trainWheels = [];
function addWheels(group, positions, material) {
    const wheelGeometry = new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14);
    positions.forEach(([x, z]) => {
        const wheel = mesh(wheelGeometry, material, x, 0.022, z);
        wheel.rotation.x = Math.PI / 2;
        group.add(wheel);
        trainWheels.push(wheel);
    });
}
const engine = new THREE.Group();
let chimneyTop = null;
{
    const red = standard('#b3222a', 0.4);
    const green = standard('#1f5a34', 0.45);
    const black = standard('#1a1414', 0.5);
    const boiler = mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 16), green, 0.03, 0.07, 0);
    boiler.rotation.z = Math.PI / 2;
    engine.add(boiler);
    const boilerBand = mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.01, 16), goldMaterial, 0.11, 0.07, 0);
    boilerBand.rotation.z = Math.PI / 2;
    engine.add(boilerBand);
    engine.add(mesh(new THREE.BoxGeometry(0.08, 0.1, 0.09), red, -0.075, 0.08, 0));
    engine.add(mesh(new THREE.BoxGeometry(0.1, 0.012, 0.11), black, -0.075, 0.135, 0));
    engine.add(mesh(new THREE.BoxGeometry(0.24, 0.02, 0.08), black, 0, 0.03, 0));
    engine.add(mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.05, 10), black, 0.08, 0.13, 0));
    chimneyTop = mesh(new THREE.CylinderGeometry(0.022, 0.014, 0.018, 10), black, 0.08, 0.16, 0);
    engine.add(chimneyTop);
    const catcher = mesh(new THREE.ConeGeometry(0.035, 0.04, 4), red, 0.13, 0.03, 0);
    catcher.rotation.z = -Math.PI / 2;
    engine.add(catcher);
    addWheels(engine, [[0.07, 0.042], [0.07, -0.042], [-0.02, 0.042], [-0.02, -0.042], [-0.09, 0.042], [-0.09, -0.042]], red);
    scene.add(engine);
}
function makeWagon(colour) {
    const wagon = new THREE.Group();
    const paint = standard(colour, 0.45);
    wagon.add(mesh(new THREE.BoxGeometry(0.15, 0.012, 0.085), paint, 0, 0.035, 0));
    wagon.add(mesh(new THREE.BoxGeometry(0.15, 0.04, 0.006), paint, 0, 0.06, 0.04));
    wagon.add(mesh(new THREE.BoxGeometry(0.15, 0.04, 0.006), paint, 0, 0.06, -0.04));
    wagon.add(mesh(new THREE.BoxGeometry(0.006, 0.04, 0.085), paint, 0.072, 0.06, 0));
    wagon.add(mesh(new THREE.BoxGeometry(0.006, 0.04, 0.085), paint, -0.072, 0.06, 0));
    addWheels(wagon, [[0.045, 0.042], [0.045, -0.042], [-0.045, 0.042], [-0.045, -0.042]], standard('#1a1414', 0.5));
    scene.add(wagon);
    return wagon;
}
const riderWagon = makeWagon('#2d5fa8');
const cargoWagon = makeWagon('#d9a93a');
cargoWagon.add(place(makePresent(0.06, 0.05, 0.06, 0, 0), 0.025, 0.068, 0));
cargoWagon.add(place(makePresent(0.05, 0.06, 0.05, 2, 0), -0.03, 0.072, 0.005));
const rider = makeElf(ELF_PALETTES[2]);
rider.position.set(0, 0.04, 0);
rider.rotation.y = Math.PI / 2;
rider.userData.legs.forEach(leg => { leg.rotation.x = -Math.PI / 2; });
riderWagon.add(rider);
const trainCars = [{ object: engine, behind: 0 }, { object: riderWagon, behind: 0.2 }, { object: cargoWagon, behind: 0.37 }];
let trainDistance = 0;

const smokeMap = softDotTexture();
const smokePuffs = [];
for (let index = 0; index < 10; index++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeMap, color: '#e8e4f0', transparent: true, depthWrite: false, opacity: 0 }));
    sprite.visible = false;
    scene.add(sprite);
    smokePuffs.push({ sprite, age: 0, life: 1, active: false });
}
let smokeTimer = 0;

// Blocks spelling JOY inside the track, and a toy rocking horse at the left end.
['J', 'O', 'Y'].forEach((letter, index) => place(makeBlock(letter, ['#c0202a', '#2a8a46', '#2a6ab0'][index], '#fff4dc'), -0.12 + index * 0.1, BENCH_TOP, 3.97, (index - 1) * 0.18));
const rockingHorse = new THREE.Group();
{
    const white = standard('#f1e8d6', 0.6);
    const red = standard('#b3222a', 0.5);
    const horse = new THREE.Group();
    horse.position.y = 0.075;
    rockingHorse.add(horse);
    const torso = mesh(new THREE.CapsuleGeometry(0.035, 0.09, 4, 10), white, 0, 0.07, 0);
    torso.rotation.z = Math.PI / 2;
    horse.add(torso);
    const neck = mesh(new THREE.CapsuleGeometry(0.02, 0.06, 4, 8), white, 0.065, 0.11, 0);
    neck.rotation.z = -0.6;
    horse.add(neck);
    const head = mesh(new THREE.CapsuleGeometry(0.02, 0.04, 4, 8), white, 0.095, 0.14, 0);
    head.rotation.z = Math.PI / 2 + 0.4;
    horse.add(head);
    horse.add(mesh(new THREE.BoxGeometry(0.05, 0.012, 0.075), red, -0.005, 0.105, 0));
    horse.add(mesh(new THREE.BoxGeometry(0.05, 0.03, 0.012), red, 0.05, 0.13, 0));
    [[0.04, 0.025], [0.04, -0.025], [-0.04, 0.025], [-0.04, -0.025]].forEach(([x, z]) => horse.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 6), white, x, 0.03, z)));
    [-0.03, 0.03].forEach(z => {
        const rocker = mesh(new THREE.TorusGeometry(0.22, 0.007, 5, 24, 0.85), red, 0, 0.22, z);
        rocker.rotation.z = -Math.PI / 2 - 0.425;
        rockingHorse.add(rocker);
    });
}
place(rockingHorse, -2.3, BENCH_TOP, 3.62, -0.3);

// ---------- elf 1: stacking presents that wobble and topple ----------

const stackBase = new THREE.Vector3(1.75, BENCH_TOP, 3.95);
const stacker = place(makeElf(ELF_PALETTES[0]), 1.43, BENCH_TOP, 3.98, Math.PI / 2);
const stackSizes = [0.16, 0.14, 0.13, 0.12, 0.1, 0.09];
const stackPresents = stackSizes.map((size, index) => {
    const group = makePresent(size * 1.1, size * 0.85, size, index, index + 1);
    scene.add(group);
    return { group, height: size * 0.85, from: new THREE.Vector3(), fromRotation: new THREE.Euler(), velocity: new THREE.Vector3(), spin: new THREE.Vector3(), landed: false };
});
function scatterPresent(present, index) {
    const angle = (index / stackSizes.length) * Math.PI * 1.6 - Math.PI * 0.8;
    present.group.position.set(Math.min(2.45, stackBase.x + 0.38 + Math.cos(angle) * 0.2), BENCH_TOP + present.height / 2, stackBase.z + Math.sin(angle) * 0.38);
    present.group.rotation.set(0, between(-1, 1), 0);
}
stackPresents.forEach(scatterPresent);
const stack = { phase: 'build', placed: 0, timer: 0.8, moving: -1, moveTime: 0, wobbleTime: 0, toppleTime: 0, hop: 0 };
function slotHeight(index) {
    let height = 0;
    for (let below = 0; below < index; below++) height += stackPresents[below].height;
    return height + stackPresents[index].height / 2;
}

function updateStacker(seconds, deltaSeconds) {
    const { arms } = stacker.userData;
    stack.hop = Math.max(0, stack.hop - deltaSeconds);
    stacker.position.y = BENCH_TOP + Math.sin(Math.min(1, (0.45 - stack.hop) / 0.45) * Math.PI) * 0.06 * (stack.hop > 0 ? 1 : 0);
    if (stack.phase === 'build') {
        if (stack.moving === -1) {
            stack.timer -= deltaSeconds;
            arms.forEach(arm => { arm.rotation.x += (-0.2 - arm.rotation.x) * Math.min(1, deltaSeconds * 6); });
            if (stack.timer <= 0) {
                if (stack.placed >= stackPresents.length) {
                    stack.phase = 'wobble';
                    stack.wobbleTime = 0;
                } else {
                    stack.moving = stack.placed;
                    stack.moveTime = 0;
                    const present = stackPresents[stack.moving];
                    present.from.copy(present.group.position);
                    present.fromRotation.copy(present.group.rotation);
                }
            }
        } else {
            const present = stackPresents[stack.moving];
            stack.moveTime += deltaSeconds;
            const progress = clamp01(stack.moveTime / 0.75);
            const eased = ease(progress);
            const targetY = stackBase.y + slotHeight(stack.moving);
            present.group.position.set(
                present.from.x + (stackBase.x - present.from.x) * eased,
                present.from.y + (targetY - present.from.y) * eased + Math.sin(progress * Math.PI) * 0.22,
                present.from.z + (stackBase.z - present.from.z) * eased,
            );
            present.group.rotation.set(present.fromRotation.x * (1 - eased), present.fromRotation.y * (1 - eased) + eased * between(-0.02, 0.02), present.fromRotation.z * (1 - eased));
            arms.forEach(arm => { arm.rotation.x += (-2.6 - arm.rotation.x) * Math.min(1, deltaSeconds * 8); });
            if (progress >= 1) {
                stack.moving = -1;
                stack.placed += 1;
                stack.timer = between(0.6, 1.1);
                stack.hop = 0.45;
            }
        }
        stacker.rotation.y = Math.PI / 2 + Math.sin(seconds * 1.3) * 0.15;
    } else if (stack.phase === 'wobble') {
        stack.wobbleTime += deltaSeconds;
        const growth = Math.min(1, stack.wobbleTime / 3);
        const angle = Math.sin(stack.wobbleTime * 7.5) * 0.11 * growth * growth;
        stackPresents.forEach((present, index) => {
            const height = slotHeight(index);
            present.group.position.set(stackBase.x - Math.sin(angle) * height, stackBase.y + Math.cos(angle) * height, stackBase.z);
            present.group.rotation.set(0, 0, angle);
        });
        arms.forEach(arm => { arm.rotation.x += (-1.4 - arm.rotation.x) * Math.min(1, deltaSeconds * 5); });
        stacker.userData.body.rotation.z = Math.sin(stack.wobbleTime * 7.5) * 0.08 * growth;
        if (stack.wobbleTime > 3.2) {
            stack.phase = 'topple';
            stack.toppleTime = 0;
            stack.hop = 0.45;
            stacker.userData.body.rotation.z = 0;
            stackPresents.forEach((present, index) => {
                present.velocity.set(between(0.55, 0.9) + index * 0.05, between(0.25, 0.55), between(-0.45, 0.45));
                present.spin.set(between(-4, 4), between(-3, 3), between(-6, -2));
                present.landed = false;
            });
        }
    } else if (stack.phase === 'topple') {
        stack.toppleTime += deltaSeconds;
        arms.forEach(arm => { arm.rotation.x += (-3.0 - arm.rotation.x) * Math.min(1, deltaSeconds * 10); });
        stackPresents.forEach(present => {
            const group = present.group;
            const restY = BENCH_TOP + present.height / 2;
            if (!present.landed) {
                present.velocity.y -= 3.5 * deltaSeconds;
                group.position.addScaledVector(present.velocity, deltaSeconds);
                group.rotation.x += present.spin.x * deltaSeconds;
                group.rotation.y += present.spin.y * deltaSeconds;
                group.rotation.z += present.spin.z * deltaSeconds;
                group.position.x = Math.min(2.5, Math.max(1.5, group.position.x));
                group.position.z = Math.min(4.4, Math.max(3.55, group.position.z));
                if (group.position.y <= restY && present.velocity.y < 0) {
                    group.position.y = restY;
                    present.landed = true;
                }
            } else {
                const quarter = Math.PI / 2;
                group.rotation.x += (Math.round(group.rotation.x / quarter) * quarter - group.rotation.x) * Math.min(1, deltaSeconds * 6);
                group.rotation.z += (Math.round(group.rotation.z / quarter) * quarter - group.rotation.z) * Math.min(1, deltaSeconds * 6);
            }
        });
        if (stack.toppleTime > 2.6) {
            stackPresents.forEach(present => {
                present.group.rotation.x = Math.round(present.group.rotation.x / (Math.PI / 2)) * (Math.PI / 2);
                present.group.rotation.z = Math.round(present.group.rotation.z / (Math.PI / 2)) * (Math.PI / 2);
                present.group.position.y = BENCH_TOP + present.height / 2;
            });
            stack.phase = 'build';
            stack.placed = 0;
            stack.timer = 1.5;
        }
    }
    bobHat(stacker, seconds, stack.phase === 'topple' ? 0.2 : 0);
}

// ---------- elf 2: sneaking along a shelf and peeking out ----------

const SNEAK_SPOTS = [{ hide: -0.78, peek: -0.42 }, { hide: -2.6, peek: -2.2 }];
const sneaker = place(makeElf(ELF_PALETTES[3]), shelfEdgeX(-1) - 0.08, SHELF_HEIGHTS[1] + 0.025, SNEAK_SPOTS[0].hide, Math.PI / 2 - 0.5);
sneaker.scale.setScalar(1.4);
const sneak = { phase: 'hidden', timer: 2.5, spot: 0, peeks: 0, from: 0, to: 0, travel: 0, walk: 0 };
function updateSneaker(seconds, deltaSeconds) {
    const spot = SNEAK_SPOTS[sneak.spot];
    const { body, head } = sneaker.userData;
    sneak.timer -= deltaSeconds;
    if (sneak.phase === 'hidden') {
        standPose(sneaker);
        body.rotation.z += (0 - body.rotation.z) * Math.min(1, deltaSeconds * 5);
        if (sneak.timer <= 0) {
            if (sneak.peeks >= 2 && random() < 0.6) {
                sneak.phase = 'scurry';
                sneak.from = sneaker.position.z;
                sneak.spot = 1 - sneak.spot;
                sneak.to = SNEAK_SPOTS[sneak.spot].hide;
                sneak.travel = 0;
                sneak.peeks = 0;
            } else {
                sneak.phase = 'peek';
                sneak.timer = between(1.6, 2.6);
            }
        }
    } else if (sneak.phase === 'peek') {
        const target = spot.peek;
        sneaker.position.z += (target - sneaker.position.z) * Math.min(1, deltaSeconds * 4);
        body.rotation.z += (0.38 - body.rotation.z) * Math.min(1, deltaSeconds * 5);
        head.rotation.y = Math.sin(seconds * 2.2) * 0.4;
        if (sneak.timer <= 0) {
            sneak.phase = 'duck';
            sneak.timer = 0.6;
        }
    } else if (sneak.phase === 'duck') {
        sneaker.position.z += (spot.hide - sneaker.position.z) * Math.min(1, deltaSeconds * 7);
        body.rotation.z += (0 - body.rotation.z) * Math.min(1, deltaSeconds * 8);
        if (sneak.timer <= 0) {
            sneak.phase = 'hidden';
            sneak.peeks += 1;
            sneak.timer = between(1.5, 3.5);
            head.rotation.y = 0;
        }
    } else if (sneak.phase === 'scurry') {
        sneak.travel += deltaSeconds / 2.2;
        const progress = clamp01(sneak.travel);
        sneaker.position.z = sneak.from + (sneak.to - sneak.from) * ease(progress);
        sneaker.rotation.y = sneak.to < sneak.from ? Math.PI : 0;
        walkPose(sneaker, seconds * 22, 1);
        if (progress >= 1) {
            sneaker.rotation.y = Math.PI / 2 - 0.5;
            sneak.phase = 'hidden';
            sneak.timer = between(1.2, 2.2);
        }
    }
    bobHat(sneaker, seconds);
}

// ---------- elf 3: pulling ribbon off a spool, then getting yanked back ----------

const SPOOL = new THREE.Vector3(-1.2, BENCH_TOP + 0.065, 3.95);
const spool = new THREE.Group();
{
    const wood = standard('#c9a070', 0.7);
    const ends = new THREE.CylinderGeometry(0.065, 0.065, 0.012, 18);
    [-0.035, 0.035].forEach(z => {
        const end = mesh(ends, wood, 0, 0, z);
        end.rotation.x = Math.PI / 2;
        spool.add(end);
    });
    const wound = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.058, 18), standard('#c0202a', 0.35), 0, 0, 0);
    wound.rotation.x = Math.PI / 2;
    spool.add(wound);
    const notch = mesh(new THREE.BoxGeometry(0.03, 0.006, 0.072), standard('#7a5030', 0.7), 0, 0.058, 0);
    spool.add(notch);
    spool.position.copy(SPOOL);
    scene.add(spool);
}
const ribbonSegments = 28;
const ribbonGeometry = new THREE.BufferGeometry();
ribbonGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ribbonSegments + 1) * 2 * 3), 3));
{
    const indices = [];
    for (let segment = 0; segment < ribbonSegments; segment++) {
        const corner = segment * 2;
        indices.push(corner, corner + 1, corner + 2, corner + 1, corner + 3, corner + 2);
    }
    ribbonGeometry.setIndex(indices);
}
const ribbonStrip = new THREE.Mesh(ribbonGeometry, standard('#c0202a', 0.35, { side: THREE.DoubleSide }));
ribbonStrip.frustumCulled = false;
scene.add(ribbonStrip);
const puller = place(makeElf(ELF_PALETTES[4]), -1.36, BENCH_TOP, 3.99, Math.PI / 2);
const pull = { phase: 'pull', time: 0, startX: -1.36, endX: -2.0, spoolTurn: 0 };
function updatePuller(seconds, deltaSeconds) {
    const { body, arms } = puller.userData;
    pull.time += deltaSeconds;
    let lean = 0;
    if (pull.phase === 'pull') {
        const progress = clamp01(pull.time / 6);
        const previousX = puller.position.x;
        puller.position.x = pull.startX + (pull.endX - pull.startX) * ease(progress);
        pull.spoolTurn += (previousX - puller.position.x) / 0.05;
        walkPose(puller, seconds * 12, 0.8);
        lean = -0.3;
        arms.forEach(arm => { arm.rotation.x = -1.4; });
        if (progress >= 1) {
            pull.phase = 'tug';
            pull.time = 0;
        }
    } else if (pull.phase === 'tug') {
        standPose(puller);
        lean = -0.45 + Math.sin(pull.time * 30) * 0.05;
        if (pull.time > 0.9) {
            pull.phase = 'yank';
            pull.time = 0;
        }
    } else if (pull.phase === 'yank') {
        const progress = clamp01(pull.time / 0.55);
        const previousX = puller.position.x;
        puller.position.x = pull.endX + (pull.startX + 0.06 - pull.endX) * (progress * progress);
        pull.spoolTurn += (previousX - puller.position.x) / 0.05;
        lean = 0.3;
        arms.forEach(arm => { arm.rotation.x = -1.6; });
        if (progress >= 1) {
            pull.phase = 'tumble';
            pull.time = 0;
        }
    } else if (pull.phase === 'tumble') {
        const progress = clamp01(pull.time / 1.8);
        lean = Math.sin(Math.min(1, progress * 2.2) * Math.PI * 0.5) * 1.35 * (progress < 0.6 ? 1 : 1 - (progress - 0.6) / 0.4);
        arms.forEach(arm => { arm.rotation.x = -2.4; });
        if (progress >= 1) {
            pull.phase = 'rest';
            pull.time = 0;
        }
    } else if (pull.phase === 'rest') {
        standPose(puller);
        const progress = clamp01(pull.time / 1.5);
        puller.position.x = pull.startX + 0.06 - 0.06 * progress;
        if (progress >= 1) {
            pull.phase = 'pull';
            pull.time = 0;
        }
    }
    body.rotation.x += (lean - body.rotation.x) * Math.min(1, deltaSeconds * 8);
    spool.rotation.z = pull.spoolTurn;
    bobHat(puller, seconds, pull.phase === 'tumble' ? 0.3 : 0);

    const start = new THREE.Vector3(SPOOL.x - 0.03, SPOOL.y + 0.04, SPOOL.z);
    const hand = new THREE.Vector3();
    puller.userData.arms[1].children[1].getWorldPosition(hand);
    const positions = ribbonGeometry.attributes.position;
    const span = start.distanceTo(hand);
    const sag = pull.phase === 'pull' ? 0.03 : pull.phase === 'tug' ? 0.005 : 0.05;
    for (let step = 0; step <= ribbonSegments; step++) {
        const along = step / ribbonSegments;
        const x = start.x + (hand.x - start.x) * along;
        const y = start.y + (hand.y - start.y) * along - Math.sin(along * Math.PI) * sag * Math.min(1, span * 2);
        const z = start.z + (hand.z - start.z) * along;
        const twist = Math.sin(along * 7 + seconds * 2) * 0.7;
        const halfWidth = 0.011;
        positions.setXYZ(step * 2, x, y + Math.sin(twist) * halfWidth, z + Math.cos(twist) * halfWidth);
        positions.setXYZ(step * 2 + 1, x, y - Math.sin(twist) * halfWidth, z - Math.cos(twist) * halfWidth);
    }
    positions.needsUpdate = true;
    ribbonGeometry.computeVertexNormals();
}

// ---------- elf 4: sitting on the right-hand shelf, swinging its legs ----------

const sitter = place(makeElf(ELF_PALETTES[1]), shelfEdgeX(1) - 0.04, SHELF_HEIGHTS[1] + 0.025 - 0.07, -1.4, -Math.PI / 2 + 0.4);
sitter.scale.setScalar(1.4);
function updateSitter(seconds) {
    const { legs, head, arms } = sitter.userData;
    legs[0].rotation.x = -0.5 + Math.sin(seconds * 3.1) * 0.4;
    legs[1].rotation.x = -0.5 - Math.sin(seconds * 3.1) * 0.4;
    head.rotation.y = Math.sin(seconds * 0.45) * 0.6;
    head.rotation.z = Math.sin(seconds * 0.8) * 0.1;
    const wave = Math.max(0, Math.sin(seconds * 0.5)) ** 8;
    arms[1].rotation.x = -2.7 * wave;
    arms[1].rotation.z = 0.25 + Math.sin(seconds * 12) * 0.3 * wave;
    bobHat(sitter, seconds);
}

// ---------- motion ----------

function updateTrain(seconds, deltaSeconds) {
    trainDistance += 0.42 * deltaSeconds;
    trainCars.forEach(car => {
        const u = ((((trainDistance - car.behind) % trackLength) + trackLength) % trackLength) / trackLength;
        const point = trackCurve.getPointAt(u);
        const tangent = trackCurve.getTangentAt(u);
        car.object.position.set(point.x, BENCH_TOP + 0.012, point.z);
        car.object.rotation.y = Math.atan2(-tangent.z, tangent.x);
    });
    trainWheels.forEach(wheel => { wheel.rotation.y = -trainDistance / 0.022; });
    const { arms } = rider.userData;
    const wave = Math.max(0, Math.sin(seconds * 0.7 + 1)) ** 6;
    arms[0].rotation.x = -2.8 * wave;
    arms[1].rotation.x = -2.8 * wave;
    rider.position.y = 0.04 + Math.abs(Math.sin(trainDistance * 40)) * 0.004;
    bobHat(rider, seconds, 0.1);

    smokeTimer -= deltaSeconds;
    if (smokeTimer <= 0) {
        smokeTimer = 0.32;
        const puff = smokePuffs.find(candidate => !candidate.active);
        if (puff) {
            puff.active = true;
            puff.age = 0;
            puff.life = between(1.3, 1.8);
            chimneyTop.getWorldPosition(puff.sprite.position);
            puff.drift = between(-0.03, 0.03);
            puff.sprite.visible = true;
        }
    }
    smokePuffs.forEach(puff => {
        if (!puff.active) return;
        puff.age += deltaSeconds;
        const progress = puff.age / puff.life;
        if (progress >= 1) {
            puff.active = false;
            puff.sprite.visible = false;
            return;
        }
        puff.sprite.position.y += deltaSeconds * 0.12;
        puff.sprite.position.x += deltaSeconds * puff.drift;
        const size = 0.035 + progress * 0.09;
        puff.sprite.scale.set(size, size, 1);
        puff.sprite.material.opacity = 0.5 * (1 - progress);
    });
}

function updateRoom(seconds, deltaSeconds) {
    lanterns.forEach(lantern => {
        lantern.pivot.rotation.z = Math.sin(seconds * 0.7 + lantern.phase) * 0.035;
        lantern.pivot.rotation.x = Math.sin(seconds * 0.53 + lantern.phase * 2) * 0.02;
        const flicker = 0.92 + 0.08 * Math.sin(seconds * 9 + lantern.phase) * Math.sin(seconds * 13.7 + lantern.phase * 3);
        lantern.light.intensity = lantern.intensity * flicker;
        lantern.glass.emissiveIntensity = 2.6 * flicker;
    });
    const glow = new THREE.Color();
    bulbs.colours.forEach((colour, index) => {
        const twinkle = 0.55 + 0.45 * Math.sin(seconds * bulbs.rates[index] + bulbs.phases[index]);
        bulbs.mesh.setColorAt(index, glow.copy(colour).multiplyScalar(1.2 + 2.6 * twinkle));
    });
    bulbs.mesh.instanceColor.needsUpdate = true;
    const positions = snowPoints.geometry.attributes.position;
    snowflakes.forEach((flake, index) => {
        flake.y -= flake.speed * deltaSeconds;
        if (flake.y < 0.6) flake.y += 4.6;
        positions.setXYZ(index, flake.x + Math.sin(seconds * 0.6 + flake.sway) * 0.12, flake.y, flake.z);
    });
    positions.needsUpdate = true;
    rockingHorse.rotation.z = Math.sin(seconds * 1.7) * 0.12;
}

function updateCamera(seconds) {
    const sway = Math.sin((seconds / 34) * Math.PI * 2);
    const bob = Math.sin((seconds / 23) * Math.PI * 2);
    camera.position.set(sway * 0.4, 1.75 + bob * 0.04, 7);
    lookTarget.set(sway * 0.12, 1.95, -5);
    camera.lookAt(lookTarget);
}

let viewWidth = 0;
let viewHeight = 0;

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
        // Keep the whole workshop in view on narrow screens.
        camera.fov = camera.aspect < 1.6 ? 50 * Math.min(1.3, 1.6 / camera.aspect) : 50;
        camera.updateProjectionMatrix();
    },
    draw(context, width, height, seconds, deltaSeconds) {
        if (width !== viewWidth || height !== viewHeight) this.resize(width, height);
        const step = Math.min(deltaSeconds, 0.05);
        updateRoom(seconds, step);
        updateTrain(seconds, step);
        updateStacker(seconds, step);
        updateSneaker(seconds, step);
        updatePuller(seconds, step);
        updateSitter(seconds);
        updateCamera(seconds);
        composer.render(step);
        context.drawImage(renderer.domElement, 0, 0, width, height);
        // Calm the middle so Timr's white digits read over the workshop.
        context.save();
        context.translate(width / 2, height * 0.48);
        context.scale(width * 0.34, height * 0.24);
        const calm = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        calm.addColorStop(0, 'rgba(14,7,3,0.42)');
        calm.addColorStop(1, 'rgba(14,7,3,0)');
        context.fillStyle = calm;
        context.beginPath();
        context.arc(0, 0, 1, 0, Math.PI * 2);
        context.fill();
        context.restore();
    },
};
