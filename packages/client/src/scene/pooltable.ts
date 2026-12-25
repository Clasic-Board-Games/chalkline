import * as T from 'three';
import { PH } from '@chalkline/rules';
import { PI, SCRIPT, type Kit, type Mat } from './kit.js';

const { R, HX, HZ } = PH;

/** The table itself: cloth, cushions, pockets, rails and legs. The cushions and pockets are the ones the physics uses. */
export function buildTable(k: Kit) {
  const { sc, rnd, tex, wood, weave, std, add, box, cyl, lathe, shade, flatDown, words, brass, steel, black, leather } = k;
  // ---------- Table ----------
  const table = new T.Group();
  sc.add(table);
  const walnutT = wood('#57290f', '#1c0a04', [1.1, 1.1]),
    walnut = std({ map: walnutT, color: '#dcc6ba', roughness: 0.24, envMapIntensity: 0.85 });
  const FELT = '#0a6c8e';
  {
    const s = new T.Shape();
    s.moveTo(-HX - 0.09, -HZ - 0.09);
    s.lineTo(HX + 0.09, -HZ - 0.09);
    s.lineTo(HX + 0.09, HZ + 0.09);
    s.lineTo(-HX - 0.09, HZ + 0.09);
    s.closePath();
    for (const p of PH.pockets) {
      const h = new T.Path();
      h.absarc(p.x, p.z, p.r, 0, PI * 2, true);
      s.holes.push(h);
    }
    const g = new T.ShapeGeometry(s, 32),
      pos = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) / (HX + 0.1) + 1) / 2, (1 - pos.getY(i) / (HZ + 0.1)) / 2);
    g.rotateX(PI / 2);
    const map = tex(2048, 1024, (c, w, h) => {
      const X = (x: number) => ((x / (HX + 0.1) + 1) / 2) * w,
        Z = (z: number) => ((z / (HZ + 0.1) + 1) / 2) * h,
        k = w / 2 / (HX + 0.1);
      c.fillStyle = FELT;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 90000; i++) {
        c.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.06)';
        c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 4, 1);
      }
      // Darker where the cushions keep the light off, then years of play: chalk dust, faint tracks and the rack's outline.
      const e = 52;
      for (const [x0, y0, x1, y1, r] of [
        [0, Z(-HZ), 0, Z(-HZ) + e, 0],
        [0, Z(HZ), 0, Z(HZ) - e, 0],
        [X(-HX), 0, X(-HX) + e, 0, 1],
        [X(HX), 0, X(HX) - e, 0, 1],
      ]) {
        const q = c.createLinearGradient(x0, y0, x1, y1);
        q.addColorStop(0, 'rgba(0,16,26,.62)');
        q.addColorStop(0.35, 'rgba(0,16,26,.25)');
        q.addColorStop(1, 'rgba(0,16,26,0)');
        c.fillStyle = q;
        if (r) c.fillRect(Math.min(x0, x1), 0, e, h);
        else c.fillRect(0, Math.min(y0, y1), w, e);
      }
      for (let i = 0; i < 44; i++) {
        const x = X(-HX * 0.5 + (rnd() - 0.5) * 1.1),
          y = Z((rnd() - 0.5) * 1.05),
          r = 3 + rnd() * 9,
          q = c.createRadialGradient(x, y, 0, x, y, r);
        q.addColorStop(0, `rgba(160,215,240,${0.02 + rnd() * 0.05})`);
        q.addColorStop(1, 'rgba(160,215,240,0)');
        c.fillStyle = q;
        c.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      c.lineWidth = 1.2;
      for (let i = 0; i < 26; i++) {
        c.strokeStyle = `rgba(255,255,255,${0.02 + rnd() * 0.035})`;
        c.beginPath();
        c.moveTo(X((rnd() - 0.5) * 2.3), Z((rnd() - 0.5) * 1.1));
        c.lineTo(X((rnd() - 0.5) * 2.3), Z((rnd() - 0.5) * 1.1));
        c.stroke();
      }
      c.strokeStyle = 'rgba(235,250,255,.3)';
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(X(-HX / 2), Z(-HZ));
      c.lineTo(X(-HX / 2), Z(HZ));
      c.stroke();
      const a = X(HX / 2) - R * 1.9 * k,
        b = X(HX / 2 + R * 7.6),
        z0 = Z(0),
        t = 5.45 * R * k;
      c.strokeStyle = 'rgba(0,20,30,.16)';
      c.lineWidth = 4;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(a - 4, z0);
      c.lineTo(b + 6, z0 - t);
      c.lineTo(b + 6, z0 + t);
      c.closePath();
      c.stroke();
      for (const x of [-HX / 2, HX / 2]) {
        c.fillStyle = x > 0 ? '#10181c' : 'rgba(240,250,255,.6)';
        c.beginPath();
        c.arc(X(x), z0, 7.5, 0, 7);
        c.fill();
        if (x > 0) {
          c.strokeStyle = 'rgba(255,255,255,.12)';
          c.lineWidth = 1;
          c.stroke();
        }
      }
    });
    const m = add(g, std({ map, roughness: 1, envMapIntensity: 0.22, bumpMap: weave([46, 24]), bumpScale: 0.9, side: T.DoubleSide }), 0, 0, 0, table);
    m.receiveShadow = true;
  }
  // Cushions: a raised nose with the cloth tucked back underneath, like the real profile.
  const cushM = std({ color: FELT, roughness: 1, envMapIntensity: 0.22, bumpMap: weave([1, 1]), bumpScale: 0.9, side: T.DoubleSide });
  for (const c of PH.cushions) {
    const long = Math.abs(c[1][1] - c[2][1]) < 1e-6,
      s = long ? [0, Math.sign(c[1][1])] : [Math.sign(c[1][0]), 0],
      mv = (p: number[], d: number, y: number) => [p[0] + s[0] * d, y, p[1] + s[1] * d];
    const lim = (p: number[]) => (long ? [p[0], s[1] * Math.min(HZ + PH.D, Math.abs(p[1]))] : [s[0] * Math.min(HX + PH.D, Math.abs(p[0])), p[1]]),
      q = c.map(lim),
      nose = [0, 1, 1, 0];
    const rows = [
        [0.005, 0.0005],
        [0, 0.027],
        [0.0015, 0.034],
        [0.008, 0.0375],
      ].map(([d, y]) => q.map((p, i) => mv(p, nose[i] ? d : 0, y))),
      v: number[] = [],
      uv: number[] = [],
      quad = (a: number[], b: number[], e: number[], f: number[]) => {
        for (const p of [a, b, e, a, e, f]) {
          v.push(...p);
          uv.push((p[0] + p[1]) * 20, (p[2] + p[1]) * 20);
        }
      };
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) quad(rows[r][i], rows[r][i + 1], rows[r + 1][i + 1], rows[r + 1][i]);
    quad(rows[3][0], rows[3][1], rows[3][2], rows[3][3]);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    shade(add(g, cushM, 0, 0, 0, table));
  }
  {
    const W = 0.165,
      ox = HX + W,
      oz = HZ + W,
      r = 0.09,
      ex = HX + PH.D,
      pts: number[][] = [];
    const lea = leather('#22130f'),
      lip = std({ color: '#140c0b', roughness: 0.8, side: T.DoubleSide, envMapIntensity: 0.15 });
    for (const p of PH.pockets) {
      const e = p.x ? ex - Math.abs(p.x) : 0,
        a = Math.asin(e / p.r),
        half = p.x ? PI * 0.75 - a : PI / 2,
        mid = p.x ? Math.atan2(Math.sign(p.z), Math.sign(p.x)) : Math.atan2(p.z, 0);
      for (let i = 0; i <= 18; i++) {
        const t = mid - half + (2 * half * i) / 18;
        pts.push([p.x + p.r * Math.cos(t), p.z + p.r * Math.sin(t)]);
      }
      const arc = (rad: number, tube: number, m: Mat, y: number) => {
        const t = new T.TorusGeometry(rad, tube, 10, 44, half * 2);
        t.rotateZ(mid - half);
        t.rotateX(PI / 2);
        return shade(add(t, m, p.x, y, p.z, table));
      };
      arc(p.r + 0.008, 0.0085, lea, 0.038);
      arc(p.r + 0.0185, 0.0035, brass, 0.042);
      for (let i = 1; i < 16; i++) {
        const t = mid - half + (2 * half * i) / 16;
        const st = box(
          0.007,
          0.0016,
          0.0018,
          std({ color: '#d9b98a', roughness: 0.8 }),
          p.x + (p.r + 0.008) * Math.cos(t),
          0.0467,
          p.z + (p.r + 0.008) * Math.sin(t),
          table,
        );
        st.rotation.y = -t;
      }
      add(new T.CylinderGeometry(p.r - 0.0065, p.r - 0.0065, 0.1, 40, 1, true, PI / 2 - mid - half, half * 2), lip, p.x, -0.012, p.z, table);
      add(
        new T.CylinderGeometry(p.r, p.r * 0.82, 0.15, 32, 1, true),
        std({ color: '#0c0808', roughness: 0.9, side: T.BackSide, envMapIntensity: 0.1 }),
        p.x,
        -0.076,
        p.z,
        table,
      );
      flatDown(add(new T.CircleGeometry(p.r, 32), new T.MeshBasicMaterial({ color: '#050303' }), p.x, -0.058, p.z, table));
      if (p.x) {
        const s = new T.Shape(),
          a0 = mid - 0.62,
          a1 = mid + 0.62,
          ri = p.r + 0.024;
        s.absarc(0, 0, ri, a0, a1, false);
        const cx = Math.sign(p.x) * (ox - r) - p.x,
          cz = Math.sign(p.z) * (oz - r) - p.z;
        s.absarc(cx, cz, r - 0.008, mid + 0.5, mid - 0.5, true);
        s.closePath();
        const g = new T.ExtrudeGeometry(s, { depth: 0.003, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 });
        g.rotateX(PI / 2);
        shade(add(g, brass, p.x, 0.0465, p.z, table));
        for (const o of [-0.34, 0.34])
          cyl(0.0045, 0.0045, 0.003, steel, p.x + (ri + 0.02) * Math.cos(mid + o), 0.0485, p.z + (ri + 0.02) * Math.sin(mid + o), table, 12);
      }
    }
    // Four mitred rails so the grain runs along each one.
    const corner = (sx: number, sz: number, a: number, b: number) =>
        Array.from({ length: 7 }, (_, i) => {
          const t = a + ((b - a) * i) / 6;
          return [sx * (ox - r) + r * Math.cos(t), sz * (oz - r) + r * Math.sin(t)];
        }),
      q = PI / 4;
    for (const [inn, out, sw] of [
      [pts.slice(9, 48), [...corner(1, -1, -q, -2 * q), ...corner(-1, -1, -2 * q, -3 * q)], 0],
      [pts.slice(47, 67), [...corner(1, 1, q, 0), ...corner(1, -1, 0, -q)], 1],
      [pts.slice(66, 105), [...corner(-1, 1, 3 * q, 2 * q), ...corner(1, 1, 2 * q, q)], 0],
      [[...pts.slice(104), ...pts.slice(0, 10)], [...corner(-1, -1, 5 * q, 4 * q), ...corner(-1, 1, 4 * q, 3 * q)], 1],
    ] as const) {
      const s = new T.Shape();
      [...inn, ...out].forEach(([x, z], i) => {
        if (i) s.lineTo(x, z);
        else s.moveTo(x, z);
      });
      s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: 0.1, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3 }),
        u = g.attributes.uv;
      if (sw) for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), u.getX(i));
      g.rotateX(PI / 2);
      shade(add(g, walnut, 0, 0.037, 0, table));
    }
    // Maple and ebony lines let into the rail, and pearl diamonds in brass
    const ring = (o: number, w: number, m: Mat, y: number) => {
      const f = (s: T.Path, d: number) => {
        const x = ox - d,
          z = oz - d,
          k = Math.max(0.02, r - d);
        s.moveTo(-x + k, -z);
        s.lineTo(x - k, -z);
        s.absarc(x - k, -z + k, k, -PI / 2, 0);
        s.lineTo(x, z - k);
        s.absarc(x - k, z - k, k, 0, PI / 2);
        s.lineTo(-x + k, z);
        s.absarc(-x + k, z - k, k, PI / 2, PI);
        s.lineTo(-x, -z + k);
        s.absarc(-x + k, -z + k, k, PI, PI * 1.5);
      };
      const a = new T.Shape(),
        b = new T.Path();
      f(a, o);
      f(b, o + w);
      a.holes.push(b);
      const g = new T.ShapeGeometry(a, 12);
      g.rotateX(-PI / 2);
      const h = add(g, m, 0, y, 0, table);
      h.receiveShadow = true;
    };
    ring(0.016, 0.0045, std({ color: '#e2b878', roughness: 0.3 }), 0.0424);
    ring(0.0225, 0.002, black, 0.0424);
    const pearl = std({ color: '#fff6e6', roughness: 0.14, metalness: 0.15, envMapIntensity: 1.6 }),
      dia = (x: number, z: number) => {
        for (const [s, m, y] of [
          [0.0135, brass, 0.0425],
          [0.0105, pearl, 0.0429],
        ] as const) {
          const d = flatDown(add(new T.CircleGeometry(s, 4), m, x, y, z, table));
          d.scale.x = z && Math.abs(z) > HZ ? 0.7 : 1.3;
          d.scale.y = 2 - d.scale.x;
        }
      };
    for (const i of [-3, -2, -1, 1, 2, 3]) for (const z of [-1, 1]) dia((i * HX) / 4, z * (HZ + 0.1));
    for (const i of [-1, 0, 1]) for (const x of [-1, 1]) dia(x * (HX + 0.1), (i * HZ) / 2);
    // Apron, mouldings, name plate and turned legs
    shade(box(2 * HX + 0.24, 0.17, 2 * HZ + 0.24, walnut, 0, -0.15, 0, table));
    shade(box(2 * HX + 0.29, 0.022, 2 * HZ + 0.29, walnut, 0, -0.075, 0, table));
    box(2 * HX + 0.25, 0.008, 2 * HZ + 0.25, brass, 0, -0.092, 0, table);
    shade(box(2 * HX + 0.28, 0.03, 2 * HZ + 0.28, walnut, 0, -0.235, 0, table));
    for (const z of [-1, 1]) {
      for (const x of [-0.72, 0.72]) {
        box(0.98, 0.085, 0.012, walnut, x, -0.155, z * (HZ + 0.122), table);
        box(0.9, 0.05, 0.012, std({ map: walnutT, roughness: 0.2, color: '#ffcfa0' }), x, -0.155, z * (HZ + 0.127), table);
      }
      const n = add(
        new T.PlaneGeometry(0.3, 0.085),
        std({
          map: words(480, 136, (g, w, h) => {
            g.fillStyle = '#c99640';
            g.fillRect(0, 0, w, h);
            g.strokeStyle = '#4a2c0a';
            g.lineWidth = 4;
            g.strokeRect(8, 8, w - 16, h - 16);
            g.fillStyle = '#3a2006';
            g.font = '86px ' + SCRIPT;
            g.textAlign = 'center';
            g.fillText('Chalkline', w / 2, 96);
          }),
          metalness: 0.6,
          roughness: 0.32,
          emissive: '#7a5215',
          emissiveIntensity: 0.5,
        }),
        0,
        -0.155,
        z * (HZ + 0.1225),
        table,
      );
      if (z < 0) n.rotation.y = PI;
    }
    const leg = [
      [0.1, 0.56],
      [0.1, 0.5],
      [0.085, 0.485],
      [0.1, 0.465],
      [0.105, 0.44],
      [0.07, 0.4],
      [0.062, 0.385],
      [0.074, 0.37],
      [0.09, 0.3],
      [0.088, 0.24],
      [0.06, 0.14],
      [0.052, 0.12],
      [0.066, 0.105],
      [0.066, 0.09],
      [0.05, 0.075],
      [0.07, 0.045],
      [0.078, 0.02],
      [0.07, 0],
      [0, 0],
    ].reverse();
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const X = x * (HX - 0.13),
          Z = z * (HZ - 0.06);
        shade(box(0.23, 0.1, 0.23, walnut, X, -0.27, Z, table));
        shade(lathe(leg, walnut, X, -0.82, Z, table));
        for (const y of [0.39, 0.112]) cyl(y > 0.2 ? 0.067 : 0.0665, y > 0.2 ? 0.067 : 0.0665, 0.012, brass, X, -0.82 + y, Z, table);
        for (let i = 0; i < 12; i++) {
          const a = (i * PI) / 6,
            f = cyl(0.006, 0.004, 0.15, walnut, X + 0.089 * Math.cos(a), -0.55, Z + 0.089 * Math.sin(a), table, 6);
        }
      }
    // Chalk left on the rails
    const blue = std({ color: '#2f86c4', roughness: 1 }),
      wrap = std({ color: '#1c4f86', roughness: 0.6 });
    for (const [x, z, a] of [
      [-0.48, -HZ - 0.105, 0.3],
      [0.93, HZ + 0.108, -0.5],
      [HX + 0.11, -0.17, 0.8],
    ]) {
      const g = new T.Group();
      g.position.set(x, 0.0425, z);
      g.rotation.y = a;
      table.add(g);
      shade(box(0.022, 0.017, 0.022, wrap, 0, 0.0085, 0, g));
      box(0.0205, 0.004, 0.0205, blue, 0, 0.019, 0, g);
      cyl(0.006, 0.004, 0.001, std({ color: '#1d5f92', roughness: 1 }), 0, 0.0212, 0, g, 16);
    }
  }
}
