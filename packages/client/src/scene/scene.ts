import * as T from 'three';
import { PH, type Ball, type Pocket, type Rules } from '@chalkline/rules';
import { COND, PI, makeKit, type Kit } from './kit.js';
import { buildTable } from './pooltable.js';
import { buildRoom } from './room.js';

const { R } = PH;
export type Camera = 'cue' | 'wide' | 'top';
export interface Frame {
  bs: Ball[];
  aim: number;
  /** How far the cue is pulled back, 0 to 1. */
  pull: number;
  showCue: boolean;
  guide: Rules['guide'];
  view: Camera;
  ping: number | null;
  /** The pocket called for the 8. */
  call: number | null;
  /** Game time that passed, for turning the balls. Less than real time in slow motion. */
  sdt: number;
}

/** Soft reflections for the room itself: a small light box. */
function lightBox(gl: T.WebGLRenderer, { sc, add }: Kit) {
  const e = new T.Scene(),
    b = (w: number, h: number, d: number, c: string, i: number, x: number, y: number, z: number) =>
      add(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) }), x, y, z, e);
  add(new T.BoxGeometry(12, 7, 12), new T.MeshBasicMaterial({ color: '#2a1416', side: T.BackSide }), 0, 0, 0, e);
  for (const x of [-2, 0, 2]) b(1.2, 0.1, 0.8, '#ffe2b0', 26, x, 3, 0);
  b(0.1, 1.2, 4, '#ff6a4d', 2.4, -5.8, 1, 0);
  b(0.1, 1.2, 4, '#7fd8ff', 2.4, 5.8, 1, 0);
  b(12, 0.1, 12, '#1a3a44', 1, 0, -3.4, 0);
  const p = new T.PMREMGenerator(gl);
  sc.environment = p.fromScene(e, 0.02).texture;
  p.dispose();
}

function buildLamp({ sc, rnd, tex, add, cyl, lathe, std, glow, brass }: Kit) {
  const lamp = new T.Group();
  sc.add(lamp);
  {
    const b = cyl(0.016, 0.016, 2.05, brass, 0, 1.56, 0, lamp);
    b.rotation.z = PI / 2;
    for (const x of [-1.03, 1.03]) add(new T.SphereGeometry(0.03, 18, 12), brass, x, 1.56, 0, lamp);
  }
  const stained = tex(512, 128, (g, w, h) => {
    for (let i = 0; i < 16; i++) {
      const x = i * 32;
      g.fillStyle = i % 2 ? '#0d6a86' : '#0a5068';
      g.fillRect(x, 0, 32, h);
      g.fillStyle = '#d99a34';
      g.fillRect(x, 86, 32, 20);
      g.fillStyle = '#b8352a';
      g.beginPath();
      g.moveTo(x + 16, 88);
      g.lineTo(x + 26, 96);
      g.lineTo(x + 16, 104);
      g.lineTo(x + 6, 96);
      g.fill();
      g.fillStyle = '#17100c';
      g.fillRect(x, 0, 2.5, h);
    }
    g.fillRect(0, 84, w, 3);
    g.fillRect(0, 105, w, 3);
  });
  for (const x of [-0.75, 0, 0.75]) {
    const pr = [
      [0.235, 0],
      [0.232, 0.02],
      [0.2, 0.07],
      [0.13, 0.13],
      [0.06, 0.17],
      [0.045, 0.2],
    ];
    lathe(
      pr,
      std({ map: stained, roughness: 0.2, emissive: '#ffffff', emissiveMap: stained, emissiveIntensity: 0.75, side: T.FrontSide }),
      x,
      1.27,
      0,
      lamp,
      48,
    );
    lathe(pr.map(q => [q[0] * 0.985, q[1]]).reverse(), glow('#ffdca0', 1.3), x, 1.27, 0, lamp, 32);
    const t = add(new T.TorusGeometry(0.236, 0.007, 8, 44), brass, x, 1.27, 0, lamp);
    t.rotation.x = PI / 2;
    cyl(0.02, 0.048, 0.05, brass, x, 1.49, 0, lamp);
    cyl(0.007, 0.007, 1.05, brass, x, 2.08, 0, lamp, 8);
    add(new T.SphereGeometry(0.06, 20, 14), glow('#fff0cc', 14), x, 1.33, 0, lamp);
  }
  sc.add(new T.HemisphereLight('#ffdcc0', '#30161a', 0.42));
  for (const [x, i, s] of [
    [0, 9.5, true],
    [-0.95, 4.6, false],
    [0.95, 4.6, false],
  ] as const) {
    const l = new T.SpotLight('#ffe9c9', i, 9, x ? 0.85 : 1.0, 0.75, 1.6);
    l.position.set(x, 2.3, 0);
    l.target.position.set(x * 1.1, 0, 0);
    sc.add(l, l.target);
    if (s) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      l.shadow.camera.near = 0.8;
      l.shadow.camera.far = 4.5;
      l.shadow.bias = -0.0004;
      l.shadow.radius = 5;
    }
  }
  // Dust drifting through the light
  const dust = new T.Points(
    new T.BufferGeometry().setAttribute(
      'position',
      new T.Float32BufferAttribute(
        Array.from({ length: 270 }, (_, i) => [(rnd() - 0.5) * 2.6, 0.1 + rnd() * 1.1, (rnd() - 0.5) * 1.3][i % 3]),
        3,
      ),
    ),
    new T.PointsMaterial({
      color: '#ffe2b4',
      size: 0.006,
      map: tex(32, 32, g => {
        const q = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        q.addColorStop(0, '#fff');
        q.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = q;
        g.fillRect(0, 0, 32, 32);
      }),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  sc.add(dust);

  return { lamp, dust };
}

function buildBalls(gl: T.WebGLRenderer, dust: T.Object3D, { sc, rnd, tex, words, add, shade }: Kit) {
  // They reflect the actual room, lamps and cloth, captured once from just above the table.
  const capture = () => {
    const rt = new T.WebGLCubeRenderTarget(512, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }),
      cc = new T.CubeCamera(0.03, 20, rt);
    cc.position.set(0, 0.16, 0);
    sc.add(cc);
    dust.visible = false;
    // Fine bumps are left out of the capture: at glancing angles they can give broken pixels that would spread over a whole ball.
    const held = new Map<T.MeshStandardMaterial, T.Texture>();
    sc.traverse(o => {
      for (const m of [(o as T.Mesh).material].flat() as T.MeshStandardMaterial[])
        if (m?.bumpMap) {
          held.set(m, m.bumpMap);
          m.bumpMap = null;
          m.needsUpdate = true;
        }
    });
    const tm = gl.toneMapping;
    gl.toneMapping = T.NoToneMapping;
    cc.update(gl, sc);
    gl.toneMapping = tm;
    dust.visible = true;
    for (const [m, b] of held) {
      m.bumpMap = b;
      m.needsUpdate = true;
    }
    sc.remove(cc);
    const p = new T.PMREMGenerator(gl),
      e = p.fromCubemap(rt.texture).texture;
    p.dispose();
    rt.dispose();
    return e;
  };
  const roomEnv = capture();
  const COL = ['', '#f3b80e', '#1a49ad', '#d3241c', '#57268c', '#ee6512', '#0e7a44', '#7c1720', '#121212'],
    sph = new T.SphereGeometry(R, 48, 32),
    meshes: T.Mesh[] = [],
    blobs: T.Mesh[] = [];
  const scuff = tex(
    512,
    256,
    (g, w, h) => {
      g.fillStyle = '#303030';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 150; i++) {
        const v = (60 + rnd() * 90) | 0;
        g.strokeStyle = `rgba(${v},${v},${v},.55)`;
        g.lineWidth = 0.6 + rnd();
        const x = rnd() * w,
          y = rnd() * h;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rnd() - 0.5) * 46, y + (rnd() - 0.5) * 22);
        g.stroke();
      }
    },
    null,
    true,
  );
  const blobT = tex(64, 64, g => {
      const q = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      q.addColorStop(0, 'rgba(0,12,20,.95)');
      q.addColorStop(0.35, 'rgba(0,12,20,.55)');
      q.addColorStop(1, 'rgba(0,12,20,0)');
      g.fillStyle = q;
      g.fillRect(0, 0, 64, 64);
    }),
    blobM = new T.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    blobG = new T.PlaneGeometry(R * 2.5, R * 2.5);
  blobG.rotateX(-PI / 2);
  for (let id = 0; id < 16; id++) {
    const t = words(1024, 512, (g, w, h) => {
      const st = id > 8,
        c = COL[st ? id - 8 : id],
        iv = '#f7eedb';
      g.fillStyle = id && !st ? c : iv;
      g.fillRect(0, 0, w, h);
      if (st) {
        g.fillStyle = c;
        g.fillRect(0, h * 0.255, w, h * 0.49);
        g.fillStyle = 'rgba(0,0,0,.28)';
        g.fillRect(0, h * 0.255, w, 2);
        g.fillRect(0, h * 0.745 - 2, w, 2);
      }
      for (const x of [w * 0.25, w * 0.75])
        if (id) {
          g.fillStyle = iv;
          g.beginPath();
          g.arc(x, h / 2, 66, 0, 7);
          g.fill();
          g.strokeStyle = '#1a1614';
          g.lineWidth = 3;
          g.beginPath();
          g.arc(x, h / 2, 58, 0, 7);
          g.stroke();
          g.fillStyle = '#161312';
          g.font = '600 ' + (id > 9 ? 84 : 96) + 'px ' + COND;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(id), x, h / 2 + 4);
          if (id === 6 || id === 9) g.fillRect(x - 17, h / 2 + 38, 34, 5);
        }
      if (!id) {
        g.fillStyle = '#c8241c';
        for (const x of [0, 0.25, 0.5, 0.75, 1]) {
          g.beginPath();
          g.arc(x * w, h / 2, 17, 0, 7);
          g.fill();
        }
        g.fillRect(0, 0, w, 16);
        g.fillRect(0, h - 16, w, 16);
      }
    });
    const m = shade(
      add(
        sph,
        new T.MeshPhysicalMaterial({
          map: t,
          roughness: 0.3,
          roughnessMap: scuff,
          clearcoat: 1,
          clearcoatRoughness: 0.03,
          envMap: roomEnv,
          envMapIntensity: 0.85,
        }),
      ),
    );
    m.quaternion.setFromEuler(new T.Euler(-0.95 + (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 0.8, 'YXZ'));
    meshes.push(m);
    blobs.push(add(blobG, blobM, 0, 0.0012, 0));
  }

  return { meshes, blobs };
}

/** The pool room drawn with three.js. Throws when the browser has no WebGL. */
export function createScene(host: HTMLElement) {
  const gl = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFSoftShadowMap;
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.05;
  host.prepend(gl.domElement);
  const sc = new T.Scene(),
    cam = new T.PerspectiveCamera(42, 16 / 9, 0.02, 30);
  sc.background = new T.Color('#120709');
  const kit = makeKit(sc),
    { add, std, wood, brass } = kit;
  lightBox(gl, kit);
  buildRoom(kit);
  buildTable(kit);
  const { lamp, dust } = buildLamp(kit);
  const { meshes, blobs } = buildBalls(gl, dust, kit);

  // The cue and the aim lines
  const cue = new T.Group(),
    L = 1.45;
  sc.add(cue);
  {
    const c = (r1: number, r2: number, l: number, m: T.Material, z: number) => {
      const g = new T.CylinderGeometry(r1, r2, l, 20);
      g.rotateX(-Math.PI / 2);
      const o = add(g, m, 0, 0, z + l / 2, cue);
      o.castShadow = true;
    };
    c(0.0062, 0.0062, 0.008, std({ color: '#2f7fb5', roughness: 1 }), 0);
    c(0.0063, 0.0063, 0.022, std({ color: '#fff8e8', roughness: 0.3 }), 0.008);
    c(0.0065, 0.0105, 0.78, std({ map: wood('#e6c48c', '#a9783c', [1, 3]), roughness: 0.28 }), 0.03);
    c(0.0108, 0.0108, 0.02, brass, 0.81);
    c(0.0108, 0.0125, 0.22, std({ color: '#5b1c18', roughness: 0.25 }), 0.83);
    c(0.0126, 0.014, 0.26, std({ color: '#17242b', roughness: 0.85 }), 1.05);
    c(0.014, 0.0148, 0.12, std({ color: '#5b1c18', roughness: 0.25 }), 1.31);
  }
  const basic = (c: string, o: number) =>
    new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, toneMapped: false, side: T.DoubleSide });
  const quad = new T.PlaneGeometry(1, 1);
  quad.rotateX(-Math.PI / 2);
  const line = (c: string, o: number, w: number) => {
      const m = add(quad, basic(c, o));
      m.userData.w = w;
      return m;
    },
    put = (m: T.Mesh, x1: number, z1: number, x2: number, z2: number) => {
      const l = Math.hypot(x2 - x1, z2 - z1);
      m.visible = l > 0.004;
      m.position.set((x1 + x2) / 2, 0.0025, (z1 + z2) / 2);
      m.scale.set(l, 1, m.userData.w);
      m.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    };
  const gA = line('#ffffff', 0.75, 0.005),
    gB = line('#ffe08a', 0.95, 0.007),
    gC = line('#ffffff', 0.4, 0.004);
  const ring = (r: number, w: number, c: string, o: number) => {
    const g = new T.RingGeometry(r - w, r, 48);
    g.rotateX(-Math.PI / 2);
    return add(g, basic(c, o), 0, 0.003, 0);
  };
  const ghost = ring(R, 0.004, '#ffffff', 0.95),
    pingR = ring(R * 2.3, 0.009, '#ffd24a', 1),
    callR = ring(0.082, 0.012, '#ffd24a', 1);
  callR.position.y = 0.05;
  callR.material.depthTest = false;

  const drops = new Map<number, { t: number; x: number; z: number; p: Pocket }>(),
    ax = new T.Vector3(),
    dq = new T.Quaternion();
  const eye = new T.Vector3(0, 1.5, 2.6),
    at = new T.Vector3(),
    wantE = new T.Vector3(),
    wantA = new T.Vector3();
  let time = 0,
    W = 0,
    H = 0,
    snap = true,
    quality = 1,
    slow = 0;

  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if ((w === W && h === H) || !w || !h) return;
    W = w;
    H = h;
    gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2, Math.max(1, 2200 / w)) * quality);
    gl.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }

  function placeBalls(bs: Ball[], sdt: number) {
    for (const b of bs) {
      const m = meshes[b.id],
        d = drops.get(b.id);
      if (b.on) {
        drops.delete(b.id);
        m.visible = true;
        m.position.set(b.x, R, b.z);
        const w = Math.hypot(b.wx, b.wy, b.wz);
        if (b.mv && w) {
          ax.set(b.wx / w, b.wy / w, b.wz / w);
          m.quaternion.premultiply(dq.setFromAxisAngle(ax, w * sdt));
        }
      } else if (d && d.t < 0.5) {
        d.t += sdt;
        const k = Math.min(1, d.t * 7);
        m.position.set(d.x + (d.p.x - d.x) * k, R - 5 * d.t * d.t, d.z + (d.p.z - d.z) * k);
        m.visible = m.position.y > -0.12;
      } else m.visible = false;
      blobs[b.id].visible = m.visible && m.position.y > R * 0.9;
      blobs[b.id].position.set(m.position.x, 0.0012, m.position.z);
    }
  }

  function placeCue(o: Frame, dx: number, dz: number) {
    const c = o.bs[0];
    cue.visible = o.showCue;
    gA.visible = gB.visible = gC.visible = ghost.visible = false;
    if (!o.showCue) return;
    const back = R + 0.012 + o.pull * 0.3;
    cue.position.set(c.x - dx * back, R + 0.006 + back * 0.11, c.z - dz * back);
    cue.lookAt(cue.position.x - dx, cue.position.y + 0.11, cue.position.z - dz);
    if (o.guide === 'off') return;
    const g = PH.look(o.bs, o.aim),
      long = o.guide === 'long';
    put(gA, c.x + dx * R, c.z + dz * R, g.x - dx * R, g.z - dz * R);
    ghost.visible = true;
    ghost.position.set(g.x, 0.003, g.z);
    if (!g.ball) return;
    const l = R + (long ? 0.1 + 0.6 * g.full : 0.09),
      side = 0.22 * (1 - g.full * 0.8);
    put(gB, g.ball.x + g.nx * R, g.ball.z + g.nz * R, g.ball.x + g.nx * l, g.ball.z + g.nz * l);
    if (long) put(gC, g.x, g.z, g.x + g.sx * side, g.z + g.sz * side);
  }

  function placeCamera(o: Frame, dx: number, dz: number, dt: number) {
    // Narrow screens stand further back, so the whole table still fits.
    const c = o.bs[0],
      tall = cam.aspect < 1.55 ? 1.55 / cam.aspect : 1;
    let fov = 42;
    if (o.view === 'cue') {
      const back = 0.86 + o.pull * 0.12;
      wantE.set(c.x - dx * back, 0.4, c.z - dz * back);
      wantA.set(c.x + dx * 0.6, 0.02, c.z + dz * 0.6);
      fov = 46;
    } else if (o.view === 'top') {
      wantE.set(0, 3.25 * tall, 0.02);
      wantA.set(0, 0, -0.26);
      fov = 38;
    } else {
      wantE.set(0, 1.86 * tall, 2.12 * tall);
      wantA.set(0, 0.12, -0.12);
    }
    const k = snap ? 1 : 1 - Math.exp(-dt * (o.view === 'cue' ? 5 : o.view === 'top' ? 7 : 3));
    snap = false;
    eye.lerp(wantE, k);
    at.lerp(wantA, k);
    cam.position.copy(eye);
    cam.lookAt(at);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
    lamp.visible = eye.y < 1.95;
  }

  return {
    canvas: gl.domElement,
    /** Jump to the next camera position instead of gliding there. */
    cut() {
      snap = true;
    },
    drop(b: Ball, p: Pocket) {
      drops.set(b.id, { t: 0, x: b.x, z: b.z, p });
    },
    clear() {
      drops.clear();
    },
    draw(o: Frame, dt: number) {
      time += dt;
      resize();
      // Drop the resolution a step if this screen can't keep up.
      slow = dt > 0.034 ? slow + dt : Math.max(0, slow - dt * 0.5);
      if (slow > 2.5 && quality > 0.5) {
        quality -= 0.2;
        slow = 0;
        W = 0;
      }
      const dx = Math.cos(o.aim),
        dz = Math.sin(o.aim);
      placeBalls(o.bs, o.sdt);
      placeCue(o, dx, dz);
      placeCamera(o, dx, dz, dt);
      dust.rotation.y = Math.sin(time * 0.05) * 0.2;
      dust.position.y = Math.sin(time * 0.13) * 0.05;
      const pinged = o.ping ? o.bs[o.ping] : null;
      pingR.visible = !!pinged?.on;
      if (pinged) {
        pingR.position.set(pinged.x, 0.004, pinged.z);
        pingR.scale.setScalar(1 + 0.16 * Math.sin(time * 6));
      }
      callR.visible = o.call !== null;
      if (o.call !== null) {
        const p = PH.pockets[o.call];
        callR.position.set(p.x, 0.05, p.z);
        callR.scale.setScalar(1 + 0.08 * Math.sin(time * 5));
      }
      gl.render(sc, cam);
    },
  };
}
export type PoolScene = ReturnType<typeof createScene>;
