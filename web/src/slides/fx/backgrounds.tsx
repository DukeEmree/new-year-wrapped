/** Dünyaların hareketli zeminleri: Grainient (wrapped) ve Aurora (bildirim), kareye bağlı. */
import type { FC } from "react";
import { Shader } from "./Shader";
import { AURORA, GRAINIENT } from "./shaders";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** sRGB hex → OKLab */
function oklab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const oklch = (hex: string) => {
  const [L, a, b] = oklab(hex);
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
};

/** Grenli akan degrade; `colors` rampanın sırası (2-8 renk), `seed` slayttan slayta farklı akış */
export const Grainient: FC<{ colors: string[]; seed?: number; speed?: number; angle?: number }> = ({ colors, seed = 0, speed = 0.55, angle = 1.1 }) => {
  const ramp = colors.slice(0, 8).flatMap(oklab);
  return (
    <Shader
      fragment={GRAINIENT}
      uniforms={(t, frame) => ({
        uTime: t * speed + seed * 3.1,
        uRamp: { vec3: [...ramp, ...Array(24 - ramp.length).fill(0)] },
        uCount: { int: Math.min(8, colors.length) },
        uDir: [Math.cos(angle), Math.sin(angle)],
        uExtent: 1.15,
        uFlow: 1.0,
        uScale: 0.9,
        uSoftness: 0.9,
        uSeed: [seed * 1.7, seed * 0.9],
        uGrain: 0.07,
        uFrame: frame,
      })}
    />
  );
};

/** Üstten sarkan kutup ışığı; saydam, altındaki zemine karışır */
export const Aurora: FC<{ colors: string[]; height?: number; brightness?: number; seed?: number }> = ({
  colors,
  height = 0.3,
  brightness = 0.75,
  seed = 0,
}) => {
  // Ton açısı ardışık duraklar arasında kısa yoldan gitsin: ±π sınırında kırmızıdan dolaşmasın
  const lch = colors.slice(0, 4).map(oklch);
  for (let i = 1; i < lch.length; i++) {
    while (lch[i][2] - lch[i - 1][2] > Math.PI) lch[i][2] -= 2 * Math.PI;
    while (lch[i][2] - lch[i - 1][2] < -Math.PI) lch[i][2] += 2 * Math.PI;
  }
  const stops = lch.flat();
  return (
    <Shader
      fragment={AURORA}
      alpha
      uniforms={(t) => ({
        uTime: t * 2.2 + seed * 7.3,
        uStops: { vec3: [...stops, ...Array(12 - stops.length).fill(0)] },
        uStopCount: { int: Math.min(4, colors.length) },
        uAmplitude: 1.1,
        uBlend: 0.55,
        uHeight: height,
        uScale: 1.0,
        uGlow: 0.6,
        uBrightness: brightness,
        uLayers: { int: 2 },
      })}
    />
  );
};
