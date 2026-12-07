import { useEffect, useMemo, useRef, type CSSProperties } from "react";

/* -------------------------------------------------------------------------- */
/*                                    types                                   */
/* -------------------------------------------------------------------------- */

export const MAX_BLOBS = 10;

/**
 * Eight composition families. A layout is generated from one of these, which is
 * what keeps two random seeds from collapsing into the same silhouette.
 */
export const LAYOUT_SHAPES = [
  "coast",
  "bands",
  "island",
  "wash",
  "bloom",
  "ridge",
  "split",
  "orbit",
] as const;

export type LayoutShape = (typeof LAYOUT_SHAPES)[number];

export type GradientBlob = {
  /** Centre in the normalised field, 0–1, y pointing up. */
  x: number;
  y: number;
  /** Radii as a fraction of the field height, so blobs stay round in any aspect. */
  rx: number;
  ry: number;
  /** Rotation in radians. */
  angle: number;
  /** Relative pull of the spot. 1 is neutral. */
  weight: number;
  /** Higher values pinch the spot into a tighter, more defined shape. */
  sharpness: number;
};

export type GradientLayout = {
  seed: number;
  shape: LayoutShape;
  /**
   * Palette permutation: blob `i` is painted with `colors[order[i]]`. Grounds
   * and accents therefore trade colours between seeds instead of every layout
   * being the same green mass with a different smudge.
   */
  order: number[];
  blobs: GradientBlob[];
};

export type GradientFrame = {
  blobs: GradientBlob[];
  colors: string[];
};

export type MorphGradientProps = {
  /** Hex colours. Blob count matches the palette; at most ten are used. */
  colors: string[];
  /** Any number. The same seed always produces the same shape. */
  seed: number;
  /** Freeze the layout (static) or glide between layouts (moving). */
  animate?: boolean;
  /** Seconds each shape spends on screen before morphing into the next. */
  speed?: number;
  /** Zoom. 1 is neutral, above 1 pushes in. */
  scale?: number;
  /** Wave distortion of the field, 0–1. */
  warp?: number;
  /** Vortex twist around the centre, 0–1. */
  swirl?: number;
  /** 0 keeps spots defined, 1 washes them into one another. */
  mixing?: number;
  className?: string;
  style?: CSSProperties;
};

/* -------------------------------------------------------------------------- */
/*                             seeded randomness                              */
/* -------------------------------------------------------------------------- */

type Rand = () => number;

const TAU = Math.PI * 2;

function mulberry32(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedToInt(seed: number): number {
  const wrapped = Math.abs(seed * 7919 + 104729) % 4294967296;
  return Math.floor(wrapped) >>> 0;
}

function range(rand: Rand, min: number, max: number) {
  return min + rand() * (max - min);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function blob(
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number,
  weight: number,
  sharpness: number,
): GradientBlob {
  return { x, y, rx, ry, angle, weight, sharpness };
}

/** A tight, bright spot used to fill palette slots a shape does not need. */
function accent(rand: Rand, x: number, y: number, angle: number): GradientBlob {
  return blob(
    x,
    y,
    range(rand, 0.18, 0.4),
    range(rand, 0.12, 0.28),
    angle,
    range(rand, 1.5, 2.6),
    range(rand, 2.4, 4.4),
  );
}

/**
 * Fills leftover palette slots with accents spread on a golden-angle spiral,
 * so later colours land across the field instead of piling up in one corner.
 */
function complete(rand: Rand, blobs: GradientBlob[], count: number): GradientBlob[] {
  const filled = blobs.slice();
  const startAngle = range(rand, 0, TAU);
  const startReach = range(rand, 0.12, 0.34);

  while (filled.length < count) {
    const index = filled.length;
    const angle = startAngle + index * 2.39996;
    const reach = clamp(startReach + (index % 3) * 0.09, 0.05, 0.5);

    filled.push(
      accent(
        rand,
        clamp(0.5 + Math.cos(angle) * reach + range(rand, -0.12, 0.12), 0.02, 0.98),
        clamp(0.5 + Math.sin(angle) * reach + range(rand, -0.12, 0.12), 0.02, 0.98),
        angle + range(rand, -0.5, 0.5),
      ),
    );
  }

  return filled.slice(0, count);
}

/* -------------------------------------------------------------------------- */
/*                                  shapes                                    */
/* -------------------------------------------------------------------------- */

/** One mass in a corner, a counterweight opposite it, and a sweep between. */
function coastLayout(rand: Rand, count: number): GradientBlob[] {
  const side = rand() < 0.5 ? 1 : -1;
  const blobs = [
    blob(
      range(rand, 0.02, 0.34),
      range(rand, 0.6, 0.95),
      range(rand, 0.85, 1.3),
      range(rand, 0.65, 1.05),
      range(rand, -0.4, 0.4),
      1.45,
      range(rand, 1.5, 2.1),
    ),
    blob(
      range(rand, 0.66, 0.98),
      range(rand, 0.02, 0.38),
      range(rand, 0.6, 0.95),
      range(rand, 0.5, 0.85),
      range(rand, -0.4, 0.4),
      1.2,
      range(rand, 1.6, 2.2),
    ),
    blob(
      0.5 + side * range(rand, 0.05, 0.2),
      0.5 + range(rand, -0.12, 0.12),
      range(rand, 0.7, 1.05),
      range(rand, 0.18, 0.34),
      side * range(rand, 0.35, 0.7),
      1.25,
      range(rand, 2.2, 3.4),
    ),
  ];
  return complete(rand, blobs, count);
}

/** Stacked ribbons, tilted off-axis. */
function bandsLayout(rand: Rand, count: number): GradientBlob[] {
  const bands = clamp(3 + (rand() < 0.5 ? 0 : 1), 2, count);
  const angle = range(rand, -0.9, 0.9) + (rand() < 0.5 ? 0 : Math.PI / 2);
  const normalX = Math.cos(angle + Math.PI / 2);
  const normalY = Math.sin(angle + Math.PI / 2);
  const spread = range(rand, 0.5, 0.85);
  const blobs: GradientBlob[] = [];

  for (let i = 0; i < bands; i += 1) {
    const offset = bands === 1 ? 0 : i / (bands - 1) - 0.5;
    blobs.push(
      blob(
        clamp(0.5 + normalX * offset * spread + range(rand, -0.05, 0.05), -0.2, 1.2),
        clamp(0.5 + normalY * offset * spread + range(rand, -0.05, 0.05), -0.2, 1.2),
        range(rand, 0.6, 1.05),
        range(rand, 0.1, 0.24),
        angle + range(rand, -0.18, 0.18),
        range(rand, 1.1, 1.7),
        range(rand, 2.0, 3.4),
      ),
    );
  }

  return complete(rand, blobs, count);
}

/** A broad ground with a cluster of tight spots sitting off-centre. */
function islandLayout(rand: Rand, count: number): GradientBlob[] {
  const blobs = [
    blob(
      range(rand, 0.3, 0.7),
      range(rand, 0.35, 0.65),
      range(rand, 1.1, 1.6),
      range(rand, 0.9, 1.3),
      range(rand, 0, 0.6),
      1.5,
      range(rand, 1.2, 1.8),
    ),
  ];

  const cx = range(rand, 0.25, 0.75);
  const cy = range(rand, 0.25, 0.75);
  const focus = 2 + Math.floor(rand() * 2);

  for (let i = 0; i < focus; i += 1) {
    blobs.push(
      blob(
        clamp(cx + range(rand, -0.22, 0.22), 0.05, 0.95),
        clamp(cy + range(rand, -0.22, 0.22), 0.05, 0.95),
        range(rand, 0.2, 0.42),
        range(rand, 0.16, 0.34),
        range(rand, 0, TAU),
        range(rand, 1.4, 2.4),
        range(rand, 2.6, 4.4),
      ),
    );
  }

  return complete(rand, blobs, count);
}

/** Two huge, very soft grounds meeting on a diagonal, plus a bright core. */
function washLayout(rand: Rand, count: number): GradientBlob[] {
  const diagonal = rand() < 0.5 ? 1 : -1;
  const blobs = [
    blob(
      range(rand, 0.1, 0.38),
      range(rand, 0.62, 0.92),
      range(rand, 1.05, 1.55),
      range(rand, 0.85, 1.2),
      range(rand, -0.5, 0.5),
      1.3,
      range(rand, 1.1, 1.7),
    ),
    blob(
      range(rand, 0.62, 0.92),
      range(rand, 0.08, 0.38),
      range(rand, 1.05, 1.55),
      range(rand, 0.85, 1.2),
      range(rand, -0.5, 0.5),
      1.3,
      range(rand, 1.1, 1.7),
    ),
    blob(
      clamp(0.5 + diagonal * range(rand, 0, 0.18), 0, 1),
      clamp(0.5 + diagonal * range(rand, 0, 0.18), 0, 1),
      range(rand, 0.5, 0.9),
      range(rand, 0.3, 0.55),
      range(rand, 0, TAU),
      1.2,
      range(rand, 1.8, 2.8),
    ),
  ];

  return complete(rand, blobs, count);
}

/** Petals radiating from one point over a soft ground. */
function bloomLayout(rand: Rand, count: number): GradientBlob[] {
  const cx = range(rand, 0.28, 0.72);
  const cy = range(rand, 0.3, 0.7);
  const blobs = [
    blob(
      1 - cx,
      1 - cy,
      range(rand, 1.0, 1.45),
      range(rand, 0.85, 1.2),
      range(rand, 0, 0.5),
      1.4,
      range(rand, 1.2, 1.8),
    ),
  ];

  const start = range(rand, 0, TAU);
  const petals = 3 + Math.floor(rand() * 3);

  for (let i = 0; i < petals; i += 1) {
    const angle = start + (i / petals) * TAU + range(rand, -0.25, 0.25);
    const reach = range(rand, 0.18, 0.36);
    blobs.push(
      blob(
        clamp(cx + Math.cos(angle) * reach, 0.04, 0.96),
        clamp(cy + Math.sin(angle) * reach, 0.04, 0.96),
        range(rand, 0.26, 0.5),
        range(rand, 0.1, 0.22),
        angle,
        range(rand, 1.2, 2.1),
        range(rand, 2.2, 3.4),
      ),
    );
  }

  return complete(rand, blobs, count);
}

/** A chain of overlapping spots following a sine path across the field. */
function ridgeLayout(rand: Rand, count: number): GradientBlob[] {
  const segments = clamp(4 + Math.floor(rand() * 3), 3, count);
  const amplitude = range(rand, 0.14, 0.32);
  const frequency = range(rand, 0.55, 1.2);
  const phase = range(rand, 0, TAU);
  const blobs: GradientBlob[] = [];

  for (let i = 0; i < segments; i += 1) {
    const t = (i + 0.5) / segments;
    blobs.push(
      blob(
        0.02 + t * 0.96 + range(rand, -0.04, 0.04),
        clamp(0.5 + amplitude * Math.sin(frequency * TAU * t + phase), 0.02, 0.98),
        range(rand, 0.26, 0.46),
        range(rand, 0.32, 0.56),
        range(rand, -0.6, 0.6),
        range(rand, 1.2, 1.9),
        range(rand, 1.8, 3.0),
      ),
    );
  }

  return complete(rand, blobs, count);
}

/** Two big fields pressed together along a seam, with one bright accent on it. */
function splitLayout(rand: Rand, count: number): GradientBlob[] {
  const angle = range(rand, -1.2, 1.2);
  const tilt = range(rand, 0.12, 0.34);
  const normalX = Math.cos(angle + Math.PI / 2);
  const normalY = Math.sin(angle + Math.PI / 2);
  const blobs = [
    blob(
      clamp(0.5 - normalX * tilt, -0.1, 1.1),
      clamp(0.5 - normalY * tilt, -0.1, 1.1),
      range(rand, 0.95, 1.45),
      range(rand, 0.6, 1.0),
      angle,
      1.45,
      range(rand, 1.4, 2.0),
    ),
    blob(
      clamp(0.5 + normalX * tilt, -0.1, 1.1),
      clamp(0.5 + normalY * tilt, -0.1, 1.1),
      range(rand, 0.95, 1.45),
      range(rand, 0.6, 1.0),
      angle,
      1.45,
      range(rand, 1.4, 2.0),
    ),
    blob(
      clamp(0.5 + range(rand, -0.1, 0.1), 0, 1),
      clamp(0.5 + range(rand, -0.1, 0.1), 0, 1),
      range(rand, 0.45, 0.8),
      range(rand, 0.14, 0.3),
      angle + range(rand, -0.2, 0.2),
      1.3,
      range(rand, 2.2, 3.4),
    ),
  ];

  return complete(rand, blobs, count);
}

/** A ground with an arc of orbiting spots sweeping around one edge. */
function orbitLayout(rand: Rand, count: number): GradientBlob[] {
  const cx = range(rand, 0.38, 0.62);
  const cy = range(rand, 0.35, 0.65);
  const radius = range(rand, 0.18, 0.32);
  const spin = range(rand, 0, TAU);

  const blobs = [
    blob(
      clamp(1 - cx, 0.05, 0.95),
      clamp(1 - cy, 0.05, 0.95),
      range(rand, 0.85, 1.2),
      range(rand, 0.7, 1.0),
      range(rand, 0, 0.6),
      1.4,
      range(rand, 1.2, 1.8),
    ),
  ];

  const orbiters = clamp(3 + Math.floor(rand() * 3), 2, count - 1);

  for (let i = 0; i < orbiters; i += 1) {
    const angle = spin + (i / orbiters) * TAU + range(rand, -0.2, 0.2);
    const reach = radius * range(rand, 0.85, 1.25);
    blobs.push(
      blob(
        clamp(cx + Math.cos(angle) * reach, 0.02, 0.98),
        clamp(cy + Math.sin(angle) * reach, 0.02, 0.98),
        range(rand, 0.3, 0.55),
        range(rand, 0.12, 0.26),
        angle + Math.PI / 2,
        range(rand, 1.2, 2.1),
        range(rand, 2.2, 3.6),
      ),
    );
  }

  return complete(rand, blobs, count);
}

const BUILDERS: Record<LayoutShape, (rand: Rand, count: number) => GradientBlob[]> = {
  coast: coastLayout,
  bands: bandsLayout,
  island: islandLayout,
  wash: washLayout,
  bloom: bloomLayout,
  ridge: ridgeLayout,
  split: splitLayout,
  orbit: orbitLayout,
};

/* -------------------------------------------------------------------------- */
/*                                  layouts                                   */
/* -------------------------------------------------------------------------- */

function shuffledIndices(rand: Rand, length: number) {
  const indices = Array.from({ length }, (_, index) => index);
  for (let i = length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const swap = indices[i];
    indices[i] = indices[j];
    indices[j] = swap;
  }
  return indices;
}

/**
 * Builds one composition. `shape` is optional; leave it out to let the seed
 * pick one of the eight families.
 */
export function createLayout(seed: number, count: number, shape?: LayoutShape): GradientLayout {
  const total = clamp(Math.round(count), 2, MAX_BLOBS);
  const rand = mulberry32(seedToInt(seed));
  const chosen = shape ?? LAYOUT_SHAPES[Math.floor(rand() * LAYOUT_SHAPES.length)];

  return {
    seed,
    shape: chosen,
    order: shuffledIndices(rand, total),
    blobs: BUILDERS[chosen](rand, total),
  };
}

/**
 * A short loop of layouts for the moving version. Shapes are stepped through
 * the archetype list so consecutive layouts are always visibly different.
 */
export function createLayoutSequence(seed: number, count: number, steps = 5): GradientLayout[] {
  const rand = mulberry32(seedToInt(seed + 13.37));
  const start = Math.floor(rand() * LAYOUT_SHAPES.length);
  const layouts = Array.from({ length: Math.max(2, steps) }, (_, index) => {
    const shape = LAYOUT_SHAPES[(start + index) % LAYOUT_SHAPES.length];
    return createLayout(seed + index * 71.7, count, shape);
  });

  // One palette mapping for the whole loop: the shapes morph, the colour
  // assignment does not, so nothing crossfades through grey mid-transition.
  const order = layouts[0].order;
  return layouts.map((layout) => ({ ...layout, order }));
}

/** Maps a layout's palette permutation onto hex colours, blob by blob. */
export function resolveColors(layout: GradientLayout | undefined, palette: string[]): string[] {
  if (!layout || palette.length === 0) return [];

  const fallback = palette[0];
  return layout.blobs.map((_, index) => {
    const slot = layout.order[index] ?? index;
    return palette[slot % palette.length] ?? fallback;
  });
}

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

function lerpAngle(from: number, to: number, amount: number) {
  const delta = ((to - from + Math.PI * 3) % TAU) - Math.PI;
  return from + delta * amount;
}

/** Interpolates two layouts blob by blob. */
export function blendBlobs(from: GradientBlob[], to: GradientBlob[], amount: number): GradientBlob[] {
  return from.map((start, index) => {
    const end = to[Math.min(index, to.length - 1)] ?? start;
    return {
      x: lerp(start.x, end.x, amount),
      y: lerp(start.y, end.y, amount),
      rx: lerp(start.rx, end.rx, amount),
      ry: lerp(start.ry, end.ry, amount),
      angle: lerpAngle(start.angle, end.angle, amount),
      weight: lerp(start.weight, end.weight, amount),
      sharpness: lerp(start.sharpness, end.sharpness, amount),
    };
  });
}

function toHex(red: number, green: number, blue: number) {
  const channel = (value: number) =>
    clamp(Math.round(value * 255), 0, 255)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}

function mixHex(from: string, to: string, amount: number) {
  const a = parseHex(from);
  const b = parseHex(to);
  return toHex(
    lerp(a[0], b[0], amount),
    lerp(a[1], b[1], amount),
    lerp(a[2], b[2], amount),
  );
}

/** Interpolates two colour lists, so the palette morphs with the shapes. */
export function mixColors(from: string[], to: string[], amount: number): string[] {
  return from.map((color, index) => mixHex(color, to[index] ?? color, amount));
}

function smootherstep(value: number) {
  const t = clamp(value, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Samples the loop at a moment in time: hold each shape, then morph to the
 * next one across the rest of the step.
 */
export function sampleSequence(
  layouts: GradientLayout[],
  durationMs: number,
  elapsedMs: number,
  palette: string[],
): GradientFrame {
  if (layouts.length === 0) return { blobs: [], colors: [] };
  if (layouts.length === 1 || durationMs <= 0) {
    return { blobs: layouts[0].blobs, colors: resolveColors(layouts[0], palette) };
  }

  const step = elapsedMs / durationMs;
  const index = Math.floor(step) % layouts.length;
  const local = step - Math.floor(step);
  const travel = 0.68;
  const progress = smootherstep((local - (1 - travel)) / travel);

  const from = layouts[index];
  const to = layouts[(index + 1) % layouts.length];

  if (progress <= 0) {
    return { blobs: from.blobs, colors: resolveColors(from, palette) };
  }

  return {
    blobs: blendBlobs(from.blobs, to.blobs, progress),
    colors: mixColors(resolveColors(from, palette), resolveColors(to, palette), progress),
  };
}

/* -------------------------------------------------------------------------- */
/*                                   shader                                   */
/* -------------------------------------------------------------------------- */

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

#define MAX_BLOBS ${MAX_BLOBS}

uniform vec2 u_resolution;
uniform float u_aspect;
uniform float u_scale;
uniform float u_warp;
uniform float u_swirl;
uniform float u_mixing;
uniform float u_time;
uniform float u_motion;
uniform int u_count;
uniform vec4 u_blobs[MAX_BLOBS];  // x, y, radius x, radius y
uniform vec4 u_shape[MAX_BLOBS];  // weight, sharpness, angle, drift phase
uniform vec3 u_colors[MAX_BLOBS];

in vec2 v_uv;
out vec4 fragColor;

const float PI = 3.14159265359;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec2 rotate(vec2 p, float angle) {
  float s = sin(angle);
  float c = cos(angle);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 field = (uv - 0.5) / max(u_scale, 0.1) + 0.5;

  float radius = smoothstep(0.0, 0.9, length((field - 0.5) * vec2(u_aspect, 1.0)));
  float falloff = 1.0 - radius;
  float phase = u_time * 0.4 * u_motion;

  // Two crossed waves push the field around, strongest away from the centre.
  vec2 warped = field;
  warped.x += u_warp * falloff * 0.26 * cos(PI * 0.4 + 2.0 * smoothstep(0.0, 1.0, warped.y) + phase);
  warped.y += u_warp * falloff * 0.26 * cos(PI * 0.9 + 2.0 * smoothstep(0.0, 1.0, warped.x) + phase * 1.3);

  // Vortex: twist grows with distance so the edges spiral.
  warped = rotate(warped - 0.5, -u_swirl * 1.8 * radius * radius) + 0.5;

  // A little noise keeps borders organic rather than geometric.
  float wobble = valueNoise(warped * vec2(u_aspect, 1.0) * 2.6 + phase * 0.6) - 0.5;
  warped += wobble * 0.045 * (0.35 + u_warp);

  // The first colour is the base wash: it covers the whole field, so no corner
  // can ever fall through to black, and every later shape paints on top of it.
  vec3 color = u_colors[0];

  for (int i = 0; i < MAX_BLOBS; i++) {
    if (i >= u_count) break;

    vec4 b = u_blobs[i];
    vec4 s = u_shape[i];

    vec2 delta = (warped - b.xy) * vec2(u_aspect, 1.0);
    delta = rotate(delta, -s.z);
    delta /= max(b.zw, vec2(1e-3));

    // Each spot drifts on its own slow orbit, so a held shape still breathes.
    delta += vec2(
      sin(u_time * 0.31 + s.w * 6.2832),
      cos(u_time * 0.27 + s.w * 9.4248)
    ) * 0.05 * u_motion;

    float distance = length(delta);

    // Each blob has a real silhouette: an opaque core with a feathered rim
    // inside its ellipse, instead of an exponential smear. Sharpness controls
    // how tight that rim is, so shapes hold an edge without looking like cut
    // paper.
    float feather = clamp(1.1 / max(s.y, 0.5), 0.25, 1.1);
    feather = mix(feather, 1.1, u_mixing);
    float profile = 1.0 - smoothstep(max(1.0 - feather, 0.0), 1.0, distance);

    // Shapes are painted instead of averaged: a spot is a translucent colour
    // field on the base wash. Small accents land last, so they stay visible on
    // top of the big grounds instead of being swallowed.
    float opacity = clamp(s.x * 0.5, 0.0, 0.96);
    float coverage = opacity * profile;

    color = mix(color, u_colors[i], clamp(coverage, 0.0, 1.0));
  }

  fragColor = vec4(color, 1.0);
}`;

/* -------------------------------------------------------------------------- */
/*                              WebGL renderer                                */
/* -------------------------------------------------------------------------- */

const MAX_PIXELS = 3_200_000;

type GradientRenderer = {
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  uniforms: Record<string, WebGLUniformLocation | null>;
};

type DrawOptions = GradientFrame & {
  scale: number;
  warp: number;
  swirl: number;
  mixing: number;
  time: number;
  motion: number;
};

export type GradientFrameOptions = {
  colors: string[];
  layout: GradientLayout;
  scale?: number;
  warp?: number;
  swirl?: number;
  mixing?: number;
  time?: number;
  motion?: number;
};

const blobScratch = new Float32Array(MAX_BLOBS * 4);
const shapeScratch = new Float32Array(MAX_BLOBS * 4);
const colorScratch = new Float32Array(MAX_BLOBS * 3);

function parseHex(hex: string): [number, number, number] {
  const raw = hex.trim().replace(/^#/, "");

  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return [
      parseInt(raw[0] + raw[0], 16) / 255,
      parseInt(raw[1] + raw[1], 16) / 255,
      parseInt(raw[2] + raw[2], 16) / 255,
    ];
  }

  if (/^[0-9a-f]{6,8}$/i.test(raw)) {
    return [
      parseInt(raw.slice(0, 2), 16) / 255,
      parseInt(raw.slice(2, 4), 16) / 255,
      parseInt(raw.slice(4, 6), 16) / 255,
    ];
  }

  return [0, 0, 0];
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }

  return shader;
}

function createGradientRenderer(
  canvas: HTMLCanvasElement,
  preserveDrawingBuffer = false,
): GradientRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer,
  });

  if (!gl) return null;

  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vertex || !fragment) return null;

  const program = gl.createProgram();
  if (!program) return null;

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  if (!buffer) return null;

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const attribute = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);

  const names = [
    "u_resolution",
    "u_aspect",
    "u_scale",
    "u_warp",
    "u_swirl",
    "u_mixing",
    "u_time",
    "u_motion",
    "u_count",
    "u_blobs[0]",
    "u_shape[0]",
    "u_colors[0]",
  ];

  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of names) uniforms[name] = gl.getUniformLocation(program, name);

  return { gl, program, buffer, uniforms };
}

function disposeRenderer(renderer: GradientRenderer) {
  renderer.gl.deleteBuffer(renderer.buffer);
  renderer.gl.deleteProgram(renderer.program);
}

function drawGradientFrame(renderer: GradientRenderer, options: DrawOptions) {
  const { gl, program, uniforms } = renderer;
  const width = Math.max(1, gl.drawingBufferWidth);
  const height = Math.max(1, gl.drawingBufferHeight);
  const count = Math.min(options.blobs.length, MAX_BLOBS, options.colors.length);

  for (let i = 0; i < count; i += 1) {
    const item = options.blobs[i];
    const color = parseHex(options.colors[i] ?? "#000000");

    blobScratch[i * 4] = item.x;
    blobScratch[i * 4 + 1] = item.y;
    blobScratch[i * 4 + 2] = item.rx;
    blobScratch[i * 4 + 3] = item.ry;

    shapeScratch[i * 4] = item.weight;
    shapeScratch[i * 4 + 1] = item.sharpness;
    shapeScratch[i * 4 + 2] = item.angle;
    shapeScratch[i * 4 + 3] = (i * 0.6180339887) % 1;

    colorScratch[i * 3] = color[0];
    colorScratch[i * 3 + 1] = color[1];
    colorScratch[i * 3 + 2] = color[2];
  }

  gl.viewport(0, 0, width, height);
  gl.useProgram(program);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.uniform2f(uniforms["u_resolution"], width, height);
  gl.uniform1f(uniforms["u_aspect"], width / height);
  gl.uniform1f(uniforms["u_scale"], options.scale);
  gl.uniform1f(uniforms["u_warp"], options.warp);
  gl.uniform1f(uniforms["u_swirl"], options.swirl);
  gl.uniform1f(uniforms["u_mixing"], options.mixing);
  gl.uniform1f(uniforms["u_time"], options.time);
  gl.uniform1f(uniforms["u_motion"], options.motion);
  gl.uniform1i(uniforms["u_count"], count);
  gl.uniform4fv(uniforms["u_blobs[0]"], blobScratch.subarray(0, count * 4));
  gl.uniform4fv(uniforms["u_shape[0]"], shapeScratch.subarray(0, count * 4));
  gl.uniform3fv(uniforms["u_colors[0]"], colorScratch.subarray(0, count * 3));

  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

/** Fits the drawing buffer to the element, capped by device ratio and pixel budget. */
function resizeCanvas(canvas: HTMLCanvasElement) {
  const rect = canvas.getBoundingClientRect();
  const cssWidth = Math.max(1, Math.round(rect.width));
  const cssHeight = Math.max(1, Math.round(rect.height));
  const deviceRatio = Math.min(window.devicePixelRatio || 1, 2);
  const budgetRatio = Math.sqrt(MAX_PIXELS / (cssWidth * cssHeight));
  const ratio = Math.max(0.5, Math.min(deviceRatio, budgetRatio));

  const width = Math.max(1, Math.round(cssWidth * ratio));
  const height = Math.max(1, Math.round(cssHeight * ratio));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

/**
 * Draws a single frame into any canvas. Used by the export path so a PNG is
 * pixel-identical to the static component at the same seed.
 */
export function renderGradientFrame(
  canvas: HTMLCanvasElement,
  options: GradientFrameOptions,
): boolean {
  const renderer = createGradientRenderer(canvas, true);
  if (!renderer) return false;

  drawGradientFrame(renderer, {
    blobs: options.layout.blobs,
    colors: resolveColors(options.layout, options.colors),
    scale: options.scale ?? 1,
    warp: options.warp ?? 0.8,
    swirl: options.swirl ?? 0.5,
    mixing: options.mixing ?? 0.2,
    time: options.time ?? 0,
    motion: options.motion ?? 0,
  });

  renderer.gl.finish();
  disposeRenderer(renderer);
  return true;
}

/* -------------------------------------------------------------------------- */
/*                                 component                                  */
/* -------------------------------------------------------------------------- */

/**
 * A mesh gradient built from real blob geometry rather than a fixed ring of
 * spots. `animate` morphs the composition through a seeded loop of layouts.
 */
export default function MorphGradient({
  colors,
  seed,
  animate = false,
  speed = 9,
  scale = 1,
  warp = 0.8,
  swirl = 0.5,
  mixing = 0.2,
  className,
  style,
}: MorphGradientProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const layouts = useMemo(
    () => createLayoutSequence(seed, colors.length),
    [seed, colors.length],
  );
  const paramsRef = useRef({
    colors,
    layouts,
    scale,
    warp,
    swirl,
    mixing,
    speed,
    animate,
  });
  const drawRef = useRef<((elapsedMs: number) => void) | null>(null);
  const startRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = createGradientRenderer(canvas);
    if (!renderer) {
      const base = colors[0] ?? "#2D6B44";
      const mid = colors[1] ?? base;
      const top = colors[colors.length - 1] ?? base;
      canvas.style.background = `radial-gradient(120% 120% at 28% 28%, ${top}, ${mid} 52%, ${base})`;
      return;
    }

    const draw = (elapsedMs: number) => {
      resizeCanvas(canvas);
      const params = paramsRef.current;
      const isMoving = params.animate && elapsedMs > 0;

      const frame: GradientFrame = isMoving
        ? sampleSequence(params.layouts, params.speed * 1000, elapsedMs, params.colors)
        : {
            blobs: params.layouts[0]?.blobs ?? [],
            colors: resolveColors(params.layouts[0], params.colors),
          };

      drawGradientFrame(renderer, {
        ...frame,
        scale: params.scale,
        warp: params.warp,
        swirl: params.swirl,
        mixing: params.mixing,
        time: elapsedMs / 1000,
        motion: isMoving ? 1 : 0,
      });
    };

    drawRef.current = draw;
    draw(0);

    const observer = new ResizeObserver(() => {
      draw(paramsRef.current.animate ? performance.now() - startRef.current : 0);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      drawRef.current = null;
      disposeRenderer(renderer);
    };
    // The renderer is created once; prop changes are pushed through paramsRef.
  }, []);

  useEffect(() => {
    paramsRef.current = { colors, layouts, scale, warp, swirl, mixing, speed, animate };

    if (!animate) {
      drawRef.current?.(0);
      return;
    }

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion) {
      drawRef.current?.(0);
      return;
    }

    startRef.current = performance.now();
    let frame = 0;

    const loop = (now: number) => {
      drawRef.current?.(Math.max(0, now - startRef.current) + 16);
      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [colors, layouts, scale, warp, swirl, mixing, speed, animate]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ display: "block", width: "100%", height: "100%", ...style }}
      aria-hidden="true"
    />
  );
}
