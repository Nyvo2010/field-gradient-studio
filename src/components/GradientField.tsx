import { useMemo } from "react";
import MorphGradient from "./MorphGradient";
import { FIELD_MIXING, buildSpots, type FieldSettings, type PaletteColor } from "../lib/field";

type GradientFieldProps = {
  colors: PaletteColor[];
  settings: FieldSettings;
  /** Combined canvas scale × display scale, so texture matches the export. */
  textureScale: number;
};

/**
 * Static mesh gradient: one seeded composition with a grain layer on top.
 * Randomising the seed rebuilds the geometry, not just the colours.
 */
export default function GradientField({ colors, settings, textureScale }: GradientFieldProps) {
  const spots = useMemo(() => buildSpots(colors), [colors]);

  const blur = settings.blur * textureScale;
  const pad = Math.max(8, Math.ceil(blur * 2 + 8));
  const grainA = Math.max(1, 260 * textureScale);
  const grainB = Math.max(1, 520 * textureScale);

  return (
    <div className="field">
      <div
        className="field__shader"
        style={{
          inset: `-${pad}px`,
          filter: `blur(${blur}px) contrast(1.2)`,
        }}
      >
        <MorphGradient
          colors={spots}
          seed={settings.positions}
          scale={settings.spread}
          warp={settings.distortion}
          swirl={settings.swirl}
          mixing={FIELD_MIXING}
        />
      </div>
      <div
        className="field__grain"
        style={{
          opacity: settings.grain,
          backgroundSize: `${grainA}px ${grainA}px, ${grainB}px ${grainB}px`,
        }}
        aria-hidden="true"
      />
    </div>
  );
}
