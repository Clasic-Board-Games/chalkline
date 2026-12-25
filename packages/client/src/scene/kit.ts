import * as T from 'three';

/** Helpers and materials the room, the table and the balls are built from. Everything is made in code: no model or photo files. */
export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
export type Mat = T.Material | T.Material[];
export const PI = Math.PI;
export const SCRIPT = '"Yellowtail", "Brush Script MT", cursive',
  COND = '"Barlow Condensed", "Arial Narrow", sans-serif';

export function makeKit(sc: T.Scene) {
  /** The same "random" numbers every time, so the room always looks the same. */
  const rnd = (() => {
    let s = 7;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  // ---------- Painted textures ----------
  const tex = (w: number, h: number, draw: Draw, rep?: [number, number] | null, data?: boolean) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d')!, w, h);
    const t = new T.CanvasTexture(c);
    if (!data) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    if (rep) {
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.repeat.set(...rep);
    }
    return t;
  };
  // Long, wavy grain with darker pores. planks adds board joints.
  const wood = (base: string, dark: string, rep: [number, number], planks?: boolean) =>
    tex(
      1024,
      1024,
      (g, w, h) => {
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 40; i++) {
          const y = rnd() * h;
          g.globalAlpha = 0.06 + rnd() * 0.1;
          g.fillStyle = rnd() > 0.5 ? dark : '#ffb070';
          g.fillRect(0, y, w, 6 + rnd() * 50);
        }
        g.strokeStyle = dark;
        for (let i = 0; i < 420; i++) {
          const y = rnd() * h,
            a = (rnd() - 0.5) * 26;
          g.globalAlpha = 0.06 + rnd() * 0.2;
          g.lineWidth = 0.5 + rnd() * 2.2;
          g.beginPath();
          g.moveTo(0, y);
          g.bezierCurveTo(w * 0.3, y + a, w * 0.65, y - a, w, y);
          g.stroke();
        }
        for (let i = 0; i < 1500; i++) {
          g.globalAlpha = 0.1 + rnd() * 0.25;
          g.lineWidth = 1;
          const x = rnd() * w,
            y = rnd() * h;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + 8 + rnd() * 30, y);
          g.stroke();
        }
        if (planks)
          for (let i = 0; i < 8; i++) {
            const y = (i * h) / 8,
              x = rnd() * w;
            g.globalAlpha = rnd() * 0.32;
            g.fillStyle = '#000';
            g.fillRect(0, y, w, h / 8);
            g.globalAlpha = 0.85;
            g.fillRect(0, y, w, 3);
            g.fillRect(x, y, 3, h / 8);
            g.globalAlpha = 0.5;
            for (const d of [-9, 10]) {
              g.beginPath();
              g.arc(x + d, y + 18, 2.5, 0, 7);
              g.arc(x + d, y + h / 8 - 18, 2.5, 0, 7);
              g.fill();
            }
          }
        g.globalAlpha = 1;
      },
      rep,
    );
  const weave = (rep: [number, number]) =>
    tex(
      256,
      256,
      (g, w, h) => {
        g.fillStyle = '#808080';
        g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 4)
          for (let x = 0; x < w; x += 4) {
            const v = ((((x + y) / 4) % 2 ? 150 : 92) + rnd() * 44 - 22) | 0;
            g.fillStyle = `rgb(${v},${v},${v})`;
            g.fillRect(x, y, 4, 4);
          }
      },
      rep,
      true,
    );
  const std = (o: T.MeshStandardMaterialParameters) => new T.MeshStandardMaterial(o);
  const add = <G extends T.BufferGeometry, M extends T.Material | T.Material[]>(
    geo: G,
    mat: M,
    x = 0,
    y = 0,
    z = 0,
    p: T.Object3D = sc,
  ): T.Mesh<G, M> => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    p.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, m: Mat, x?: number, y?: number, z?: number, p?: T.Object3D) =>
    add(new T.BoxGeometry(w, h, d), m, x, y, z, p);
  const cyl = (a: number, b: number, h: number, m: Mat, x?: number, y?: number, z?: number, p?: T.Object3D, n = 24) =>
    add(new T.CylinderGeometry(a, b, h, n), m, x, y, z, p);
  const lathe = (pts: number[][], m: Mat, x?: number, y?: number, z?: number, p?: T.Object3D, n = 32) =>
    add(
      new T.LatheGeometry(
        pts.map(q => new T.Vector2(q[0], q[1])),
        n,
      ),
      m,
      x,
      y,
      z,
      p,
    );
  const shade = <M extends T.Mesh>(m: M, c = true, r = true) => {
    m.castShadow = c;
    m.receiveShadow = r;
    return m;
  };
  const flatDown = <M extends T.Object3D>(m: M) => {
    m.rotation.x = -PI / 2;
    return m;
  };
  const glow = (c: string, k = 1) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), toneMapped: k > 1 });
  const words = (w: number, h: number, draw: Draw) => {
    const t = tex(w, h, draw),
      again = () => {
        draw((t.image as HTMLCanvasElement).getContext('2d')!, w, h);
        t.needsUpdate = true;
      };
    Promise.all(['210px Yellowtail', '600 60px "Barlow Condensed"'].map(f => document.fonts?.load(f)))
      .then(again)
      .catch(() => {});
    return t;
  };

  const brass = std({ color: '#d8a24a', metalness: 1, roughness: 0.27 }),
    steel = std({ color: '#cfd4d8', metalness: 1, roughness: 0.22 }),
    black = std({ color: '#141012', roughness: 0.5 });
  const leather = (c: string) =>
    std({
      color: c,
      roughness: 0.42,
      bumpScale: 1.5,
      bumpMap: tex(
        256,
        256,
        (g, w, h) => {
          g.fillStyle = '#888';
          g.fillRect(0, 0, w, h);
          for (let i = 0; i < 2600; i++) {
            const v = (90 + rnd() * 110) | 0;
            g.fillStyle = `rgb(${v},${v},${v})`;
            g.beginPath();
            g.arc(rnd() * w, rnd() * h, 1 + rnd() * 3, 0, 7);
            g.fill();
          }
        },
        [3, 3],
        true,
      ),
    });
  const oak = std({ map: wood('#5b301d', '#200e07', [2, 1]), roughness: 0.42, envMapIntensity: 0.6 }),
    stile = wood('#4c2818', '#2a130a', [0.35, 0.6]),
    panelM = std({ map: stile, roughness: 0.45, envMapIntensity: 0.6 });
  stile.center.set(0.5, 0.5);
  stile.rotation = PI / 2;

  return { sc, rnd, tex, wood, weave, std, add, box, cyl, lathe, shade, flatDown, glow, words, brass, steel, black, leather, oak, stile, panelM };
}
export type Kit = ReturnType<typeof makeKit>;
