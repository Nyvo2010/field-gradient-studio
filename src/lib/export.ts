import { createLayout, renderGradientFrame } from "../components/MorphGradient";
import { FIELD_MIXING, buildSpots, type FieldSettings, type PaletteColor } from "./field";
import { MAX_EXPORT_PIXELS } from "./output";

type ExportOptions = {
  colors: PaletteColor[];
  settings: FieldSettings;
  width: number;
  height: number;
};

function grainDataUri({
  size,
  frequency,
  octaves,
  seed,
  slope,
  intercept,
}: {
  size: number;
  frequency: number;
  octaves: number;
  seed: number;
  slope: number;
  intercept: number;
}) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><filter id='n' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='${octaves}' seed='${seed}' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/><feComponentTransfer><feFuncR type='linear' slope='${slope}' intercept='${intercept}'/><feFuncG type='linear' slope='${slope}' intercept='${intercept}'/><feFuncB type='linear' slope='${slope}' intercept='${intercept}'/></feComponentTransfer></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not build the grain texture."));
    image.src = src;
  });
}

function fillWithImage(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  tileSize: number,
  width: number,
  height: number,
) {
  const tile = document.createElement("canvas");
  tile.width = Math.max(1, Math.round(tileSize));
  tile.height = Math.max(1, Math.round(tileSize));
  const tileCtx = tile.getContext("2d");
  if (!tileCtx) return;
  tileCtx.drawImage(image, 0, 0, tile.width, tile.height);

  const pattern = ctx.createPattern(tile, "repeat");
  if (!pattern) return;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode the PNG."));
    }, "image/png");
  });
}

export async function exportFieldPng({ colors, settings, width, height }: ExportOptions) {
  const outputWidth = Math.max(1, Math.round(width));
  const outputHeight = Math.max(1, Math.round(height));

  if (outputWidth * outputHeight > MAX_EXPORT_PIXELS) {
    throw new Error("That canvas is too large to export. Try a smaller size or lower DPI.");
  }

  const textureScale = Math.max(0.35, Math.min(outputWidth, outputHeight) / 1000);
  const blur = settings.blur * textureScale;
  const pad = Math.ceil(Math.max(12, blur * 2 + 8));

  const spots = buildSpots(colors);

  // Render the same shader the preview uses, at full output resolution.
  const field = document.createElement("canvas");
  field.width = outputWidth + pad * 2;
  field.height = outputHeight + pad * 2;

  const rendered = renderGradientFrame(field, {
    colors: spots,
    layout: createLayout(settings.positions, spots.length),
    scale: settings.spread,
    warp: settings.distortion,
    swirl: settings.swirl,
    mixing: FIELD_MIXING,
  });

  if (!rendered) {
    throw new Error("Could not render the gradient. WebGL is unavailable in this browser.");
  }

  const out = document.createElement("canvas");
  out.width = outputWidth;
  out.height = outputHeight;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Could not create the export canvas.");

  ctx.filter = `blur(${blur}px) contrast(1.2)`;
  ctx.drawImage(field, -pad, -pad, outputWidth + pad * 2, outputHeight + pad * 2);
  ctx.filter = "none";

  const tileA = Math.max(1, Math.round(260 * textureScale));
  const tileB = Math.max(1, Math.round(520 * textureScale));
  const [grainA, grainB] = await Promise.all([
    loadImage(
      grainDataUri({
        size: tileA,
        frequency: 0.9,
        octaves: 4,
        seed: 3,
        slope: 2.6,
        intercept: -0.8,
      }),
    ),
    loadImage(
      grainDataUri({
        size: tileB,
        frequency: 0.35,
        octaves: 3,
        seed: 9,
        slope: 2,
        intercept: -0.5,
      }),
    ),
  ]);

  if (settings.grain > 0) {
    const grainLayer = document.createElement("canvas");
    grainLayer.width = outputWidth;
    grainLayer.height = outputHeight;
    const grainCtx = grainLayer.getContext("2d");
    if (!grainCtx) throw new Error("Could not create the grain layer.");
    fillWithImage(grainCtx, grainA, tileA, outputWidth, outputHeight);
    fillWithImage(grainCtx, grainB, tileB, outputWidth, outputHeight);

    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = settings.grain;
    ctx.drawImage(grainLayer, 0, 0);
    ctx.restore();
  }

  const blob = await canvasToBlob(out);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `field-${outputWidth}x${outputHeight}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
