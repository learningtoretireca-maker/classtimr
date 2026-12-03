// Source of scenes/santa-sleigh.v1.js (theme key 'sleigh').
// Not shipped. Rebuild with the timr-background skill: node ~/.claude/skills/timr-background/tools/build-three.mjs <folder holding this file as scene3d.js> --timr sleigh
// then copy timr-sleigh.js to scenes/santa-sleigh.vN.js with a NEW N (nginx caches .js files for 7 days) and update the path in index.html.
// Santa's Sleigh over a snowy hillside village, in real 3D (three.js). Same outside shape as Timr's SEASONAL_SCENES entries:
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
const random = seeded(25);
const between = (low, high) => low + random() * (high - low);
const DEG = Math.PI / 180;
const PITCH = 4 * DEG;
const CAMERA_HEIGHT = 16;
const SKY_RADIUS = 900;
const STAR_RADIUS = 850;
const MOON_DISTANCE = 700;
const MOON_AZIMUTH = 30 * DEG;
const MOON_ELEVATION = 19 * DEG;

function smoothstep(edgeLow, edgeHigh, value) {
    const amount = Math.min(1, Math.max(0, (value - edgeLow) / (edgeHigh - edgeLow)));
    return amount * amount * (3 - 2 * amount);
}
function skyDirection(azimuth, elevation) {
    const reach = Math.cos(elevation);
    return new THREE.Vector3(Math.sin(azimuth) * reach, Math.sin(elevation), -Math.cos(azimuth) * reach);
}

// ---------- the land ----------
// The camera stands on a snowy rise looking down over a village in the valley, with hills and mountains beyond.
function groundHeight(x, z) {
    const ahead = -z;
    let height = 14 * smoothstep(55, 8, ahead) + 1.5 * Math.sin(x * 0.08) * smoothstep(40, 10, ahead);
    height += 2.2 * Math.sin(x * 0.045 + 0.7) * Math.sin(z * 0.06) + 1.0 * Math.sin(x * 0.12 + 2) * Math.sin(z * 0.09);
    height += 20 * smoothstep(170, 340, ahead) * (0.7 + 0.3 * Math.sin(x * 0.012 + 1));
    return height;
}
const surfaceHeight = groundHeight;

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

function moonTexture() {
    return canvasTexture(256, 256, (context, width) => {
        const centre = width / 2;
        const disc = context.createRadialGradient(centre * 0.85, centre * 0.85, 4, centre, centre, centre - 4);
        disc.addColorStop(0, '#fffaf0');
        disc.addColorStop(0.75, '#f6ecd2');
        disc.addColorStop(1, '#e6d6b2');
        context.fillStyle = disc;
        context.beginPath();
        context.arc(centre, centre, centre - 4, 0, Math.PI * 2);
        context.fill();
        context.save();
        context.clip();
        context.filter = 'blur(3px)';
        [[0.38, 0.36, 0.16], [0.6, 0.3, 0.12], [0.55, 0.58, 0.18], [0.33, 0.62, 0.1], [0.7, 0.5, 0.08]].forEach(([x, y, size]) => {
            context.fillStyle = 'rgba(200,186,160,0.35)';
            context.beginPath();
            context.arc(x * width, y * width, size * width, 0, Math.PI * 2);
            context.fill();
        });
        context.filter = 'none';
        for (let crater = 0; crater < 26; crater++) {
            const x = between(0.15, 0.85) * width;
            const y = between(0.15, 0.85) * width;
            const size = between(2, 7);
            context.strokeStyle = 'rgba(170,155,130,0.35)';
            context.lineWidth = 1.2;
            context.beginPath();
            context.arc(x, y, size, 0, Math.PI * 2);
            context.stroke();
        }
        context.restore();
    });
}

// ---------- renderer ----------

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#1c2756', 0.0024);
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.55, 0.82));
composer.addPass(new OutputPass());

// ---------- sky, stars and moon ----------

const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
        uZenith: { value: new THREE.Color('#050822') },
        uMiddle: { value: new THREE.Color('#0e1a4a') },
        uHorizon: { value: new THREE.Color('#2b3c80') },
        uMoonGlow: { value: new THREE.Color('#5a70b8') },
        uMoonDirection: { value: skyDirection(MOON_AZIMUTH, MOON_ELEVATION) },
    },
    vertexShader: `
        varying vec3 vDirection;
        void main() {
            vDirection = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    fragmentShader: `
        uniform vec3 uZenith, uMiddle, uHorizon, uMoonGlow, uMoonDirection;
        varying vec3 vDirection;
        void main() {
            vec3 direction = normalize(vDirection);
            float height = clamp(direction.y, 0.0, 1.0);
            vec3 colour = mix(uHorizon, uMiddle, smoothstep(0.0, 0.25, height));
            colour = mix(colour, uZenith, smoothstep(0.25, 0.8, height));
            float towardMoon = max(dot(direction, uMoonDirection), 0.0);
            colour += uMoonGlow * (pow(towardMoon, 18.0) * 0.55 + pow(towardMoon, 4.0) * 0.12);
            gl_FragColor = vec4(colour, 1.0);
        }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), skyMaterial);
sky.renderOrder = -2;
scene.add(sky);

const starUniforms = { uTime: { value: 0 }, uScale: { value: 1 } };
const stars = (() => {
    const count = 1800;
    const moonDirection = skyDirection(MOON_AZIMUTH, MOON_ELEVATION);
    const positions = [];
    const sizes = [];
    const phases = [];
    const brightness = [];
    while (sizes.length < count) {
        const direction = skyDirection(between(-1.5, 1.5), Math.asin(between(Math.sin(2 * DEG), 0.99)));
        if (direction.dot(moonDirection) > Math.cos(11 * DEG)) continue;
        direction.multiplyScalar(STAR_RADIUS).toArray(positions, positions.length);
        const big = random() ** 7;
        sizes.push(1.2 + big * 4);
        phases.push(random());
        brightness.push(0.35 + random() * 0.5 + big * 0.8);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    geometry.setAttribute('aBright', new THREE.Float32BufferAttribute(brightness, 1));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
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
                float twinkle = 0.65 + 0.35 * sin(uTime * (1.1 + aPhase * 2.4) + aPhase * 40.0);
                vBright = aBright * twinkle;
                gl_PointSize = aSize * uScale;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            varying float vBright;
            void main() {
                float glow = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
                gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * vBright * glow * glow * 1.5, 1.0);
            }`,
    }));
    points.renderOrder = -1;
    points.frustumCulled = false;
    scene.add(points);
    return points;
})();

const glowMap = glowTexture();
const moonGroup = new THREE.Group();
{
    const moonSize = 2 * MOON_DISTANCE * Math.tan(4.6 * DEG);
    const moonColour = new THREE.Color('#fff4dc').multiplyScalar(1.25);
    const disc = new THREE.Mesh(
        new THREE.PlaneGeometry(moonSize * 0.92, moonSize),
        new THREE.MeshBasicMaterial({ map: moonTexture(), color: moonColour, transparent: true, fog: false, depthWrite: false }),
    );
    moonGroup.add(disc);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#8296e0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45, fog: false }));
    halo.scale.set(moonSize * 4.2, moonSize * 4.2, 1);
    halo.position.z = -1;
    moonGroup.add(halo);
    moonGroup.renderOrder = -1;
    scene.add(moonGroup);
}

// ---------- ground and far mountains ----------

const snowMap = snowTexture();
snowMap.repeat.set(120, 120);
const groundGeometry = new THREE.PlaneGeometry(1400, 1400, 260, 260);
groundGeometry.rotateX(-Math.PI / 2);
{
    const positions = groundGeometry.attributes.position;
    for (let index = 0; index < positions.count; index++) {
        positions.setY(index, groundHeight(positions.getX(index), positions.getZ(index)));
    }
    groundGeometry.computeVertexNormals();
}
const snowMaterial = new THREE.MeshStandardMaterial({ color: '#dfe3f8', map: snowMap, roughness: 0.85, metalness: 0 });
scene.add(new THREE.Mesh(groundGeometry, snowMaterial));

{
    const columns = 140;
    const positions = [];
    const colours = [];
    const indices = [];
    const peak = new THREE.Color('#c9d2f0');
    const rock = new THREE.Color('#202a55');
    for (let column = 0; column <= columns; column++) {
        const azimuth = (-80 + (160 * column) / columns) * DEG;
        const top = 38 + 16 * Math.sin(azimuth * 5 + 1) + 10 * Math.sin(azimuth * 13 + 2) + 5 * Math.sin(azimuth * 31);
        const distance = 660;
        const base = skyDirection(azimuth, 0).multiplyScalar(distance);
        positions.push(base.x, -5, base.z, base.x, top, base.z);
        rock.toArray(colours, colours.length);
        rock.clone().lerp(peak, 0.55).toArray(colours, colours.length);
        if (column < columns) {
            const corner = column * 2;
            indices.push(corner, corner + 2, corner + 1, corner + 1, corner + 2, corner + 3);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geometry.setIndex(indices);
    scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
}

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
const darkSpruce = spruceGeometry(0.35);
const snowySpruce = spruceGeometry(0.9);

// ---------- village ----------

const WALL_COLOURS = ['#5a4a52', '#4d5160', '#6a5048', '#4a4458', '#5e5a62'].map(hex => new THREE.Color(hex));
const ROOF_SNOW = new THREE.Color('#e4e8f8');
const windowSpots = [];
const chimneyTops = [];

function houseGeometry(width, depth, wallHeight, roofHeight, wallColour) {
    const walls = new THREE.BoxGeometry(width, wallHeight, depth).toNonIndexed();
    walls.translate(0, wallHeight / 2, 0);
    colourGeometry(walls, () => wallColour.clone().multiplyScalar(0.85 + random() * 0.15));
    const overhang = 0.35;
    const gable = new THREE.Shape();
    gable.moveTo(-width / 2 - overhang, 0);
    gable.lineTo(width / 2 + overhang, 0);
    gable.lineTo(0, roofHeight);
    gable.lineTo(-width / 2 - overhang, 0);
    const roof = new THREE.ExtrudeGeometry(gable, { depth: depth + overhang * 2, bevelEnabled: false }).toNonIndexed();
    roof.deleteAttribute('uv');
    roof.translate(0, wallHeight, -depth / 2 - overhang);
    roof.computeVertexNormals();
    const normals = roof.attributes.normal;
    colourGeometry(roof, index => {
        if (Math.abs(normals.getZ(index)) > 0.9) return wallColour.clone().multiplyScalar(0.8);
        return ROOF_SNOW.clone().multiplyScalar(0.88 + random() * 0.12);
    });
    walls.deleteAttribute('uv');
    const chimney = new THREE.BoxGeometry(0.7, roofHeight + 1.2, 0.7).toNonIndexed();
    chimney.deleteAttribute('uv');
    const chimneyX = width * between(-0.3, 0.3);
    chimney.translate(chimneyX, wallHeight + (roofHeight + 1.2) / 2, depth * 0.15);
    const chimneyNormals = chimney.attributes.normal;
    colourGeometry(chimney, index => (chimneyNormals.getY(index) > 0.9 ? ROOF_SNOW.clone() : new THREE.Color('#4a3a3a')));
    return {
        geometry: mergeGeometries([walls, roof, chimney]),
        chimneyTop: new THREE.Vector3(chimneyX, wallHeight + roofHeight + 1.2, depth * 0.15),
    };
}

const houseMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
function placeBuilding(geometry, x, z, turn) {
    const mesh = new THREE.Mesh(geometry, houseMaterial);
    mesh.position.set(x, groundHeight(x, z) - 0.3, z);
    mesh.rotation.y = turn;
    scene.add(mesh);
    mesh.updateMatrixWorld();
    return mesh;
}
function addWindow(building, localX, localY, localZ, width, height, facing) {
    const centre = new THREE.Vector3(localX, localY, localZ).applyMatrix4(building.matrixWorld);
    windowSpots.push({ centre, width, height, turn: building.rotation.y + facing });
}

const houseSpots = [];
{
    const tries = 400;
    for (let attempt = 0; attempt < tries && houseSpots.length < 30; attempt++) {
        const ahead = between(62, 140);
        const x = Math.tan(between(-36, 36) * DEG) * ahead;
        const crowded = houseSpots.some(spot => Math.hypot(spot.x - x, spot.z + ahead) < 13);
        if (crowded || Math.hypot(x + 14, -ahead + 98) < 16) continue;
        houseSpots.push({ x, z: -ahead });
    }
}
houseSpots.forEach(spot => {
    const width = between(5, 8);
    const depth = between(5, 7);
    const wallHeight = between(3, 4.5);
    const roofHeight = between(2, 3.2);
    const { geometry, chimneyTop } = houseGeometry(width, depth, wallHeight, roofHeight, WALL_COLOURS[Math.floor(random() * WALL_COLOURS.length)]);
    const building = placeBuilding(geometry, spot.x, spot.z, between(-0.45, 0.45));
    chimneyTops.push(chimneyTop.clone().applyMatrix4(building.matrixWorld));
    const windows = random() < 0.5 ? 2 : 3;
    for (let index = 0; index < windows; index++) {
        const along = ((index + 0.5) / windows - 0.5) * width * 0.75;
        addWindow(building, along, wallHeight * 0.5, depth / 2 + 0.03, 0.9, 1.1, 0);
    }
    if (random() < 0.6) addWindow(building, width / 2 + 0.03, wallHeight * 0.5, between(-1, 1), 0.9, 1.1, Math.PI / 2);
});

// The church, with its steeple and tall windows.
{
    const church = houseGeometry(7, 12, 6, 4, new THREE.Color('#5c5868'));
    const building = placeBuilding(church.geometry, -14, -98, 0.25);
    const tower = new THREE.BoxGeometry(3.4, 13, 3.4).toNonIndexed();
    tower.deleteAttribute('uv');
    tower.translate(0, 6.5, 7.4);
    colourGeometry(tower, () => new THREE.Color('#5c5868'));
    const spire = new THREE.ConeGeometry(2.6, 8, 4, 1).toNonIndexed();
    spire.deleteAttribute('uv');
    spire.rotateY(Math.PI / 4);
    spire.translate(0, 17, 7.4);
    colourGeometry(spire, () => ROOF_SNOW.clone().multiplyScalar(0.9));
    const steeple = new THREE.Mesh(mergeGeometries([tower, spire]), houseMaterial);
    steeple.position.copy(building.position);
    steeple.rotation.y = building.rotation.y;
    scene.add(steeple);
    steeple.updateMatrixWorld();
    for (let index = 0; index < 3; index++) addWindow(building, 3.53, 3.2, -3.5 + index * 3.2, 1.0, 2.2, Math.PI / 2);
    addWindow(steeple, 0, 10, 9.13, 1.0, 1.6, 0);
}

const windowMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }), windowSpots.length);
const WINDOW_ON = new THREE.Color('#ffb860').multiplyScalar(2.2);
const WINDOW_SOFT = new THREE.Color('#ffd590').multiplyScalar(1.6);
const WINDOW_OFF = new THREE.Color('#1a1820');
const dummyWindow = new THREE.Object3D();
const windowStates = windowSpots.map((spot, index) => {
    dummyWindow.position.copy(spot.centre);
    dummyWindow.rotation.set(0, spot.turn, 0);
    dummyWindow.scale.set(spot.width, spot.height, 1);
    dummyWindow.updateMatrix();
    windowMesh.setMatrixAt(index, dummyWindow.matrix);
    const lit = random() < 0.82;
    windowMesh.setColorAt(index, lit ? (random() < 0.6 ? WINDOW_ON : WINDOW_SOFT) : WINDOW_OFF);
    return { lit };
});
scene.add(windowMesh);

// Warm pools of light on the snow around the village.
[[-20, -90], [10, -80], [32, -118], [-40, -125]].forEach(([x, z]) => {
    const light = new THREE.PointLight('#ffa850', 30, 38, 1.4);
    light.position.set(x, groundHeight(x, z) + 4, z);
    scene.add(light);
});

// ---------- trees ----------

{
    const villageTrees = [];
    for (let index = 0; index < 120; index++) {
        const ahead = between(55, 160);
        const x = Math.tan(between(-45, 45) * DEG) * ahead;
        if (houseSpots.some(spot => Math.hypot(spot.x - x, spot.z + ahead) < 6.5) || Math.hypot(x + 14, -ahead + 98) < 11) continue;
        villageTrees.push({ x, z: -ahead, height: between(5, 11), spread: between(0.85, 1.2) });
    }
    plantForest(snowySpruce, treeMaterial, villageTrees);
    const hillTrees = [];
    for (let index = 0; index < 900; index++) {
        const ahead = between(200, 420);
        hillTrees.push({ x: Math.tan(between(-48, 48) * DEG) * ahead, z: -ahead, height: between(9, 16), spread: between(0.85, 1.1) });
    }
    plantForest(darkSpruce, treeMaterial, hillTrees);
    const frameTrees = [
        { azimuth: -41, ahead: 13, height: 15 }, { azimuth: -33, ahead: 20, height: 12 }, { azimuth: -47, ahead: 24, height: 14 },
        { azimuth: 47, ahead: 15, height: 13 }, { azimuth: 40, ahead: 26, height: 9 },
    ].map(spot => ({ x: Math.tan(spot.azimuth * DEG) * spot.ahead, z: -spot.ahead, height: spot.height, spread: 1.1 }));
    plantForest(snowySpruce, treeMaterial, frameTrees);
}

// ---------- chimney smoke ----------

const smokeUniforms = { uTime: { value: 0 }, uScale: { value: 1 } };
{
    const perChimney = 26;
    const bases = [];
    const phases = [];
    chimneyTops.forEach(top => {
        for (let puff = 0; puff < perChimney; puff++) {
            bases.push(top.x, top.y, top.z);
            phases.push(puff / perChimney + random() * 0.03);
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bases, 3));
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    const smoke = new THREE.Points(geometry, new THREE.ShaderMaterial({
        uniforms: smokeUniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
            attribute float aPhase;
            uniform float uTime;
            uniform float uScale;
            varying float vAlpha;
            void main() {
                float age = fract(uTime * 0.07 + aPhase);
                vec3 drift = vec3(age * age * 7.0 + sin(age * 5.0 + aPhase * 30.0) * 0.8, age * 10.0, sin(age * 4.0 + aPhase * 17.0) * 0.6);
                vec4 viewPosition = modelViewMatrix * vec4(position + drift, 1.0);
                vAlpha = smoothstep(0.0, 0.1, age) * (1.0 - age) * (1.0 - age) * 0.2;
                gl_PointSize = (2.6 + age * 8.0) * uScale * 420.0 / -viewPosition.z;
                gl_Position = projectionMatrix * viewPosition;
            }`,
        fragmentShader: `
            varying float vAlpha;
            void main() {
                float soft = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
                gl_FragColor = vec4(0.62, 0.66, 0.8, soft * soft * vAlpha);
            }`,
    }));
    smoke.frustumCulled = false;
    scene.add(smoke);
}

// ---------- falling snow ----------

const snowfallUniforms = { uTime: { value: 0 }, uScale: { value: 1 }, uOrigin: { value: new THREE.Vector3() } };
{
    const count = 1400;
    const positions = [];
    const speeds = [];
    const phases = [];
    for (let index = 0; index < count; index++) {
        positions.push(between(-70, 70), between(0, 50), -between(4, 110));
        speeds.push(between(0.8, 1.8));
        phases.push(random() * 100);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aSpeed', new THREE.Float32BufferAttribute(speeds, 1));
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    const snowfall = new THREE.Points(geometry, new THREE.ShaderMaterial({
        uniforms: snowfallUniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
            attribute float aSpeed;
            attribute float aPhase;
            uniform float uTime;
            uniform float uScale;
            uniform vec3 uOrigin;
            varying float vAlpha;
            void main() {
                vec3 flake = position;
                flake.y = mod(position.y - uTime * aSpeed, 50.0) - 25.0;
                flake.x = mod(position.x + uTime * 0.6 + sin(uTime * 0.7 + aPhase) * 1.2 + 70.0, 140.0) - 70.0;
                vec4 viewPosition = modelViewMatrix * vec4(flake + uOrigin, 1.0);
                vAlpha = 0.75 * smoothstep(110.0, 60.0, -viewPosition.z);
                gl_PointSize = clamp(uScale * 90.0 / -viewPosition.z, 1.0, 5.0);
                gl_Position = projectionMatrix * viewPosition;
            }`,
        fragmentShader: `
            varying float vAlpha;
            void main() {
                float soft = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
                gl_FragColor = vec4(0.92, 0.94, 1.0, soft * vAlpha);
            }`,
    }));
    snowfall.frustumCulled = false;
    scene.add(snowfall);
}

// ---------- Santa, the sleigh and the reindeer ----------

const sphereShape = new THREE.SphereGeometry(1, 12, 9);
const rodShape = new THREE.CylinderGeometry(1, 1, 1, 6);
const furMaterial = new THREE.MeshStandardMaterial({ color: '#3a2a22', roughness: 0.9 });
const antlerMaterial = new THREE.MeshStandardMaterial({ color: '#5a4a3a', roughness: 0.9 });
const santaRed = new THREE.MeshStandardMaterial({ color: '#8a1414', roughness: 0.7 });
const furWhite = new THREE.MeshStandardMaterial({ color: '#c8c8d8', roughness: 0.9 });
const sleighMaterial = new THREE.MeshStandardMaterial({ color: '#6a1010', roughness: 0.5, metalness: 0.2 });
const goldMaterial = new THREE.MeshStandardMaterial({ color: '#b08a3a', roughness: 0.35, metalness: 0.8 });
const sackMaterial = new THREE.MeshStandardMaterial({ color: '#4a3826', roughness: 1 });

function blob(material, scale, position) {
    const mesh = new THREE.Mesh(sphereShape, material);
    mesh.scale.set(...scale);
    mesh.position.set(...position);
    return mesh;
}
function rod(material, from, to, radius) {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const length = start.distanceTo(end);
    const mesh = new THREE.Mesh(rodShape, material);
    mesh.scale.set(radius, length, radius);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
    return mesh;
}

// A reindeer facing +z, about 2 m long, standing 1.9 m to the antler tips.
function makeReindeer(isLead) {
    const deer = new THREE.Group();
    const body = new THREE.Group();
    deer.add(body);
    body.add(blob(furMaterial, [0.36, 0.4, 0.9], [0, 1.1, 0]));
    body.add(rod(furMaterial, [0, 1.25, 0.6], [0, 1.72, 1.0], 0.13));
    body.add(blob(furMaterial, [0.16, 0.17, 0.3], [0, 1.8, 1.15]));
    body.add(blob(furWhite, [0.12, 0.1, 0.1], [0, 0.98, -0.86]));
    [-1, 1].forEach(side => {
        body.add(rod(antlerMaterial, [side * 0.08, 1.92, 1.02], [side * 0.3, 2.35, 0.82], 0.025));
        body.add(rod(antlerMaterial, [side * 0.3, 2.35, 0.82], [side * 0.36, 2.55, 0.58], 0.02));
        body.add(rod(antlerMaterial, [side * 0.2, 2.15, 0.92], [side * 0.36, 2.3, 1.08], 0.018));
        body.add(rod(antlerMaterial, [side * 0.3, 2.35, 0.82], [side * 0.5, 2.42, 0.86], 0.016));
        body.add(blob(furMaterial, [0.04, 0.1, 0.05], [side * 0.13, 1.92, 1.0]));
    });
    let nose = null;
    if (isLead) {
        nose = new THREE.Mesh(sphereShape, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a18').multiplyScalar(4), fog: false }));
        nose.scale.setScalar(0.08);
        nose.position.set(0, 1.76, 1.45);
        body.add(nose);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#ff3020', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9, fog: false }));
        glow.scale.set(1.6, 1.6, 1);
        glow.position.copy(nose.position);
        body.add(glow);
        nose = glow;
    }
    const legs = [];
    [[0.17, 0.62, 0], [-0.17, 0.62, 0.35], [0.17, -0.62, Math.PI], [-0.17, -0.62, Math.PI + 0.35]].forEach(([x, z, phase]) => {
        const hip = new THREE.Group();
        hip.position.set(x, 0.95, z);
        hip.add(rod(furMaterial, [0, 0, 0], [0, -0.5, 0], 0.07));
        const knee = new THREE.Group();
        knee.position.set(0, -0.5, 0);
        knee.add(rod(furMaterial, [0, 0, 0], [0, -0.45, 0], 0.045));
        hip.add(knee);
        body.add(hip);
        legs.push({ hip, knee, phase, front: z > 0 });
    });
    return { deer, body, legs, nose };
}

function makeSleigh() {
    const sleigh = new THREE.Group();
    const side = new THREE.Shape();
    side.moveTo(-1.3, 0.45);
    side.lineTo(1.0, 0.45);
    side.quadraticCurveTo(1.65, 0.55, 1.5, 1.3);
    side.quadraticCurveTo(1.3, 1.05, 0.95, 1.0);
    side.lineTo(-0.55, 1.0);
    side.lineTo(-0.75, 1.65);
    side.quadraticCurveTo(-1.25, 1.95, -1.5, 1.45);
    side.lineTo(-1.3, 0.45);
    const shell = new THREE.ExtrudeGeometry(side, { depth: 1.5, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
    shell.rotateY(-Math.PI / 2);
    shell.translate(-0.75, 0, 0);
    sleigh.add(new THREE.Mesh(shell, sleighMaterial));
    [-0.62, 0.62].forEach(x => {
        const runner = new THREE.CatmullRomCurve3([
            new THREE.Vector3(x, 0.08, -1.5), new THREE.Vector3(x, 0.05, 0), new THREE.Vector3(x, 0.08, 1.5),
            new THREE.Vector3(x, 0.4, 2.1), new THREE.Vector3(x, 0.75, 1.95),
        ]);
        sleigh.add(new THREE.Mesh(new THREE.TubeGeometry(runner, 24, 0.045, 5), goldMaterial));
        [-0.9, 0.7].forEach(z => sleigh.add(rod(goldMaterial, [x, 0.06, z], [x * 0.9, 0.48, z], 0.035)));
    });
    sleigh.add(blob(sackMaterial, [0.55, 0.6, 0.5], [0, 1.35, -1.05]));
    sleigh.add(blob(santaRed, [0.46, 0.52, 0.42], [0, 1.4, -0.2]));
    sleigh.add(blob(new THREE.MeshStandardMaterial({ color: '#1a1414' }), [0.47, 0.1, 0.43], [0, 1.28, -0.2]));
    sleigh.add(blob(new THREE.MeshStandardMaterial({ color: '#d8a888' }), [0.19, 0.2, 0.19], [0, 2.0, -0.12]));
    sleigh.add(blob(furWhite, [0.2, 0.22, 0.14], [0, 1.86, 0.0]));
    sleigh.add(rod(santaRed, [0, 2.12, -0.14], [0, 2.5, -0.38], 0.16));
    sleigh.add(blob(furWhite, [0.08, 0.08, 0.08], [0, 2.52, -0.42]));
    sleigh.add(rod(santaRed, [0.3, 1.6, -0.1], [0.2, 1.45, 0.45], 0.08));
    sleigh.add(rod(santaRed, [-0.3, 1.6, -0.1], [-0.2, 1.45, 0.45], 0.08));
    const lantern = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#ffc070', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9, fog: false }));
    lantern.scale.set(1.3, 1.3, 1);
    lantern.position.set(0.7, 1.45, 1.55);
    sleigh.add(lantern);
    return sleigh;
}

const team = new THREE.Group();
team.add(makeSleigh());
const reindeer = [];
[[3.4, 0.55], [3.4, -0.55], [5.7, 0.55], [5.7, -0.55], [8.0, 0.55], [8.0, -0.55], [10.4, 0]].forEach(([z, x], index) => {
    const animal = makeReindeer(index === 6);
    animal.deer.position.set(x, 0.15, z);
    animal.phaseOffset = index * 0.37;
    team.add(animal.deer);
    reindeer.push(animal);
});
{
    const points = [];
    const lead = new THREE.Vector3(0, 1.3, 10.6);
    points.push(0, 1.45, 0.45, lead.x, lead.y, lead.z);
    reindeer.forEach(animal => {
        if (animal.deer.position.x === 0) return;
        points.push(animal.deer.position.x, 1.3, animal.deer.position.z + 0.6, 0, 1.3, animal.deer.position.z + 0.2);
    });
    const reins = new THREE.BufferGeometry();
    reins.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    team.add(new THREE.LineSegments(reins, new THREE.LineBasicMaterial({ color: '#2a2018' })));
}
team.scale.setScalar(1.15);
team.visible = false;
scene.add(team);

const sparkleCount = 280;
const sparkleState = Array.from({ length: sparkleCount }, () => ({ age: 99, life: 1, velocity: new THREE.Vector3() }));
const sparklePositions = new Float32Array(sparkleCount * 3);
const sparkleAges = new Float32Array(sparkleCount).fill(1);
const sparkleUniforms = { uScale: { value: 1 }, uTime: { value: 0 } };
let sparklePoints = null;
{
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(sparklePositions, 3));
    geometry.setAttribute('aAge', new THREE.BufferAttribute(sparkleAges, 1));
    const sparkles = new THREE.Points(geometry, new THREE.ShaderMaterial({
        uniforms: sparkleUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
            attribute float aAge;
            uniform float uScale;
            uniform float uTime;
            varying float vBright;
            void main() {
                float twinkle = 0.6 + 0.4 * sin(uTime * 14.0 + position.x * 7.0 + position.y * 5.0);
                vBright = (1.0 - aAge) * twinkle * step(aAge, 0.999);
                gl_PointSize = (2.0 + 3.0 * (1.0 - aAge)) * uScale;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            varying float vBright;
            void main() {
                vec2 offset = abs(gl_PointCoord - 0.5);
                float core = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
                float rays = max(smoothstep(0.1, 0.0, offset.x), smoothstep(0.1, 0.0, offset.y)) * smoothstep(0.5, 0.2, max(offset.x, offset.y));
                gl_FragColor = vec4(vec3(1.0, 0.82, 0.45) * (core * core + rays * 0.6) * vBright * 1.8, 1.0);
            }`,
    }));
    sparkles.frustumCulled = false;
    scene.add(sparkles);
    sparklePoints = sparkles;
}

// Two flight paths, taken in turn: a near pass left to right across the moon, and a far, high pass back.
const BASE_EYE = new THREE.Vector3(0, CAMERA_HEIGHT, 0);
function flightCurve(points, distance) {
    return new THREE.CatmullRomCurve3(points.map(([azimuth, elevation]) => BASE_EYE.clone().add(skyDirection(azimuth * DEG, elevation * DEG).multiplyScalar(distance))));
}
const FLIGHTS = [
    { curve: flightCurve([[-56, 14.5], [-30, 19], [-5, 22.5], [16, 22], [30, 19.6], [44, 16.5], [60, 14.5]], 90), duration: 13, scale: 1.15 },
    { curve: flightCurve([[60, 23], [30, 26.5], [0, 27.5], [-30, 26], [-60, 22.5]], 170), duration: 15, scale: 1.4 },
];
const flight = { index: -1, elapsed: 0, wait: 1.2, active: false, emitCarry: 0, nextSparkle: 0 };

function updateFlight(deltaSeconds, time) {
    if (!flight.active) {
        flight.wait -= deltaSeconds;
        if (flight.wait > 0) {
            team.visible = false;
            return;
        }
        flight.active = true;
        flight.index = (flight.index + 1) % FLIGHTS.length;
        flight.elapsed = 0;
    }
    const route = FLIGHTS[flight.index];
    flight.elapsed += deltaSeconds;
    const progress = flight.elapsed / route.duration;
    if (progress >= 1) {
        flight.active = false;
        flight.wait = between(9, 15);
        team.visible = false;
        return;
    }
    team.visible = true;
    team.scale.setScalar(route.scale);
    const position = route.curve.getPointAt(progress);
    const ahead = route.curve.getPointAt(Math.min(1, progress + 0.01));
    position.y += Math.sin(time * 2.2) * 0.35;
    team.position.copy(position);
    team.lookAt(ahead.x, ahead.y + Math.sin(time * 2.2 + 0.6) * 0.15, ahead.z);
    team.rotateZ(Math.sin(time * 0.9) * 0.06);
    reindeer.forEach(animal => {
        const stride = time * 6.5 + animal.phaseOffset;
        animal.body.position.y = Math.sin(stride * 2) * 0.06;
        animal.body.rotation.x = Math.sin(stride) * 0.06;
        animal.legs.forEach(leg => {
            const swing = Math.sin(stride + leg.phase);
            leg.hip.rotation.x = swing * 0.75 + (leg.front ? -0.35 : 0.35);
            leg.knee.rotation.x = leg.front ? Math.max(0, -swing) * -1.1 : Math.max(0, swing) * 1.0;
        });
        if (animal.nose) animal.nose.material.opacity = 0.75 + 0.25 * Math.sin(time * 5);
    });
    flight.emitCarry += deltaSeconds * 70;
    team.updateMatrixWorld();
    const sleighPoint = new THREE.Vector3(0, 0.3, -1.4).applyMatrix4(team.matrixWorld);
    while (flight.emitCarry >= 1) {
        flight.emitCarry -= 1;
        const sparkle = sparkleState[flight.nextSparkle];
        flight.nextSparkle = (flight.nextSparkle + 1) % sparkleCount;
        sparkle.age = 0;
        sparkle.life = between(1.8, 3.2);
        sparkle.position = sleighPoint.clone().add(new THREE.Vector3(between(-0.8, 0.8), between(-0.4, 0.4), between(-0.8, 0.8)).multiplyScalar(route.scale));
        sparkle.velocity.set(between(-0.5, 0.5), between(-1.4, -0.4), between(-0.5, 0.5));
    }
}

function updateSparkles(deltaSeconds) {
    sparkleState.forEach((sparkle, index) => {
        if (sparkle.age >= sparkle.life) {
            sparkleAges[index] = 1;
            return;
        }
        sparkle.age += deltaSeconds;
        sparkle.position.addScaledVector(sparkle.velocity, deltaSeconds);
        sparkle.velocity.multiplyScalar(1 - deltaSeconds * 0.6);
        sparkle.position.toArray(sparklePositions, index * 3);
        sparkleAges[index] = Math.min(1, sparkle.age / sparkle.life);
    });
}

// ---------- light ----------

scene.add(new THREE.HemisphereLight('#4a5fae', '#1a1630', 1.0));
const moonLight = new THREE.DirectionalLight('#c8d4ff', 1.1);
moonLight.position.copy(skyDirection(MOON_AZIMUTH, MOON_ELEVATION).multiplyScalar(100));
scene.add(moonLight);

// ---------- motion ----------

function updateCamera(seconds) {
    const sway = Math.sin((seconds / 44) * Math.PI * 2);
    const bob = Math.sin((seconds / 29) * Math.PI * 2);
    camera.position.set(sway * 1.6, CAMERA_HEIGHT + bob * 0.15, 0);
    const look = skyDirection(-sway * 0.8 * DEG, PITCH + bob * 0.25 * DEG);
    camera.lookAt(camera.position.clone().add(look));
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    moonGroup.position.copy(camera.position).add(skyDirection(MOON_AZIMUTH, MOON_ELEVATION).multiplyScalar(MOON_DISTANCE));
    moonGroup.lookAt(camera.position);
    snowfallUniforms.uOrigin.value.set(camera.position.x, camera.position.y - 10, camera.position.z);
}

let windowTimer = 3;
function updateWindows(deltaSeconds) {
    windowTimer -= deltaSeconds;
    if (windowTimer > 0) return;
    windowTimer = between(2.5, 6);
    const index = Math.floor(random() * windowStates.length);
    const state = windowStates[index];
    state.lit = !state.lit || random() < 0.25;
    windowMesh.setColorAt(index, state.lit ? (random() < 0.6 ? WINDOW_ON : WINDOW_SOFT) : WINDOW_OFF);
    windowMesh.instanceColor.needsUpdate = true;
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
        // Keep the same width of sky in view on narrow screens.
        camera.fov = camera.aspect < 1.6 ? 50 * Math.min(1.3, 1.6 / camera.aspect) : 50;
        camera.updateProjectionMatrix();
        const scale = Math.max(0.6, renderHeight / 720);
        starUniforms.uScale.value = scale;
        smokeUniforms.uScale.value = scale;
        snowfallUniforms.uScale.value = scale;
        sparkleUniforms.uScale.value = scale;
    },
    draw(context, width, height, seconds, deltaSeconds) {
        if (width !== viewWidth || height !== viewHeight) this.resize(width, height);
        const time = seconds % 2000;
        starUniforms.uTime.value = time;
        smokeUniforms.uTime.value = time;
        snowfallUniforms.uTime.value = time;
        sparkleUniforms.uTime.value = time;
        updateCamera(seconds);
        updateFlight(deltaSeconds, time);
        updateSparkles(deltaSeconds);
        updateWindows(deltaSeconds);
        sparklePoints.geometry.attributes.position.needsUpdate = true;
        sparklePoints.geometry.attributes.aAge.needsUpdate = true;
        composer.render(deltaSeconds);
        context.drawImage(renderer.domElement, 0, 0, width, height);
        // Calm the middle so Timr's white digits read over the sky.
        context.save();
        context.translate(width / 2, height * 0.5);
        context.scale(width * 0.34, height * 0.24);
        const calm = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        calm.addColorStop(0, 'rgba(4,6,24,0.35)');
        calm.addColorStop(1, 'rgba(4,6,24,0)');
        context.fillStyle = calm;
        context.beginPath();
        context.arc(0, 0, 1, 0, Math.PI * 2);
        context.fill();
        context.restore();
    },
};
