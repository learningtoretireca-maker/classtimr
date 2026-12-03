// Source of scenes/northern-lights.v1.js (the Northern Lights theme, key 'aurora').
// Not shipped. Rebuild with the timr-background skill: node ~/.claude/skills/timr-background/tools/build-three.mjs <folder holding this file as scene3d.js> --timr aurora
// then copy timr-aurora.js to scenes/northern-lights.vN.js with a NEW N (nginx caches .js files for 7 days) and update the path in index.html.
// Northern Lights over a snowy road, in real 3D (three.js). Same outside shape as Timr's SEASONAL_SCENES entries:
// window.SCENE = { resize(width, height), draw(context, width, height, seconds, deltaSeconds) }.
// Everything is built and painted in code; there are no image files.
// Sky positions are written as azimuth (degrees left/right of straight ahead) and elevation (degrees above the horizon).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function seeded(seed) {
    let state = seed >>> 0;
    return function next() {
        state = (state + 0x6D2B79F5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}
const random = seeded(7);
const between = (low, high) => low + random() * (high - low);
const DEG = Math.PI / 180;
const PITCH = 20 * DEG;
const SKY_RADIUS = 900;
const STAR_RADIUS = 850;
const AURORA_RADIUS = 800;

function smoothstep(edgeLow, edgeHigh, value) {
    const amount = Math.min(1, Math.max(0, (value - edgeLow) / (edgeHigh - edgeLow)));
    return amount * amount * (3 - 2 * amount);
}
function bump(value, centre, width) {
    return Math.exp(-(((value - centre) / width) ** 2));
}
function skyDirection(azimuth, elevation) {
    const flat = Math.cos(elevation);
    return new THREE.Vector3(Math.sin(azimuth) * flat, Math.sin(elevation), -Math.cos(azimuth) * flat);
}

const NOISE_GLSL = `
float hash(vec2 point) { return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 point) {
    vec2 cell = floor(point);
    vec2 local = fract(point);
    local = local * local * (3.0 - 2.0 * local);
    return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), local.x),
               mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), local.x), local.y);
}
float fbm(vec2 point) {
    float total = 0.0;
    float amplitude = 0.5;
    for (int octave = 0; octave < 4; octave++) {
        total += amplitude * noise(point);
        point = point * 2.03 + vec2(1.7, 9.2);
        amplitude *= 0.5;
    }
    return total;
}
`;

// ---------- the land ----------
// The road runs from behind the camera to the horizon a little left of centre.
const ROAD_HALF_WIDTH = 4.5;
const STRIP_LEFT = -13;
const STRIP_RIGHT = 9;
function roadCentre(ahead) {
    return -2.5 - 0.27 * Math.max(ahead, 0);
}
function stripHeight(offset) {
    let height = 0.03;
    height += 0.75 * bump(offset, -6.0, 1.3) + 0.25 * bump(offset, -8.5, 1.8);
    height += 0.32 * bump(offset, 5.6, 1.0);
    const fadeOut = smoothstep(STRIP_LEFT, STRIP_LEFT + 2.5, offset) * smoothstep(STRIP_RIGHT, STRIP_RIGHT - 2, offset);
    return height * fadeOut;
}
function fieldHeight(x, z) {
    const ahead = -z;
    const offset = x - roadCentre(ahead);
    const awayFromRoad = smoothstep(9, 18, Math.abs(offset)) * (offset < 0 ? smoothstep(-13, -18, offset) : 1);
    let height = awayFromRoad * (0.4 * Math.sin(x * 0.045 + 1.3) * Math.sin(z * 0.06) + 0.15 * Math.sin(x * 0.13) * Math.sin(z * 0.11 + 2));
    const azimuth = Math.atan2(x, Math.max(ahead, 1)) / DEG;
    height += smoothstep(120, 380, ahead) * Math.max(0, azimuth - 8) * 1.15;
    return height - 0.06;
}
function surfaceHeight(x, z) {
    const offset = x - roadCentre(-z);
    if (offset > STRIP_LEFT && offset < STRIP_RIGHT && -z > -6) return stripHeight(offset);
    return fieldHeight(x, z);
}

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

function speckle(context, width, height, count, colours) {
    for (let index = 0; index < count; index++) {
        context.fillStyle = colours[Math.floor(random() * colours.length)];
        context.fillRect(random() * width, random() * height, 1 + random() * 2, 1 + random() * 2);
    }
}

function snowTexture() {
    return canvasTexture(512, 512, (context, width, height) => {
        context.fillStyle = '#dcdcf2';
        context.fillRect(0, 0, width, height);
        for (let index = 0; index < 60; index++) {
            const y = random() * height;
            context.strokeStyle = `rgba(150,150,200,${between(0.05, 0.14)})`;
            context.lineWidth = between(2, 7);
            context.beginPath();
            context.moveTo(-20, y);
            context.bezierCurveTo(width * 0.3, y + between(-20, 20), width * 0.7, y + between(-20, 20), width + 20, y + between(-10, 10));
            context.stroke();
        }
        speckle(context, width, height, 5000, ['#ffffff', '#c6c6e6', '#eef0ff']);
    });
}

// Across the strip runs from STRIP_LEFT to STRIP_RIGHT metres from the road centre; down the texture is 20 m of road.
function roadTexture() {
    const span = STRIP_RIGHT - STRIP_LEFT;
    return canvasTexture(512, 512, (context, width, height) => {
        const toX = offset => ((offset - STRIP_LEFT) / span) * width;
        context.fillStyle = '#e2e0f2';
        context.fillRect(0, 0, width, height);
        const road = context.createLinearGradient(toX(-ROAD_HALF_WIDTH - 0.6), 0, toX(ROAD_HALF_WIDTH + 0.6), 0);
        road.addColorStop(0, 'rgba(180,180,214,0)');
        road.addColorStop(0.08, 'rgba(176,176,212,1)');
        road.addColorStop(0.92, 'rgba(176,176,212,1)');
        road.addColorStop(1, 'rgba(180,180,214,0)');
        context.fillStyle = road;
        context.fillRect(toX(-ROAD_HALF_WIDTH - 0.6), 0, toX(ROAD_HALF_WIDTH + 0.6) - toX(-ROAD_HALF_WIDTH - 0.6), height);
        for (let line = 0; line < 70; line++) {
            const x = toX(between(-ROAD_HALF_WIDTH, ROAD_HALF_WIDTH));
            context.strokeStyle = `rgba(140,140,190,${between(0.08, 0.25)})`;
            context.lineWidth = between(1, 2.5);
            context.beginPath();
            context.moveTo(x, 0);
            context.lineTo(x + between(-3, 3), height);
            context.stroke();
        }
        [-2.6, -1.2, 1.3, 2.7].forEach(offset => {
            for (let pass = 0; pass < 3; pass++) {
                context.strokeStyle = `rgba(120,122,176,${0.22 - pass * 0.05})`;
                context.lineWidth = 10 + pass * 6;
                context.beginPath();
                context.moveTo(toX(offset), 0);
                context.lineTo(toX(offset), height);
                context.stroke();
            }
        });
        speckle(context, width, height, 4000, ['#ffffff', '#babada', '#f4f4ff']);
    });
}

function glowTexture() {
    return canvasTexture(128, 128, (context, width) => {
        const glow = context.createRadialGradient(64, 64, 0, 64, 64, 64);
        glow.addColorStop(0, 'rgba(255,255,255,1)');
        glow.addColorStop(0.25, 'rgba(255,255,255,0.45)');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        context.fillStyle = glow;
        context.fillRect(0, 0, width, width);
    });
}

// ---------- renderer ----------

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#4a5498', 0.0013);
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.6, 0.86);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- sky ----------

const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
        uZenith: { value: new THREE.Color('#0e0a26') },
        uVioletHigh: { value: new THREE.Color('#2a1c58') },
        uBlueHigh: { value: new THREE.Color('#1d2c74') },
        uVioletLow: { value: new THREE.Color('#4c3a86') },
        uBlueLow: { value: new THREE.Color('#4c64b8') },
        uPink: { value: new THREE.Color('#d070b0') },
        uWarm: { value: new THREE.Color('#ff9a48') },
    },
    vertexShader: `
        varying vec3 vDirection;
        void main() {
            vDirection = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    fragmentShader: `
        uniform vec3 uZenith, uVioletHigh, uBlueHigh, uVioletLow, uBlueLow, uPink, uWarm;
        varying vec3 vDirection;
        void main() {
            vec3 direction = normalize(vDirection);
            float elevation = asin(clamp(direction.y, -1.0, 1.0));
            float azimuth = atan(direction.x, -direction.z);
            float rightSide = smoothstep(-0.45, 0.3, azimuth);
            float height = clamp(elevation / 1.0, 0.0, 1.0);
            vec3 low = mix(uVioletLow, uBlueLow, rightSide);
            vec3 high = mix(uVioletHigh, uBlueHigh, rightSide);
            vec3 colour = mix(low, high, smoothstep(0.0, 0.4, height));
            colour = mix(colour, uZenith, smoothstep(0.45, 1.0, height));
            float pink = exp(-pow((azimuth + 0.62) / 0.42, 2.0)) * exp(-max(elevation, 0.0) / 0.13);
            colour += uPink * pink * 0.55;
            float warm = exp(-pow((azimuth - 0.2) / 0.07, 2.0)) * exp(-max(elevation, 0.0) / 0.02);
            colour += uWarm * warm * 0.35;
            gl_FragColor = vec4(colour, 1.0);
        }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), skyMaterial);
sky.renderOrder = -2;
scene.add(sky);

const starUniforms = { uTime: { value: 0 }, uScale: { value: 1 } };
const stars = (() => {
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const brightness = new Float32Array(count);
    for (let index = 0; index < count; index++) {
        const azimuth = between(-1.5, 1.5);
        const elevation = Math.asin(between(Math.sin(1.5 * DEG), 0.99));
        skyDirection(azimuth, elevation).multiplyScalar(STAR_RADIUS).toArray(positions, index * 3);
        const big = random() ** 7;
        sizes[index] = 1.2 + big * 4.5;
        phases[index] = random();
        brightness[index] = 0.35 + random() * 0.5 + big * 0.8;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aBright', new THREE.BufferAttribute(brightness, 1));
    const material = new THREE.ShaderMaterial({
        uniforms: starUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
            attribute float aSize;
            attribute float aPhase;
            attribute float aBright;
            uniform float uTime;
            uniform float uScale;
            varying float vBright;
            void main() {
                float twinkle = 0.7 + 0.3 * sin(uTime * (1.1 + aPhase * 2.4) + aPhase * 40.0);
                vBright = aBright * twinkle;
                gl_PointSize = aSize * uScale;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            varying float vBright;
            void main() {
                float distanceFromCentre = length(gl_PointCoord - 0.5);
                float glow = smoothstep(0.5, 0.0, distanceFromCentre);
                gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * vBright * glow * glow * 1.6, 1.0);
            }`,
    });
    const points = new THREE.Points(geometry, material);
    points.renderOrder = -1;
    points.frustumCulled = false;
    scene.add(points);
    return points;
})();

// ---------- aurora ----------
// Each ribbon follows control points [azimuth, elevation, width, strength, warmth] (degrees).
// 'curtain': a sharp, bright lower edge with rays rising above it. 'band': a soft river of light with streaks running along it.
const auroraMaterials = [];
function addAurora({ points, kind, lean = 0, frequency, intensity, wobble, seed, segments = 180, rows = 24 }) {
    const centreCurve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(point[0], point[1], point[2])));
    const extraCurve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(point[3], point[4], 0)));
    const centres = [];
    const sides = [];
    const widths = [];
    const strengths = [];
    const warmths = [];
    const uvs = [];
    const positions = [];
    for (let step = 0; step <= segments; step++) {
        const along = step / segments;
        const centre = centreCurve.getPoint(along);
        const extra = extraCurve.getPoint(along);
        const tangent = centreCurve.getTangent(along);
        const side = kind === 'curtain'
            ? new THREE.Vector2(lean, 1).normalize()
            : new THREE.Vector2(-tangent.y, tangent.x).normalize();
        for (let row = 0; row <= rows; row++) {
            const across = row / rows;
            centres.push(centre.x * DEG, centre.y * DEG);
            sides.push(side.x, side.y);
            widths.push(centre.z * DEG);
            strengths.push(extra.x);
            warmths.push(extra.y);
            uvs.push(along, across);
            positions.push(0, 0, 0);
        }
    }
    const indices = [];
    for (let step = 0; step < segments; step++) {
        for (let row = 0; row < rows; row++) {
            const corner = step * (rows + 1) + row;
            indices.push(corner, corner + rows + 1, corner + 1, corner + 1, corner + rows + 1, corner + rows + 2);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aCentre', new THREE.Float32BufferAttribute(centres, 2));
    geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 2));
    geometry.setAttribute('aWidth', new THREE.Float32BufferAttribute(widths, 1));
    geometry.setAttribute('aStrength', new THREE.Float32BufferAttribute(strengths, 1));
    geometry.setAttribute('aWarm', new THREE.Float32BufferAttribute(warmths, 1));
    geometry.setIndex(indices);
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uBreath: { value: 1 },
            uKind: { value: kind === 'curtain' ? 0 : 1 },
            uOrigin: { value: kind === 'curtain' ? 0 : 0.5 },
            uWobble: { value: wobble * DEG },
            uRadius: { value: AURORA_RADIUS },
            uSeed: { value: seed },
            uIntensity: { value: intensity },
            uFrequency: { value: new THREE.Vector2(frequency[0], frequency[1]) },
            uMint: { value: new THREE.Color('#5ff0b8') },
            uLime: { value: new THREE.Color('#e2ff9c') },
            uViolet: { value: new THREE.Color('#7a46c8') },
        },
        vertexShader: `
            attribute vec2 aCentre;
            attribute vec2 aSide;
            attribute float aWidth;
            attribute float aStrength;
            attribute float aWarm;
            uniform float uTime, uOrigin, uWobble, uRadius, uSeed;
            varying vec2 vUv;
            varying float vStrength;
            varying float vWarm;
            void main() {
                vUv = uv;
                vStrength = aStrength;
                vWarm = aWarm;
                float along = uv.x;
                float sway = sin(along * 2.5 + uTime * 0.07 + uSeed) * 1.2
                    + sin(along * 6.0 + uTime * 0.16 + uSeed) * 0.6
                    + sin(along * 11.0 - uTime * 0.21 + uSeed * 3.0) * 0.7
                    + sin(along * 15.0 - uTime * 0.27 + uSeed * 2.0) * 0.3
                    + sin(along * 33.0 + uTime * 0.45 + uv.y * 2.0) * 0.1;
                vec2 skyPoint = aCentre + aSide * ((uv.y - uOrigin) * aWidth + sway * uWobble);
                float horizontalReach = cos(skyPoint.y);
                vec3 direction = vec3(sin(skyPoint.x) * horizontalReach, sin(skyPoint.y), -cos(skyPoint.x) * horizontalReach);
                gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + direction * uRadius, 1.0);
            }`,
        fragmentShader: NOISE_GLSL + `
            uniform float uTime, uBreath, uKind, uSeed, uIntensity;
            uniform vec2 uFrequency;
            uniform vec3 uMint, uLime, uViolet;
            varying vec2 vUv;
            varying float vStrength;
            varying float vWarm;
            void main() {
                float along = vUv.x;
                float across = vUv.y;
                float profile;
                float hotEdge = 0.0;
                if (uKind < 0.5) {
                    profile = smoothstep(0.0, 0.04, across) * exp(-across * 3.0);
                    hotEdge = pow(1.0 - across, 7.0);
                } else {
                    profile = smoothstep(0.0, 0.5, across) * smoothstep(1.0, 0.55, across);
                    profile *= profile * (0.55 + 0.7 * across);
                }
                float streak = fbm(vec2(along * uFrequency.x + uTime * 0.015 + uSeed, across * uFrequency.y - uTime * 0.05));
                streak = 0.3 + 1.1 * streak * streak;
                float folds = 0.2 + 1.15 * fbm(vec2(along * 3.0 - uTime * 0.03, uTime * 0.018 + uSeed));
                float surgeAt = fract(uTime * 0.022 + uSeed * 0.37) * 1.4 - 0.2;
                float surge = 1.0 + 0.65 * exp(-pow((along - surgeAt) * 6.0, 2.0));
                float ends = smoothstep(0.0, 0.05, along) * smoothstep(1.0, 0.86, along);
                float glow = profile * streak * folds * surge * ends * vStrength * uBreath * uIntensity;
                vec3 colour = mix(uMint, uLime, clamp(vWarm + hotEdge * 0.5, 0.0, 1.0));
                colour = mix(colour, uViolet, (1.0 - uKind) * smoothstep(0.4, 1.0, across));
                gl_FragColor = vec4(colour * glow, 1.0);
            }`,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 0;
    scene.add(mesh);
    auroraMaterials.push(material);
}

// The main column: rises from a bright yellow-green base on the horizon, left of centre, and sweeps up overhead.
addAurora({
    kind: 'band',
    points: [
        [-17, 0, 8, 1.5, 0.9], [-15, 7, 11, 1.2, 0.6], [-14, 16, 15, 0.7, 0.2], [-12, 26, 18, 0.65, 0],
        [-8, 37, 20, 0.85, 0], [0, 46, 22, 1.0, 0], [14, 53, 22, 1.0, 0], [32, 56, 20, 0.8, 0],
    ],
    frequency: [2.2, 9],
    intensity: 1.6,
    wobble: 1.4,
    seed: 0.3,
});
// The great arc across the top, with a sharp lower edge and rays going up.
addAurora({
    kind: 'curtain',
    lean: -0.15,
    points: [
        [-4, 40, 17, 0.5, 0.1], [10, 38, 18, 0.9, 0.15], [24, 35, 18, 1.0, 0.2], [36, 33, 17, 1.0, 0.2],
        [48, 33, 16, 0.9, 0.15], [60, 36, 15, 0.6, 0.1],
    ],
    frequency: [26, 1.4],
    intensity: 1.15,
    wobble: 2.8,
    seed: 1.7,
});
// Faint curtains: one low on the right, one high on the left.
addAurora({
    kind: 'curtain',
    lean: 0.1,
    points: [[22, 8, 6, 0.3, 0], [32, 11, 7, 0.4, 0], [44, 15, 7, 0.35, 0], [56, 19, 6, 0.2, 0]],
    frequency: [30, 1.2],
    intensity: 0.8,
    wobble: 0.8,
    seed: 3.1,
});
addAurora({
    kind: 'band',
    points: [[-44, 26, 6, 0.25, 0], [-38, 36, 8, 0.35, 0], [-30, 47, 9, 0.3, 0], [-20, 56, 9, 0.2, 0]],
    frequency: [2, 8],
    intensity: 0.9,
    wobble: 1.0,
    seed: 4.4,
});

// ---------- ground, road and banks ----------

const snowMap = snowTexture();
snowMap.repeat.set(160, 160);
const fieldGeometry = new THREE.PlaneGeometry(1400, 1400, 280, 280);
fieldGeometry.rotateX(-Math.PI / 2);
{
    const positions = fieldGeometry.attributes.position;
    for (let index = 0; index < positions.count; index++) {
        positions.setY(index, fieldHeight(positions.getX(index), positions.getZ(index)));
    }
    fieldGeometry.computeVertexNormals();
}
const snowMaterial = new THREE.MeshStandardMaterial({ color: '#e4e2f8', map: snowMap, roughness: 0.82, metalness: 0 });
scene.add(new THREE.Mesh(fieldGeometry, snowMaterial));

{
    const columns = 44;
    const steps = 320;
    const positions = [];
    const uvs = [];
    for (let step = 0; step <= steps; step++) {
        const ahead = -6 + (step / steps) ** 1.6 * 700;
        const centre = roadCentre(ahead);
        for (let column = 0; column <= columns; column++) {
            const offset = STRIP_LEFT + (column / columns) * (STRIP_RIGHT - STRIP_LEFT);
            positions.push(centre + offset, stripHeight(offset), -ahead);
            uvs.push(column / columns, ahead / 20);
        }
    }
    const indices = [];
    for (let step = 0; step < steps; step++) {
        for (let column = 0; column < columns; column++) {
            const corner = step * (columns + 1) + column;
            indices.push(corner, corner + 1, corner + columns + 1, corner + 1, corner + columns + 2, corner + columns + 1);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const roadMaterial = new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.7, metalness: 0 });
    scene.add(new THREE.Mesh(geometry, roadMaterial));
}

// ---------- trees ----------

function colourGeometry(geometry, pickColour) {
    const positions = geometry.attributes.position;
    const colours = new Float32Array(positions.count * 3);
    for (let index = 0; index < positions.count; index++) {
        pickColour(index, positions).toArray(colours, index * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return geometry;
}

function spruceGeometry(snowiness) {
    const needles = new THREE.Color('#0a1514');
    const needlesLit = new THREE.Color('#142a25');
    const snow = new THREE.Color('#dfe2f6');
    const parts = [];
    const tiers = 15;
    const tierHeight = 0.17;
    for (let tier = 0; tier < tiers; tier++) {
        const fraction = tier / (tiers - 1);
        const radius = 0.2 * (1 - fraction) ** 0.9 + 0.015;
        const cone = new THREE.ConeGeometry(radius, tierHeight, 12, 3, true);
        cone.deleteAttribute('uv');
        const positions = cone.attributes.position;
        const rows = [];
        for (let index = 0; index < positions.count; index++) {
            const row = (positions.getY(index) + tierHeight / 2) / tierHeight;
            rows.push(row);
            if (row > 0.99) continue;
            const ragged = 0.72 + random() * 0.5;
            positions.setX(index, positions.getX(index) * ragged);
            positions.setZ(index, positions.getZ(index) * ragged);
            if (row < 0.01) positions.setY(index, positions.getY(index) - 0.035 * (1 - fraction) * random());
        }
        colourGeometry(cone, index => {
            const snowy = rows[index] > 0.3 && random() < snowiness * (0.6 + 0.4 * rows[index]);
            if (snowy) return snow.clone().multiplyScalar(0.78 + random() * 0.22);
            return (random() < 0.5 ? needles : needlesLit).clone();
        });
        cone.translate(0, 0.1 + fraction * 0.82, 0);
        parts.push(cone);
    }
    const trunk = new THREE.CylinderGeometry(0.015, 0.025, 0.2, 6, 1, true);
    trunk.deleteAttribute('uv');
    colourGeometry(trunk, () => new THREE.Color('#1a120e'));
    trunk.translate(0, 0.1, 0);
    parts.push(trunk);
    const merged = mergeGeometries(parts);
    merged.computeVertexNormals();
    return merged;
}

function bareTreeGeometry(seedOffset) {
    const branchRandom = seeded(100 + seedOffset);
    const parts = [];
    const up = new THREE.Vector3(0, 1, 0);
    function grow(start, direction, length, radius, depth) {
        const limb = new THREE.CylinderGeometry(radius * 0.65, radius, length, 4, 1, true);
        limb.deleteAttribute('uv');
        limb.translate(0, length / 2, 0);
        limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction));
        limb.translate(start.x, start.y, start.z);
        parts.push(limb);
        if (depth === 0) return;
        const children = depth > 3 ? 2 : 3;
        for (let child = 0; child < children; child++) {
            const from = start.clone().addScaledVector(direction, length * (0.55 + branchRandom() * 0.45));
            const turn = new THREE.Vector3(branchRandom() - 0.5, 0.25 + branchRandom() * 0.5, branchRandom() - 0.5);
            const nextDirection = direction.clone().multiplyScalar(1.2).add(turn).normalize();
            grow(from, nextDirection, length * (0.62 + branchRandom() * 0.12), radius * 0.6, depth - 1);
        }
    }
    grow(new THREE.Vector3(0, 0, 0), up.clone(), 0.38, 0.03, 5);
    const merged = mergeGeometries(parts);
    merged.computeVertexNormals();
    return merged;
}

const dummy = new THREE.Object3D();
function plantForest(geometry, material, spots) {
    const forest = new THREE.InstancedMesh(geometry, material, spots.length);
    spots.forEach((spot, index) => {
        dummy.position.set(spot.x, surfaceHeight(spot.x, spot.z) - 0.05, spot.z);
        dummy.rotation.set(0, between(0, Math.PI * 2), between(-0.03, 0.03));
        dummy.scale.set(spot.height * spot.spread, spot.height, spot.height * spot.spread);
        dummy.updateMatrix();
        forest.setMatrixAt(index, dummy.matrix);
    });
    scene.add(forest);
    return forest;
}

const treeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
const darkSpruce = spruceGeometry(0.2);
const snowySpruce = spruceGeometry(0.85);
const branchMaterial = new THREE.MeshStandardMaterial({ color: '#4c4450', roughness: 1 });
const bareTree = bareTreeGeometry(1);

const leftSpruces = [];
const leftBare = [];
for (let index = 0; index < 520; index++) {
    const ahead = 20 + (random() ** 1.3) * 360;
    leftSpruces.push({ x: roadCentre(ahead) - between(12, 80), z: -ahead, height: between(7, 16), spread: between(0.85, 1.15) });
}
for (let index = 0; index < 160; index++) {
    const ahead = 14 + (random() ** 1.2) * 320;
    leftBare.push({ x: roadCentre(ahead) - between(9, 30), z: -ahead, height: between(9, 15), spread: between(0.9, 1.4) });
}
const farSpruces = [];
for (let index = 0; index < 900; index++) {
    const azimuth = between(13.5, 72) * DEG;
    const ahead = between(370, 440);
    farSpruces.push({ x: Math.tan(azimuth) * ahead, z: -ahead, height: between(13, 24), spread: between(0.8, 1.1) });
}
for (let index = 0; index < 380; index++) {
    const azimuth = between(-19, 10) * DEG;
    const ahead = between(540, 640);
    farSpruces.push({ x: Math.tan(azimuth) * ahead, z: -ahead, height: between(11, 18), spread: 1 });
}
plantForest(darkSpruce, treeMaterial, [...leftSpruces, ...farSpruces]);
plantForest(bareTree, branchMaterial, leftBare);

function spotAt(azimuthDegrees, ahead, height, spread = 1) {
    return { x: Math.tan(azimuthDegrees * DEG) * ahead, z: -ahead, height, spread };
}
plantForest(snowySpruce, treeMaterial, [
    spotAt(-5.5, 29, 2.3), spotAt(-3.6, 31, 2.8), spotAt(1, 33, 2.0), spotAt(3.8, 30, 2.6),
    spotAt(5.6, 31, 1.7), spotAt(11, 25, 3.8, 0.95), spotAt(13.5, 27, 1.4),
]);
plantForest(bareTree, branchMaterial, [spotAt(-9, 62, 10, 0.8), spotAt(17, 46, 7, 1.1), spotAt(-8, 70, 8, 0.9)]);

// A snow-capped marker post by the road.
{
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.4, 6), new THREE.MeshStandardMaterial({ color: '#141018', roughness: 0.8 }));
    const spot = spotAt(-11, 29, 1);
    post.position.set(spot.x, surfaceHeight(spot.x, spot.z) + 0.7, spot.z);
    scene.add(post);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), snowMaterial);
    cap.scale.y = 0.5;
    cap.position.set(spot.x, post.position.y + 0.72, spot.z);
    scene.add(cap);
}

// ---------- distant town lights ----------

const glowMap = glowTexture();
const townLights = [];
{
    for (let index = 0; index < 16; index++) {
        const spot = spotAt(between(6, 12.5), between(330, 350), 1);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: glowMap, color: random() < 0.7 ? '#ffb060' : '#ffe0a0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
        }));
        const size = between(4, 8);
        sprite.scale.set(size, size, 1);
        sprite.position.set(spot.x, surfaceHeight(spot.x, spot.z) + between(0.5, 3), spot.z);
        scene.add(sprite);
        townLights.push({ sprite, phase: random() * 10, rate: between(0.6, 2.2) });
    }
    const haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#ff8a3a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
    const spot = spotAt(9, 345, 1);
    haze.position.set(spot.x, surfaceHeight(spot.x, spot.z) + 3, spot.z);
    haze.scale.set(120, 22, 1);
    scene.add(haze);
}

// ---------- snow glints ----------

const glintUniforms = { uTime: { value: 0 }, uScale: { value: 1 } };
{
    const count = 700;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const rates = new Float32Array(count);
    for (let index = 0; index < count; index++) {
        const ahead = 3 + (random() ** 1.6) * 45;
        const x = Math.tan(between(-50, 50) * DEG) * ahead;
        positions.set([x, surfaceHeight(x, -ahead) + 0.04, -ahead], index * 3);
        phases[index] = random() * 100;
        rates[index] = between(0.3, 1.2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aRate', new THREE.BufferAttribute(rates, 1));
    const glints = new THREE.Points(geometry, new THREE.ShaderMaterial({
        uniforms: glintUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
            attribute float aPhase;
            attribute float aRate;
            uniform float uTime;
            uniform float uScale;
            varying float vBright;
            void main() {
                vBright = pow(max(0.0, sin(uTime * aRate + aPhase)), 40.0);
                gl_PointSize = 3.0 * uScale;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            varying float vBright;
            void main() {
                vec2 offset = abs(gl_PointCoord - 0.5);
                float star = max(smoothstep(0.12, 0.0, offset.x) * smoothstep(0.5, 0.0, offset.y),
                                 smoothstep(0.12, 0.0, offset.y) * smoothstep(0.5, 0.0, offset.x));
                gl_FragColor = vec4(vec3(0.9, 0.95, 1.0) * star * vBright * 2.0, 1.0);
            }`,
    }));
    glints.frustumCulled = false;
    scene.add(glints);
}

// ---------- light ----------

scene.add(new THREE.HemisphereLight('#8a98e8', '#2c2448', 1.0));
const moon = new THREE.DirectionalLight('#b0b8ff', 0.75);
moon.position.set(60, 50, 40);
scene.add(moon);
const auroraLight = new THREE.DirectionalLight('#60f0b8', 0.45);
auroraLight.position.set(-20, 60, -80);
scene.add(auroraLight);
const streetLight = new THREE.PointLight('#ff9a50', 40, 45, 1.3);
streetLight.position.set(-16, 5, -4);
scene.add(streetLight);

// ---------- motion ----------

function updateCamera(seconds) {
    const sway = Math.sin((seconds / 46) * Math.PI * 2);
    const bob = Math.sin((seconds / 31) * Math.PI * 2);
    camera.position.set(sway * 1.3, 1.6 + bob * 0.08, 0);
    const look = skyDirection(-sway * 1.0 * DEG, PITCH + bob * 0.3 * DEG);
    camera.lookAt(camera.position.clone().add(look));
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
}

let shootingStar = null;
let shootingStarWait = 9;
function drawShootingStar(context, width, height, deltaSeconds) {
    shootingStarWait -= deltaSeconds;
    if (!shootingStar && shootingStarWait <= 0) {
        shootingStar = { x: between(0.06, 0.2), y: between(0.05, 0.22), angle: between(2.4, 2.7), age: 0, life: between(0.6, 1.0) };
        shootingStarWait = between(16, 34);
    }
    if (!shootingStar) return;
    shootingStar.age += deltaSeconds;
    const progress = shootingStar.age / shootingStar.life;
    if (progress >= 1) {
        shootingStar = null;
        return;
    }
    const scale = Math.max(width / 1280, height / 720);
    const travel = 260 * scale * progress;
    const headX = shootingStar.x * width + Math.cos(shootingStar.angle) * travel;
    const headY = shootingStar.y * height + Math.sin(shootingStar.angle) * travel;
    const tailLength = 110 * scale * Math.min(1, progress * 3);
    const tailX = headX - Math.cos(shootingStar.angle) * tailLength;
    const tailY = headY - Math.sin(shootingStar.angle) * tailLength;
    const fade = Math.sin(progress * Math.PI);
    const streak = context.createLinearGradient(tailX, tailY, headX, headY);
    streak.addColorStop(0, 'rgba(220,235,255,0)');
    streak.addColorStop(1, `rgba(235,245,255,${0.85 * fade})`);
    context.save();
    context.strokeStyle = streak;
    context.lineWidth = 1.6 * scale;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(tailX, tailY);
    context.lineTo(headX, headY);
    context.stroke();
    context.restore();
}

let viewWidth = 0;
let viewHeight = 0;
let renderHeight = 720;
let breath = 1;
let breathTarget = 1;
let breathTimer = 0;

window.SCENE = {
    resize(width, height) {
        viewWidth = width;
        viewHeight = height;
        const renderScale = Math.min(1, 1600 / Math.max(width, 1));
        const renderWidth = Math.max(1, Math.round(width * renderScale));
        renderHeight = Math.max(1, Math.round(height * renderScale));
        renderer.setSize(renderWidth, renderHeight, false);
        composer.setSize(renderWidth, renderHeight);
        camera.aspect = width / height;
        // Keep the same width of sky in view on narrow screens.
        camera.fov = camera.aspect < 1.6 ? 60 * Math.min(1.3, 1.6 / camera.aspect) : 60;
        camera.updateProjectionMatrix();
        starUniforms.uScale.value = Math.max(0.6, renderHeight / 720);
        glintUniforms.uScale.value = Math.max(0.6, renderHeight / 720);
    },
    draw(context, width, height, seconds, deltaSeconds) {
        if (width !== viewWidth || height !== viewHeight) this.resize(width, height);
        breathTimer -= deltaSeconds;
        if (breathTimer <= 0) {
            breathTimer = between(4, 9);
            breathTarget = random() < 0.2 ? between(1.15, 1.3) : between(0.75, 1.05);
        }
        breath += (breathTarget - breath) * Math.min(1, deltaSeconds * 0.35);
        const time = seconds % 2000;
        auroraMaterials.forEach(material => {
            material.uniforms.uTime.value = time;
            material.uniforms.uBreath.value = breath;
        });
        starUniforms.uTime.value = time;
        glintUniforms.uTime.value = time;
        auroraLight.intensity = 0.45 * breath;
        townLights.forEach(light => {
            light.sprite.material.opacity = 0.75 + 0.25 * Math.sin(seconds * light.rate + light.phase);
        });
        updateCamera(seconds);
        composer.render(deltaSeconds);
        context.drawImage(renderer.domElement, 0, 0, width, height);
        drawShootingStar(context, width, height, deltaSeconds);
        // Calm the middle so Timr's white digits read over the aurora.
        context.save();
        context.translate(width / 2, height * 0.5);
        context.scale(width * 0.34, height * 0.24);
        const calm = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        calm.addColorStop(0, 'rgba(6,8,30,0.4)');
        calm.addColorStop(1, 'rgba(6,8,30,0)');
        context.fillStyle = calm;
        context.beginPath();
        context.arc(0, 0, 1, 0, Math.PI * 2);
        context.fill();
        context.restore();
    },
};
