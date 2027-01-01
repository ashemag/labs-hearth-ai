/**
 * The network behind the sign-in scene.
 *
 * People sit in loose communities around the edge of the page. Every person is
 * tied to the hearth by one thread; threads from the same community share
 * control points, so they gather into bundles as they near the fire. Threads
 * are etched into the page, and take on heat from the ember, from the pointer,
 * and from sparks that travel along them.
 *
 * State lives at module level so the same network carries on when the visitor
 * moves from the landing page to the sign-in page.
 */

const GROOVE = "132,104,82";
const EMBER = "196,86,30";
const FLAME = "236,128,62";

const TAU = Math.PI * 2;
const POINTER_REACH = 170;
const WAVE_SPEED = 820; // px per second

interface Community {
  u: number; // position as a fraction of the page
  v: number;
  depth: number; // 0.5 (far) to 1 (near)
  curl: number;
  phase: number;
}

interface Person {
  home: Community;
  angle: number;
  spread: number; // 0..1 distance from the community centre
  size: number;
  phase: number;
  lane: number; // -1..1 offset inside the bundle
  heat: number;
  // recomputed every frame: thread start, two control points, end
  path: Float32Array;
}

interface Spark {
  person: Person;
  p: number;
  speed: number;
  outward: boolean;
}

interface Cinder {
  x: number;
  y: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  phase: number;
}

interface Network {
  portrait: boolean;
  people: Person[];
  ties: [Person, Person][];
}

const scene = {
  network: null as Network | null,
  time: 0,
  reveal: 0, // radius lit so far by the first wave
  waves: [] as number[],
  sparks: [] as Spark[],
  cinders: [] as Cinder[],
  flare: 0,
  stoke: 0,
  stokeTarget: 0,
};

/* -------------------------------- controls ------------------------------- */

/** Raise (1) or bank (0) the fire. */
export function stokeHearth(level: number) {
  scene.stokeTarget = level;
}

/** Send a few sparks along random threads, toward the hearth by default. */
export function sendSparks(count = 1, outward = false) {
  const people = scene.network?.people;
  if (!people) return;
  for (let i = 0; i < count && scene.sparks.length < 48; i++) {
    scene.sparks.push({
      person: people[Math.floor(Math.random() * people.length)],
      p: -Math.random() * 0.06 * count,
      speed: 0.42 + Math.random() * 0.3,
      outward,
    });
  }
}

/** Send a ring of light outward from the hearth through the whole network. */
export function igniteHearth() {
  scene.waves.push(0);
  scene.flare = 1;
}

/* --------------------------------- layout -------------------------------- */

/** Seeded so the composition is the same on every visit. */
function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildNetwork(portrait: boolean): Network {
  const rand = seededRandom(portrait ? 11 : 7);
  // [u, v, depth, headcount], composed by hand so the centre stays open
  const layout = portrait
    ? [
        [0.1, 0.1, 0.9, 13], [0.56, 0.04, 0.65, 11], [0.95, 0.17, 1, 14],
        [-0.02, 0.38, 0.6, 9], [1.03, 0.47, 0.6, 8], [0.03, 0.74, 0.8, 11],
        [0.98, 0.78, 0.9, 13], [0.3, 0.97, 1, 13], [0.74, 1.0, 0.6, 9],
      ]
    : [
        [0.09, 0.15, 0.95, 16], [0.3, 0.06, 0.6, 11], [0.53, 0.02, 0.5, 9],
        [0.72, 0.1, 0.75, 13], [0.93, 0.2, 1, 16], [0.03, 0.5, 0.7, 12],
        [0.2, 0.64, 0.55, 10], [0.1, 0.89, 1, 16], [0.32, 0.97, 0.7, 11],
        [0.69, 0.96, 0.6, 11], [0.89, 0.86, 0.95, 16], [0.81, 0.56, 0.55, 10],
        [0.98, 0.54, 0.75, 12],
      ];

  const people: Person[] = [];
  const ties: [Person, Person][] = [];
  const groups = layout.map(([u, v, depth, count]) => {
    const home: Community = {
      u, v, depth,
      curl: (rand() - 0.5) * 2,
      phase: rand() * TAU,
    };
    const turn = rand() * TAU;
    const group = Array.from({ length: count }, (_, i): Person => ({
      home,
      // sunflower spacing keeps people evenly apart without a visible grid
      angle: turn + i * 2.39996 + (rand() - 0.5) * 0.5,
      spread: Math.sqrt((i + 0.6) / count) * (0.82 + rand() * 0.36),
      size: i === 0 ? 4.6 : 1.5 + rand() * rand() * 2.6,
      phase: rand() * TAU,
      lane: rand() * 2 - 1,
      heat: 0,
      path: new Float32Array(8),
    }));
    for (let i = 1; i < group.length; i++) {
      ties.push([group[i], group[Math.floor(rand() * Math.min(i, 4))]]);
    }
    people.push(...group);
    return group;
  });

  // people who know someone in the next community over
  for (let i = 0; i < groups.length * 3; i++) {
    const a = groups[i % groups.length];
    const near = groups
      .filter((g) => g !== a)
      .sort((g, h) => gap(a, g) - gap(a, h))[i % 3];
    ties.push([a[Math.floor(rand() * a.length)], near[Math.floor(rand() * near.length)]]);
  }
  return { portrait, people, ties };
}

function gap(a: Person[], b: Person[]) {
  return Math.hypot(a[0].home.u - b[0].home.u, a[0].home.v - b[0].home.v);
}

/* --------------------------------- drawing ------------------------------- */

function bezier(path: Float32Array, p: number): [number, number] {
  const q = 1 - p;
  const a = q * q * q;
  const b = 3 * q * q * p;
  const c = 3 * q * p * p;
  const d = p * p * p;
  return [
    a * path[0] + b * path[2] + c * path[4] + d * path[6],
    a * path[1] + b * path[3] + c * path[5] + d * path[7],
  ];
}

function traceThread(ctx: CanvasRenderingContext2D, path: Float32Array) {
  ctx.moveTo(path[0], path[1]);
  ctx.bezierCurveTo(path[2], path[3], path[4], path[5], path[6], path[7]);
}

function glow(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, r: number, rgb: string, alpha: number
) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.4, `rgba(${rgb},${alpha * 0.36})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/* ---------------------------------- mount -------------------------------- */

export function mountHearthField(
  canvas: HTMLCanvasElement,
  ember: Element,
  content: HTMLElement
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pointer = { x: 0, y: 0, active: false, driftX: 0, driftY: 0 };
  let w = 0;
  let h = 0;
  let raf = 0;
  let last = performance.now();
  let maxDpr = 2;
  let slowFrames = 0;

  const firstVisit = !scene.network;

  const resize = () => {
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const portrait = w < h * 0.85;
    if (scene.network?.portrait !== portrait) {
      scene.network = buildNetwork(portrait);
      scene.sparks.length = 0;
    }
    if (still) draw(0);
  };

  const draw = (dt: number) => {
    const { people, ties } = scene.network!;
    const t = (scene.time += dt);
    const frame = canvas.getBoundingClientRect();
    const fire = ember.getBoundingClientRect();
    const box = content.getBoundingClientRect();
    const fx = fire.left + fire.width / 2 - frame.left;
    const fy = fire.top + fire.height / 2 - frame.top;
    const half = Math.min(box.width / 2, 250);
    const reach = Math.hypot(w, h) * 0.62;

    scene.stoke += (scene.stokeTarget - scene.stoke) * Math.min(1, dt * 4);
    scene.flare *= Math.exp(-dt * 1.5);
    const flicker = still
      ? 0
      : 0.06 * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 5.1 + 1) + 0.03 * Math.sin(t * 8.7);
    const fireLevel = 1 + flicker + scene.stoke * 0.55 + scene.flare * 0.8;

    // the page leans very slightly toward the pointer; near things move more
    const aimX = pointer.active ? (pointer.x - w / 2) / w : 0;
    const aimY = pointer.active ? (pointer.y - h / 2) / h : 0;
    pointer.driftX += (aimX - pointer.driftX) * Math.min(1, dt * 2);
    pointer.driftY += (aimY - pointer.driftY) * Math.min(1, dt * 2);

    /* positions */
    const cluster = Math.min(w, h) * (w < h ? 0.25 : 0.155);
    for (const person of people) {
      const { home, path } = person;
      const hx = home.u * w - pointer.driftX * 34 * home.depth;
      const hy = home.v * h - pointer.driftY * 34 * home.depth;
      const r = cluster * person.spread * (0.7 + home.depth * 0.45);
      const a = person.angle + 0.1 * Math.sin(t * 0.13 + home.phase);
      const x = hx + Math.cos(a) * r * 1.15 + 5 * Math.sin(t * 0.37 + person.phase);
      const y = hy + Math.sin(a) * r + 5 * Math.cos(t * 0.31 + person.phase * 1.7);

      const dx = fx - hx;
      const dy = fy - hy;
      const sway = 0.16 * home.curl + 0.035 * Math.sin(t * 0.22 + home.phase);
      // threads from below swing wide and enter from the side, so they cradle
      // the text instead of running behind it
      const below = Math.min(1, Math.max(0, (hy - fy) / (h * 0.3)));
      const side = hx < fx ? -1 : 1;

      path[0] = x;
      path[1] = y;
      path[2] = hx + dx * 0.3 - dy * sway + side * below * half * 0.35;
      path[3] = hy + dy * 0.3 + dx * sway;
      path[4] = fx - dx * 0.3 * (1 - below) + side * below * half * 1.5 + person.lane * 16;
      path[5] = fy - dy * 0.34 * (1 - below) - below * 20 + person.lane * 16;
      path[6] = fx + person.lane * 3;
      path[7] = fy;

      let target = 0;
      if (pointer.active) {
        const d = Math.hypot(pointer.x - x, pointer.y - y);
        if (d < POINTER_REACH) target = (1 - d / POINTER_REACH) ** 1.5;
      }
      const rate = target > person.heat ? 9 : 1.6;
      person.heat += (target - person.heat) * Math.min(1, dt * rate);
    }

    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = "round";

    /* threads: flat strokes, then one tint near the fire, which is far
       cheaper than giving every stroke its own gradient */
    ctx.strokeStyle = `rgba(${GROOVE},0.42)`;
    for (const { home, path } of people) {
      ctx.globalAlpha = 0.28 + 0.6 * (home.depth - 0.4);
      ctx.lineWidth = 0.5 + 0.55 * home.depth;
      ctx.beginPath();
      traceThread(ctx, path);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const warmth = reach * 0.4;
    const heat = ctx.createRadialGradient(fx, fy, 0, fx, fy, warmth);
    heat.addColorStop(0, `rgba(${EMBER},1)`);
    heat.addColorStop(0.38, `rgba(${EMBER},0.95)`);
    heat.addColorStop(1, `rgba(${EMBER},0)`);
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = heat;
    ctx.fillRect(fx - warmth, fy - warmth, warmth * 2, warmth * 2);

    /* white lower lip under the nearer threads, so they read as etched */
    ctx.globalCompositeOperation = "destination-over";
    ctx.save();
    ctx.translate(0, 1.3);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    for (const { home, path } of people) {
      if (home.depth < 0.75) continue;
      ctx.beginPath();
      traceThread(ctx, path);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalCompositeOperation = "source-over";

    /* ties between people, bowed gently toward the fire */
    ctx.strokeStyle = `rgb(${GROOVE})`;
    ctx.lineWidth = 0.7;
    for (const [a, b] of ties) {
      const mx = (a.path[0] + b.path[0]) / 2;
      const my = (a.path[1] + b.path[1]) / 2;
      const pull = a.home === b.home ? 0.03 : 0.2;
      ctx.globalAlpha = 0.24 * Math.min(a.home.depth, b.home.depth);
      ctx.beginPath();
      ctx.moveTo(a.path[0], a.path[1]);
      ctx.quadraticCurveTo(mx + (fx - mx) * pull, my + (fy - my) * pull, b.path[0], b.path[1]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    /* threads the pointer has warmed */
    ctx.strokeStyle = `rgb(${EMBER})`;
    for (const person of people) {
      if (person.heat < 0.02) continue;
      ctx.globalAlpha = person.heat * 0.75;
      ctx.lineWidth = 0.8 + person.heat * 0.7;
      ctx.beginPath();
      traceThread(ctx, person.path);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    /* rings of light */
    for (let i = scene.waves.length - 1; i >= 0; i--) {
      const radius = (scene.waves[i] += WAVE_SPEED * dt);
      const inner = Math.max(0, radius - 240);
      const fade = Math.max(0, 1 - radius / (reach * 1.7));
      if (fade === 0) {
        scene.waves.splice(i, 1);
        continue;
      }
      const ring = ctx.createRadialGradient(fx, fy, inner, fx, fy, radius + 40);
      ring.addColorStop(0, `rgba(${FLAME},0)`);
      ring.addColorStop(0.8, `rgba(${EMBER},${0.8 * fade})`);
      ring.addColorStop(1, `rgba(${FLAME},0)`);
      ctx.strokeStyle = ring;
      ctx.lineWidth = 1.2;
      for (const person of people) {
        ctx.beginPath();
        traceThread(ctx, person.path);
        ctx.stroke();
        const d = Math.hypot(person.path[0] - fx, person.path[1] - fy);
        if (d < radius && d > radius - 60) person.heat = Math.max(person.heat, fade);
      }
    }

    /* people */
    for (const person of people) {
      const [x, y] = person.path;
      const { depth } = person.home;
      const r = person.size * (0.55 + depth * 0.55) * (1 + person.heat * 0.45);
      if (person.heat > 0.03) glow(ctx, x, y, r * 3 + 12, FLAME, person.heat * 0.5);
      ctx.fillStyle = "#fff";
      dot(ctx, x, y + 1.3, r + 0.4);
      ctx.fillStyle = `rgba(${GROOVE},${0.3 + depth * 0.42})`;
      dot(ctx, x, y, r);
      if (r > 2.7) {
        // larger people read as small carved beads
        ctx.fillStyle = "#fdfcfa";
        dot(ctx, x, y + 0.3, r - 1.1);
      }
      if (person.heat > 0.03) {
        ctx.fillStyle = `rgba(${EMBER},${Math.min(1, person.heat * 1.3)})`;
        dot(ctx, x, y, r);
      }
    }

    /* sparks running along threads */
    if (!still && Math.random() < dt * (1.5 + scene.stoke * 9)) sendSparks(1);
    for (let i = scene.sparks.length - 1; i >= 0; i--) {
      const spark = scene.sparks[i];
      spark.p += spark.speed * dt;
      if (spark.p >= 1) {
        if (spark.outward) spark.person.heat = 1;
        else scene.flare = Math.min(1, scene.flare + 0.14);
        scene.sparks.splice(i, 1);
        continue;
      }
      if (spark.p <= 0) continue;
      const at = (p: number) => bezier(spark.person.path, spark.outward ? 1 - p : p);
      const fade = Math.min(1, spark.p * 8);
      let [px, py] = at(Math.max(0, spark.p - 0.13));
      ctx.strokeStyle = `rgb(${EMBER})`;
      for (let s = 1; s <= 8; s++) {
        const [nx, ny] = at(Math.max(0, spark.p - 0.13 * (1 - s / 8)));
        ctx.globalAlpha = fade * (s / 8) ** 1.6 * 0.85;
        ctx.lineWidth = 0.6 + s * 0.16;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        px = nx;
        py = ny;
      }
      ctx.globalAlpha = 1;
      glow(ctx, px, py, 13, FLAME, 0.55 * fade);
      ctx.fillStyle = `rgba(${EMBER},${fade})`;
      dot(ctx, px, py, 1.9);
    }

    /* clear the page behind the text, then let firelight back in on top */
    const textTop = fy + 24;
    const textBottom = box.bottom - frame.top + 26;
    const ry = (textBottom - textTop) / 2;
    const rx = half + (w < 640 ? 10 : 70);
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.translate(fx, textTop + ry);
    ctx.scale(rx * 1.3, ry * 1.3);
    const clearing = ctx.createRadialGradient(0, 0, 0.45, 0, 0, 1);
    clearing.addColorStop(0, "rgba(0,0,0,0.97)");
    clearing.addColorStop(0.5, "rgba(0,0,0,0.72)");
    clearing.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = clearing;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();

    glow(ctx, fx, fy, 210 + 50 * fireLevel, FLAME, 0.13 * fireLevel);
    glow(ctx, fx, fy, 58, FLAME, 0.34 * fireLevel);

    /* cinders rising from the chimney */
    if (!still && scene.cinders.length < 26 && Math.random() < dt * (2.2 + scene.stoke * 12 + scene.flare * 16)) {
      scene.cinders.push({
        x: (Math.random() - 0.5) * 34,
        y: -42,
        vy: 20 + Math.random() * 26,
        age: 0,
        life: 1.8 + Math.random() * 2,
        size: 0.7 + Math.random() * 1.1,
        phase: Math.random() * TAU,
      });
    }
    for (let i = scene.cinders.length - 1; i >= 0; i--) {
      const c = scene.cinders[i];
      c.age += dt;
      if (c.age > c.life) {
        scene.cinders.splice(i, 1);
        continue;
      }
      c.y -= c.vy * dt;
      const life = c.age / c.life;
      const x = fx + c.x * (1 + life) + 9 * Math.sin(c.age * 1.7 + c.phase);
      ctx.fillStyle = `rgba(${EMBER},${0.75 * Math.sin(Math.PI * life)})`;
      dot(ctx, x, fy + c.y, c.size * (1 - life * 0.5));
    }

    /* first visit: the network only exists where the light has reached */
    if (scene.reveal < reach * 1.8) {
      scene.reveal = still ? Infinity : scene.reveal + WAVE_SPEED * dt;
      if (Number.isFinite(scene.reveal)) {
        const edge = scene.reveal + 40;
        const lit = ctx.createRadialGradient(fx, fy, Math.max(0, edge - 200), fx, fy, edge);
        lit.addColorStop(0, "#000");
        lit.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalCompositeOperation = "destination-in";
        ctx.fillStyle = lit;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = "source-over";
      }
    }
  };

  const tick = (now: number) => {
    // on slow machines, trade sharpness for a steady frame rate
    slowFrames = now - last > 26 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
    if (slowFrames > 45 && maxDpr > 1) {
      maxDpr = 1;
      resize();
    }
    draw(Math.min(0.05, (now - last) / 1000));
    last = now;
    raf = requestAnimationFrame(tick);
  };

  const onPointerMove = (e: PointerEvent) => {
    const frame = canvas.getBoundingClientRect();
    pointer.x = e.clientX - frame.left;
    pointer.y = e.clientY - frame.top;
    pointer.active = true;
  };
  const onPointerGone = () => {
    pointer.active = false;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") pointer.active = false;
  };

  scene.stokeTarget = 0;
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  if (still) {
    // one still frame, redrawn only when the layout changes
    observer.observe(content);
  } else {
    if (firstVisit) igniteHearth();
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerGone);
    document.documentElement.addEventListener("pointerleave", onPointerGone);
    raf = requestAnimationFrame(tick);
  }

  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerGone);
    document.documentElement.removeEventListener("pointerleave", onPointerGone);
  };
}
