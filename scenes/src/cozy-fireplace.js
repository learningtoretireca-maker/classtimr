// Source of scenes/cozy-fireplace.v1.js (theme key 'snowfall').
// Not shipped. Rebuild with the timr-background skill: node ~/.claude/skills/timr-background/tools/build-three.mjs <folder holding this file as scene3d.js> --timr snowfall
// then copy timr-snowfall.js to scenes/cozy-fireplace.vN.js with a NEW N (nginx caches .js files for 7 days) and update the path in index.html.
// Cozy Fireplace in real 3D (three.js). Same outside shape as Timr's SEASONAL_SCENES entries:
// window.SCENE = { resize(width, height), draw(context, width, height, seconds, deltaSeconds) }.
// A living room on Christmas Eve: a stone fireplace with logs burning, stockings on the mantel,
// a lit tree, snow past the window, a cat asleep by the hearth and a mug of cocoa steaming.
// Everything is built and painted in code; there are no image files.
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
const random = seeded(23);
const between = (low, high) => low + random() * (high - low);
const ease = amount => amount * amount * (3 - 2 * amount);

// Room layout in metres. The back wall is at z = ROOM.back; the chimney breast stands out from it.
const ROOM = { halfWidth: 4.4, back: -2.6, front: 3.5, height: 3.5 };
const BREAST = { halfWidth: 1.4, front: -2.05 };
const OPENING = { halfWidth: 0.78, bottom: 0.16, top: 1.02, back: -2.52 };
const HEARTH = { halfWidth: 1.7, front: -1.4, top: 0.16 };
const MANTEL = { halfWidth: 1.75, bottom: 1.2, top: 1.32, front: -1.84 };
const WINDOW = { centreX: 2.95, halfWidth: 0.6, bottom: 1.0, top: 2.45 };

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
    const channel = value => Math.round(Math.max(0, Math.min(255, value * shade)));
    return `rgb(${channel(tone[0])},${channel(tone[1])},${channel(tone[2])})`;
}

function speckle(context, width, height, count, colours) {
    for (let index = 0; index < count; index++) {
        context.fillStyle = colours[Math.floor(random() * colours.length)];
        context.fillRect(random() * width, random() * height, 1 + random() * 2, 1 + random() * 2);
    }
}

// Fieldstone: rows of rounded stones in mortar. The bump map uses the same layout.
function stoneTextures() {
    const tones = [[150, 136, 120], [168, 150, 128], [128, 114, 102], [158, 128, 102], [140, 128, 118], [176, 160, 140]];
    const stones = [];
    let y = 0;
    while (y < 1024) {
        const rowHeight = between(70, 120);
        let x = -between(0, 80);
        while (x < 1024) {
            const width = between(90, 210);
            stones.push({ x: x + 5, y: y + 5, width: width - 10, height: rowHeight - 10, tone: tones[Math.floor(random() * tones.length)], shade: between(0.8, 1.1), round: between(14, 30) });
            x += width;
        }
        y += rowHeight;
    }
    const roundedStone = (context, stone) => {
        context.beginPath();
        context.roundRect(stone.x, stone.y, stone.width, stone.height, stone.round);
    };
    const paint = asBump => (context, width, height) => {
        context.fillStyle = asBump ? '#101010' : '#3e332b';
        context.fillRect(0, 0, width, height);
        if (!asBump) speckle(context, width, height, 3000, ['#2c241e', '#544638']);
        stones.forEach(stone => {
            for (const shiftY of [0, -1024]) {
                const placed = { ...stone, y: stone.y + shiftY };
                if (asBump) {
                    const dome = context.createRadialGradient(placed.x + placed.width * 0.45, placed.y + placed.height * 0.4, 4, placed.x + placed.width / 2, placed.y + placed.height / 2, placed.width * 0.6);
                    dome.addColorStop(0, '#e0e0e0');
                    dome.addColorStop(1, '#707070');
                    context.fillStyle = dome;
                    roundedStone(context, placed);
                    context.fill();
                    continue;
                }
                const body = context.createLinearGradient(placed.x, placed.y, placed.x + placed.width, placed.y + placed.height);
                body.addColorStop(0, shadeOf(placed.tone, placed.shade * 1.12));
                body.addColorStop(1, shadeOf(placed.tone, placed.shade * 0.78));
                context.fillStyle = body;
                roundedStone(context, placed);
                context.fill();
                context.strokeStyle = 'rgba(255,240,220,0.18)';
                context.lineWidth = 3;
                context.beginPath();
                context.moveTo(placed.x + placed.round, placed.y + 3);
                context.lineTo(placed.x + placed.width - placed.round, placed.y + 3);
                context.stroke();
                context.strokeStyle = 'rgba(20,12,8,0.35)';
                context.beginPath();
                context.moveTo(placed.x + placed.round, placed.y + placed.height - 2);
                context.lineTo(placed.x + placed.width - placed.round, placed.y + placed.height - 2);
                context.stroke();
                for (let fleck = 0; fleck < 40; fleck++) {
                    context.fillStyle = `rgba(${random() < 0.5 ? '255,245,230' : '30,22,16'},${between(0.05, 0.18)})`;
                    context.fillRect(placed.x + random() * placed.width, placed.y + random() * placed.height, between(2, 6), between(1, 4));
                }
            }
        });
    };
    return { map: canvasTexture(1024, 1024, paint(false)), bump: canvasTexture(1024, 1024, paint(true), false) };
}

function wallpaperTexture() {
    return canvasTexture(512, 512, (context, width, height) => {
        context.fillStyle = '#213628';
        context.fillRect(0, 0, width, height);
        for (let stripe = 0; stripe < 8; stripe++) {
            if (stripe % 2) continue;
            context.fillStyle = 'rgba(14,26,18,0.55)';
            context.fillRect(stripe * 64, 0, 64, height);
        }
        for (let row = 0; row < 6; row++) {
            for (let column = 0; column < 4; column++) {
                const x = column * 128 + 96 + (row % 2) * 0;
                const y = row * 86 + 43;
                context.strokeStyle = 'rgba(214,180,100,0.16)';
                context.lineWidth = 2;
                context.beginPath();
                context.moveTo(x, y - 22);
                context.quadraticCurveTo(x + 16, y, x, y + 22);
                context.quadraticCurveTo(x - 16, y, x, y - 22);
                context.stroke();
                context.fillStyle = 'rgba(214,180,100,0.12)';
                context.beginPath();
                context.arc(x, y, 3, 0, Math.PI * 2);
                context.fill();
            }
        }
        speckle(context, width, height, 2500, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.03)']);
    });
}

function plankTexture(tone, boards) {
    return canvasTexture(512, 512, (context, width, height) => {
        const boardHeight = height / boards;
        for (let board = 0; board < boards; board++) {
            const top = board * boardHeight;
            context.fillStyle = shadeOf(tone, 0.8 + random() * 0.35);
            context.fillRect(0, top, width, boardHeight);
            for (let line = 0; line < 14; line++) {
                const y = top + random() * boardHeight;
                context.strokeStyle = `rgba(40,20,8,${between(0.08, 0.24)})`;
                context.lineWidth = between(0.6, 2.2);
                context.beginPath();
                context.moveTo(0, y);
                context.bezierCurveTo(width * 0.3, y + between(-6, 6), width * 0.65, y + between(-6, 6), width, y + between(-3, 3));
                context.stroke();
            }
            context.fillStyle = 'rgba(14,7,3,0.85)';
            context.fillRect(0, top, width, 3);
            context.fillRect(random() * width, top, 3, boardHeight);
        }
    });
}

// The mantel shelf is long and thin, so the plank texture squashed onto it made fine dark lines that
// shimmered as the camera drifted. This grain is painted for its real shape: soft, low-contrast and lengthwise.
// It has its own random numbers so the rest of the room is laid out exactly as before.
function mantelGrainTexture() {
    const grainRandom = seeded(77);
    return canvasTexture(1024, 64, (context, width, height) => {
        context.fillStyle = 'rgb(92,52,27)';
        context.fillRect(0, 0, width, height);
        for (let line = 0; line < 40; line++) {
            const y = grainRandom() * height;
            context.strokeStyle = grainRandom() < 0.5 ? `rgba(50,26,10,${0.05 + grainRandom() * 0.07})` : `rgba(140,90,52,${0.04 + grainRandom() * 0.06})`;
            context.lineWidth = 1 + grainRandom() * 2.5;
            context.beginPath();
            context.moveTo(0, y);
            context.bezierCurveTo(width * 0.33, y + (grainRandom() - 0.5) * 6, width * 0.66, y + (grainRandom() - 0.5) * 6, width, y + (grainRandom() - 0.5) * 3);
            context.stroke();
        }
        const shade = context.createLinearGradient(0, 0, 0, height);
        shade.addColorStop(0, 'rgba(255,220,180,0.06)');
        shade.addColorStop(1, 'rgba(20,10,4,0.18)');
        context.fillStyle = shade;
        context.fillRect(0, 0, width, height);
    });
}

function panelTexture() {
    return canvasTexture(512, 256, (context, width, height) => {
        context.fillStyle = '#5a3420';
        context.fillRect(0, 0, width, height);
        for (let panel = 0; panel < 2; panel++) {
            const left = panel * 256 + 22;
            context.fillStyle = '#4a2a18';
            context.fillRect(left, 30, 212, height - 60);
            context.strokeStyle = 'rgba(255,210,160,0.18)';
            context.lineWidth = 3;
            context.strokeRect(left + 2, 32, 208, height - 64);
            context.strokeStyle = 'rgba(0,0,0,0.5)';
            context.strokeRect(left - 2, 28, 216, height - 56);
        }
        for (let line = 0; line < 50; line++) {
            context.strokeStyle = `rgba(30,14,6,${between(0.05, 0.18)})`;
            context.lineWidth = between(0.5, 1.5);
            const y = random() * height;
            context.beginPath();
            context.moveTo(0, y);
            context.lineTo(width, y + between(-4, 4));
            context.stroke();
        }
    });
}

function sootBrickTexture() {
    return canvasTexture(512, 512, (context, width, height) => {
        context.fillStyle = '#140c08';
        context.fillRect(0, 0, width, height);
        const rows = 10;
        const perRow = 4;
        for (let row = 0; row < rows; row++) {
            for (let index = -1; index <= perRow; index++) {
                const brickWidth = width / perRow;
                const x = index * brickWidth + (row % 2 ? brickWidth / 2 : 0);
                const y = row * (height / rows);
                context.fillStyle = shadeOf([92, 52, 34], between(0.55, 0.95));
                context.fillRect(x + 3, y + 3, brickWidth - 6, height / rows - 6);
            }
        }
        const soot = context.createLinearGradient(0, 0, 0, height);
        soot.addColorStop(0, 'rgba(0,0,0,0.92)');
        soot.addColorStop(0.7, 'rgba(0,0,0,0.45)');
        soot.addColorStop(1, 'rgba(0,0,0,0.6)');
        context.fillStyle = soot;
        context.fillRect(0, 0, width, height);
    });
}

// Burning log bark: dark furrowed bark, mostly charred, and a matching map of glowing fissures.
// On a cylinder the texture's x runs around the log and y along it.
function logTextures() {
    const fissures = [];
    for (let index = 0; index < 130; index++) {
        let x = random();
        let y = random();
        const points = [[x, y]];
        const along = random() < 0.6;
        for (let step = 0; step < 3 + Math.floor(random() * 4); step++) {
            if (along) {
                x += (random() - 0.5) * 0.03;
                y += between(0.02, 0.06);
            } else {
                x += between(0.02, 0.05);
                y += (random() - 0.5) * 0.03;
            }
            points.push([x, y]);
        }
        fissures.push(points);
    }
    const map = canvasTexture(512, 512, (context, width, height) => {
        context.fillStyle = '#2a1d14';
        context.fillRect(0, 0, width, height);
        for (let furrow = 0; furrow < 140; furrow++) {
            const x = random() * width;
            context.strokeStyle = random() < 0.6 ? 'rgba(10,6,4,0.7)' : 'rgba(90,64,44,0.5)';
            context.lineWidth = between(2, 7);
            context.beginPath();
            context.moveTo(x, 0);
            for (let y = 0; y <= height; y += 32) context.lineTo(x + between(-5, 5), y);
            context.stroke();
        }
        context.fillStyle = 'rgba(8,5,3,0.55)';
        context.fillRect(0, 0, width, height);
        speckle(context, width, height, 2000, ['rgba(60,60,60,0.35)', 'rgba(0,0,0,0.4)']);
    });
    const glow = canvasTexture(512, 512, (context, width, height) => {
        context.fillStyle = '#000';
        context.fillRect(0, 0, width, height);
        context.lineCap = 'round';
        fissures.forEach(points => {
            [[9, 0.16], [3.5, 0.5], [1.4, 1]].forEach(([lineWidth, alpha]) => {
                context.strokeStyle = `rgba(255,${110 + Math.round(random() * 70)},30,${alpha})`;
                context.lineWidth = lineWidth;
                context.beginPath();
                points.forEach(([x, y], index) => (index ? context.lineTo(x * width, y * height) : context.moveTo(x * width, y * height)));
                context.stroke();
            });
        });
    });
    const ends = canvasTexture(256, 256, (context, width) => {
        const centre = width / 2;
        const wood = context.createRadialGradient(centre, centre, 0, centre, centre, centre);
        wood.addColorStop(0, '#9a7048');
        wood.addColorStop(0.75, '#5a3a22');
        wood.addColorStop(0.88, '#1a0e08');
        wood.addColorStop(1, '#0a0604');
        context.fillStyle = wood;
        context.fillRect(0, 0, width, width);
        for (let ring = 1; ring < 11; ring++) {
            context.strokeStyle = `rgba(40,22,10,${between(0.2, 0.45)})`;
            context.lineWidth = between(1, 2.5);
            context.beginPath();
            context.arc(centre + between(-2, 2), centre + between(-2, 2), ring * 10, 0, Math.PI * 2);
            context.stroke();
        }
    });
    const endGlow = canvasTexture(256, 256, (context, width) => {
        const centre = width / 2;
        const rim = context.createRadialGradient(centre, centre, centre * 0.7, centre, centre, centre);
        rim.addColorStop(0, 'rgba(0,0,0,1)');
        rim.addColorStop(0.75, 'rgba(255,120,30,0.7)');
        rim.addColorStop(1, 'rgba(255,90,20,0.2)');
        context.fillStyle = rim;
        context.fillRect(0, 0, width, width);
    });
    return { map, glow, ends, endGlow };
}

function knitTexture(base, accent, motif) {
    return canvasTexture(256, 256, (context, width, height) => {
        context.fillStyle = base;
        context.fillRect(0, 0, width, height);
        if (motif === 'stripes') {
            context.fillStyle = accent;
            for (let row = 0; row < 8; row += 2) context.fillRect(0, row * 32, width, 32);
        } else if (motif === 'flakes') {
            context.strokeStyle = accent;
            context.lineWidth = 3;
            for (let index = 0; index < 6; index++) {
                const x = (index % 3) * 85 + 42 + (Math.floor(index / 3) % 2) * 20;
                const y = Math.floor(index / 3) * 128 + 64;
                for (let arm = 0; arm < 3; arm++) {
                    const angle = (arm / 3) * Math.PI;
                    context.beginPath();
                    context.moveTo(x - Math.cos(angle) * 20, y - Math.sin(angle) * 20);
                    context.lineTo(x + Math.cos(angle) * 20, y + Math.sin(angle) * 20);
                    context.stroke();
                }
            }
        } else if (motif === 'zigzag') {
            context.strokeStyle = accent;
            context.lineWidth = 10;
            for (let row = 0; row < 3; row++) {
                context.beginPath();
                for (let x = 0; x <= width; x += 32) context.lineTo(x, row * 85 + 42 + ((x / 32) % 2 ? 14 : -14));
                context.stroke();
            }
        }
        for (let row = 0; row < 32; row++) {
            for (let column = 0; column < 32; column++) {
                context.strokeStyle = 'rgba(0,0,0,0.16)';
                context.lineWidth = 1;
                context.beginPath();
                context.moveTo(column * 8, row * 8);
                context.lineTo(column * 8 + 4, row * 8 + 7);
                context.lineTo(column * 8 + 8, row * 8);
                context.stroke();
            }
        }
    });
}

function plaidTexture() {
    return canvasTexture(256, 256, (context, width, height) => {
        context.fillStyle = '#7a1a1e';
        context.fillRect(0, 0, width, height);
        const band = (position, size, colour, vertical) => {
            context.fillStyle = colour;
            if (vertical) context.fillRect(position, 0, size, height);
            else context.fillRect(0, position, width, size);
        };
        [true, false].forEach(vertical => {
            band(30, 50, 'rgba(20,60,36,0.6)', vertical);
            band(150, 50, 'rgba(20,60,36,0.6)', vertical);
            band(110, 6, 'rgba(230,190,90,0.55)', vertical);
            band(230, 6, 'rgba(10,10,10,0.5)', vertical);
        });
        speckle(context, width, height, 1500, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.05)']);
    });
}

function cableKnitTexture() {
    return canvasTexture(256, 256, (context, width, height) => {
        context.fillStyle = '#e6dcc6';
        context.fillRect(0, 0, width, height);
        for (let column = 0; column < 4; column++) {
            const x = column * 64 + 32;
            context.strokeStyle = 'rgba(120,100,70,0.45)';
            context.lineWidth = 5;
            for (let y = 0; y < height; y += 32) {
                context.beginPath();
                context.moveTo(x - 12, y);
                context.bezierCurveTo(x - 12, y + 16, x + 12, y + 16, x + 12, y + 32);
                context.stroke();
                context.beginPath();
                context.moveTo(x + 12, y);
                context.bezierCurveTo(x + 12, y + 16, x - 12, y + 16, x - 12, y + 32);
                context.stroke();
            }
            context.strokeStyle = 'rgba(120,100,70,0.3)';
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(x + 28, 0);
            context.lineTo(x + 28, height);
            context.stroke();
        }
    });
}

function catTexture() {
    return canvasTexture(256, 128, (context, width, height) => {
        context.fillStyle = '#8e8a88';
        context.fillRect(0, 0, width, height);
        for (let stripe = 0; stripe < 9; stripe++) {
            const x = stripe * 29 + between(-4, 4);
            context.strokeStyle = 'rgba(50,46,46,0.45)';
            context.lineWidth = between(5, 9);
            context.beginPath();
            context.moveTo(x, 0);
            context.bezierCurveTo(x + 6, height * 0.3, x - 6, height * 0.6, x + 2, height * 0.85);
            context.stroke();
        }
        const belly = context.createLinearGradient(0, height * 0.7, 0, height);
        belly.addColorStop(0, 'rgba(250,230,200,0)');
        belly.addColorStop(1, 'rgba(240,236,230,0.95)');
        context.fillStyle = belly;
        context.fillRect(0, 0, width, height);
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
        for (let crystal = 0; crystal < 120; crystal++) {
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
                y = height * between(0.2, 1);
                angle = (side === 1 ? 0 : Math.PI) + between(-0.8, 0.8);
            }
            branch(x, y, angle, between(20, 70), 2);
        }
    });
}

function outsideTexture() {
    return canvasTexture(768, 1024, (context, width, height) => {
        const sky = context.createLinearGradient(0, 0, 0, height * 0.65);
        sky.addColorStop(0, '#070c26');
        sky.addColorStop(1, '#22336a');
        context.fillStyle = sky;
        context.fillRect(0, 0, width, height);
        for (let star = 0; star < 120; star++) {
            context.fillStyle = `rgba(230,235,255,${between(0.25, 0.8)})`;
            const size = random() < 0.08 ? 2.2 : 1.2;
            context.fillRect(random() * width, random() * height * 0.55, size, size);
        }
        const moon = context.createRadialGradient(width * 0.7, height * 0.2, 0, width * 0.7, height * 0.2, 90);
        moon.addColorStop(0, 'rgba(250,248,235,1)');
        moon.addColorStop(0.35, 'rgba(240,240,230,0.95)');
        moon.addColorStop(0.42, 'rgba(180,200,255,0.25)');
        moon.addColorStop(1, 'rgba(120,150,255,0)');
        context.fillStyle = moon;
        context.fillRect(0, 0, width, height);
        const hill = (base, amplitude, colour) => {
            context.fillStyle = colour;
            context.beginPath();
            context.moveTo(0, height);
            for (let x = 0; x <= width; x += 16) {
                context.lineTo(x, base + Math.sin(x * 0.008 + amplitude) * amplitude * 9 + Math.sin(x * 0.02) * 6);
            }
            context.lineTo(width, height);
            context.fill();
        };
        hill(height * 0.6, 3, '#56679e');
        for (let index = 0; index < 34; index++) {
            const x = random() * width;
            const tall = between(40, 110);
            const y = height * 0.62 + between(-8, 8);
            context.fillStyle = '#121a40';
            context.beginPath();
            context.moveTo(x, y - tall);
            context.lineTo(x - tall * 0.28, y);
            context.lineTo(x + tall * 0.28, y);
            context.fill();
        }
        hill(height * 0.7, 4, '#8a9acb');
    });
}

function softDotTexture() {
    return canvasTexture(64, 64, (context, width) => {
        const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
        glow.addColorStop(0, 'rgba(255,255,255,1)');
        glow.addColorStop(0.45, 'rgba(255,255,255,0.45)');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        context.fillStyle = glow;
        context.fillRect(0, 0, width, width);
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

// ShapeGeometry and ExtrudeGeometry use shape coordinates as UVs; this maps them onto 0..1.
function remapUv(geometry) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const positions = geometry.attributes.position;
    const uvs = new Float32Array(positions.count * 2);
    for (let index = 0; index < positions.count; index++) {
        uvs[index * 2] = (positions.getX(index) - box.min.x) / (box.max.x - box.min.x);
        uvs[index * 2 + 1] = (positions.getY(index) - box.min.y) / (box.max.y - box.min.y);
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geometry;
}

// A box whose texture is measured in metres, so stone and plaster keep one size whatever the box.
// originX/originY line the front faces up with their neighbours.
function worldBox(width, height, depth, metres, originX = 0, originY = 0) {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const uv = geometry.attributes.uv;
    const sizes = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]];
    for (let face = 0; face < 6; face++) {
        for (let corner = 0; corner < 4; corner++) {
            const index = face * 4 + corner;
            const offsetU = face >= 4 ? originX : 0;
            const offsetV = face >= 4 ? originY : 0;
            uv.setXY(index, (offsetU + uv.getX(index) * sizes[face][0]) / metres, (offsetV + uv.getY(index) * sizes[face][1]) / metres);
        }
    }
    return geometry;
}

// ---------- renderer ----------

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0c0705');
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 40);
const lookTarget = new THREE.Vector3(0, 1.91, -2.0);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function mesh(geometry, material, x = 0, y = 0, z = 0) {
    const made = new THREE.Mesh(geometry, material);
    made.position.set(x, y, z);
    return made;
}
const standard = (colour, roughness = 0.75, extra = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness: 0, ...extra });
const goldMaterial = standard('#e0b850', 0.35, { metalness: 0.55 });
const dummy = new THREE.Object3D();
const softDot = softDotTexture();

// ---------- room ----------

const wallpaper = wallpaperTexture();
const wallMaterial = standard('#ffffff', 0.9, { map: wallpaper });
const panelMaterial = standard('#ffffff', 0.7, { map: panelTexture() });
const trimMaterial = standard('#3a2214', 0.6);
const WAINSCOT_TOP = 0.95;

function addWallPiece(left, right, bottom, top, z) {
    const width = right - left;
    const height = top - bottom;
    if (width <= 0 || height <= 0) return;
    const geometry = new THREE.PlaneGeometry(width, height);
    const uv = geometry.attributes.uv;
    for (let index = 0; index < uv.count; index++) {
        uv.setXY(index, (left + uv.getX(index) * width) / 0.8, (bottom + uv.getY(index) * height) / 0.8);
    }
    scene.add(mesh(geometry, wallMaterial, (left + right) / 2, (bottom + top) / 2, z));
}
{
    const z = ROOM.back;
    addWallPiece(-ROOM.halfWidth, -BREAST.halfWidth, WAINSCOT_TOP, ROOM.height, z);
    addWallPiece(BREAST.halfWidth, WINDOW.centreX - WINDOW.halfWidth - 0.1, WAINSCOT_TOP, ROOM.height, z);
    addWallPiece(WINDOW.centreX + WINDOW.halfWidth + 0.1, ROOM.halfWidth, WAINSCOT_TOP, ROOM.height, z);
    addWallPiece(WINDOW.centreX - WINDOW.halfWidth - 0.1, WINDOW.centreX + WINDOW.halfWidth + 0.1, WINDOW.top + 0.1, ROOM.height, z);
    addWallPiece(WINDOW.centreX - WINDOW.halfWidth - 0.1, WINDOW.centreX + WINDOW.halfWidth + 0.1, WAINSCOT_TOP, WINDOW.bottom - 0.1, z);
    [-1, 1].forEach(side => {
        const wall = mesh(new THREE.PlaneGeometry(ROOM.front - ROOM.back, ROOM.height - WAINSCOT_TOP), wallMaterial, side * ROOM.halfWidth, (ROOM.height + WAINSCOT_TOP) / 2, (ROOM.front + ROOM.back) / 2);
        wall.rotation.y = -side * Math.PI / 2;
        scene.add(wall);
        const wainscot = mesh(new THREE.PlaneGeometry(ROOM.front - ROOM.back, WAINSCOT_TOP), panelMaterial, side * ROOM.halfWidth, WAINSCOT_TOP / 2, (ROOM.front + ROOM.back) / 2);
        wainscot.rotation.y = -side * Math.PI / 2;
        scene.add(wainscot);
    });
    panelMaterial.map.repeat.set(4, 1);
    [[-ROOM.halfWidth, -BREAST.halfWidth], [BREAST.halfWidth, ROOM.halfWidth]].forEach(([left, right]) => {
        const width = right - left;
        const wainscot = mesh(new THREE.PlaneGeometry(width, WAINSCOT_TOP), panelMaterial, (left + right) / 2, WAINSCOT_TOP / 2, z + 0.01);
        scene.add(wainscot);
        scene.add(mesh(new THREE.BoxGeometry(width, 0.05, 0.05), trimMaterial, (left + right) / 2, WAINSCOT_TOP, z + 0.03));
        scene.add(mesh(new THREE.BoxGeometry(width, 0.1, 0.03), trimMaterial, (left + right) / 2, 0.05, z + 0.02));
    });

    const floorMap = plankTexture([112, 66, 36], 8);
    floorMap.repeat.set(5, 3.5);
    const floor = mesh(new THREE.PlaneGeometry(ROOM.halfWidth * 2, ROOM.front - ROOM.back), standard('#ffffff', 0.6, { map: floorMap }), 0, 0, (ROOM.front + ROOM.back) / 2);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const ceilingMap = plankTexture([120, 84, 56], 6);
    ceilingMap.repeat.set(4, 3);
    const ceiling = mesh(new THREE.PlaneGeometry(ROOM.halfWidth * 2, ROOM.front - ROOM.back), standard('#ffffff', 0.9, { map: ceilingMap }), 0, ROOM.height, (ROOM.front + ROOM.back) / 2);
    ceiling.rotation.x = Math.PI / 2;
    scene.add(ceiling);
    for (let beam = -1; beam <= 2; beam++) {
        scene.add(mesh(new THREE.BoxGeometry(ROOM.halfWidth * 2, 0.2, 0.22), standard('#4a2e1a', 0.8), 0, ROOM.height - 0.1, ROOM.back + 0.6 + beam * 1.5));
    }
}

// ---------- fireplace ----------

const stone = stoneTextures();
const stoneMaterial = standard('#d8ccbe', 0.92, { map: stone.map, bumpMap: stone.bump, bumpScale: 2.2 });
{
    const depth = BREAST.front - ROOM.back;
    const centreZ = (BREAST.front + ROOM.back) / 2;
    const pillarWidth = BREAST.halfWidth - OPENING.halfWidth;
    [-1, 1].forEach(side => {
        const left = side < 0 ? -BREAST.halfWidth : OPENING.halfWidth;
        scene.add(mesh(worldBox(pillarWidth, ROOM.height, depth, 1.3, left + 5, 0), stoneMaterial, left + pillarWidth / 2, ROOM.height / 2, centreZ));
    });
    const lintelHeight = ROOM.height - OPENING.top;
    const upperStone = standard('#b0a090', 0.92, { map: stone.map, bumpMap: stone.bump, bumpScale: 2.2 });
    scene.add(mesh(worldBox(OPENING.halfWidth * 2, lintelHeight, depth, 1.3, -OPENING.halfWidth + 5, OPENING.top), upperStone, 0, OPENING.top + lintelHeight / 2, centreZ));
    const archStone = mesh(worldBox(OPENING.halfWidth * 2 + 0.24, 0.16, 0.08, 0.6), standard('#8a7a68', 0.85, { map: stone.map }), 0, OPENING.top + 0.06, BREAST.front + 0.03);
    scene.add(archStone);

    const sootMap = sootBrickTexture();
    const sootMaterial = standard('#ffffff', 0.95, { map: sootMap });
    const innerHeight = OPENING.top - OPENING.bottom;
    const backWidth = OPENING.halfWidth * 2 - 0.3;
    scene.add(mesh(new THREE.PlaneGeometry(backWidth, innerHeight), sootMaterial, 0, OPENING.bottom + innerHeight / 2, OPENING.back));
    [-1, 1].forEach(side => {
        const frontX = side * OPENING.halfWidth;
        const backX = side * backWidth / 2;
        const length = Math.hypot(frontX - backX, BREAST.front - OPENING.back);
        const panel = mesh(new THREE.PlaneGeometry(length, innerHeight), sootMaterial, (frontX + backX) / 2, OPENING.bottom + innerHeight / 2, (BREAST.front + OPENING.back) / 2);
        panel.rotation.y = -side * (Math.PI / 2 - Math.atan2(BREAST.front - OPENING.back, Math.abs(frontX - backX)));
        scene.add(panel);
    });
    const roof = mesh(new THREE.PlaneGeometry(OPENING.halfWidth * 2, BREAST.front - OPENING.back), standard('#050302', 1), 0, OPENING.top - 0.001, (BREAST.front + OPENING.back) / 2);
    roof.rotation.x = Math.PI / 2;
    scene.add(roof);
    const firebed = mesh(new THREE.PlaneGeometry(OPENING.halfWidth * 2, BREAST.front - OPENING.back), standard('#1a110c', 1), 0, OPENING.bottom + 0.002, (BREAST.front + OPENING.back) / 2);
    firebed.rotation.x = -Math.PI / 2;
    scene.add(firebed);

    const hearthDepth = HEARTH.front - BREAST.front;
    scene.add(mesh(worldBox(HEARTH.halfWidth * 2, HEARTH.top, hearthDepth + 0.02, 0.9), standard('#b8a896', 0.8, { map: stone.map, bumpMap: stone.bump, bumpScale: 1.2 }), 0, HEARTH.top / 2, (HEARTH.front + BREAST.front) / 2 - 0.01));

    const mantelMaterial = standard('#ffffff', 0.55, { map: plankTexture([96, 54, 28], 3) });
    const shelfMaterial = standard('#ffffff', 0.55, { map: mantelGrainTexture() });
    scene.add(mesh(new THREE.BoxGeometry(MANTEL.halfWidth * 2, MANTEL.top - MANTEL.bottom, MANTEL.front - BREAST.front + 0.1), shelfMaterial, 0, (MANTEL.top + MANTEL.bottom) / 2, (MANTEL.front + BREAST.front) / 2 - 0.05));
    [-1, 1].forEach(side => {
        const corbel = mesh(new THREE.BoxGeometry(0.12, 0.22, 0.16), mantelMaterial, side * (MANTEL.halfWidth - 0.3), MANTEL.bottom - 0.11, BREAST.front + 0.08);
        scene.add(corbel);
    });

    const metal = standard('#141210', 0.5, { metalness: 0.6 });
    [-0.42, 0.42].forEach(x => {
        scene.add(mesh(new THREE.BoxGeometry(0.05, 0.08, 0.42), metal, x, OPENING.bottom + 0.05, -2.28));
        scene.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 10), metal, x, OPENING.bottom + 0.11, -2.07));
        scene.add(mesh(new THREE.SphereGeometry(0.04, 12, 10), goldMaterial, x, OPENING.bottom + 0.24, -2.07));
    });
    for (let bar = 0; bar < 5; bar++) {
        const grateBar = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.95, 6), metal, 0, OPENING.bottom + 0.09, -2.14 - bar * 0.07);
        grateBar.rotation.z = Math.PI / 2;
        scene.add(grateBar);
    }
}

// ---------- logs, embers, flames, sparks ----------

const logMaps = logTextures();
const burningLogs = [];
function addLog(radius, length, position, turnY, tilt, phase) {
    const bark = standard('#ffffff', 0.95, { map: logMaps.map, emissive: '#ff6a20', emissiveMap: logMaps.glow, emissiveIntensity: 1 });
    const end = standard('#ffffff', 0.9, { map: logMaps.ends, emissive: '#ff7a28', emissiveMap: logMaps.endGlow, emissiveIntensity: 0.6 });
    const geometry = new THREE.CylinderGeometry(radius, radius * 1.04, length, 18, 1);
    const pivot = new THREE.Group();
    pivot.position.copy(position);
    pivot.rotation.set(0, turnY, tilt);
    const log = mesh(geometry, [bark, end, end]);
    log.rotation.z = Math.PI / 2;
    pivot.add(log);
    scene.add(pivot);
    const record = { pivot, bark, end, phase, rest: { y: position.y, tilt } };
    burningLogs.push(record);
    return record;
}
addLog(0.1, 1.0, new THREE.Vector3(-0.04, OPENING.bottom + 0.2, -2.17), 0.07, 0, 0);
addLog(0.105, 0.96, new THREE.Vector3(0.05, OPENING.bottom + 0.2, -2.38), -0.05, 0.02, 1.7);
const shiftingLog = addLog(0.085, 0.92, new THREE.Vector3(0.02, OPENING.bottom + 0.37, -2.28), 0.24, 0.05, 3.1);

const EMBER_COUNT = 90;
const embers = { mesh: null, phases: [], rates: [], base: [] };
{
    embers.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.026, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), EMBER_COUNT);
    const colour = new THREE.Color();
    for (let index = 0; index < EMBER_COUNT; index++) {
        dummy.position.set(between(-0.6, 0.6), OPENING.bottom + 0.02 + random() * 0.03, between(-2.48, -2.06));
        dummy.rotation.set(random() * 6, random() * 6, random() * 6);
        dummy.scale.set(between(0.6, 1.6), between(0.4, 0.9), between(0.6, 1.5));
        dummy.updateMatrix();
        embers.mesh.setMatrixAt(index, dummy.matrix);
        embers.phases.push(random() * 10);
        embers.rates.push(between(0.4, 1.4));
        embers.base.push(colour.setHSL(between(0.03, 0.07), 1, 0.5).clone());
        embers.mesh.setColorAt(index, embers.base[index]);
    }
    scene.add(embers.mesh);
}

const flameVertex = `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const flameFragment = `
    uniform float uTime;
    uniform float uFlicker;
    uniform float uSeed;
    uniform float uStrength;
    varying vec2 vUv;
    float hash(vec2 point) { return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 point) {
        vec2 cell = floor(point);
        vec2 local = fract(point);
        vec2 blend = local * local * (3.0 - 2.0 * local);
        return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), blend.x),
                   mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), blend.x), blend.y);
    }
    float fbm(vec2 point) {
        float total = 0.0;
        float weight = 0.5;
        for (int octave = 0; octave < 5; octave++) {
            total += weight * noise(point);
            point = point * 2.03 + vec2(1.7, 9.2);
            weight *= 0.5;
        }
        return total;
    }
    float tongue(float x, float centre, float width, float height) {
        float distance = (x - centre) / width;
        return height * exp(-distance * distance);
    }
    void main() {
        vec2 point = vUv;
        float time = uTime + uSeed * 17.0;
        float profile = 0.0;
        profile = max(profile, tongue(point.x, 0.2, 0.08, 0.5 + 0.1 * sin(time * 1.7)));
        profile = max(profile, tongue(point.x, 0.35, 0.1, 0.8 + 0.1 * sin(time * 1.3 + 1.0)));
        profile = max(profile, tongue(point.x, 0.5, 0.1, 0.95 + 0.07 * sin(time * 2.1 + 2.0)));
        profile = max(profile, tongue(point.x, 0.65, 0.1, 0.82 + 0.1 * sin(time * 1.5 + 3.0)));
        profile = max(profile, tongue(point.x, 0.8, 0.08, 0.55 + 0.1 * sin(time * 1.9 + 4.0)));
        vec2 flow = vec2(point.x * 3.6 + uSeed * 5.0, point.y * 2.4 - time * 1.8);
        float swirl = fbm(flow + fbm(flow * 1.4 + vec2(0.0, -time * 1.1)));
        float body = profile * (0.78 + 0.22 * uFlicker) - point.y + (swirl - 0.5) * 0.7 * (0.2 + point.y);
        float heat = clamp(body * 1.9, 0.0, 1.0);
        heat *= smoothstep(0.0, 0.1, point.y);
        heat *= 1.0 - smoothstep(0.72, 0.98, point.y);
        heat *= smoothstep(0.0, 0.08, profile - point.y * 0.55);
        heat *= smoothstep(0.0, 0.1, point.x) * (1.0 - smoothstep(0.9, 1.0, point.x));
        vec3 colour = vec3(1.4 * heat, 0.8 * pow(heat, 2.1), 0.32 * pow(heat, 5.0)) * uStrength;
        gl_FragColor = vec4(colour, 1.0);
    }`;
const flameSheets = [];
[[0.0, -2.2, 1.2, 0.78, 0.0, 1.0], [0.06, -2.3, 1.15, 0.85, 0.37, 0.75], [-0.04, -2.4, 1.1, 0.8, 0.71, 0.6]].forEach(([x, z, width, height, seed, strength]) => {
    const material = new THREE.ShaderMaterial({
        vertexShader: flameVertex,
        fragmentShader: flameFragment,
        uniforms: { uTime: { value: 0 }, uFlicker: { value: 1 }, uSeed: { value: seed }, uStrength: { value: strength } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
    });
    const sheet = mesh(new THREE.PlaneGeometry(width, height), material, x, OPENING.bottom + 0.16 + height / 2, z);
    sheet.renderOrder = 3;
    scene.add(sheet);
    flameSheets.push(material);
});

const SPARK_COUNT = 90;
const sparkPositions = new Float32Array(SPARK_COUNT * 3).fill(-20);
const sparks = Array.from({ length: SPARK_COUNT }, () => ({ age: 99, life: 1, velocity: new THREE.Vector3(), popper: false }));
const sparkGeometry = new THREE.BufferGeometry();
sparkGeometry.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
const sparkPoints = new THREE.Points(sparkGeometry, new THREE.PointsMaterial({
    color: '#ffb060', size: 0.03, map: softDot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
}));
sparkPoints.frustumCulled = false;
scene.add(sparkPoints);

function launchSpark(index, popper) {
    const spark = sparks[index];
    spark.age = 0;
    spark.popper = popper;
    sparkPositions[index * 3] = between(-0.45, 0.45);
    sparkPositions[index * 3 + 1] = OPENING.bottom + between(0.25, 0.45);
    sparkPositions[index * 3 + 2] = between(-2.38, -2.12);
    if (popper) {
        spark.life = between(0.7, 1.2);
        spark.velocity.set(between(-0.5, 0.5), between(0.7, 1.2), between(0.6, 1.1));
    } else {
        spark.life = between(0.8, 1.6);
        spark.velocity.set(between(-0.1, 0.1), between(0.5, 0.9), between(-0.05, 0.05));
    }
}

const fireLight = new THREE.PointLight('#ff8a3a', 7.0, 12, 1.3);
fireLight.position.set(0, 0.62, -1.75);
scene.add(fireLight);
// The room light from the fire stays steady (a flickering light under the mantel made its edge flash).
// Only this short-range glow flickers, and its reach stops short of the mantel.
const glowOnHearth = new THREE.PointLight('#ff7a2a', 3.2, 0.85, 1.6);
glowOnHearth.position.set(0, 0.3, -1.45);
scene.add(glowOnHearth);

// ---------- mantel: garland, lights, candles, nutcrackers, stockings ----------

const garlandBulbs = { mesh: null, colours: [], phases: [], rates: [] };
{
    const points = [];
    const hooks = [-MANTEL.halfWidth, -0.6, 0.6, MANTEL.halfWidth];
    for (let index = 0; index < hooks.length - 1; index++) {
        for (let step = 0; step < 10; step++) {
            const fraction = step / 10;
            const x = hooks[index] + (hooks[index + 1] - hooks[index]) * fraction;
            points.push(new THREE.Vector3(x, MANTEL.top - 0.02 - Math.sin(fraction * Math.PI) * 0.16, MANTEL.front + 0.02));
        }
    }
    points.push(new THREE.Vector3(MANTEL.halfWidth, MANTEL.top - 0.02, MANTEL.front + 0.02));
    const curve = new THREE.CatmullRomCurve3(points);
    const tuftCount = 520;
    const tufts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.05, 0), standard('#ffffff', 0.9, { flatShading: true }), tuftCount);
    const green = new THREE.Color();
    for (let index = 0; index < tuftCount; index++) {
        const point = curve.getPointAt(index / tuftCount);
        dummy.position.set(point.x + between(-0.04, 0.04), point.y + between(-0.05, 0.05), point.z + between(-0.03, 0.05));
        dummy.rotation.set(random() * 6, random() * 6, random() * 6);
        dummy.scale.setScalar(between(0.7, 1.3));
        dummy.updateMatrix();
        tufts.setMatrixAt(index, dummy.matrix);
        tufts.setColorAt(index, green.setHSL(between(0.32, 0.4), 0.55, between(0.1, 0.2)));
    }
    scene.add(tufts);
    const berries = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 8, 6), standard('#c01a1e', 0.35), 60);
    for (let index = 0; index < 60; index++) {
        const point = curve.getPointAt(random());
        dummy.position.set(point.x + between(-0.03, 0.03), point.y + between(-0.03, 0.04), point.z + 0.05);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        berries.setMatrixAt(index, dummy.matrix);
    }
    scene.add(berries);
    const warm = ['#ffd08a', '#ffb870', '#ffe2b0'].map(colour => new THREE.Color(colour));
    const bulbCount = 34;
    garlandBulbs.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.016, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), bulbCount);
    for (let index = 0; index < bulbCount; index++) {
        const point = curve.getPointAt((index + 0.5) / bulbCount);
        dummy.position.set(point.x, point.y - 0.03, point.z + 0.06);
        dummy.updateMatrix();
        garlandBulbs.mesh.setMatrixAt(index, dummy.matrix);
        garlandBulbs.colours.push(warm[index % warm.length]);
        garlandBulbs.phases.push(random() * 10);
        garlandBulbs.rates.push(between(0.5, 1.4));
        garlandBulbs.mesh.setColorAt(index, warm[index % warm.length]);
    }
    scene.add(garlandBulbs.mesh);
}

const swagBulbs = { mesh: null, colours: [], phases: [], rates: [] };
{
    const hooks = [-ROOM.halfWidth, -2.6, -0.9, 0.9, 2.6, ROOM.halfWidth];
    const points = [];
    for (let index = 0; index < hooks.length - 1; index++) {
        for (let step = 0; step < 10; step++) {
            const fraction = step / 10;
            points.push(new THREE.Vector3(hooks[index] + (hooks[index + 1] - hooks[index]) * fraction, ROOM.height - 0.25 - Math.sin(fraction * Math.PI) * 0.22, ROOM.back + 0.08));
        }
    }
    points.push(new THREE.Vector3(ROOM.halfWidth, ROOM.height - 0.25, ROOM.back + 0.08));
    const curve = new THREE.CatmullRomCurve3(points);
    const tuftCount = 700;
    const tufts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.05, 0), standard('#ffffff', 0.9, { flatShading: true }), tuftCount);
    const green = new THREE.Color();
    for (let index = 0; index < tuftCount; index++) {
        const point = curve.getPointAt(index / tuftCount);
        dummy.position.set(point.x + between(-0.04, 0.04), point.y + between(-0.05, 0.05), point.z + between(-0.02, 0.05));
        dummy.rotation.set(random() * 6, random() * 6, random() * 6);
        dummy.scale.setScalar(between(0.7, 1.3));
        dummy.updateMatrix();
        tufts.setMatrixAt(index, dummy.matrix);
        tufts.setColorAt(index, green.setHSL(between(0.32, 0.4), 0.5, between(0.09, 0.17)));
    }
    scene.add(tufts);
    const palette = ['#ff3a30', '#ffc030', '#40a0ff', '#40ff70', '#ff9040'].map(colour => new THREE.Color(colour));
    const bulbCount = 44;
    swagBulbs.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), bulbCount);
    for (let index = 0; index < bulbCount; index++) {
        const point = curve.getPointAt((index + 0.5) / bulbCount);
        dummy.position.set(point.x, point.y - 0.05, point.z + 0.05);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1.4, 1);
        dummy.updateMatrix();
        swagBulbs.mesh.setMatrixAt(index, dummy.matrix);
        swagBulbs.colours.push(palette[index % palette.length]);
        swagBulbs.phases.push(random() * 10);
        swagBulbs.rates.push(between(0.5, 1.3));
        swagBulbs.mesh.setColorAt(index, palette[index % palette.length]);
    }
    scene.add(swagBulbs.mesh);
}

const candles = [];
function addCandle(x, z, height, radius) {
    const wax = standard('#f2e6cc', 0.6, { emissive: '#ffb060', emissiveIntensity: 0.06 });
    scene.add(mesh(new THREE.CylinderGeometry(radius, radius, height, 16), wax, x, MANTEL.top + height / 2, z));
    scene.add(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.02, 4), standard('#141010', 0.8), x, MANTEL.top + height + 0.01, z));
    const flame = mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd27a' }), x, MANTEL.top + height + 0.03, z);
    flame.scale.set(1, 2.3, 1);
    scene.add(flame);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: '#ff9a40', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 }));
    halo.scale.set(0.12, 0.14, 1);
    halo.position.set(x, MANTEL.top + height + 0.03, z);
    scene.add(halo);
    candles.push({ flame, halo, phase: random() * 10 });
}
addCandle(-1.2, -1.98, 0.2, 0.032);
addCandle(-1.08, -2.0, 0.28, 0.036);
addCandle(-0.97, -1.96, 0.14, 0.03);
addCandle(1.0, -1.98, 0.16, 0.03);
addCandle(1.12, -2.0, 0.24, 0.035);
const candleLight = new THREE.PointLight('#ffb060', 1.2, 1.6, 1.6);
candleLight.position.set(0, MANTEL.top + 0.35, -1.85);
scene.add(candleLight);

function makeNutcracker() {
    const figure = new THREE.Group();
    const red = standard('#b01c22', 0.5);
    const white = standard('#efe6d4', 0.7);
    const black = standard('#141414', 0.45);
    const skin = standard('#e8c4a0', 0.6);
    figure.add(mesh(new THREE.BoxGeometry(0.11, 0.025, 0.08), black, 0, 0.0125, 0));
    [-1, 1].forEach(side => figure.add(mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.1, 10), white, side * 0.022, 0.075, 0)));
    figure.add(mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.1, 14), red, 0, 0.17, 0));
    figure.add(mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.012, 14), goldMaterial, 0, 0.13, 0));
    [-1, 1].forEach(side => figure.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8), red, side * 0.05, 0.17, 0)));
    figure.add(mesh(new THREE.SphereGeometry(0.034, 14, 12), skin, 0, 0.25, 0));
    const beard = mesh(new THREE.ConeGeometry(0.03, 0.06, 12), white, 0, 0.225, 0.018);
    beard.rotation.x = Math.PI;
    figure.add(beard);
    figure.add(mesh(new THREE.SphereGeometry(0.006, 6, 6), black, -0.012, 0.258, 0.03));
    figure.add(mesh(new THREE.SphereGeometry(0.006, 6, 6), black, 0.012, 0.258, 0.03));
    figure.add(mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.09, 14), black, 0, 0.32, 0));
    figure.add(mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.012, 14), goldMaterial, 0, 0.285, 0));
    figure.add(mesh(new THREE.SphereGeometry(0.014, 8, 6), white, 0, 0.375, 0));
    figure.scale.setScalar(1.35);
    return figure;
}
[-1, 1].forEach(side => {
    const figure = makeNutcracker();
    figure.position.set(side * 1.5, MANTEL.top, -1.98);
    figure.rotation.y = -side * 0.25;
    scene.add(figure);
});

const stockings = [];
function stockingShape() {
    const shape = new THREE.Shape();
    shape.moveTo(-0.09, 0);
    shape.lineTo(0.09, 0);
    shape.lineTo(0.09, -0.3);
    shape.quadraticCurveTo(0.1, -0.4, 0.2, -0.42);
    shape.quadraticCurveTo(0.27, -0.46, 0.22, -0.52);
    shape.quadraticCurveTo(0.12, -0.56, 0.0, -0.52);
    shape.quadraticCurveTo(-0.1, -0.48, -0.09, -0.36);
    shape.lineTo(-0.09, 0);
    return shape;
}
[[-1.32, '#b01c22', '#f2ece0', 'stripes'], [-0.98, '#1f5a36', '#f2ece0', 'flakes'], [0.98, '#efe6d4', '#b01c22', 'zigzag'], [1.32, '#b01c22', '#1f5a36', 'flakes']].forEach(([x, base, accent, motif], index) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, MANTEL.bottom + 0.02, MANTEL.front + 0.04);
    scene.add(pivot);
    const body = mesh(remapUv(new THREE.ExtrudeGeometry(stockingShape(), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 })), standard('#ffffff', 0.95, { map: knitTexture(base, accent, motif) }), 0, -0.08, -0.02);
    if (index >= 2) body.scale.x = -1;
    pivot.add(body);
    pivot.add(mesh(new THREE.BoxGeometry(0.22, 0.1, 0.08), standard('#f6f2ea', 1), 0, -0.05, 0));
    pivot.add(mesh(new THREE.TorusGeometry(0.018, 0.004, 6, 12), goldMaterial, 0, 0.01, 0));
    stockings.push({ pivot, phase: random() * 10 });
});

// A wreath on the stones above the mantel, kept in soft shadow behind the digits.
{
    const ring = new THREE.Group();
    ring.position.set(0, 2.3, BREAST.front + 0.05);
    ring.scale.setScalar(0.85);
    scene.add(ring);
    const tuftCount = 260;
    const tufts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 0), standard('#ffffff', 0.9, { flatShading: true }), tuftCount);
    const green = new THREE.Color();
    for (let index = 0; index < tuftCount; index++) {
        const angle = (index / tuftCount) * Math.PI * 2 * 3 + random() * 0.3;
        const radius = 0.34 + between(-0.07, 0.07);
        dummy.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, between(0, 0.07));
        dummy.rotation.set(random() * 6, random() * 6, random() * 6);
        dummy.scale.setScalar(between(0.7, 1.3));
        dummy.updateMatrix();
        tufts.setMatrixAt(index, dummy.matrix);
        tufts.setColorAt(index, green.setHSL(between(0.32, 0.4), 0.5, between(0.08, 0.16)));
    }
    ring.add(tufts);
    const berryMaterial = standard('#a8161c', 0.35);
    for (let cluster = 0; cluster < 9; cluster++) {
        const angle = (cluster / 9) * Math.PI * 2;
        for (let berry = 0; berry < 3; berry++) {
            ring.add(mesh(new THREE.SphereGeometry(0.022, 8, 6), berryMaterial, Math.cos(angle) * 0.36 + between(-0.03, 0.03), Math.sin(angle) * 0.36 + between(-0.03, 0.03), 0.08));
        }
    }
    const bow = standard('#a01a20', 0.45);
    [-1, 1].forEach(side => {
        const loop = mesh(new THREE.TorusGeometry(0.07, 0.022, 8, 16), bow, side * 0.07, -0.33, 0.1);
        loop.scale.set(1.2, 0.8, 1);
        ring.add(loop);
        const tail = mesh(new THREE.BoxGeometry(0.04, 0.2, 0.01), bow, side * 0.05, -0.45, 0.1);
        tail.rotation.z = side * 0.25;
        ring.add(tail);
    });
    ring.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), bow, 0, -0.33, 0.12));
}

// ---------- the Christmas tree ----------

const treeBulbs = { mesh: null, colours: [], phases: [], rates: [] };
const TREE = { x: -3.05, z: -1.75, height: 2.55, radius: 0.95 };
const treeLight = new THREE.PointLight('#ffb070', 1.6, 3.5, 1.5);
{
    const parts = [];
    const tiers = 13;
    const needles = new THREE.Color('#123a22');
    const needlesLit = new THREE.Color('#1d5230');
    for (let tier = 0; tier < tiers; tier++) {
        const fraction = tier / (tiers - 1);
        const radius = TREE.radius * (1 - fraction) ** 0.95 + 0.04;
        const tierHeight = 0.42;
        const cone = new THREE.ConeGeometry(radius, tierHeight, 16, 3, true);
        cone.deleteAttribute('uv');
        const positions = cone.attributes.position;
        const colours = new Float32Array(positions.count * 3);
        for (let index = 0; index < positions.count; index++) {
            const row = (positions.getY(index) + tierHeight / 2) / tierHeight;
            if (row < 0.99) {
                const ragged = 0.78 + random() * 0.36;
                positions.setX(index, positions.getX(index) * ragged);
                positions.setZ(index, positions.getZ(index) * ragged);
                if (row < 0.01) positions.setY(index, positions.getY(index) - 0.05 * random());
            }
            (random() < 0.5 ? needles : needlesLit).toArray(colours, index * 3);
        }
        cone.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        cone.translate(0, 0.32 + fraction * (TREE.height - 0.55), 0);
        parts.push(cone);
    }
    const tree = mesh(mergeGeometries(parts), standard('#ffffff', 0.9, { vertexColors: true }), TREE.x, 0, TREE.z);
    tree.geometry.computeVertexNormals();
    scene.add(tree);
    scene.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.35, 8), standard('#3a2414', 0.9), TREE.x, 0.17, TREE.z));
    scene.add(mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.22, 16), standard('#8a1a1e', 0.6), TREE.x, 0.11, TREE.z));

    const surfacePoint = (fraction, angle, inset) => {
        const radius = (TREE.radius * (1 - fraction) ** 0.95 + 0.04) * inset;
        return new THREE.Vector3(TREE.x + Math.cos(angle) * radius, 0.35 + fraction * (TREE.height - 0.55), TREE.z + Math.sin(angle) * radius);
    };
    const palette = ['#ff3a30', '#ffc030', '#40a0ff', '#40ff70', '#ff7ad0', '#fff0d0'].map(colour => new THREE.Color(colour));
    const bulbCount = 130;
    treeBulbs.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), bulbCount);
    for (let index = 0; index < bulbCount; index++) {
        const fraction = (index / bulbCount) * 0.92;
        const angle = fraction * Math.PI * 2 * 7 + between(-0.2, 0.2);
        dummy.position.copy(surfacePoint(fraction + between(-0.02, 0.02), angle, between(0.82, 0.95)));
        dummy.scale.set(1, 1.3, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        treeBulbs.mesh.setMatrixAt(index, dummy.matrix);
        treeBulbs.colours.push(palette[index % palette.length]);
        treeBulbs.phases.push(random() * 10);
        treeBulbs.rates.push(between(0.4, 1.3));
        treeBulbs.mesh.setColorAt(index, palette[index % palette.length]);
    }
    scene.add(treeBulbs.mesh);
    const baubleColours = ['#b01c22', '#d8b040', '#c8ccd8', '#2a4aa0', '#b01c22', '#d8b040'].map(colour => new THREE.Color(colour));
    const baubleCount = 46;
    const baubles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.22, metalness: 0.65 }), baubleCount);
    for (let index = 0; index < baubleCount; index++) {
        const fraction = between(0.04, 0.85);
        dummy.position.copy(surfacePoint(fraction, random() * Math.PI * 2, between(0.84, 0.96)));
        dummy.position.y -= 0.04;
        dummy.scale.setScalar(between(0.75, 1.25) * (1.15 - fraction * 0.5));
        dummy.updateMatrix();
        baubles.setMatrixAt(index, dummy.matrix);
        baubles.setColorAt(index, baubleColours[index % baubleColours.length]);
    }
    scene.add(baubles);
    const starShape = new THREE.Shape();
    for (let point = 0; point < 10; point++) {
        const radius = point % 2 ? 0.05 : 0.12;
        const angle = (point / 10) * Math.PI * 2 + Math.PI / 2;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (point === 0) starShape.moveTo(x, y);
        else starShape.lineTo(x, y);
    }
    const star = mesh(new THREE.ExtrudeGeometry(starShape, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1 }), standard('#f2c850', 0.3, { metalness: 0.4, emissive: '#ffc040', emissiveIntensity: 0.9 }), TREE.x, TREE.height + 0.02, TREE.z + 0.05);
    star.rotation.y = 0.5;
    scene.add(star);
    treeLight.position.set(TREE.x + 0.5, 1.2, TREE.z + 0.8);
    scene.add(treeLight);

    const wrapMaterials = WRAPS.map(wrap => standard('#ffffff', 0.6, { map: wrapTexture(wrap) }));
    const ribbonMaterials = ['#e8c25a', '#f4f0e6', '#c0202a', '#2a8a46'].map(colour => standard(colour, 0.35, { metalness: 0.1 }));
    const makePresent = (width, height, depth, wrapIndex, ribbonIndex) => {
        const group = new THREE.Group();
        group.add(mesh(new THREE.BoxGeometry(width, height, depth), wrapMaterials[wrapIndex % wrapMaterials.length], 0, height / 2, 0));
        const band = Math.min(width, depth) * 0.15;
        const ribbon = ribbonMaterials[ribbonIndex % ribbonMaterials.length];
        group.add(mesh(new THREE.BoxGeometry(width + 0.004, height + 0.004, band), ribbon, 0, height / 2, 0));
        group.add(mesh(new THREE.BoxGeometry(band, height + 0.004, depth + 0.004), ribbon, 0, height / 2, 0));
        [-1, 1].forEach(side => {
            const bow = mesh(new THREE.TorusGeometry(band * 0.9, band * 0.28, 6, 14), ribbon, side * band * 0.75, height + band * 0.7, 0);
            bow.rotation.y = side * 0.5;
            group.add(bow);
        });
        return group;
    };
    [[-2.55, -1.2, 0.34, 0.22, 0.3, 0.3], [-2.25, -1.5, 0.26, 0.3, 0.26, -0.2], [-2.75, -0.9, 0.3, 0.18, 0.4, 0.6], [-3.4, -1.0, 0.4, 0.26, 0.32, 0.1], [-2.05, -1.05, 0.22, 0.16, 0.22, 0.4], [-2.6, -1.55, 0.2, 0.38, 0.2, 0.0], [-3.0, -0.95, 0.24, 0.14, 0.28, -0.4]].forEach(([x, z, width, height, depth, turn], index) => {
        const present = makePresent(width, height, depth, index, index + 1);
        present.position.set(x, 0, z);
        present.rotation.y = turn;
        scene.add(present);
    });
}

// ---------- window with snow falling outside ----------

const snowflakes = [];
let snowPoints = null;
{
    const frame = standard('#e8e0d0', 0.6);
    const { centreX, halfWidth, bottom, top } = WINDOW;
    const height = top - bottom;
    const z = ROOM.back;
    scene.add(mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.24, 0.1, 0.12), frame, centreX, top + 0.05, z + 0.03));
    scene.add(mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.34, 0.06, 0.24), frame, centreX, bottom - 0.03, z + 0.09));
    [-1, 1].forEach(side => scene.add(mesh(new THREE.BoxGeometry(0.1, height, 0.12), frame, centreX + side * (halfWidth + 0.05), bottom + height / 2, z + 0.03)));
    scene.add(mesh(new THREE.BoxGeometry(0.04, height, 0.06), frame, centreX, bottom + height / 2, z));
    [1 / 3, 2 / 3].forEach(fraction => scene.add(mesh(new THREE.BoxGeometry(halfWidth * 2, 0.035, 0.06), frame, centreX, bottom + height * fraction, z)));
    const glass = mesh(new THREE.PlaneGeometry(halfWidth * 2, height), new THREE.MeshBasicMaterial({ map: frostTexture(), transparent: true, depthWrite: false, color: '#d6e2ff' }), centreX, bottom + height / 2, z - 0.01);
    glass.renderOrder = 2;
    scene.add(glass);
    scene.add(mesh(new THREE.PlaneGeometry(5, 6), new THREE.MeshBasicMaterial({ map: outsideTexture() }), centreX, 1.7, z - 3.0));
    [-1, 1].forEach(side => {
        const curtain = mesh(new THREE.BoxGeometry(0.28, height + 0.4, 0.06), standard('#6a161a', 0.95, { map: plaidTexture() }), centreX + side * (halfWidth + 0.24), bottom + height / 2 - 0.05, z + 0.12);
        scene.add(curtain);
    });
    const rod = mesh(new THREE.CylinderGeometry(0.015, 0.015, halfWidth * 2 + 0.9, 8), goldMaterial, centreX, top + 0.22, z + 0.14);
    rod.rotation.z = Math.PI / 2;
    scene.add(rod);

    const count = 220;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index++) {
        snowflakes.push({ x: centreX + between(-1.2, 1.2), y: between(0.6, 3.2), z: between(z - 0.2, z - 2.5), speed: between(0.2, 0.5), sway: between(0, 6) });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    snowPoints = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.035, map: softDot, transparent: true, depthWrite: false, color: '#dfe8ff', opacity: 0.85 }));
    snowPoints.frustumCulled = false;
    scene.add(snowPoints);
}
const moonLight = new THREE.PointLight('#7a96ff', 3.2, 5, 1.4);
moonLight.position.set(WINDOW.centreX, 1.8, ROOM.back + 0.5);
scene.add(moonLight);

// ---------- armchair with a knitted blanket ----------

{
    const chair = new THREE.Group();
    chair.position.set(2.15, 0, -0.75);
    chair.rotation.y = -0.75;
    scene.add(chair);
    const plaid = plaidTexture();
    const fabric = standard('#ffffff', 0.95, { map: plaid });
    const wood = standard('#2c180e', 0.6);
    chair.add(mesh(new THREE.BoxGeometry(0.85, 0.22, 0.8), fabric, 0, 0.42, 0));
    const back = mesh(new THREE.BoxGeometry(0.85, 0.85, 0.2), fabric, 0, 0.9, -0.36);
    back.rotation.x = -0.12;
    chair.add(back);
    [-1, 1].forEach(side => {
        chair.add(mesh(new THREE.BoxGeometry(0.16, 0.36, 0.8), fabric, side * 0.5, 0.52, 0));
        const roll = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.8, 14), fabric, side * 0.5, 0.72, 0);
        roll.rotation.x = Math.PI / 2;
        chair.add(roll);
        const wing = mesh(new THREE.BoxGeometry(0.12, 0.55, 0.25), fabric, side * 0.47, 1.05, -0.3);
        chair.add(wing);
        [-1, 1].forEach(end => chair.add(mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.31, 8), wood, side * 0.38, 0.155, end * 0.33)));
    });
    chair.add(mesh(new THREE.BoxGeometry(0.66, 0.1, 0.66), standard('#7a1a1e', 0.95), 0, 0.57, 0.04));
    const blanketGeometry = new THREE.PlaneGeometry(0.5, 1.0, 16, 24);
    const positions = blanketGeometry.attributes.position;
    for (let index = 0; index < positions.count; index++) {
        const y = positions.getY(index);
        const along = (y + 0.5) / 1.0;
        let height;
        let depth;
        if (along > 0.55) {
            height = 0.63 + (along - 0.55) * 0.05;
            depth = 0.42 - (along - 0.55) * 1.4 * 0.62;
        } else {
            height = 0.63 - (0.55 - along) * 1.05;
            depth = 0.44 + Math.sin(along * 12) * 0.015;
        }
        const x = positions.getX(index);
        const fold = Math.sin(x * 26 + along * 3) * 0.022 * (1 - along * 0.6);
        positions.setXYZ(index, x + Math.sin(along * 9) * 0.02, height, depth + fold);
    }
    blanketGeometry.computeVertexNormals();
    chair.add(mesh(blanketGeometry, standard('#ffffff', 1, { map: cableKnitTexture(), side: THREE.DoubleSide }), 0.08, 0, 0));
}

// ---------- rug, cat and cocoa ----------

{
    const rugMap = canvasTexture(512, 512, (context, width) => {
        const colours = ['#5e1418', '#9a7a34', '#1c3e2c', '#5e1418', '#b8aa90', '#1c3e2c', '#5e1418', '#9a7a34'];
        colours.forEach((colour, index) => {
            context.fillStyle = colour;
            context.beginPath();
            context.ellipse(width / 2, width / 2, width / 2 - index * 30, width / 2 - index * 30, 0, 0, Math.PI * 2);
            context.fill();
        });
        for (let fleck = 0; fleck < 3000; fleck++) {
            context.fillStyle = `rgba(0,0,0,${between(0.03, 0.12)})`;
            context.fillRect(random() * width, random() * width, 2, 2);
        }
    });
    const rug = mesh(new THREE.CircleGeometry(1.0, 48), standard('#ffffff', 1, { map: rugMap, transparent: true }), 0.1, 0.006, -0.55);
    rug.rotation.x = -Math.PI / 2;
    rug.scale.set(1.5, 1, 1);
    scene.add(rug);
}

const cat = { group: new THREE.Group(), body: null, head: null, tailTip: null, ears: [], breath: 0, flickTimer: 4, flick: 0, earTimer: 6, ear: 0 };
{
    const fur = standard('#ffffff', 0.9, { map: catTexture() });
    const plain = standard('#8e8a88', 0.9);
    const pale = standard('#f2eee8', 0.9);
    cat.group.position.set(1.05, HEARTH.top, -1.62);
    cat.group.rotation.y = -0.35;
    cat.group.scale.setScalar(1.3);
    scene.add(cat.group);
    cat.body = mesh(new THREE.SphereGeometry(0.16, 24, 16), fur, 0, 0.09, 0);
    cat.body.scale.set(1.35, 0.62, 1.0);
    cat.group.add(cat.body);
    cat.head = new THREE.Group();
    cat.head.position.set(-0.16, 0.1, 0.1);
    cat.head.rotation.set(0, 0.6, 0.25);
    cat.group.add(cat.head);
    const skull = mesh(new THREE.SphereGeometry(0.085, 20, 14), plain, 0, 0, 0);
    skull.scale.set(1, 0.85, 0.95);
    cat.head.add(skull);
    cat.head.add(mesh(new THREE.SphereGeometry(0.04, 12, 10), pale, -0.06, -0.025, 0.02));
    [-1, 1].forEach(side => {
        const ear = new THREE.Group();
        ear.position.set(0.0, 0.06, side * 0.045);
        ear.rotation.set(side * 0.35, 0, 0);
        ear.add(mesh(new THREE.ConeGeometry(0.036, 0.075, 8), plain, 0, 0.03, 0));
        ear.add(mesh(new THREE.ConeGeometry(0.022, 0.05, 8), standard('#e8a8a0', 0.8), 0.008, 0.025, 0));
        cat.head.add(ear);
        cat.ears.push(ear);
        cat.head.add(mesh(new THREE.BoxGeometry(0.004, 0.003, 0.03), standard('#3a1a0a', 0.8), -0.07, 0.01, side * 0.028));
    });
    const tail = new THREE.Group();
    tail.position.set(0.17, 0.04, 0.0);
    cat.group.add(tail);
    let joint = tail;
    for (let segment = 0; segment < 8; segment++) {
        const piece = mesh(new THREE.SphereGeometry(0.03 - segment * 0.0015, 10, 8), segment === 7 ? standard('#3a3636', 0.9) : plain, 0.04, 0, 0);
        const next = new THREE.Group();
        next.position.set(0.04, 0, 0);
        next.rotation.y = 0.32;
        joint.add(piece);
        joint.add(next);
        joint = next;
        if (segment === 5) cat.tailTip = next;
    }
    tail.rotation.y = 0.9;
}

const steamPuffs = [];
{
    const mug = new THREE.Group();
    mug.position.set(-1.35, HEARTH.top, -1.62);
    scene.add(mug);
    const ceramic = standard('#b01c22', 0.35);
    mug.add(mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.11, 18, 1, true), new THREE.MeshStandardMaterial({ color: '#b01c22', roughness: 0.35, side: THREE.DoubleSide }), 0, 0.055, 0));
    const mugBase = mesh(new THREE.CircleGeometry(0.045, 18), ceramic, 0, 0.002, 0);
    mugBase.rotation.x = -Math.PI / 2;
    mug.add(mugBase);
    const cocoa = mesh(new THREE.CircleGeometry(0.047, 18), standard('#4a2412', 0.4), 0, 0.09, 0);
    cocoa.rotation.x = -Math.PI / 2;
    mug.add(cocoa);
    [[0.01, 0.012], [-0.018, -0.008], [0.016, -0.018]].forEach(([x, z]) => mug.add(mesh(new THREE.BoxGeometry(0.018, 0.014, 0.018), standard('#fbf6ee', 0.8), x, 0.096, z)));
    const handle = mesh(new THREE.TorusGeometry(0.03, 0.009, 8, 16, Math.PI * 1.2), ceramic, 0.055, 0.055, 0);
    handle.rotation.z = -Math.PI * 0.6;
    mug.add(handle);
    for (let index = 0; index < 9; index++) {
        const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: '#f4e8dc', transparent: true, depthWrite: false, opacity: 0 }));
        scene.add(puff);
        steamPuffs.push({ sprite: puff, age: index * 0.45, life: 4, base: mug.position.clone().add(new THREE.Vector3(0, 0.11, 0)), drift: between(0, 6) });
    }
}

scene.add(new THREE.HemisphereLight('#ffd6b0', '#2a1810', 0.35));
const roomFill = new THREE.PointLight('#ffc890', 2.2, 9, 1.4);
roomFill.position.set(0, 1.6, 2.8);
scene.add(roomFill);

// ---------- motion ----------

let flicker = 1;
let flickerTarget = 1;
let flickerTimer = 0;
let shiftTimer = 14;
let shiftTime = -1;
let shiftState = 0;
let viewWidth = 0;
let viewHeight = 0;

function updateFire(seconds, deltaSeconds) {
    flickerTimer -= deltaSeconds;
    if (flickerTimer <= 0) {
        flickerTimer = between(0.06, 0.2);
        flickerTarget = random() < 0.06 ? 0.62 : between(0.8, 1.02);
    }
    flicker += (flickerTarget - flicker) * Math.min(1, deltaSeconds * 10);
    let surge = 0;
    shiftTimer -= deltaSeconds;
    if (shiftTimer <= 0 && shiftTime < 0) {
        shiftTime = 0;
        shiftState = 1 - shiftState;
        for (let burst = 0, index = 0; index < SPARK_COUNT && burst < 26; index++) {
            if (sparks[index].age > sparks[index].life) {
                launchSpark(index, burst % 3 === 0);
                burst++;
            }
        }
    }
    if (shiftTime >= 0) {
        shiftTime += deltaSeconds;
        const settle = ease(Math.min(1, shiftTime / 0.5));
        const fromTilt = shiftState ? 0.05 : -0.04;
        const toTilt = shiftState ? -0.04 : 0.05;
        shiftingLog.pivot.rotation.z = fromTilt + (toTilt - fromTilt) * settle;
        shiftingLog.pivot.position.y = shiftingLog.rest.y - Math.sin(settle * Math.PI) * 0.025;
        surge = Math.max(0, 1 - shiftTime / 1.6) * 0.45;
        if (shiftTime > 1.6) {
            shiftTime = -1;
            shiftTimer = between(18, 34);
        }
    }
    const heat = flicker + surge;
    glowOnHearth.intensity = 3.2 * heat;
    flameSheets.forEach(material => {
        material.uniforms.uTime.value = seconds % 1000;
        material.uniforms.uFlicker.value = Math.min(1.3, heat);
    });
    burningLogs.forEach(log => {
        const pulse = 0.6 + 0.4 * Math.sin(seconds * 0.8 + log.phase);
        log.bark.emissiveIntensity = 1.3 * pulse * heat;
        log.end.emissiveIntensity = 0.7 * pulse * heat;
    });
    const glow = new THREE.Color();
    embers.base.forEach((colour, index) => {
        const pulse = 0.55 + 0.45 * Math.sin(seconds * embers.rates[index] + embers.phases[index]);
        embers.mesh.setColorAt(index, glow.copy(colour).multiplyScalar((0.6 + 1.6 * pulse) * heat));
    });
    embers.mesh.instanceColor.needsUpdate = true;
    sparks.forEach((spark, index) => {
        spark.age += deltaSeconds;
        if (spark.age > spark.life && random() < deltaSeconds * 0.9) launchSpark(index, random() < 0.08);
        if (spark.age <= spark.life) {
            if (spark.popper) spark.velocity.y -= deltaSeconds * 2.6;
            spark.velocity.x += (random() - 0.5) * deltaSeconds * 1.2;
            sparkPositions[index * 3] += spark.velocity.x * deltaSeconds;
            sparkPositions[index * 3 + 1] = Math.max(HEARTH.top + 0.01, sparkPositions[index * 3 + 1] + spark.velocity.y * deltaSeconds);
            sparkPositions[index * 3 + 2] += spark.velocity.z * deltaSeconds;
        } else {
            sparkPositions[index * 3 + 1] = -20;
        }
    });
    sparkGeometry.attributes.position.needsUpdate = true;
    return heat;
}

function updateRoom(seconds, deltaSeconds, heat) {
    const glow = new THREE.Color();
    treeBulbs.colours.forEach((colour, index) => {
        const twinkle = 0.5 + 0.5 * Math.sin(seconds * treeBulbs.rates[index] + treeBulbs.phases[index]);
        treeBulbs.mesh.setColorAt(index, glow.copy(colour).multiplyScalar(0.9 + 2.4 * twinkle));
    });
    treeBulbs.mesh.instanceColor.needsUpdate = true;
    garlandBulbs.colours.forEach((colour, index) => {
        const twinkle = 0.6 + 0.4 * Math.sin(seconds * garlandBulbs.rates[index] + garlandBulbs.phases[index]);
        garlandBulbs.mesh.setColorAt(index, glow.copy(colour).multiplyScalar(1.0 + 1.6 * twinkle));
    });
    garlandBulbs.mesh.instanceColor.needsUpdate = true;
    swagBulbs.colours.forEach((colour, index) => {
        const twinkle = 0.5 + 0.5 * Math.sin(seconds * swagBulbs.rates[index] + swagBulbs.phases[index]);
        swagBulbs.mesh.setColorAt(index, glow.copy(colour).multiplyScalar(0.9 + 2.0 * twinkle));
    });
    swagBulbs.mesh.instanceColor.needsUpdate = true;
    treeLight.intensity = 1.6 * (0.85 + 0.15 * Math.sin(seconds * 0.9));
    candles.forEach(candle => {
        const wobble = 0.85 + 0.15 * Math.sin(seconds * 11 + candle.phase) * Math.sin(seconds * 7.3 + candle.phase * 2);
        candle.flame.scale.set(1, 2.3 * wobble, 1);
        candle.flame.position.x = candle.halo.position.x + Math.sin(seconds * 3 + candle.phase) * 0.0015;
        candle.halo.material.opacity = 0.42 * wobble;
    });
    candleLight.intensity = 1.2;
    stockings.forEach(stocking => {
        stocking.pivot.rotation.z = Math.sin(seconds * 0.6 + stocking.phase) * 0.03 * (0.7 + 0.3 * heat);
        stocking.pivot.rotation.x = Math.sin(seconds * 0.45 + stocking.phase * 2) * 0.02;
    });
    const positions = snowPoints.geometry.attributes.position;
    snowflakes.forEach((flake, index) => {
        flake.y -= flake.speed * deltaSeconds;
        if (flake.y < 0.5) flake.y += 2.8;
        positions.setXYZ(index, flake.x + Math.sin(seconds * 0.6 + flake.sway) * 0.1, flake.y, flake.z);
    });
    positions.needsUpdate = true;
    steamPuffs.forEach(puff => {
        puff.age += deltaSeconds;
        if (puff.age > puff.life) {
            puff.age = 0;
            puff.drift = between(0, 6);
        }
        const progress = puff.age / puff.life;
        puff.sprite.position.set(puff.base.x + Math.sin(progress * 5 + puff.drift) * 0.03 * progress, puff.base.y + progress * 0.32, puff.base.z);
        const size = 0.04 + progress * 0.1;
        puff.sprite.scale.set(size, size, 1);
        puff.sprite.material.opacity = Math.sin(progress * Math.PI) * 0.22;
    });
}

function updateCat(seconds, deltaSeconds) {
    const breath = Math.sin(seconds * 1.6);
    cat.body.scale.set(1.35 + breath * 0.012, 0.62 + breath * 0.02, 1.0 + breath * 0.012);
    cat.head.position.y = 0.1 + breath * 0.004;
    cat.flickTimer -= deltaSeconds;
    if (cat.flickTimer <= 0) {
        cat.flick = 1;
        cat.flickTimer = between(4, 11);
    }
    cat.flick = Math.max(0, cat.flick - deltaSeconds * 0.9);
    cat.tailTip.rotation.y = 0.32 + Math.sin(cat.flick * Math.PI * 3) * 0.5 * cat.flick;
    cat.earTimer -= deltaSeconds;
    if (cat.earTimer <= 0) {
        cat.ear = 1;
        cat.earTimer = between(6, 15);
    }
    cat.ear = Math.max(0, cat.ear - deltaSeconds * 3);
    cat.ears[1].rotation.z = Math.sin(cat.ear * Math.PI * 2) * 0.4;
}

function updateCamera(seconds) {
    const sway = Math.sin((seconds / 36) * Math.PI * 2);
    const bob = Math.sin((seconds / 25) * Math.PI * 2);
    camera.position.set(sway * 0.45, 2.1 + bob * 0.04, 3.0);
    lookTarget.set(sway * 0.12, 1.91, -2.0);
    camera.lookAt(lookTarget);
}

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
        // Keep the whole room in view on narrow screens.
        camera.fov = camera.aspect < 1.6 ? 50 * Math.min(1.3, 1.6 / camera.aspect) : 50;
        camera.updateProjectionMatrix();
    },
    draw(context, width, height, seconds, deltaSeconds) {
        if (width !== viewWidth || height !== viewHeight) this.resize(width, height);
        const step = Math.min(deltaSeconds, 0.05);
        const heat = updateFire(seconds, step);
        updateRoom(seconds, step, heat);
        updateCat(seconds, step);
        updateCamera(seconds);
        composer.render(step);
        context.drawImage(renderer.domElement, 0, 0, width, height);
        // Calm the middle so Timr's white digits read over the room.
        context.save();
        context.translate(width / 2, height * 0.48);
        context.scale(width * 0.34, height * 0.24);
        const calm = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        calm.addColorStop(0, 'rgba(14,7,3,0.4)');
        calm.addColorStop(1, 'rgba(14,7,3,0)');
        context.fillStyle = calm;
        context.beginPath();
        context.arc(0, 0, 1, 0, Math.PI * 2);
        context.fill();
        context.restore();
    },
};
