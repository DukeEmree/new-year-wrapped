import { Composition, staticFile, type CalculateMetadataFunction } from "remotion";
import "../src/styles.css";
import { fontsReady } from "../src/fonts";
import { FPS, HEIGHT, SLIDES, WIDTH, type SlideDef, type SlideProps } from "../src/slides/registry";
import { WORLDS } from "../src/slides/world";
import { loadStats } from "../src/stats";
import { Film, type FilmProps } from "../src/film/Film";
import { FILM_SECTIONS, PROFILES, TEASER, filmDuration, sectionOf, withBpm } from "../src/film/config";
import { Teaser, TeaserFilm, type TeaserFilmProps, type TeaserProps } from "../src/film/Teaser";

const metadataFor =
  (slide: SlideDef): CalculateMetadataFunction<SlideProps> =>
  async ({ props }) => {
    const [stats] = await Promise.all([loadStats(staticFile("stats.json")), fontsReady]);
    return { props: { ...props, stats, available: slide.available(stats) && slide.shows(props.world ?? "notifications") } };
  };

/** Check whether a file actually exists under public/ (dev servers return index.html for 404s) */
const exists = (file: string) =>
  fetch(staticFile(file), { method: "HEAD" })
    .then((r) => r.ok && !(r.headers.get("content-type") ?? "").includes("text/html"))
    .catch(() => false);

const teaserMetadata: CalculateMetadataFunction<TeaserProps> = async ({ props }) => {
  const [stats] = await Promise.all([loadStats(staticFile("stats.json")), fontsReady]);
  return { props: { ...props, stats }, durationInFrames: TEASER.frames };
};

const teaserFilmMetadata: CalculateMetadataFunction<TeaserFilmProps> = async (input) => {
  const film = await filmMetadata(input as Parameters<typeof filmMetadata>[0]);
  const props = film.props as FilmProps;
  return { props, durationInFrames: TEASER.frames + filmDuration(props.ids, withBpm(PROFILES[props.profile], props.bpm), true, false) };
};

const filmMetadata: CalculateMetadataFunction<FilmProps> = async ({ props }) => {
  const [stats] = await Promise.all([loadStats(staticFile("stats.json")), fontsReady]);
  const ids = SLIDES.filter((s) => s.available(stats) && s.shows(props.world) && (!props.section || sectionOf(s.id) === props.section)).map((s) => s.id);
  const P = withBpm(PROFILES[props.profile], props.bpm);
  // A runtime musicSrc (blob:/absolute URL from the browser export) always counts as present;
  // otherwise the CLI default file must exist under public/, exactly as before.
  const music = !props.section && (props.musicSrc ? true : await exists(P.music));
  return { props: { ...props, stats, ids, music }, durationInFrames: Math.max(1, filmDuration(ids, P, !props.section)) };
};

const FILM_VARIANTS: { suffix: string; section: FilmProps["section"]; profile: FilmProps["profile"] }[] = [
  { suffix: "", section: null, profile: "normal" },
  { suffix: "-fast", section: null, profile: "fast" },
  ...FILM_SECTIONS.map((section) => ({ suffix: `-${section}`, section, profile: "normal" as const })),
];

/** Register compositions for each visual world: "notifications-opening", "wrapped-opening", etc. */
export const RemotionRoot: React.FC = () => (
  <>
    {WORLDS.flatMap((world) =>
      SLIDES.map((slide) => (
        <Composition
          key={`${world}-${slide.id}`}
          id={`${world}-${slide.id}`}
          component={slide.Component}
          durationInFrames={slide.durationInFrames}
          fps={FPS}
          width={WIDTH}
          height={HEIGHT}
          defaultProps={{ stats: null, world } satisfies SlideProps}
          calculateMetadata={metadataFor(slide)}
        />
      )),
    )}
    {WORLDS.flatMap((world) => FILM_VARIANTS.map(({ suffix, section, profile }) => (
      <Composition
        key={`${world}-film${suffix}`}
        id={`${world}-film${suffix}`}
        component={Film}
        durationInFrames={FPS * 60}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ stats: null, world, ids: [], music: false, section, profile } satisfies FilmProps}
        calculateMetadata={filmMetadata}
      />
    )))}
    {WORLDS.flatMap((world) => [
      <Composition
        key={`${world}-teaser`}
        id={`${world}-teaser`}
        component={Teaser}
        durationInFrames={TEASER.frames}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ stats: null, world } satisfies TeaserProps}
        calculateMetadata={teaserMetadata}
      />,
      <Composition
        key={`${world}-film-teaser`}
        id={`${world}-film-teaser`}
        component={TeaserFilm}
        durationInFrames={FPS * 60}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ stats: null, world, ids: [], music: false, section: null, profile: "normal" } satisfies TeaserFilmProps}
        calculateMetadata={teaserFilmMetadata}
      />,
      <Composition
        key={`${world}-film-teaser-fast`}
        id={`${world}-film-teaser-fast`}
        component={TeaserFilm}
        durationInFrames={FPS * 60}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ stats: null, world, ids: [], music: false, section: null, profile: "fast" } satisfies TeaserFilmProps}
        calculateMetadata={teaserFilmMetadata}
      />,
    ])}
  </>
);
