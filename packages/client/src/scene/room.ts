import * as T from 'three';
import { COND, PI, SCRIPT, type Kit } from './kit.js';

/** The pool room around the table: floor, walls, bar, windows, dartboard and jukebox. */
export function buildRoom(k: Kit) {
  const { sc, rnd, tex, wood, weave, std, add, box, cyl, lathe, shade, flatDown, glow, words, brass, steel, black, leather, oak, panelM } = k;
  // ---------- Room ----------
  shade(
    flatDown(
      add(new T.PlaneGeometry(12, 10), std({ map: wood('#5a3421', '#1d0d08', [3, 3], true), roughness: 0.38, envMapIntensity: 0.4 }), 0, -0.82, 0),
    ),
    false,
  );
  {
    const rug = tex(1024, 700, (g, w, h) => {
      g.fillStyle = '#43131a';
      g.fillRect(0, 0, w, h);
      const B = (i: number, c: string, l: number) => {
        g.strokeStyle = c;
        g.lineWidth = l;
        g.strokeRect(i, i, w - 2 * i, h - 2 * i);
      };
      B(12, '#8a6a3a', 6);
      B(46, '#0f3c4c', 46);
      B(78, '#8a6a3a', 5);
      B(92, '#8a6a3a', 2);
      const dia = (x: number, y: number, r: number, c: string) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(x, y - r);
        g.lineTo(x + r, y);
        g.lineTo(x, y + r);
        g.lineTo(x - r, y);
        g.fill();
      };
      for (let x = 46; x < w - 20; x += 46.6)
        for (const y of [46, h - 46]) {
          dia(x, y, 15, '#b08a4c');
          dia(x, y, 8, '#43131a');
        }
      for (let y = 92; y < h - 60; y += 46.6)
        for (const x of [46, w - 46]) {
          dia(x, y, 15, '#b08a4c');
          dia(x, y, 8, '#43131a');
        }
      for (let y = 130, r = 0; y < h - 100; y += 40, r++)
        for (let x = 130 + (r % 2) * 34; x < w - 110; x += 68) {
          dia(x, y, 9, '#6b2a2c');
          dia(x, y, 4, '#8a6a3a');
        }
      for (let i = 0; i < 26000; i++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(255,230,200,.05)' : 'rgba(0,0,0,.12)';
        g.fillRect(rnd() * w, rnd() * h, 3, 1);
      }
    });
    const m = flatDown(
      add(
        new T.PlaneGeometry(4.6, 3.15),
        std({ map: rug, roughness: 1, envMapIntensity: 0.2, bumpMap: weave([60, 40]), bumpScale: 2 }),
        0,
        -0.814,
        0,
      ),
    );
    m.receiveShadow = true;
    // The table's own soft shadow on the floor.
    const s = tex(256, 160, (g, w, h) => {
      const c = g.createRadialGradient(0, 0, 10, 0, 0, 100);
      c.addColorStop(0, 'rgba(0,0,0,.85)');
      c.addColorStop(0.6, 'rgba(0,0,0,.5)');
      c.addColorStop(1, 'rgba(0,0,0,0)');
      g.translate(w / 2, h / 2);
      g.scale(w / 200, h / 200);
      g.fillStyle = c;
      g.fillRect(-100, -100, 200, 200);
    });
    flatDown(add(new T.PlaneGeometry(3.8, 2.4), new T.MeshBasicMaterial({ map: s, transparent: true, depthWrite: false }), 0, -0.812, 0));
  }
  const paper = std({
    roughness: 0.92,
    envMapIntensity: 0.4,
    map: tex(
      256,
      256,
      (g, w, h) => {
        g.fillStyle = '#6a1f27';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#8a3137';
        g.fillStyle = '#7b2930';
        g.lineWidth = 3;
        for (const [x, y] of [
          [64, 64],
          [192, 192],
        ]) {
          for (let a = 0; a < 6.2; a += PI / 4) {
            g.beginPath();
            g.ellipse(x + 24 * Math.cos(a), y + 24 * Math.sin(a), 20, 8, a, 0, 7);
            g.fill();
            g.stroke();
          }
          g.beginPath();
          g.arc(x, y, 7, 0, 7);
          g.fill();
          g.stroke();
        }
        g.beginPath();
        g.moveTo(0, 128);
        g.lineTo(128, 0);
        g.lineTo(256, 128);
        g.lineTo(128, 256);
        g.closePath();
        g.stroke();
      },
      [16, 5],
    ),
  });
  const wall = (x: number, z: number, w: number, r: number) => {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = r;
    sc.add(g);
    add(new T.PlaneGeometry(w, 4), paper, 0, 1.18, 0, g);
    box(w, 1.05, 0.04, panelM, 0, -0.3, 0.02, g);
    box(w, 0.06, 0.09, oak, 0, 0.24, 0.045, g);
    box(w, 0.015, 0.1, brass, 0, 0.275, 0.05, g);
    box(w, 0.13, 0.06, oak, 0, -0.755, 0.04, g);
    box(w, 0.1, 0.1, oak, 0, 2.55, 0.05, g);
    const n = Math.round(w / 0.8),
      s = w / n;
    for (let i = 0; i < n; i++) {
      const c = -w / 2 + s * (i + 0.5);
      box(s * 0.7, 0.68, 0.02, panelM, c, -0.28, 0.045, g);
      box(s * 0.56, 0.54, 0.02, panelM, c, -0.28, 0.055, g);
    }
    return g;
  };
  const north = wall(0, -4, 10, 0),
    south = wall(0, 4, 10, PI),
    west = wall(-5, 0, 8, PI / 2),
    east = wall(5, 0, 8, -PI / 2);
  {
    const c = add(
      new T.PlaneGeometry(10, 8),
      std({
        color: '#3a2420',
        roughness: 0.5,
        metalness: 0.4,
        bumpScale: 6,
        bumpMap: tex(
          256,
          256,
          (g, w, h) => {
            g.fillStyle = '#777';
            g.fillRect(0, 0, w, h);
            g.strokeStyle = '#ddd';
            g.lineWidth = 10;
            g.strokeRect(8, 8, w - 16, h - 16);
            g.lineWidth = 6;
            g.beginPath();
            g.arc(128, 128, 70, 0, 7);
            g.stroke();
            g.beginPath();
            g.arc(128, 128, 30, 0, 7);
            g.stroke();
          },
          [16, 13],
          true,
        ),
      }),
      0,
      2.6,
      0,
    );
    c.rotation.x = PI / 2;
  }

  const neon = words(1024, 340, g => {
    g.clearRect(0, 0, 1024, 340);
    g.font = '210px ' + SCRIPT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [b, col, w] of [
      [60, '#ff3d2e', 10],
      [26, '#ff5a3c', 8],
      [0, '#ffd9c8', 5],
    ] as const) {
      g.shadowBlur = b;
      g.shadowColor = '#ff3d2e';
      g.strokeStyle = col;
      g.lineWidth = w;
      g.strokeText('Chalkline', 512, 150);
    }
    g.shadowColor = g.strokeStyle = '#6fe0ff';
    g.shadowBlur = 30;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(190, 270);
    g.lineTo(834, 270);
    g.stroke();
    g.shadowBlur = 0;
  });
  const neonM = new T.MeshBasicMaterial({ map: neon, transparent: true, toneMapped: false, depthWrite: false });
  for (const g of [west, east, north]) {
    box(2.3, 0.74, 0.03, black, 0, 1.12, 0.05, g);
    add(new T.PlaneGeometry(2.3, 0.767), neonM, 0, 1.1, 0.08, g);
    const l = new T.PointLight('#ff4a35', 4.5, 5);
    l.position.set(0, 1, 0.55);
    g.add(l);
  }
  const sign = (g: T.Object3D, w: number, h: number, map: T.Texture, x: number, y: number, frame: T.Material = oak) => {
    box(w + 0.08, h + 0.08, 0.04, frame, x, y, 0.04, g);
    return add(new T.PlaneGeometry(w, h), std({ map, roughness: 0.55 }), x, y, 0.064, g);
  };
  const poster = (h: string, k: string, t: string) =>
    words(320, 440, (g, w, H) => {
      g.fillStyle = h;
      g.fillRect(0, 0, w, H);
      g.strokeStyle = '#f4e6cb';
      g.lineWidth = 4;
      g.strokeRect(14, 14, w - 28, H - 28);
      g.fillStyle = '#f4e6cb';
      g.beginPath();
      g.arc(160, 180, 104, 0, 7);
      g.fill();
      g.fillStyle = h;
      g.beginPath();
      g.arc(160, 180, 92, 0, 7);
      g.fill();
      g.fillStyle = '#f4e6cb';
      g.beginPath();
      g.arc(160, 180, 48, 0, 7);
      g.fill();
      g.fillStyle = h;
      g.textAlign = 'center';
      g.font = '600 78px ' + COND;
      g.fillText(k, 160, 208);
      g.fillStyle = '#f4e6cb';
      g.font = '600 46px ' + COND;
      g.fillText(t, 160, 372);
    });

  // Bar: counter, lit shelves, bottles, taps and glasses
  {
    const g = new T.Group();
    g.position.set(-3.25, 0, 0.02);
    north.add(g);
    add(
      new T.PlaneGeometry(2.7, 1.5),
      new T.MeshBasicMaterial({
        map: tex(64, 128, (c, w, h) => {
          const q = c.createLinearGradient(0, 0, 0, h);
          q.addColorStop(0, '#6b3a16');
          q.addColorStop(0.5, '#d98a35');
          q.addColorStop(1, '#7a4218');
          c.fillStyle = q;
          c.fillRect(0, 0, w, h);
        }),
      }),
      0,
      1.15,
      0.07,
      g,
    );
    for (const y of [0.42, 0.88, 1.34, 1.9]) box(2.8, 0.035, 0.24, oak, 0, y, 0.16, g);
    for (const x of [-1.4, 0, 1.4]) box(0.06, 1.5, 0.26, oak, x, 1.15, 0.16, g);
    const bot = new T.LatheGeometry(
        [
          [0, 0],
          [0.036, 0],
          [0.038, 0.01],
          [0.038, 0.17],
          [0.03, 0.2],
          [0.014, 0.23],
          [0.013, 0.29],
          [0.016, 0.295],
          [0.016, 0.31],
          [0, 0.31],
        ].map(q => new T.Vector2(q[0], q[1])),
        12,
      ),
      n = 66,
      im = new T.InstancedMesh(bot, std({ roughness: 0.12, envMapIntensity: 1.4, emissive: '#3a1c08', emissiveIntensity: 0.5 }), n),
      m = new T.Matrix4(),
      c = new T.Color(),
      pal = ['#2f6b3a', '#8a3b12', '#c98a2a', '#1f4f7a', '#d9d2c0', '#5a1720', '#3a2412', '#7fa8a0'];
    const lab = new T.InstancedMesh(new T.CylinderGeometry(0.0388, 0.0388, 0.075, 12, 1, true), std({ roughness: 0.8 }), n);
    for (let i = 0; i < n; i++) {
      const x = -1.32 + (i % 22) * 0.1255 + (rnd() - 0.5) * 0.02,
        y = [0.44, 0.9, 1.36][(i / 22) | 0],
        s = 0.86 + rnd() * 0.26;
      m.makeScale(1, s, 1).setPosition(Math.abs(x) < 0.06 ? 0.08 : x, y, 0.15 + rnd() * 0.05);
      im.setMatrixAt(i, m);
      im.setColorAt(i, c.set(pal[(rnd() * 8) | 0]));
      m.setPosition(Math.abs(x) < 0.06 ? 0.08 : x, y + 0.09, m.elements[14]);
      lab.setMatrixAt(i, m);
      lab.setColorAt(i, c.set(['#efe2c4', '#d8b25a', '#b03a2a', '#26323a'][(rnd() * 4) | 0]));
    }
    g.add(im, lab);
    box(2.9, 0.95, 0.5, oak, 0, -0.34, 1.05, g);
    box(3.02, 0.06, 0.66, std({ map: wood('#7a4224', '#2a1008', [2, 1]), roughness: 0.16 }), 0, 0.16, 1.05, g);
    for (let i = 0; i < 4; i++) box(0.58, 0.66, 0.02, oak, -1.05 + i * 0.7, -0.32, 1.31, g);
    const rail = cyl(0.018, 0.018, 2.9, brass, 0, -0.62, 1.42, g);
    rail.rotation.z = PI / 2;
    box(0.34, 0.05, 0.1, brass, 0.5, 0.36, 0.98, g);
    cyl(0.02, 0.028, 0.18, brass, 0.5, 0.27, 0.98, g);
    for (const x of [-0.11, 0, 0.11]) {
      cyl(0.009, 0.009, 0.07, steel, 0.5 + x, 0.31, 1.05, g);
      cyl(0.012, 0.016, 0.13, std({ color: ['#a92a20', '#1b5f7a', '#d8a83c'][Math.round(x / 0.11) + 1], roughness: 0.3 }), 0.5 + x, 0.44, 1.0, g);
    }
    const glass = new T.MeshPhysicalMaterial({ color: '#dff4ff', roughness: 0.05, transparent: true, opacity: 0.32, envMapIntensity: 1.6 });
    for (const x of [-0.9, -0.72, -0.3, 0.95])
      lathe(
        [
          [0, 0],
          [0.03, 0],
          [0.038, 0.13],
          [0.036, 0.13],
          [0.028, 0.008],
        ],
        glass,
        x,
        0.19,
        1.12,
        g,
        16,
      );
    const l = new T.PointLight('#ffb25e', 5, 3.6);
    l.position.set(0, 1.3, 0.9);
    g.add(l);
  }
  const seatLeather = leather('#1f5262');
  const stool = (x: number, z: number) => {
    const g = new T.Group();
    g.position.set(x, 0, z);
    sc.add(g);
    const s = lathe(
      [
        [0, 0.04],
        [0.15, 0.04],
        [0.185, 0.025],
        [0.19, 0],
        [0.18, -0.03],
        [0, -0.03],
      ].reverse(),
      seatLeather,
      0,
      -0.04,
      0,
      g,
    );
    shade(s);
    cyl(0.19, 0.185, 0.025, black, 0, -0.075, 0, g);
    cyl(0.022, 0.022, 0.68, steel, 0, -0.43, 0, g);
    lathe(
      [
        [0, 0.05],
        [0.03, 0.05],
        [0.06, 0.02],
        [0.2, 0.008],
        [0.2, 0],
      ].reverse(),
      steel,
      0,
      -0.82,
      0,
      g,
    );
    const r = add(new T.TorusGeometry(0.15, 0.01, 8, 28), brass, 0, -0.55, 0, g);
    r.rotation.x = PI / 2;
    for (const a of [0, PI / 2]) {
      const q = cyl(0.006, 0.006, 0.3, brass, 0, -0.55, 0, g, 6);
      q.rotation.set(PI / 2, 0, a);
    }
  };
  for (const x of [-4.2, -3.45, -2.7]) stool(x, -2.15);
  stool(3.0, -2.5);
  stool(3.95, -2.25);
  stool(3.9, 2.5);

  // Cue rack, triangle and posters on the bar wall
  {
    const g = new T.Group();
    g.position.set(2.15, 0.8, 0.06);
    north.add(g);
    box(1.15, 1.75, 0.03, oak, 0, -0.1, 0, g);
    box(1.2, 0.07, 0.12, oak, 0, 0.55, 0.05, g);
    box(1.2, 0.1, 0.16, oak, 0, -0.88, 0.07, g);
    box(1.2, 0.02, 0.17, brass, 0, -0.82, 0.07, g);
    for (let i = 0; i < 7; i++) {
      if (i === 4) continue;
      const x = -0.48 + i * 0.16;
      cyl(0.0065, 0.011, 0.84, std({ color: '#dcb981', roughness: 0.3 }), x, 0.28, 0.08, g, 12);
      cyl(0.0115, 0.0145, 0.56, std({ color: ['#5b1c18', '#17242b', '#1c4a38', '#2a1a3f'][i % 4], roughness: 0.3 }), x, -0.42, 0.08, g, 12);
      cyl(0.0118, 0.0118, 0.02, brass, x, -0.14, 0.08, g, 12);
      cyl(0.007, 0.007, 0.02, std({ color: '#fff8e8' }), x, 0.71, 0.08, g, 12);
    }
    const t = new T.Shape(),
      q = new T.Path(),
      tri = (s: T.Path, r: number) => {
        for (let i = 0; i < 3; i++) {
          const a = PI / 2 + (i * 2 * PI) / 3;
          if (i) s.lineTo(r * Math.cos(a), r * Math.sin(a));
          else s.moveTo(r * Math.cos(a), r * Math.sin(a));
        }
        s.closePath();
      };
    tri(t, 0.24);
    tri(q, 0.195);
    t.holes.push(q);
    add(
      new T.ExtrudeGeometry(t, { depth: 0.04, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }),
      std({ map: wood('#a8642e', '#4a220c', [4, 4]), roughness: 0.3 }),
      1.02,
      0.1,
      0,
      g,
    );
  }
  sign(north, 0.5, 0.69, poster('#1d5c74', '8', 'Rack em up'), 3.95, 1.2);
  sign(west, 0.5, 0.69, poster('#a9661a', '9', 'House rules'), -2.1, 1.12, brass);
  sign(east, 0.5, 0.69, poster('#1f1f29', '8', 'Call it'), 2.1, 1.12, brass);
  // Dartboard and score slate
  {
    const d = tex(512, 512, g => {
      g.translate(256, 256);
      g.fillStyle = '#0c0c0c';
      g.beginPath();
      g.arc(0, 0, 256, 0, 7);
      g.fill();
      const w = (r1: number, r2: number, a: number, c: string) => {
        g.fillStyle = c;
        g.beginPath();
        g.arc(0, 0, r2, a, a + PI / 10);
        g.arc(0, 0, r1, a + PI / 10, a, true);
        g.fill();
      };
      const N = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
      g.font = 'bold 30px Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let i = 0; i < 20; i++) {
        const a = -PI / 2 - PI / 20 + (i * PI) / 10,
          o = i % 2;
        w(20, 200, a, o ? '#eadcb8' : '#17130f');
        w(186, 200, a, o ? '#1d7a48' : '#c22a22');
        w(112, 126, a, o ? '#1d7a48' : '#c22a22');
        g.fillStyle = '#eee';
        const m = a + PI / 20;
        g.fillText(String(N[i]), 226 * Math.cos(m), 226 * Math.sin(m));
      }
      g.strokeStyle = '#b9b9b9';
      g.lineWidth = 1.5;
      for (const r of [112, 126, 186, 200]) {
        g.beginPath();
        g.arc(0, 0, r, 0, 7);
        g.stroke();
      }
      g.fillStyle = '#1d7a48';
      g.beginPath();
      g.arc(0, 0, 20, 0, 7);
      g.fill();
      g.fillStyle = '#c22a22';
      g.beginPath();
      g.arc(0, 0, 9, 0, 7);
      g.fill();
    });
    box(0.92, 0.92, 0.03, std({ color: '#241614', roughness: 0.9 }), 2.3, 1.12, 0.05, west);
    const b = cyl(0.3, 0.3, 0.04, [black, std({ map: d, roughness: 0.85 }), black], 2.3, 1.12, 0.09, west, 48);
    b.rotation.set(PI / 2, PI / 2, 0, 'XYZ');
    b.rotation.set(PI / 2, 0, 0);
    b.rotateY(PI / 2);
    for (const [x, y] of [
      [0.05, 0.08],
      [0.09, 0.02],
      [-0.02, 0.11],
    ]) {
      const t = cyl(0.003, 0.003, 0.11, steel, 2.3 + x, 1.12 + y, 0.16, west, 6);
      t.rotation.x = PI / 2;
      const f = box(0.03, 0.002, 0.03, glow('#ff6a4d'), 2.3 + x, 1.12 + y, 0.22, west);
      f.rotation.z = 0.5;
    }
    sign(
      east,
      1.15,
      0.8,
      words(690, 480, (g, w, h) => {
        g.fillStyle = '#1b2421';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 60; i++) {
          g.fillStyle = 'rgba(255,255,255,.02)';
          g.fillRect(rnd() * w, rnd() * h, 160, 30);
        }
        g.fillStyle = g.strokeStyle = '#e9efe6';
        g.font = '68px ' + SCRIPT;
        g.fillText('Friday Pool Cup', 40, 82);
        g.font = '600 38px ' + COND;
        ['Corner Crew', 'Chalk Dust', 'Bank Shots', 'Cue Tips'].forEach((t, i) => {
          g.fillText(t, 48, 165 + i * 76);
          g.lineWidth = 5;
          for (let k = 0; k < [6, 5, 8, 4][i]; k++) {
            const x = 330 + (k % 5) * 20 + (k > 4 ? 130 : 0),
              y = 134 + i * 76;
            g.beginPath();
            if (k === 4) {
              g.moveTo(322, y + 30);
              g.lineTo(402, y + 4);
            } else {
              g.moveTo(x, y);
              g.lineTo(x + 2, y + 34);
            }
            g.stroke();
          }
        });
      }),
      -2.35,
      1.12,
    );
  }
  // Windows onto a wet night street, with a booth below
  {
    const city = tex(1024, 640, (g, w, h) => {
      const q = g.createLinearGradient(0, 0, 0, h);
      q.addColorStop(0, '#0a1230');
      q.addColorStop(0.7, '#27305c');
      q.addColorStop(1, '#5a3a58');
      g.fillStyle = q;
      g.fillRect(0, 0, w, h);
      for (let l = 0; l < 3; l++)
        for (let x = -20; x < w; x += 60 + rnd() * 50) {
          const H = 150 + rnd() * 260 - l * 50,
            W = 50 + rnd() * 60;
          g.fillStyle = ['#141a3a', '#0f1430', '#0a0d22'][l];
          g.fillRect(x, h - H, W, H);
          for (let y = h - H + 10; y < h; y += 16)
            for (let k = x + 7; k < x + W - 8; k += 13)
              if (rnd() > 0.62) {
                g.fillStyle = rnd() > 0.3 ? 'rgba(255,206,120,.75)' : 'rgba(150,210,255,.6)';
                g.fillRect(k, y, 6, 8);
              }
        }
      for (let i = 0; i < 46; i++) {
        const x = rnd() * w,
          y = h - rnd() * 170,
          r = 8 + rnd() * 24,
          c = ['255,90,70', '255,190,90', '110,220,255'][(rnd() * 3) | 0];
        g.fillStyle = `rgba(${c},.28)`;
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      }
      g.strokeStyle = 'rgba(200,220,255,.2)';
      for (let i = 0; i < 260; i++) {
        const x = rnd() * w,
          y = rnd() * h;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 2, y + 12 + rnd() * 26);
        g.stroke();
      }
    });
    for (const x of [-2.4, 0, 2.4]) {
      add(new T.PlaneGeometry(1.7, 1.15), new T.MeshBasicMaterial({ map: city }), x, 1.2, 0.05, south);
      for (const y of [0.6, 1.2, 1.8]) box(1.84, y === 1.2 ? 0.035 : 0.08, 0.1, oak, x, y, 0.06, south);
      for (const k of [-0.88, 0, 0.88]) box(k ? 0.08 : 0.035, 1.25, 0.1, oak, x + k, 1.2, 0.06, south);
    }
    const red = leather('#7a2420');
    for (const x of [-2.4, 2.4]) {
      shade(box(1.8, 0.16, 0.55, red, x, -0.42, 0.42, south));
      box(1.8, 0.35, 0.5, oak, x, -0.65, 0.42, south);
      for (let i = 0; i < 6; i++) {
        const c = shade(cyl(0.13, 0.13, 0.62, red, x - 0.75 + i * 0.3, -0.04, 0.17, south, 16));
        c.scale.z = 0.5;
      }
      cyl(0.4, 0.4, 0.035, std({ map: wood('#7a4224', '#2a1008', [1, 1]), roughness: 0.18 }), x, -0.08, 1.15, south, 40);
      cyl(0.41, 0.41, 0.02, brass, x, -0.09, 1.15, south, 40);
      cyl(0.03, 0.03, 0.7, black, x, -0.45, 1.15, south);
      cyl(0.22, 0.25, 0.03, black, x, -0.8, 1.15, south);
    }
  }
  // Jukebox
  {
    const g = new T.Group();
    g.position.set(-3.15, -0.82, 0.36);
    west.add(g);
    const s = new T.Shape();
    s.moveTo(-0.42, 0);
    s.lineTo(0.42, 0);
    s.lineTo(0.42, 1);
    s.absarc(0, 1, 0.42, 0, PI);
    s.closePath();
    shade(
      add(
        new T.ExtrudeGeometry(s, { depth: 0.42, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 28 }),
        std({ map: wood('#6a2f16', '#210b04', [2, 2]), roughness: 0.22 }),
        0,
        0,
        -0.24,
        g,
      ),
    );
    for (const [r, c] of [
      [0.4, '#ff8a2e'],
      [0.35, '#ff3d5e'],
      [0.3, '#46d8ff'],
    ] as const) {
      const m = glow(c, 1.6);
      add(new T.TorusGeometry(r, 0.018, 10, 40, PI), m, 0, 1, 0.23, g);
      for (const x of [-r, r]) cyl(0.018, 0.018, 0.84, m, x, 0.58, 0.23, g, 10);
    }
    add(
      new T.PlaneGeometry(0.5, 0.3),
      new T.MeshBasicMaterial({
        map: words(300, 180, (c, w, h) => {
          c.fillStyle = '#ffe7b8';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#7a1d1a';
          for (let y = 14; y < h; y += 28)
            for (const x of [12, 158]) {
              c.fillRect(x, y, 128, 3);
              c.fillRect(x + 8, y + 9, 60 + rnd() * 50, 5);
            }
        }),
      }),
      0,
      0.98,
      0.225,
      g,
    );
    for (let i = 0; i < 9; i++) box(0.02, 0.42, 0.02, brass, -0.2 + i * 0.05, 0.4, 0.215, g);
  }
}
