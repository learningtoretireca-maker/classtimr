// Quiet Arcade for Timr: Dino Quest. A computer player plays for exactly as
// long as the timer runs, and the quieter the room, the better it plays.
//
// Timr adds this file to the page only when a teacher picks the theme. It makes
// no sound, sends nothing, and never opens the microphone itself: Timr passes in
// the Voice bar's loudness, a number from 0 to 100.
(() => {
    'use strict';

    const SCORES_KEY = 'classtimr-arcade-scores';
    const LIMIT_KEY = 'classtimr-arcade-limit';
    const TABLE_SIZE = 10;
    const NAME_LENGTH = 20;
    const LIMIT_START = 55;
    const LETTER_HINT = 'TYPE IT OR CLICK THE ARROWS';

    // The score maths, free of the page so tests can check it.
    const scores = {
        perMinute(points, seconds) {
            return seconds > 0 ? Math.max(0, Math.round(points / (seconds / 60))) : 0;
        },
        qualifies(rows, pace) {
            return pace > 0 && (rows.length < TABLE_SIZE || pace > rows[rows.length - 1].ppm);
        },
        insert(rows, row) {
            return rows.concat([row]).sort((first, second) => second.ppm - first.ppm).slice(0, TABLE_SIZE);
        },
        // Whatever is in storage, hand back a usable set of tables.
        clean(saved) {
            const source = saved && typeof saved === 'object' ? saved : {};
            const names = Array.isArray(source.teachers) ? source.teachers : [];
            const teachers = [...new Set(names.filter(name => typeof name === 'string').map(name => name.trim().slice(0, NAME_LENGTH)).filter(Boolean))];
            if (!teachers.length) teachers.push('Main');
            const tables = {};
            teachers.forEach(name => {
                const rows = source.tables && Object.hasOwn(source.tables, name) ? source.tables[name] : [];
                tables[name] = (Array.isArray(rows) ? rows : [])
                    .filter(row => row && typeof row.cls === 'string' && Number.isFinite(row.ppm) && row.ppm > 0)
                    .map(row => ({ cls: row.cls.slice(0, 3), ppm: Math.round(row.ppm), score: Number(row.score) || 0, mins: Number(row.mins) || 0, date: String(row.date || '').slice(0, 6) }))
                    .sort((first, second) => second.ppm - first.ppm)
                    .slice(0, TABLE_SIZE);
            });
            return { teacher: teachers.includes(source.teacher) ? source.teacher : teachers[0], teachers, tables };
        }
    };

    function readSaved(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }

    function writeSaved(key, value) {
        try { localStorage.setItem(key, value); } catch (e) { /* storage disabled */ }
    }

    class QuietArcade {
        // Constants and starting values. No canvas, no browser: the sandbox calls this to run games headless.
        setup() {
          this.W = 286; this.H = 144; this.PW = 256; this.DEMO = this.DEMO || 60;
          this.DIFFS = { Easy: { limit: 70, spawn: 0.8 }, Medium: { limit: 55, spawn: 1 }, Hard: { limit: 42, spawn: 1.25 } };
          // The brain's dials. plan: moves ahead at full focus; hands: seconds between decisions at zero focus; slip: chance of a silly move at zero focus.
          this.BRAIN = this.BRAIN || { plan: 5, hands: 0.4, slip: 0.6 };
          this.DINO = [
            '...........DDDD.', '..........DBBBBD', '..........DBWEBD', '..........DBBBBD',
            '...Y.Y.Y..DBBDDD', '..DYDYDYDDBBBD..', 'D.DBBBBBBBBBBD..', 'DDBBBBBBBBBDBD..',
            '.DBBBBBBBBBD....', '..DBBBBBBBBD....', '...DBBBBBBD.....', '....DBDDBD......'
          ];
          this.LEGS = ['...DD....DD.....', '.....DDDD.......'];
          this.PAL = { D: '#3C1CA4', B: '#9878F8', Y: '#F8B800', W: '#FCFCFC', E: '#000000', G: '#00A800', R: '#F83800', O: '#FCA044', K: '#7C7C7C', P: '#F878F8', N: '#503000', L: '#BCBCBC', C: '#00E8D8' };
          this.level = 30; this.target = 30; this.pickIn = 0; this.best = 0;
        }
        reset() {
          const s = this.state || {};
          this.cfg = this.DIFFS[s.diff || 'Medium'];
          this.focus = 1;
          this.g = { t: 0, left: this.DEMO, score: 0, over: false, loud: false, msg: '', msgT: 0, qc: { state: 'wait', next: 14, hold: 0, time: 0 } };
          this.gInit(this.g, this.cfg);
        }
        say(text) { this.g.msg = text.toUpperCase(); this.g.msgT = 1.8; }
        rnd(a, b) { return a + Math.random() * (b - a); }
        // The brain's settings come from focus: quiet = looks far ahead, reacts fast, few slips.
        brain() {
          const f = this.focus, k = this.BRAIN;
          return { f: f, depth: 1 + Math.round(f * (k.plan - 1)), delay: 0.05 + (1 - f) * (k.hands - 0.05), mistake: (1 - f) * (1 - f) * k.slip };
        }
        update(dt) {
          const s = this.state || {};
          const cfg = this.cfg;
          this.noiseStep(dt, s);
          const g = this.g;
          if (!g.over) {
            g.t += dt;
            g.left = Math.max(0, this.DEMO - g.t);
            g.loud = this.level > cfg.limit;
            const over = (this.level - cfg.limit) / 25;
            const goal = over > 0 ? Math.max(0, 0.45 - over * 0.6) : (this.level < cfg.limit * 0.85 ? 1 : 0.75);
            const rate = goal < this.focus ? 1.6 : 0.5;
            this.focus += Math.sign(goal - this.focus) * Math.min(Math.abs(goal - this.focus), rate * dt);
            const q = g.qc;
            if (q.state === 'wait') {
              if (g.t >= q.next && g.left > 13) { q.state = 'on'; q.time = 0; q.hold = 0; if (this.gQuiet) this.gQuiet(g, 'on'); }
            } else {
              q.time += dt;
              if (this.level < cfg.limit * 0.8) q.hold += dt; else q.hold = 0;
              if (q.hold >= 5) { q.state = 'wait'; q.next = g.t + (this.QUIET_GAP || 18); g.score += 100; this.say('Challenge won +100'); if (this.gPower) this.gPower(g); }
              else if (q.time >= 12) { q.state = 'wait'; q.next = g.t + (this.QUIET_GAP || 18); this.say('Challenge missed'); if (this.gQuiet) this.gQuiet(g, 'missed'); }
            }
            this.gUpdate(g, dt, cfg);
            g.msgT = Math.max(0, g.msgT - dt);
            if (g.left <= 0) {
              g.over = true;
              g.score = Math.max(0, Math.round(g.score));
              if (this.KEY && g.score > this.best) {
                this.best = g.score; g.newBest = true;
                try { localStorage.setItem(this.KEY, String(this.best)); } catch (e) {}
              }
            }
          }
        }
        render() {
          const g = this.g, cfg = this.cfg;
          const c = this.ctx;
          c.fillStyle = '#000000'; c.fillRect(0, 0, this.W, this.H);
          c.save(); c.beginPath(); c.rect(0, 12, this.PW, this.H - 12); c.clip();
          this.gDraw(c, g);
          c.restore();
          this.drawHud(c, g, cfg);
          if (g.over) this.drawEnd(c, g);
        }
        spr(c, rows, x, y, flip) {
          x = Math.round(x); y = Math.round(y);
          for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            for (let k = 0; k < row.length; k++) {
              const ch = flip ? row[row.length - 1 - k] : row[k];
              if (ch === '.') continue;
              c.fillStyle = this.PAL[ch]; c.fillRect(x + k, y + r, 1, 1);
            }
          }
        }
        dino(c, x, y, frame, flip) {
          this.spr(c, this.DINO, x, y, flip);
          this.spr(c, [this.LEGS[frame]], x, y + 12, flip);
        }
        text(c, s, x, y, col) {
          c.font = '8px "Press Start 2P", monospace'; c.textBaseline = 'top';
          c.fillStyle = '#000000'; c.fillText(s, Math.round(x) + 1, Math.round(y) + 1);
          c.fillStyle = col; c.fillText(s, Math.round(x), Math.round(y));
        }
        mid(c, s, y, col, cx) { this.text(c, s, (cx == null ? this.PW / 2 : cx) - s.length * 4, y, col); }
        levelAt(n) { return 5000 * n * (n - 1); }
        // Level change, in seconds: party 0-1.5, circle closes to 2.1, name of the next place to 3.7, circle opens to 4.4.
        get WIPE() { return 4.4; }
        startWipe(g) {
          g.map = this.WIPE; g.d.vx = 0; g.msgT = 0; g.hurt = 0; g.path = [];
          g.wipe = { x: g.d.x - g.cam, y: g.d.y };
          g.qc.next = Math.max(g.qc.next, g.t + this.WIPE + 3);
        }
        wipeStep(g, dt, cfg) {
          const before = this.WIPE - g.map, now = before + dt;
          g.map = Math.max(0, g.map - dt);
          if (now < 2.15) g.d.y = g.wipe.y - (now < 1.5 ? Math.abs(Math.sin(now * Math.PI * 2)) * 14 : 0);
          if (before < 2.15 && now >= 2.15) { g.level++; this.startWorld(g, (g.level - 1) % 4 + 1, cfg); }
        }
        // Drawn over the game on a canvas "tall" rows high; the clock, top bar and VOL bar stay on screen throughout.
        drawWipe(c, g, tall) {
          const t = this.WIPE - g.map, off = tall - 144, from = g.wipe, after = t >= 2.15;
          const ease = (p) => { const q = Math.max(0, Math.min(1, p)); return q * q * (3 - 2 * q); };
          const twice = (s, y, col) => { c.save(); c.scale(2, 2); this.text(c, s, 64 - s.length * 4, y / 2, col); c.restore(); };
          const x = after ? 40 + (from.x - 40) * (1 - ease((t - 2.15) / 1.4)) : from.x;
          const y = (after ? 128 + (from.y - 128) * (1 - ease((t - 2.15) / 1.4)) : from.y) + off;
          const far = 260, radius = this.calm ? (t < 2.1 || t >= 3.7 ? far : 0) : t < 1.5 ? far : t < 2.1 ? far * (1 - ease((t - 1.5) / 0.6)) : t < 3.7 ? 0 : far * ease((t - 3.7) / 0.7);
          if (radius < far) {
            // Chunky circle: everything outside it goes black, four rows at a time.
            c.fillStyle = '#000000';
            for (let row = 12; row < tall; row += 4) {
              const up = row + 2 - (y - 6), half = radius > Math.abs(up) ? Math.round(Math.sqrt(radius * radius - up * up) / 4) * 4 : 0;
              const left = Math.max(0, Math.round(x / 4) * 4 - half), right = Math.min(256, Math.round(x / 4) * 4 + half);
              if (half === 0) { c.fillRect(0, row, 256, 4); continue; }
              c.fillRect(0, row, left, 4); c.fillRect(right, row, 256 - right, 4);
            }
          }
          if (t < 1.5) {
            // Coins burst out of the dino.
            c.fillStyle = '#F8B800';
            for (let i = 0; i < 12; i++) {
              const s = t - (i % 3) * 0.25;
              if (s > 0 && s < 1.1) c.fillRect(Math.round(x + (i - 5.5) * 13 * s) - 2, Math.round(y - 14 - 95 * s + 110 * s * s), 4, 6);
            }
          }
          if (t < 1.9) { c.fillStyle = '#000000'; c.fillRect(50, 47, 156, 22); twice('LEVEL ' + (g.level + 1) + '!', 50, '#F8B800'); }
          if (t >= 2.1 && t < 3.7) {
            const frame = Math.floor(t * 10) % 2, dx = Math.round(x) - 8, dy = Math.round(y) - 13;
            this.drawCape(c, dx, dy, g); this.dinoFace(c, dx, dy, frame, g); this.drawGear(c, dx, dy, frame, g);
          }
          if (t >= 2.2 && t < 3.7) {
            twice(this.WORLDS[g.world - 1].name.toUpperCase(), 58, '#F8B800');
            this.mid(c, 'NEXT LEVEL: ' + this.levelAt(g.level + 1).toLocaleString('en-CA') + ' POINTS', 82, '#FCFCFC', 128);
          }
        }
        // Arrow at 30, 35, 40 ... 80.
        get ARROW_PAY() { return this.arrowTable || (this.arrowTable = [4.2, 2.9, 2, 1.4, 1.23, 1, 0.82, 0.71, 0.63, 0.59, 0.56]); }
        get TIER_MAX() { return 8; }
        get TIER_BUGS() { return 0.07; }
        get TIER_PIT() { return 0.1; }
        get TIER_HAZARD() { return 0.08; }
        get TIER_PAY() { return 0.1; }
        // Fair points: a low noise arrow is harder to stay under, so points are worth more; a high one, less. Measured
        // in the sandbox (src/tests/arrowsweep.js) so the same class scores about the same wherever the arrow is.
        arrowPay() {
          const table = this.ARROW_PAY, spot = Math.max(0, Math.min(10, (this.cfg.limit - 30) / 5)), k = Math.min(9, Math.floor(spot));
          return table[k] + (table[k + 1] - table[k]) * (spot - k);
        }
        tierStep(g, dt, cfg) {
          g.partT += dt;
          if (this.level <= cfg.limit) g.partQuiet += dt;
          if (g.partT < Math.max(20, this.DEMO / 10)) return;
          const quiet = g.partQuiet / g.partT, before = g.tier;
          g.partT = 0; g.partQuiet = 0;
          if (quiet >= 0.85) g.tier = Math.min(this.TIER_MAX, g.tier + 1);
          else if (quiet <= 0.6) g.tier = Math.max(0, g.tier - 1);
          g.bspeed = 14 * (1 + this.TIER_BUGS * g.tier);
          if (g.tier > before) this.say('Harder! Points +' + Math.round(this.TIER_PAY * g.tier * 100) + '%');
        }
        // SHH challenges every ~45 s (40 s after the last one ends), so each power-up is an event (Tom 2026-12-11).
        get QUIET_GAP() { return 40; }
        gInit(g, cfg) {
          this.BEETLE = ['..RRRR..', '.RWRRRR.', 'RRRRRRRR', '.E.E.E.E'];
          this.NO_HITS = [];
          this.GROUND = this.mk(2);
          this.WORLDS = [
            { name: 'Grass hills', sky: '#3CBCFC', ground: '#AC7C00', top: '#58D854', dot: '#503000', plat: '#7C7C7C', platTop: '#BCBCBC', hill: '#00A844' },
            { name: 'Ice cave', sky: '#000000', ground: '#3CBCFC', top: '#FCFCFC', dot: '#0078F8', plat: '#6888FC', platTop: '#FCFCFC', hill: '#A4E4FC' },
            { name: 'Desert', sky: '#FCE0A8', ground: '#E45C10', top: '#F8B800', dot: '#881400', plat: '#AC7C00', platTop: '#FCA044', hill: '#F87858' },
            { name: 'Volcano', sky: '#2C0C00', ground: '#503000', top: '#7C7C7C', dot: '#000000', plat: '#7C7C7C', platTop: '#BCBCBC', hill: '#881400' },
          ];
          g.world = 1; g.level = 1; g.walked = 0; g.map = 0; g.coins = 0; g.falls = 0; g.ouches = 0; g.shield = 0;
          g.move = 0; g.think = 0; g.path = []; g.hurt = 0; g.resp = 0; g.pops = [];
          g.tier = 0; g.partT = 0; g.partQuiet = 0; g.mult = 1; g.calm = 0; g.quietRun = 0; g.quietTotal = 0; g.bonusT = 0; g.bonusAt = 120; g.ht = 0; g.rate = 1;
          g.power = ''; g.powerT = 0; g.nextPower = 0; g.helmetCd = 0;
          g.ups = { boots: false, cape: false, helmet: false };
          this.startWorld(g, 1, cfg);
        }
        startWorld(g, w, cfg) {
          if (g.maxX) g.walked += (g.maxX - 40) / 8;
          g.world = w; g.cols = []; g.beetles = []; g.cam = 0; g.camY = 78; g.maxX = 40;
          g.d = { x: 40, y: 128, vy: 0, vx: 0, on: true, t: 0, dead: false, bump: -1, dj: false };
          g.bonusT = 0;
          g.calm = 0; g.mult = 1; g.bspeed = 14 * (1 + this.TIER_BUGS * g.tier);
          g.flagX = 40; g.nextFlag = 70; g.bridge = null; g.wantBridge = !!(g.qc && g.qc.state === 'on');
          this.genTo(g, 60, cfg || this.cfg);
        }
        gProgress(g) { return g.walked + (g.maxX - 40) / 8; }
        // Every column has the same fields, so the brain's look-ahead stays fast.
        mk(h, extra) {
          const cl = { h: h, p: 0, coin: 0, got: false, box: 0, boxUsed: false, spring: false, flag: false, lift: null, lava: false, bub: -1, bridge: false, plank: false, bonus: false };
          return extra ? Object.assign(cl, extra) : cl;
        }
        col(g, i) { return g.cols[i] || this.GROUND; }
        liftTop(cl, T) { return 144 - (cl.lift.base + cl.lift.amp * Math.sin(T * 1.6 + cl.lift.ph)) * 8; }
        bubbleY(cl, T) { return 144 - Math.max(0, Math.sin(T * 2.2 + cl.bub)) * 58; }
        genTo(g, upto, cfg) {
          const w = g.world;
          const flat = (k, extra) => { for (let i = 0; i < k; i++) g.cols.push(this.mk(2, extra ? extra(i) : null)); };
          while (g.cols.length < upto) {
            const n = g.cols.length;
            if (n < 16) { flat(1); continue; }
            if (g.bonusT > 0) {
              // Bonus room: no pits, no beetles, coins everywhere.
              flat(6, (k) => ({ coin: k % 2 ? 5 : 3, bonus: true }));
              flat(6, (k) => (k >= 1 && k < 5 ? { p: 6, coin: 7, bonus: true } : { coin: 3, bonus: true }));
              continue;
            }
            if (g.wantBridge) {
              // The silent bridge: a gap too wide to jump. Its planks appear while the class holds 5 seconds of quiet.
              g.wantBridge = false;
              flat(2);
              g.bridge = { from: g.cols.length, len: 8, ghost: 0, done: false };
              for (let k = 0; k < 8; k++) g.cols.push(this.mk(0, { bridge: true }));
              flat(3);
              continue;
            }
            if (n >= g.nextFlag) {
              flat(3, (i) => (i === 1 ? { flag: true } : null));
              g.nextFlag = g.cols.length + 64;
              continue;
            }
            let r = Math.random();
            if (r >= 0.5 && Math.random() < this.TIER_HAZARD * g.tier) r = Math.random() * 0.36;
            if (w === 3 && r < 0.25) {
              // Desert: a pit too wide to jump, with a lift that moves up and down in the middle.
              const ph = Math.random() * 6.28;
              for (let k = 0; k < 9; k++) g.cols.push(this.mk(0, k >= 3 && k < 6 ? { lift: { base: 2.5, amp: 1.5, ph: ph } } : null));
              flat(3);
            } else if (w === 4 && r < 0.3) {
              // Volcano: a lava pit with a lava bubble jumping out of it.
              const bub = Math.random() * 6.28;
              g.cols.push(this.mk(0, { lava: true })); g.cols.push(this.mk(0, { lava: true, bub: bub })); g.cols.push(this.mk(0, { lava: true }));
              flat(4);
            } else if (r < 0.36) {
              const wider = Math.random() < this.TIER_PIT * g.tier ? 1 : 0;
              const wide = 2 + wider + Math.floor(Math.random() * 2);
              for (let k = 0; k < wide; k++) g.cols.push(this.mk(0, { lava: w === 4 }));
              flat(4);
            } else if (r < 0.5) {
              flat(2);
              const wide = 3 + Math.floor(Math.random() * 3);
              for (let k = 0; k < wide; k++) g.cols.push(this.mk(4, { coin: k === 1 ? 7 : 0 }));
              flat(3);
            } else if (r < 0.64) {
              flat(8, (k) => (k >= 2 && k < 6 ? { p: 6, coin: 7 } : null));
            } else if (r < 0.74) {
              // Coin boxes: bump one from below and a coin pops out.
              flat(8, (k) => (k === 2 || k === 4 ? { box: 5 } : null));
            } else if (r < 0.82) {
              // A spring in front of a wall too tall to jump.
              flat(2); g.cols.push(this.mk(2, { spring: true }));
              for (let k = 0; k < 3; k++) g.cols.push(this.mk(7, { coin: k === 1 ? 9 : 0 }));
              flat(3);
            } else {
              const wide = 8 + Math.floor(Math.random() * 4);
              flat(wide, (k) => (k >= 3 && k <= 5 ? { coin: 5 } : null));
              if (Math.random() < 0.45 * (1 + this.TIER_BUGS * g.tier) + 0.2) g.beetles.push({ x: (n + wide - 2) * 8, y: 128, dir: -1, alive: true });
            }
          }
        }
        landAt(y, ny, top, tol, land) { return y <= top + tol && ny >= top && (land === null || top < land) ? top : land; }
        // One step of the dino's body, for the real dino and for the moves the brain imagines. Ice (world 2) is slippery.
        stepD(g, s, move, dt) {
          const T = g.ht + s.t * g.rate;
          const want = move === 2 ? 0 : 55;
          if (g.world === 2) s.vx += (want - s.vx) * Math.min(1, dt * 2.2); else s.vx = want;
          if (move === 1 && s.on) { s.vy = g.ups.boots ? -192 : -175; s.on = false; }
          else if (move === 1 && s.dj && s.vy > -40) { s.vy = -165; s.dj = false; }
          const nx = s.x + s.vx * dt;
          const front = this.col(g, Math.floor((nx + 5) / 8));
          const ft = front.h > 0 ? 144 - front.h * 8 : 999;
          if (ft >= s.y - 1) s.x = nx; else s.vx = 0;
          // The cape: holding jump while falling glides.
          const fallCap = g.ups.cape && move === 1 && s.vy > 0 ? 80 : 300;
          s.vy = Math.min(fallCap, s.vy + 420 * dt);
          let ny = s.y + s.vy * dt, land = null, spring = false;
          if (s.vy < 0) {
            const k = Math.floor(s.x / 8), cl = this.col(g, k);
            if (cl.box) {
              const bottom = 144 - cl.box * 8 + 6;
              if (s.y - 13 >= bottom && ny - 13 < bottom) { ny = bottom + 13; s.vy = 0; s.bump = k; }
            }
          }
          s.on = false;
          if (s.vy >= 0) {
            for (let side = 0; side < 2; side++) {
              const cl = this.col(g, Math.floor((s.x + (side ? 4 : -4)) / 8));
              if (cl.h > 0) { const was = land, top = 144 - cl.h * 8; land = this.landAt(s.y, ny, top, 0.5, land); if (land !== was) spring = !!cl.spring; else if (land === top && cl.spring) spring = true; }
              if (cl.p) { const was = land; land = this.landAt(s.y, ny, 144 - cl.p * 8, 0.5, land); if (land !== was) spring = false; }
              if (cl.box) { const was = land; land = this.landAt(s.y, ny, 144 - cl.box * 8, 0.5, land); if (land !== was) spring = false; }
              if (cl.lift) { const was = land; land = this.landAt(s.y, ny, this.liftTop(cl, T), 2.5, land); if (land !== was) spring = false; }
            }
          }
          if (land !== null) {
            ny = land;
            if (spring) { s.vy = -265; } else { s.vy = 0; s.on = true; }
            s.dj = g.power === 'DOUBLE JUMP';
          }
          s.y = ny;
          if (s.y > 150) s.dead = true;
        }
        coinAt(g, s, list) {
          const ci = Math.floor(s.x / 8);
          let hits = this.NO_HITS;
          for (let k = ci - 1; k <= ci + 1; k++) {
            const cl = g.cols[k];
            if (!cl || !cl.coin || cl.got || (list && list.indexOf(k) >= 0)) continue;
            const cy = 144 - cl.coin * 8 - 4, cx = k * 8 + 4;
            if (Math.abs(cx - s.x) < 8 && cy > s.y - 18 && cy < s.y + 2) { if (hits === this.NO_HITS) hits = []; hits.push(k); }
          }
          return hits;
        }
        bubbleHit(g, s, T) {
          const ci = Math.floor(s.x / 8);
          for (let k = ci - 2; k <= ci + 2; k++) {
            const cl = g.cols[k];
            if (!cl || cl.bub < 0) continue;
            const by = this.bubbleY(cl, T);
            if (by < 140 && Math.abs(k * 8 + 4 - s.x) < 7 && Math.abs(by - (s.y - 6)) < 9) return true;
          }
          return false;
        }
        simHits(g, n) {
          for (const b of g.beetles) {
            if (!b.alive) continue;
            const bx = b.x + b.dir * g.bspeed * n.t * g.rate;
            if (Math.abs(bx - n.x) < 10 && n.y > b.y - 10 && n.y < b.y + 4) {
              if (n.vy > 40 && n.y < b.y - 3) { n.bonus += 30; n.vy = -120; } else if (g.shield <= 0) n.dead = true;
            }
          }
          if (g.world === 4 && g.shield <= 0 && this.bubbleHit(g, n, g.ht + n.t * g.rate)) n.dead = true;
          if (n.bump >= 0) {
            const k = n.bump; n.bump = -1;
            if (!g.cols[k].boxUsed && n.cs.indexOf(k + 100000) < 0) n.cs = n.cs.concat([k + 100000]);
          }
          const got = this.coinAt(g, n, n.cs);
          if (got.length) n.cs = n.cs.concat(got);
        }
        plan(g, depth) {
          const DT = 1 / 30, N = 7;
          // Only the first move of the best plan is kept (plan lines are never drawn: decision 7).
          let best = -1e9, bestFirst = 0;
          const rec = (s, d, first) => {
            if (d === 0 || s.dead) {
              const v = s.x + s.bonus + s.cs.length * 15 - (s.dead ? 1000 : 0);
              if (v > best) { best = v; bestFirst = first; }
              return;
            }
            for (let m = 0; m < 3; m++) {
              const n = { x: s.x, y: s.y, vy: s.vy, vx: s.vx, on: s.on, t: s.t, dead: false, bump: -1, dj: s.dj, bonus: s.bonus, cs: s.cs };
              for (let k = 0; k < N && !n.dead; k++) { this.stepD(g, n, m, DT); n.t += DT; this.simHits(g, n); }
              rec(n, d - 1, first < 0 ? m : first);
            }
          };
          rec({ x: g.d.x, y: g.d.y, vy: g.d.vy, vx: g.d.vx, on: g.d.on, t: 0, dead: false, bump: -1, dj: g.d.dj, bonus: 0, cs: [] }, depth, -1);
          return { move: bestFirst, path: [] };
        }
        // Each SHH challenge won gives the next power-up for 10 seconds.
        gPower(g) {
          g.score += 100 * (this.arrowPay() - 1);
          this.buildBridge(g);
          const names = ['STAR', 'MAGNET', 'DOUBLE JUMP', 'SLOW-MO'];
          g.power = names[g.nextPower % names.length]; g.nextPower++; g.powerT = 10;
          if (g.power === 'STAR') g.shield = 10;
          if (g.power === 'DOUBLE JUMP') g.d.dj = true;
          this.say('+' + Math.round(100 * this.arrowPay()) + ' ' + g.power + '!');
        }
        gain(g, points) { g.score += points * g.mult * (1 + this.TIER_PAY * g.tier) * this.arrowPay(); }
        // Seconds of quiet per streak step: 20 in world 1, then 30, 40, 50 on a 10-minute timer. Longer timers have
        // longer worlds, so the steps grow with them, tuned in the sandbox so points a minute stay within 15% between
        // a 10-minute and a 30-minute lesson. Easy rooms are rarely loud, so their steps grow faster.
        streakStep(g) {
          const worldLen = this.DEMO / 4;
          let grow = this.growBy == null ? 0 : this.growBy;
          grow += 0.35 * Math.max(0, Math.min(1, (this.cfg.limit - 55) / 15));
          return (20 + 10 * (Math.min(4, g.level) - 1)) * Math.pow(worldLen / 150, grow);
        }
        streakMult(g) { return Math.min(4, 1 + Math.floor(g.calm / this.streakStep(g))); }
        // Quiet adds up whatever else is on screen. A loud moment only resets the streak; nothing earned is taken away.
        rewardsStep(g, dt, cfg) {
          if (this.level <= cfg.limit) { g.calm += dt; g.quietRun += dt; g.quietTotal += dt; } else { g.calm = 0; g.quietRun = 0; g.bonusAt = 120; }
          this.tierStep(g, dt, cfg);
          const mult = this.streakMult(g);
          if (mult > g.mult) this.say('Quiet streak x' + mult);
          g.mult = mult;
          const ups = [['boots', 0.2, 'You got boots!'], ['cape', 0.45, 'You got a cape!'], ['helmet', 0.7, 'You got a helmet!']];
          for (const up of ups) {
            if (!g.ups[up[0]] && g.quietTotal >= up[1] * this.DEMO) { g.ups[up[0]] = true; this.say(up[2]); }
          }
          g.powerT = Math.max(0, g.powerT - dt);
          if (g.powerT <= 0) g.power = '';
          g.rate = g.power === 'SLOW-MO' ? 0.5 : 1;
          g.helmetCd = Math.max(0, g.helmetCd - dt);
        }
        startBonus(g) {
          g.bonusAt = g.quietRun + 120; g.bonusT = 20;
          // Swap everything past the right edge of the screen for the bonus room.
          const cut = Math.floor(g.cam / 8) + 34;
          if (cut < g.cols.length) g.cols.length = cut;
          g.beetles = g.beetles.filter((b) => b.x < cut * 8);
          if (g.bridge && !g.bridge.done && g.bridge.from + g.bridge.len > cut) { g.bridge = null; g.wantBridge = g.qc.state === 'on'; }
          this.say('Bonus room!');
        }
        gQuiet(g, what) {
          if (what === 'on') { if (!g.bridge || g.bridge.done) g.wantBridge = true; }
          else this.buildBridge(g);
        }
        buildBridge(g) {
          g.wantBridge = false;
          const b = g.bridge;
          if (!b || b.done) return;
          for (let k = 0; k < b.len; k++) { const cl = g.cols[b.from + k]; cl.h = 2; cl.plank = true; }
          b.done = true;
        }
        gUpdate(g, dt, cfg) {
          this.rewardsStep(g, dt, cfg);
          if (g.map > 0) {
            this.wipeStep(g, dt, cfg);
            return;
          }
          if (g.score >= this.levelAt(g.level + 1) && g.d.on && g.resp <= 0 && g.bonusT <= 0 && g.qc.state !== 'on') { this.startWipe(g); return; }
          g.ht += dt * g.rate;
          if (g.bonusT > 0) g.bonusT = Math.max(0, g.bonusT - dt);
          else if (g.quietRun >= g.bonusAt && g.resp <= 0) this.startBonus(g);
          this.genTo(g, Math.floor(g.cam / 8) + 50, cfg);
          const d = g.d;
          g.shield = Math.max(0, g.shield - dt);
          if (g.bridge && !g.bridge.done) g.bridge.ghost = g.qc.state === 'on' ? Math.min(8, Math.floor((g.qc.hold / 5) * 8)) : 0;
          g.pops = g.pops.filter((p) => (p.t -= dt) > 0);
          if (g.resp > 0) {
            g.resp -= dt;
            if (g.resp <= 0) {
              d.x = g.flagX; d.y = 144 - this.col(g, Math.floor(g.flagX / 8)).h * 8; d.vy = 0; d.vx = 0; d.on = true; g.hurt = 1.2;
              g.cam = Math.max(0, d.x - 70);
            }
            return;
          }
          g.hurt = Math.max(0, g.hurt - dt);
          g.think -= dt;
          if (g.think <= 0) {
            const b = this.brain(); g.think = b.delay;
            if (Math.random() < b.mistake) { g.move = Math.floor(Math.random() * 3); g.path = []; }
            else { const p = this.plan(g, b.depth); g.move = p.move; g.path = p.path; }
          }
          this.stepD(g, d, g.move, dt);
          if (d.bump >= 0) {
            const cl = g.cols[d.bump]; d.bump = -1;
            if (cl && !cl.boxUsed) { cl.boxUsed = true; g.coins++; this.gain(g, 10); g.pops.push({ x: Math.floor(d.x / 8) * 8 + 4, y: 144 - cl.box * 8 - 4, t: 0.6 }); }
          }
          const ci = Math.floor(d.x / 8);
          if (g.cols[ci] && g.cols[ci].flag && d.x > g.flagX + 8) { g.flagX = ci * 8 + 4; this.say('Checkpoint'); }
          // A fall costs time, not points: the dino goes back to the last flag and walks that stretch again for nothing.
          if (d.y > 150) { g.resp = 1; g.falls++; g.path = []; this.say('Back to the flag'); return; }
          const ouch = () => {
            g.hurt = 1.2; d.vy = -100; d.on = false;
            if (g.ups.helmet && g.helmetCd <= 0) { g.helmetCd = 10; this.say('Helmet saved you'); return; }
            g.ouches++; g.score -= 20; this.say('Ouch! -20');
          };
          if (g.world === 4 && g.hurt <= 0 && g.shield <= 0 && this.bubbleHit(g, d, g.ht)) ouch();
          for (const b of g.beetles) {
            if (!b.alive) continue;
            const front = this.col(g, Math.floor((b.x + b.dir * 5) / 8));
            if (front.h === 0 || 144 - front.h * 8 < b.y) b.dir *= -1;
            b.x += b.dir * g.bspeed * dt * g.rate;
            if (Math.abs(b.x - d.x) < 10 && d.y > b.y - 10 && d.y < b.y + 4) {
              if (d.vy > 40 && d.y < b.y - 3) { b.alive = false; d.vy = -120; this.gain(g, 50); this.say('Stomp! +' + 50 * g.mult); }
              else if (g.shield > 0) { b.alive = false; this.gain(g, 50); }
              else if (g.hurt <= 0) ouch();
            }
          }
          g.beetles = g.beetles.filter((b) => b.x > g.cam - 20);
          for (const k of this.coinAt(g, d)) { g.cols[k].got = true; g.coins++; this.gain(g, 10); }
          if (g.power === 'MAGNET') {
            // The magnet pulls in every coin within five columns.
            for (let k = ci - 5; k <= ci + 5; k++) {
              const cl = g.cols[k];
              if (!cl || !cl.coin || cl.got) continue;
              const cy = 144 - cl.coin * 8 - 4;
              if (Math.abs(cy - (d.y - 8)) > 56) continue;
              cl.got = true; g.coins++; this.gain(g, 10); g.pops.push({ x: k * 8 + 4, y: cy, t: 0.4 });
            }
          }
          g.cam = Math.max(g.cam, d.x - 70);
          if (d.x > g.maxX) { this.gain(g, (d.x - g.maxX) / 4); g.maxX = d.x; }
        }
        // ---- drawing ----
        gDraw(c, g) {
          const W = this.WORLDS[g.world - 1], cam = Math.round(g.cam), d = g.d;
          c.fillStyle = W.sky; c.fillRect(0, 12, 256, 132);
          c.save();
          if (this.zoom) {
            // Projector check: twice the size, the camera closer to the dino.
            const want = Math.max(12, Math.min(78, d.y - 50));
            g.camY += (want - g.camY) * 0.1;
            c.translate(0, 12); c.scale(2, 2); c.translate(-Math.round(d.x - 44 - cam), -Math.round(g.camY));
          }
          this.drawBack(c, g, W, cam);
          const i0 = Math.floor(cam / 8), T = g.ht;
          for (let i = i0; i < i0 + 34; i++) this.drawCol(c, g, W, i, i * 8 - cam, T);
          for (const b of g.beetles) if (b.alive) this.spr(c, this.BEETLE, b.x - 4 - cam, b.y - 4, b.dir > 0);
          for (const p of g.pops) { c.fillStyle = '#F8B800'; c.fillRect(p.x - 2 - cam, p.y - 3 - (0.6 - p.t) * 20, 4, 6); }
          if (g.resp <= 0 && !(g.hurt > 0 && this.blink(8))) {
            const frame = d.on ? (g.move === 2 && Math.abs(d.vx) < 5 ? 0 : Math.floor(g.t * 10) % 2) : 1;
            this.drawCape(c, d.x - 8 - cam, d.y - 13, g);
            this.dinoFace(c, d.x - 8 - cam, d.y - 13, frame, g);
            this.drawGear(c, d.x - 8 - cam, d.y - 13, frame, g);
            if (g.power === 'STAR' || g.shield > 0) { c.fillStyle = this.blink(4) ? '#F8B800' : '#FCFCFC'; c.fillRect(d.x - 10 - cam, d.y - 16, 2, 2); c.fillRect(d.x + 8 - cam, d.y - 10, 2, 2); c.fillRect(d.x - 2 - cam, d.y - 18, 2, 2); }
          }
          c.restore();
          this.drawRewards(c, g);
        }
        // Rewards on screen: the streak multiplier on the left, the power-up and its seconds on the right.
        drawCape(c, x, y, g) {
          if (!g.ups.cape) return;
          x = Math.round(x); y = Math.round(y);
          const flap = Math.floor(g.t * 8) % 2;
          c.fillStyle = '#F83800'; c.fillRect(x - 1, y + 5, 5, 5 + flap); c.fillRect(x - 3 + flap, y + 7, 2, 4);
        }
        drawGear(c, x, y, frame, g) {
          x = Math.round(x); y = Math.round(y);
          if (g.ups.boots) this.spr(c, [this.LEGS[frame].replace(/D/g, 'R')], x, y + 12);
          if (g.ups.helmet) {
            c.fillStyle = g.helmetCd > 0 ? '#7C7C7C' : '#BCBCBC'; c.fillRect(x + 10, y - 2, 6, 2);
            c.fillStyle = '#7C7C7C'; c.fillRect(x + 10, y, 6, 1);
          }
        }
        drawBack(c, g, W, cam) {
          if (g.world === 1 || g.world === 3) {
            for (let i = 0; i < 4; i++) {
              const x = ((i * 90 - Math.round(cam * 0.2)) % 360 + 360) % 360 - 60;
              for (let s = 0; s < 6; s++) { const w = 16 + s * 8; c.fillStyle = W.hill; c.fillRect(x + (56 - w) / 2, 104 + s * 4, w, 4); }
            }
            if (g.world === 3) { c.fillStyle = '#FCFCFC'; c.fillRect(200, 22, 14, 14); c.fillStyle = '#F8B800'; c.fillRect(202, 24, 10, 10); }
            for (let i = 0; i < 3 && g.world === 1; i++) {
              const x = ((i * 110 - Math.round(cam * 0.1)) % 330 + 330) % 330 - 30, y = 26 + (i % 2) * 12;
              c.fillStyle = '#FCFCFC'; c.fillRect(x + 4, y, 12, 2); c.fillRect(x + 2, y + 2, 18, 2); c.fillRect(x, y + 4, 24, 4);
            }
          } else {
            c.fillStyle = W.hill;
            for (let i = 0; i < 12; i++) { const x = ((i * 29 - Math.round(cam * 0.3)) % 348 + 348) % 348 - 40, h = 6 + (i * 7) % 14; for (let k = 0; k < h; k += 2) c.fillRect(x + Math.floor(k / 4), 12 + k, Math.max(1, 6 - Math.floor(k / 2.5)), 2); }
          }
        }
        drawCol(c, g, W, i, x, T) {
          const cl = this.col(g, i);
          if (cl.bonus) {
            c.fillStyle = '#24188C'; c.fillRect(x, 12, 8, 132);
            c.fillStyle = '#FCFCFC'; c.fillRect(x + (i * 5) % 7, 20 + (i * 13) % 60, 1, 1);
          }
          if (cl.h > 0) {
            const top = 144 - cl.h * 8;
            if (cl.plank) { c.fillStyle = '#AC7C00'; c.fillRect(x, top, 8, 4); c.fillStyle = '#503000'; c.fillRect(x + 7, top, 1, 4); c.fillRect(x, top + 4, 8, 1); }
            else {
              c.fillStyle = W.ground; c.fillRect(x, top, 8, 144 - top);
              c.fillStyle = W.top; c.fillRect(x, top, 8, 3);
              c.fillStyle = W.dot;
              if (i % 3 === 0) c.fillRect(x + 2, top + 6, 2, 1);
              if (i % 4 === 1) c.fillRect(x + 5, top + 12, 2, 1);
              if (cl.h > 2) { c.fillRect(x, top + 15, 8, 1); c.fillRect(x + 7, top + 3, 1, 12); }
              if (g.world === 2 && i % 5 === 0) { c.fillStyle = '#FCFCFC'; c.fillRect(x + 1, top + 1, 3, 1); }
            }
            if (cl.spring) {
              c.fillStyle = '#F83800'; c.fillRect(x, top - 3, 8, 2);
              c.fillStyle = '#BCBCBC'; c.fillRect(x + 2, top - 1, 4, 1);
            }
            if (cl.flag) {
              const got = g.flagX >= i * 8;
              c.fillStyle = '#FCFCFC'; c.fillRect(x + 3, top - 22, 1, 22);
              c.fillStyle = got ? '#F8B800' : '#F83800'; c.fillRect(x + 4, top - 22, 7, 5);
            }
          }
          if (cl.bridge && !cl.plank && g.bridge && !g.bridge.done) {
            const k = i - g.bridge.from;
            // Filled-in planks are wood; the rest are dotted outlines until the class has held the quiet.
            if (k < g.bridge.ghost) { c.fillStyle = '#AC7C00'; c.fillRect(x, 128, 8, 4); c.fillStyle = '#503000'; c.fillRect(x + 7, 128, 1, 4); }
            else { c.fillStyle = this.blink(1) ? '#FCFCFC' : '#383838'; c.fillRect(x, 128, 2, 1); c.fillRect(x + 4, 128, 2, 1); c.fillRect(x, 131, 2, 1); c.fillRect(x + 4, 131, 2, 1); }
            if (k === 0 && g.qc.state === 'on') this.text(c, 'SHH', x + 18, 112, '#FCFCFC');
          }
          if (cl.lava) { c.fillStyle = '#F83800'; c.fillRect(x, 138, 8, 6); c.fillStyle = '#FCA044'; c.fillRect(x + ((i + Math.floor(T * 4)) % 6), 138, 2, 1); }
          if (cl.bub >= 0) {
            const by = this.bubbleY(cl, T);
            if (by < 140) { c.fillStyle = '#F83800'; c.fillRect(x + 1, by - 4, 6, 8); c.fillStyle = '#FCA044'; c.fillRect(x + 2, by - 3, 3, 3); }
          }
          if (cl.lift) {
            const top = Math.round(this.liftTop(cl, T));
            c.fillStyle = W.plat; c.fillRect(x, top, 8, 5);
            c.fillStyle = W.platTop; c.fillRect(x, top, 8, 1);
          }
          if (cl.p) {
            const top = 144 - cl.p * 8;
            c.fillStyle = W.plat; c.fillRect(x, top, 8, 6);
            c.fillStyle = W.platTop; c.fillRect(x, top, 8, 1);
            c.fillStyle = '#383838'; c.fillRect(x + 7, top + 1, 1, 5);
          }
          if (cl.box) {
            const top = 144 - cl.box * 8;
            c.fillStyle = cl.boxUsed ? '#7C7C7C' : '#F8B800'; c.fillRect(x, top, 8, 6);
            c.fillStyle = cl.boxUsed ? '#383838' : '#881400'; c.fillRect(x, top + 5, 8, 1); c.fillRect(x + 7, top, 1, 6);
            if (!cl.boxUsed) { c.fillStyle = '#FCFCFC'; c.fillRect(x + 3, top + 1, 2, 3); }
          }
          if (cl.coin && !cl.got) {
            const cy = 144 - cl.coin * 8 - 4;
            c.fillStyle = '#F8B800'; c.fillRect(x + 2, cy - 3, 4, 6);
            c.fillStyle = '#FCFCFC'; c.fillRect(x + 3, cy - 2, 1, 3);
          }
        }
        // The dino shows the brain's focus. Calm: a smile and rosy cheek. Flustered: wide eye, sweat drops and a "?!" bubble.
        dinoFace(c, x, y, frame, g) {
          this.dino(c, x, y, frame);
          const f = this.focus;
          x = Math.round(x); y = Math.round(y);
          if (f >= 0.75) {
            c.fillStyle = '#F878F8'; c.fillRect(x + 11, y + 3, 1, 1);
            c.fillStyle = '#3C1CA4'; c.fillRect(x + 12, y + 4, 1, 1); c.fillRect(x + 13, y + 5, 2, 1);
          } else if (f < 0.5) {
            c.fillStyle = '#FCFCFC'; c.fillRect(x + 12, y + 1, 2, 2);
            c.fillStyle = '#000000'; c.fillRect(x + 13, y + 2, 1, 1);
            const bob = Math.floor(g.t * 6) % 3;
            c.fillStyle = '#A4E4FC'; c.fillRect(x + 8 - bob, y - 2 + bob, 1, 2); c.fillRect(x + 16 + bob, y + bob, 1, 2);
            c.fillStyle = '#FCFCFC'; c.fillRect(x + 4, y - 14, 20, 11); c.fillRect(x + 8, y - 3, 3, 2);
            c.font = '8px "Press Start 2P", monospace'; c.textBaseline = 'top';
            c.fillStyle = '#F83800'; c.fillText('?!', x + 6, y - 12);
          } else {
            const bob = Math.floor(g.t * 4) % 2;
            c.fillStyle = '#A4E4FC'; c.fillRect(x + 16, y + bob, 1, 2);
          }
        }
        // Arcade intro screen: the world, its name and the dino, with the level-ups it has so far.
        arcInit() {
          this.CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';
          this.MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
          this.ROWCOL = ['#F8B800', '#FCFCFC', '#3CBCFC', '#F878F8', '#B8F818', '#FCA044'];
          this.store = this.loadStore();
          this.arc = { screen: 'boot', t: 0, phase: -1, entry: [0, 0, 0], slot: 0, newRow: -1, result: null, credit: 0 };
        }
        pace(g) { return g.t > 5 ? Math.max(0, Math.round(g.score / (g.t / 60))) : 0; }
        hiText(g) { return 'PACE ' + this.pace(g); }
        startDemo() { this.feed = () => 22; this.reset(); }
        // The teacher's Start is the coin and the start button in one: coin drop, PLAYER 1 screen, READY!, go.
        go(screen) {
          const a = this.arc;
          a.screen = screen; a.t = 0; a.phase = -1;
          this.setState({ screen: screen });
          if (screen === 'entry' && this.keyEl) this.keyEl.focus();
        }
        // ---- drawing (the whole 286 x 144 screen) ----
        big(c, s, y, col, size) {
          c.save(); c.scale(size, size);
          this.text(c, s, (this.W / 2) / size - s.length * 4, y / size, col);
          c.restore();
        }
        center(c, s, y, col) { this.text(c, s, this.W / 2 - s.length * 4, y, col); }
        get TITLE() { return 'DINO QUEST'; }
        get TAGLINE() { return ['THE QUIETER THE ROOM,', 'THE BETTER I PLAY']; }
        // Power-on, like a cabinet switched on in the morning: colour bars, then the memory check.
        // The coin drops: CREDIT 1, then PLAYER 1 START flashes.
        // The intro screen the old platformers showed before each life: who is playing, which world, the hero.
        drawTable(c, fresh) {
          const rows = this.rows(), shift = this.calm ? 0 : Math.floor(performance.now() / 300);
          this.center(c, 'HIGH SCORES', 4, '#F8B800');
          this.text(c, 'RANK CLASS  PACE   DATE', 16, 17, '#7C7C7C');
          const ranks = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH', '9TH', '10TH'];
          for (let i = 0; i < 10; i++) {
            const r = rows[i], y = 28 + i * 9;
            if (i === fresh && !this.blink(2)) continue;
            const col = i === fresh ? '#FCFCFC' : this.ROWCOL[(i + shift) % this.ROWCOL.length];
            this.text(c, ranks[i], 16, y, r ? col : '#383838');
            this.text(c, r ? r.cls : '---', 56, y, r ? col : '#383838');
            this.text(c, r ? String(r.ppm).padStart(5, ' ') : '    -', 104, y, r ? col : '#383838');
            this.text(c, r ? r.date : '', 168, y, r ? col : '#383838');
          }
        }
        drawTimeUp(c) {
          const a = this.arc, r = a.result;
          if (a.t < 2) { this.big(c, 'TIME UP!', 52, '#F8B800', 3); return; }
          this.center(c, 'CLASS PACE', 14, '#FCFCFC');
          this.big(c, String(r.ppm), 30, '#F8B800', 4);
          this.center(c, 'POINTS A MINUTE', 70, '#FCFCFC');
          this.center(c, r.score.toLocaleString('en-US') + ' POINTS IN ' + Math.max(1, Math.round(r.mins)) + ' MIN', 86, '#BCBCBC');
          if (!r.ranked) this.center(c, 'MIC WAS OFF: NOT RANKED', 112, '#FCA044');
          if (a.t > 3.5 && this.qualifies(r.ppm) && this.blink(2)) this.center(c, 'NEW HIGH SCORE!', 112, '#FCA044');
        }
        drawEntry(c) {
          const a = this.arc;
          if (this.blink(2)) this.center(c, 'NEW HIGH SCORE!', 6, '#FCA044');
          this.center(c, 'ENTER YOUR CLASS', 20, '#FCFCFC');
          this.center(c, 'PACE ' + a.result.ppm, 32, '#F8B800');
          const x0 = this.W / 2 - 70;
          for (let i = 0; i < 3; i++) {
            const x = x0 + i * 36, on = a.slot === i, ch = this.CHARS[a.entry[i]];
            c.save(); c.scale(3, 3); this.text(c, ch === ' ' ? '_' : ch, x / 3, 56 / 3, on ? '#F8B800' : '#FCFCFC'); c.restore();
            c.fillStyle = on && this.blink(2) ? '#F8B800' : '#7C7C7C'; c.fillRect(x - 2, 84, 28, 2);
            if (on) { c.fillStyle = '#F8B800'; c.fillRect(x + 9, 48, 6, 2); c.fillRect(x + 10, 46, 4, 2); c.fillRect(x + 11, 44, 2, 2); c.fillRect(x + 9, 90, 6, 2); c.fillRect(x + 10, 92, 4, 2); c.fillRect(x + 11, 94, 2, 2); }
          }
          this.drawEntryArrows(c);
          const endOn = a.slot === 3;
          this.text(c, 'END', x0 + 112, 66, endOn && this.blink(2) ? '#F8B800' : endOn ? '#FCFCFC' : '#7C7C7C');
          this.center(c, 'CLASS NAME, NOT A STUDENT NAME', 108, '#FCFCFC');
          this.center(c, LETTER_HINT, 124, '#7C7C7C');
        }
        // ---- Timr: everything below joins the game to the timer, the Voice bar and the page ----
        constructor(host) {
            this.host = host;
            this.state = { diff: 'Medium' };
            this.calm = false;
            this.limitShown = 0;
            this.lastLeft = 0;
            this.heardFor = 0;
            this.hearing = false;
            this.shownScreen = '';
            this.keyWindows = new WeakSet();
            this.DEMO = 600;
            this.setup();
            this.arcInit();
            this.buf = document.createElement('canvas');
            this.buf.width = this.W;
            this.buf.height = this.H;
            this.ctx = this.buf.getContext('2d');
            this.cv = document.createElement('canvas');
            this.out = this.cv.getContext('2d');
            this.buildLayer();
            this.setLimit(Number(readSaved(LIMIT_KEY)) || LIMIT_START);
            this.startDemo();
            this.go('attract');
        }

        setState(change, done) {
            Object.assign(this.state, change);
            if (done) done();
        }

        // ---- saved scores: one table for each teacher, in this browser only ----
        loadStore() {
            let saved = null;
            try { saved = JSON.parse(readSaved(SCORES_KEY) || 'null'); } catch (e) { /* unreadable: start again */ }
            return scores.clean(saved);
        }
        saveStore() { writeSaved(SCORES_KEY, JSON.stringify(this.store)); }
        rows() { return this.store.tables[this.store.teacher] || []; }
        // Without the microphone nobody measured the quiet, so the run isn't ranked.
        get ranked() { return this.heardFor >= this.g.t * 0.8; }
        qualifies(pace) { return this.arc.result.ranked && scores.qualifies(this.rows(), pace); }
        pickTeacher(name) {
            const teacher = String(name).trim().slice(0, NAME_LENGTH);
            if (!teacher) return;
            if (!this.store.teachers.includes(teacher)) {
                this.store.teachers.push(teacher);
                this.store.tables[teacher] = [];
            }
            this.store.teacher = teacher;
            this.arc.newRow = -1;
            this.saveStore();
        }
        clearScores() {
            this.store.tables[this.store.teacher] = [];
            this.arc.newRow = -1;
            this.saveStore();
        }
        saveEntry() {
            const arc = this.arc;
            const name = arc.entry.map(index => this.CHARS[index]).join('').trim();
            const now = new Date();
            const row = { cls: name || '---', ppm: arc.result.ppm, score: arc.result.score, mins: arc.result.mins, date: this.MONTHS[now.getMonth()] + ' ' + now.getDate() };
            const rows = scores.insert(this.rows(), row);
            this.store.tables[this.store.teacher] = rows;
            this.saveStore();
            arc.newRow = rows.indexOf(row);
            this.go('table');
            this.host.announce(`${row.cls} saved at number ${arc.newRow + 1} with ${row.ppm} points a minute.`);
        }

        // ---- the noise limit: the arrow beside VOL ----
        setLimit(value) {
            const limit = Math.max(30, Math.min(80, Math.round(value / 5) * 5));
            this.DIFFS.Medium.limit = limit;
            this.slider.setAttribute('aria-valuenow', String(limit));
            writeSaved(LIMIT_KEY, String(limit));
        }

        // ---- the timer is the only clock ----
        startGame() {
            this.reset();
            this.heardFor = 0;
            this.go('play');
            this.say('Level 2 at ' + this.levelAt(2).toLocaleString('en-CA') + ' points');
            this.g.msgT = 3;
            this.host.gameStarted();
        }
        toTitle() {
            this.startDemo();
            this.go('attract');
        }
        // Start plays, pause freezes, reset goes back to the title, zero is TIME UP.
        // Returns false while the game should hold still.
        followTimer(timer) {
            const playing = this.arc.screen === 'play';
            // The time left only goes up when the teacher resets or picks a new length.
            const startedOver = timer.remainingMs > this.lastLeft + 1500;
            this.lastLeft = timer.remainingMs;
            if (timer.running && (!playing || startedOver)) this.startGame();
            else if (!timer.running && playing) {
                if (timer.remainingMs <= 0) {
                    this.DEMO = this.g.t;
                    return true;
                }
                if (timer.remainingMs < timer.initialSeconds * 1000) return false;
                this.toTitle();
                this.host.gameEnded();
            }
            // Read from the timer every frame, so skipped frames never leave the game behind.
            if (timer.running) this.DEMO = this.g.t + timer.remainingMs / 1000 + 1;
            return true;
        }
        // The Voice bar's loudness, moved so "too loud" is the teacher's red line
        // while the arrow sits where it starts.
        listen(dt) {
            const room = this.host.noise();
            this.hearing = room !== null;
            if (this.hearing) {
                const level = Math.min(100, room.level * LIMIT_START / room.red);
                this.feed = () => level;
                this.heardFor += dt;
                return;
            }
            this.feed = () => 22;
            // No quiet challenges that nobody can win or lose.
            if (this.g.qc.state === 'wait') this.g.qc.next = Math.max(this.g.qc.next, this.g.t + 5);
        }
        noiseStep(dt) { this.level += (this.feed(this.g.t) - this.level) * Math.min(1, dt * 4); }
        arcStep(dt) {
            const arc = this.arc;
            arc.t += dt;
            if (arc.screen === 'attract') {
                // Two start screens take turns: the title with the top 3, then the dino playing.
                const phase = this.calm || arc.t % 20 < 10 ? 0 : 2;
                if (phase === 2 && arc.phase !== 2) this.startDemo();
                arc.phase = phase;
                if (phase === 2) this.update(dt);
            } else if (arc.screen === 'play') {
                this.listen(dt);
                this.update(dt);
                if (!this.g.over) return;
                arc.result = { score: this.g.score, mins: this.g.t / 60, ppm: scores.perMinute(this.g.score, this.g.t), ranked: this.ranked };
                this.go('timeup');
                this.host.gameEnded();
                this.host.announce(`Class pace: ${arc.result.ppm} points a minute.`);
            } else if (arc.screen === 'timeup' && arc.t > 6.5) {
                if (this.qualifies(arc.result.ppm)) {
                    const blank = this.CHARS.length - 1;
                    arc.entry = [blank, blank, blank];
                    arc.slot = 0;
                    this.go('entry');
                    this.host.announce('New high score! Type your class name, up to three letters or numbers, then press Enter.');
                } else {
                    arc.newRow = -1;
                    this.go('table');
                }
            } else if (arc.screen === 'table' && arc.t > 15) {
                this.toTitle();
            }
        }
        get onGameScreen() { return this.arc.screen === 'play'; }

        // ---- typing the class name ----
        onKey(event) {
            if (!this.showing || event.metaKey || event.ctrlKey || event.altKey) return;
            const target = event.target;
            if (target.closest && target.closest('dialog, [role="dialog"], input, select')) return;
            if (this.arc.screen === 'attract' && event.key === 'Enter' && target === target.ownerDocument.body) {
                event.preventDefault();
                this.host.start();
                return;
            }
            if (this.arc.screen !== 'entry') return;
            const onButton = target.tagName === 'BUTTON';
            if (event.key === 'Tab' || (onButton && (event.key === 'Enter' || event.key === ' '))) return;
            // Timr's own R, F and Space must not fire while a class name is typed.
            event.preventDefault();
            event.stopImmediatePropagation();
            this.entryKey(event.key);
        }
        entryKey(key) {
            const arc = this.arc;
            const letter = key.length === 1 ? this.CHARS.indexOf(key.toUpperCase()) : -1;
            if (letter >= 0 && arc.slot < 3) {
                arc.entry[arc.slot] = letter;
                arc.slot++;
                return;
            }
            if (key === 'ArrowUp' || key === 'ArrowDown') this.turnLetter(arc.slot, key === 'ArrowUp' ? 1 : -1);
            else if (key === 'ArrowRight') arc.slot = Math.min(3, arc.slot + 1);
            else if (key === 'ArrowLeft') arc.slot = Math.max(0, arc.slot - 1);
            else if (key === 'Backspace') {
                arc.slot = Math.max(0, arc.slot - 1);
                arc.entry[arc.slot] = this.CHARS.length - 1;
            } else if (key === 'Enter') this.saveEntry();
        }
        turnLetter(slot, step) {
            if (slot > 2) return;
            const count = this.CHARS.length;
            this.arc.slot = slot;
            this.arc.entry[slot] = (this.arc.entry[slot] + step + count) % count;
            const letter = this.CHARS[this.arc.entry[slot]];
            this.host.announce(`Letter ${slot + 1}: ${letter === ' ' ? 'blank' : letter}`);
        }

        // ---- the real buttons and slider, laid over the drawing ----
        buildLayer() {
            const layer = document.createElement('div');
            layer.id = 'arcade-layer';
            const slider = document.createElement('div');
            slider.id = 'arcade-limit';
            slider.tabIndex = 0;
            slider.title = 'Drag to set how loud is too loud';
            const about = { role: 'slider', 'aria-orientation': 'vertical', 'aria-label': 'Noise limit', 'aria-valuemin': '30', 'aria-valuemax': '80' };
            Object.entries(about).forEach(([name, value]) => slider.setAttribute(name, value));
            layer.append(slider);
            this.entryButtons = [];
            const addButton = (label, box, press) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'arcade-key';
                button.setAttribute('aria-label', label);
                button.addEventListener('click', press);
                layer.append(button);
                this.entryButtons.push({ button, box });
            };
            for (let slot = 0; slot < 3; slot++) {
                const left = this.W / 2 - 74 + slot * 36;
                addButton(`Letter ${slot + 1}: next`, [left, 38, 34, 16], () => this.turnLetter(slot, 1));
                addButton(`Letter ${slot + 1}: back`, [left, 87, 34, 16], () => this.turnLetter(slot, -1));
            }
            addButton('Save class name', [this.W / 2 + 36, 56, 36, 28], () => this.saveEntry());
            this.layer = layer;
            this.slider = slider;
            this.wireSlider();
        }
        wireSlider() {
            const slider = this.slider;
            const change = limit => {
                this.setLimit(limit);
                this.limitShown = performance.now() + 1500;
            };
            const follow = event => {
                const box = slider.getBoundingClientRect();
                const bar = this.volBar();
                const row = 22 + (event.clientY - box.top) / box.height * (bar.bottom - 16);
                change((bar.bottom - row) / bar.pitch * 10);
            };
            slider.addEventListener('pointerdown', event => {
                slider.setPointerCapture(event.pointerId);
                follow(event);
            });
            slider.addEventListener('pointermove', event => {
                if (slider.hasPointerCapture(event.pointerId)) follow(event);
            });
            slider.addEventListener('keydown', event => {
                const now = this.cfg.limit;
                const next = { ArrowUp: now + 5, ArrowRight: now + 5, ArrowDown: now - 5, ArrowLeft: now - 5, Home: 30, End: 80 }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                change(next);
            });
        }
        // The layer follows the canvas, which moves into the pop-out and back.
        followCanvas(doc) {
            if (this.layer.parentNode !== doc.body) doc.body.append(this.layer);
            const view = doc.defaultView;
            if (!view || this.keyWindows.has(view)) return;
            this.keyWindows.add(view);
            view.addEventListener('keydown', event => this.onKey(event), true);
        }

        // ---- drawing: a small picture in self.cv, then blown up onto Timr's canvas ----
        draw(target, width, height, dt) {
            const timer = this.host.timer();
            this.calm = timer.calm;
            this.showing = timer.showing;
            this.followCanvas(target.canvas.ownerDocument);
            if (!timer.showing) {
                this.drawBackdrop(target, width, height, dt);
                return;
            }
            if (this.followTimer(timer)) this.arcStep(dt);
            // On a small screen Timr's corner buttons would cover the pace, so it moves under the score.
            const inMainPage = target.canvas.ownerDocument === document;
            this.paceLow = inMainPage && 236 * width / this.W > width - 280;
            const size = this.paint(width, height);
            this.blit(target, width, height, size);
            this.placeParts(timer, size);
        }
        // Behind the stopwatch, the clock and Voice level: the dino playing, dimmed, with no words.
        drawBackdrop(target, width, height, dt) {
            if (this.arc.screen !== 'attract') {
                this.toTitle();
                this.host.gameEnded();
            }
            if (!this.calm) this.update(dt);
            if (this.g.over) this.startDemo();
            this.blit(target, width, height, this.paintDemo(width, height));
            target.fillStyle = 'rgba(0, 0, 0, 0.5)';
            target.fillRect(0, 0, width, height);
            this.layer.hidden = true;
            this.host.place(null);
        }
        // Same width always; taller windows get more sky, wider ones get black sides.
        sizeFor(width, height, across) {
            const tall = Math.max(this.H, Math.round(across * height / width));
            const scale = height / tall;
            const scaleX = height / width < this.H / across ? scale : width / across;
            if (this.cv.width !== across || this.cv.height !== tall) {
                this.cv.width = across;
                this.cv.height = tall;
            }
            this.out.imageSmoothingEnabled = false;
            return { across, tall, scaleX, scaleY: scale, left: (width - across * scaleX) / 2 };
        }
        blit(target, width, height, size) {
            target.fillStyle = '#000000';
            target.fillRect(0, 0, width, height);
            target.imageSmoothingEnabled = false;
            target.drawImage(this.cv, size.left, 0, size.across * size.scaleX, height);
        }
        paint(width, height) {
            const arc = this.arc;
            if (arc.screen === 'attract' && arc.phase === 2) return this.paintDemo(width, height, true);
            const size = this.sizeFor(width, height, this.W);
            const c = this.out;
            const extra = size.tall - this.H;
            c.fillStyle = '#000000';
            c.fillRect(0, 0, this.W, size.tall);
            if (arc.screen === 'attract') this.paintTitle(c, size.tall);
            else if (arc.screen === 'play') {
                this.render();
                c.drawImage(this.buf, 0, 12, 256, 1, 0, 12, 256, extra);
                c.drawImage(this.buf, 0, 12, 256, 132, 0, 12 + extra, 256, 132);
                this.overlay(c, this.g);
            } else {
                this.ctx.fillStyle = '#000000';
                this.ctx.fillRect(0, 0, this.W, this.H);
                if (arc.screen === 'timeup') this.drawTimeUp(this.ctx);
                else if (arc.screen === 'entry') this.drawEntry(this.ctx);
                else this.drawTable(this.ctx, arc.newRow);
                c.drawImage(this.buf, 0, extra);
            }
            return size;
        }
        // Only the game, edge to edge. Nobody is playing, so no score, pace or volume bar.
        paintDemo(width, height, label) {
            const size = this.sizeFor(width, height, this.PW);
            const c = this.out;
            const sky = size.tall - 132;
            this.render();
            c.drawImage(this.buf, 0, 12, 256, 1, 0, 0, 256, sky);
            c.drawImage(this.buf, 0, 12, 256, 132, 0, sky, 256, 132);
            if (this.g.map > 0) this.drawWipe(c, this.g, size.tall);
            if (label) this.text(c, 'DEMO', 6, 16, '#FCFCFC');
            return size;
        }
        paintTitle(c, tall) {
            // The dino hops about behind the words, so it never covers the time or the scores.
            this.hopAbout(c, tall);
            const rows = this.rows().slice(0, 3);
            const twice = (words, x, y, colour) => { c.save(); c.scale(2, 2); this.text(c, words, x / 2, y / 2, colour); c.restore(); };
            // Halfway between the bottom of the time (row 44) and the bottom of the screen.
            const middle = high => 2 * Math.round((44 + (tall - 44 - high) / 2) / 2);
            if (!rows.length) {
                const top = middle(55);
                this.big(c, this.TITLE, top, '#9878F8', 3);
                this.center(c, this.TAGLINE[0], top + 36, '#FCFCFC');
                this.center(c, this.TAGLINE[1], top + 47, '#FCFCFC');
                return;
            }
            const step = tall >= 156 ? 20 : 18;
            const first = step + 4;
            const top = middle(first + step * (rows.length - 1) + 14);
            this.big(c, this.TITLE, top, '#9878F8', 2);
            const wide = Math.max(...rows.map(row => row.cls.trim().length)) * 16;
            const left = Math.round((this.W - (28 + wide + 24 + 64)) / 2);
            rows.forEach((row, index) => {
                const y = top + first + index * step;
                const colour = index === 0 ? '#F8B800' : '#FCFCFC';
                twice(String(index + 1), left, y, colour);
                twice(row.cls.trim(), left + 28, y, colour);
                twice(String(row.ppm).padStart(4, ' '), left + 28 + wide + 24, y, colour);
            });
        }
        // One hop after another to a new spot along the bottom: mostly small, now and then right up past the scores.
        hopAbout(c, tall) {
            const floor = tall - 28;
            if (this.calm) {
                c.save(); c.translate(20, floor); c.scale(2, 2); this.dino(c, 0, 0, 0); c.restore();
                return;
            }
            const now = performance.now();
            const hop = this.hop || (this.hop = { from: 20, to: 20, up: 0, start: now, time: 0.1, rest: 0 });
            let t = (now - hop.start) / 1000;
            if (t > hop.time + hop.rest) {
                const here = hop.to;
                const big = Math.random() < 0.4;
                let next = here + (Math.random() < 0.5 ? -1 : 1) * (big ? 60 + Math.random() * 90 : 25 + Math.random() * 35);
                if (next < 6 || next > this.W - 38) next = here - (next - here);
                hop.from = here;
                hop.to = Math.max(6, Math.min(this.W - 38, next));
                hop.up = big ? 60 + Math.random() * 35 : 12 + Math.random() * 14;
                hop.time = big ? 1.25 : 0.6;
                hop.rest = Math.random() < 0.3 ? 0.5 : 0.08;
                hop.start = now;
                t = 0;
            }
            const p = Math.min(1, t / hop.time);
            const x = hop.from + (hop.to - hop.from) * p;
            const y = floor - 4 * hop.up * p * (1 - p);
            if (hop.to !== hop.from) hop.flip = hop.to < hop.from;
            c.save(); c.translate(Math.round(x), Math.round(y)); c.scale(2, 2); this.dino(c, 0, 0, p < 1 ? 1 : 0, hop.flip); c.restore();
        }
        // Ten blocks down the side, from under VOL to just above the bottom edge.
        volBar() {
            const bottom = this.cv.height - 8;
            return { bottom, pitch: Math.floor((bottom - 28) / 10) };
        }
        drawHud() {}
        drawRewards() {}
        // Score, pace, volume and messages, kept clear of Timr's digits (rows 16 to 44).
        overlay(c, g) {
            const tall = this.cv.height;
            const limit = this.cfg.limit;
            this.text(c, 'SC ' + String(Math.max(0, Math.round(g.score))).padStart(6, '0'), 3, 2, '#FCFCFC');
            if (this.paceLow) { c.fillStyle = '#000000'; c.fillRect(0, 12, this.hiText(g).length * 8 + 6, 13); }
            this.text(c, this.hiText(g), this.paceLow ? 3 : 161, this.paceLow ? 15 : 2, '#F8B800');
            this.text(c, 'VOL', 259, 18, '#BCBCBC');
            // Blocks above the arrow light up exactly when the class is over the limit, so the bar and TOO LOUD! agree.
            const bar = this.volBar();
            const under = Math.floor(limit / 10);
            const near = Math.round(this.level / 10);
            let lit = this.level > limit ? Math.max(under + 1, near) : Math.min(under, near);
            if (!this.hearing) lit = 0;
            for (let i = 0; i < 10; i++) {
                c.fillStyle = i < lit ? (i >= under ? '#FCA044' : '#0078F8') : '#383838';
                c.fillRect(266, bar.bottom - (i + 1) * bar.pitch + 1, 12, bar.pitch - 1);
            }
            const line = Math.round(bar.bottom - limit / 10 * bar.pitch);
            const setting = performance.now() < this.limitShown;
            c.fillStyle = setting ? '#F8B800' : '#FCFCFC';
            for (let k = 0; k < 5; k++) c.fillRect(258 + k, line - 4 + k, 1, 9 - k * 2);
            c.fillRect(263, line, 17, 1);
            if (g.map > 0) { this.drawWipe(c, g, tall); return; }
            if (g.mult > 1) this.text(c, 'x' + g.mult, 4, this.paceLow ? 28 : 16, g.mult === 4 && this.blink(2) ? '#FCFCFC' : '#F8B800');
            if (g.power) (g.power + ' ' + Math.ceil(g.powerT)).split(' ').forEach((word, k) => this.text(c, word, 252 - word.length * 8, 16 + k * 10, '#FCFCFC'));
            const banner = (words, y, colour) => {
                const wide = words.length * 8 + 8;
                c.fillStyle = '#000000';
                c.fillRect(128 - wide / 2, y, wide, 13);
                this.text(c, words, 128 - wide / 2 + 4, y + 3, colour);
            };
            if (setting) { banner('NOISE LIMIT ' + limit, 48, '#F8B800'); return; }
            const q = g.qc;
            const quiet = q.state === 'on';
            if (quiet) {
                c.fillStyle = '#000000'; c.fillRect(8, 48, 240, 13);
                this.text(c, 'SHH! QUIET 5 SEC', 12, 51, this.blink(2) ? '#F8B800' : '#FCFCFC');
                for (let i = 0; i < 5; i++) { c.fillStyle = i < Math.floor(q.hold) ? '#F8B800' : '#383838'; c.fillRect(160 + i * 16, 51, 13, 7); }
            }
            const row = quiet ? 62 : 48;
            if (g.loud) { if (this.blink(2)) banner('TOO LOUD!', row, '#FCA044'); }
            else if (g.msgT > 0) banner(g.msg, row, '#FCFCFC');
            else if (g.bonusT > 0) banner('BONUS ROOM ' + Math.ceil(g.bonusT), row, '#F8B800');
            else if (!this.hearing) banner('MIC OFF: NO HIGH SCORE', row, '#FCA044');
        }
        drawEntryArrows(c) {
            const left = this.W / 2 - 70;
            c.fillStyle = '#7C7C7C';
            for (let slot = 0; slot < 3; slot++) {
                if (slot === this.arc.slot) continue;
                const x = left + slot * 36;
                c.fillRect(x + 9, 48, 6, 2); c.fillRect(x + 10, 46, 4, 2); c.fillRect(x + 11, 44, 2, 2);
                c.fillRect(x + 9, 90, 6, 2); c.fillRect(x + 10, 92, 4, 2); c.fillRect(x + 11, 94, 2, 2);
            }
        }
        // Under reduced motion nothing flashes. (8 is the dino's flicker after a bump: it stays solid.)
        blink(hz) {
            if (this.calm) return hz !== 8;
            return Math.floor(performance.now() / (500 / hz)) % 2 === 0;
        }

        // Lines the digits, the arrow and the letter buttons up with the drawing.
        placeParts(timer, size) {
            const { tall, scaleX, scaleY, left } = size;
            const arc = this.arc;
            const starting = arc.screen === 'attract';
            const card = !this.onGameScreen;
            const spot = (element, [x, y, wide, high]) => {
                const where = `left:${left + x * scaleX}px;top:${y * scaleY}px;width:${wide * scaleX}px;height:${high * scaleY}px`;
                if (element.dataset.where === where) return;
                element.dataset.where = where;
                element.style.cssText = where;
            };
            this.layer.hidden = false;
            this.slider.hidden = card;
            if (!card) spot(this.slider, [256, 22, 30, this.volBar().bottom - 16]);
            const typing = arc.screen === 'entry';
            const down = tall - this.H;
            this.entryButtons.forEach(({ button, box }) => {
                button.hidden = !typing;
                if (typing) spot(button, [box[0], box[1] + down, box[2], box[3]]);
            });
            // Digits: tops on row 16, 28 rows tall, centred over the play area. Share Tech Mono's figures are
            // 0.756 of the font size and start 0.095 down. Hour-long times shrink to fit.
            const font = Math.min(28 / 0.756, 110 / (timer.text.length * 0.47));
            const across = size.across;
            this.host.place({
                screen: arc.screen,
                showDigits: !card || starting,
                font: font * scaleY,
                left: left + (card ? 0 : 68) * scaleX,
                width: (card ? across : 120) * scaleX,
                top: (16 - 0.095 * font) * scaleY,
                // On the start screens the whole screen is the start button.
                height: (card ? tall - 16 : font) * scaleY
            });
        }
        // The teacher picked another theme: drop the game and tidy the page.
        leave() {
            this.toTitle();
            this.showing = false;
            this.layer.remove();
            this.host.place(null);
        }
    }

    window.TimrArcade = { scores, mount: host => new QuietArcade(host), Game: QuietArcade, LETTER_HINT };
})();
