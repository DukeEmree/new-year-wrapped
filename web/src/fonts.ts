/**
 * Bundled fonts loaded via @remotion/fonts so browser playback and MP4 renders match frame-for-frame.
 * Latin + Latin-Ext subsets are embedded for full international glyph coverage.
 * Inter: Notifications world & Player UI. Figtree: Wrapped & Passport worlds. JetBrains Mono: Passport MRZ.
 */
import { loadFont } from "@remotion/fonts";
import figtreeExt from "@fontsource-variable/figtree/files/figtree-latin-ext-wght-normal.woff2";
import figtree from "@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2";
import monoExt from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-ext-wght-normal.woff2";
import mono from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2";
import i400e from "@fontsource/inter/files/inter-latin-ext-400-normal.woff2";
import i400 from "@fontsource/inter/files/inter-latin-400-normal.woff2";
import i500e from "@fontsource/inter/files/inter-latin-ext-500-normal.woff2";
import i500 from "@fontsource/inter/files/inter-latin-500-normal.woff2";
import i600e from "@fontsource/inter/files/inter-latin-ext-600-normal.woff2";
import i600 from "@fontsource/inter/files/inter-latin-600-normal.woff2";
import i700e from "@fontsource/inter/files/inter-latin-ext-700-normal.woff2";
import i700 from "@fontsource/inter/files/inter-latin-700-normal.woff2";
import i800e from "@fontsource/inter/files/inter-latin-ext-800-normal.woff2";
import i800 from "@fontsource/inter/files/inter-latin-800-normal.woff2";

const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT =
  "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

const inter = [
  ["400", i400, i400e],
  ["500", i500, i500e],
  ["600", i600, i600e],
  ["700", i700, i700e],
  ["800", i800, i800e],
] as const;

const faces = [
  ...inter.flatMap(([weight, latin, ext]) => [
    { family: "Inter", url: latin, weight, unicodeRange: LATIN },
    { family: "Inter", url: ext, weight, unicodeRange: LATIN_EXT },
  ]),
  { family: "Figtree", url: figtree, weight: "300 900", unicodeRange: LATIN },
  { family: "Figtree", url: figtreeExt, weight: "300 900", unicodeRange: LATIN_EXT },
  { family: "JetBrains Mono", url: mono, weight: "100 800", unicodeRange: LATIN },
  { family: "JetBrains Mono", url: monoExt, weight: "100 800", unicodeRange: LATIN_EXT },
];

export const fontsReady = Promise.all(
  faces.map((f) => loadFont({ family: f.family, url: f.url, style: "normal", weight: f.weight, unicodeRange: f.unicodeRange })),
);
