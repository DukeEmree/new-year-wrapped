/**
 * Slide registry: shared source of truth for Remotion compositions and the Story Player.
 * Each slide declares its duration and `select(stats)`; if `select` returns null, the slide
 * is skipped in the Player and omitted from exports.
 */
import { createElement, type FC } from "react";
import type { Stats } from "../stats";
import { StatsContext, WorldContext, type World } from "./world";
import { CodaHours, CodaPeople, CodaSummary } from "./coda";
import { GoogleSearch, Photos, YtChannels, YtMusic } from "./google";
import { IgDms, IgFollow, IgLikes, IgOwn } from "./instagram";
import { Opening } from "./Opening";
import { PlatformRanking } from "./PlatformRanking";
import { RdComments, RdCommunities, RdVotes } from "./reddit";
import { SteamPurchases } from "./steam";
import { GitHubCode } from "./github";
import { WaEmoji, WaGroups, WaInitiations, WaMedia, WaNight, WaPeople } from "./whatsapp";

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

export type SlideProps = { stats: Stats | null; world?: World; available?: boolean };

export type SlideDef = {
  id: string;
  durationInFrames: number;
  /** Whether `stats` contains enough data to render this slide */
  available: (stats: Stats) => boolean;
  /** Component rendered by Remotion and the Story Player */
  Component: FC<SlideProps>;
  /** Whether this slide is shown in the given visual world */
  shows: (world: World) => boolean;
};

function defineSlide<P extends object>(def: {
  id: string;
  seconds: number;
  select: (stats: Stats) => P | null;
  Component: FC<P>;
  skip?: World[];
}): SlideDef {
  if (def.seconds < 5 || def.seconds > 10) throw new Error(`${def.id}: slide duration must be 5-10 seconds`);
  const Wrapped: FC<SlideProps> = ({ stats, world = "notifications" }) => {
    const props = stats ? def.select(stats) : null;
    return props
      ? createElement(StatsContext.Provider, { value: stats }, createElement(WorldContext.Provider, { value: world }, createElement(def.Component, props)))
      : null;
  };
  Wrapped.displayName = `Slide(${def.id})`;
  return {
    id: def.id,
    durationInFrames: def.seconds * FPS,
    available: (stats) => def.select(stats) !== null,
    Component: Wrapped,
    shows: (world) => !def.skip?.includes(world),
  };
}

/** Return ISO string only if it falls inside `year` */
const inYear = (iso: string | null, year: number) => (iso?.startsWith(String(year)) ? iso : null);

export const SLIDES: SlideDef[] = [
  defineSlide({
    id: "opening",
    seconds: 7,
    select: (s) =>
      s.overall.totals.messages > 0
        ? { year: s.year, ...s.overall.totals, hours: s.overall.hours, platforms: s.overall.platforms.length }
        : null,
    Component: Opening,
  }),
  defineSlide({
    id: "platforms",
    seconds: 7,
    select: (s) => (s.overall.platforms.length > 0 ? { year: s.year, platforms: s.overall.platforms } : null),
    Component: PlatformRanking,
  }),

  // WhatsApp
  defineSlide({
    id: "wa-people",
    seconds: 7,
    select: ({ year, whatsapp: w }) =>
      w && w.top_contacts.length ? { year, total: w.totals.messages.total, me: w.totals.messages.me, contacts: w.top_contacts } : null,
    Component: WaPeople,
  }),
  defineSlide({
    id: "wa-groups",
    seconds: 7,
    select: ({ year, whatsapp: w }) =>
      w && w.top_groups.length
        ? {
            year,
            groups: w.top_groups,
            groupTotal: w.chats.filter((c) => c.type === "group").reduce((sum, c) => sum + c.stats.messages.total, 0),
            total: w.totals.messages.total,
          }
        : null,
    Component: WaGroups,
  }),
  defineSlide({
    id: "wa-night",
    seconds: 8,
    select: ({ year, whatsapp: w }) =>
      w && w.totals.messages.total > 0 ? { year, hours: w.totals.hours, night: w.totals.night_messages, streak: w.totals.longest_streak } : null,
    Component: WaNight,
  }),
  defineSlide({
    id: "wa-initiations",
    seconds: 8,
    select: ({ year, whatsapp: w }) => {
      const ini = w?.totals.initiations;
      if (!w || !ini || ini.me === null || ini.others === null || ini.total === 0) return null;
      const rs = w.totals.response_seconds;
      return { year, me: ini.me, others: ini.others, meMean: rs?.me.mean ?? null, othersMean: rs?.others.mean ?? null };
    },
    Component: WaInitiations,
  }),
  defineSlide({
    id: "wa-emoji",
    seconds: 7,
    select: ({ year, whatsapp: w }) =>
      w && w.totals.top_emojis.length >= 3 && w.totals.top_words.length >= 3
        ? { year, emojis: w.totals.top_emojis, words: w.totals.top_words }
        : null,
    Component: WaEmoji,
  }),
  defineSlide({
    id: "wa-media",
    seconds: 8,
    select: ({ year, whatsapp: w }) =>
      w && w.totals.media.sticker.total > 0 && w.totals.top_stickers?.length
        ? { year, stickers: w.totals.media.sticker, top: w.totals.top_stickers, voice: w.voice_notes }
        : null,
    Component: WaMedia,
  }),

  // Instagram
  defineSlide({
    id: "ig-dms",
    seconds: 8,
    select: ({ year, instagram: i }) => {
      const m = i?.dms.totals.messages;
      if (!i || !m || m.me === null || m.others === null || m.total === 0) return null;
      return { year, total: m.total, me: m.me, others: m.others, reels: i.dms.shares.reel, topReel: i.dms.top_reel_contact };
    },
    Component: IgDms,
  }),
  defineSlide({
    id: "ig-likes",
    seconds: 7,
    select: ({ year, instagram: i }) =>
      i && i.activity.stories_viewed + i.activity.liked_comments + i.activity.liked_posts + i.activity.story_likes > 0
        ? { year, activity: i.activity }
        : null,
    Component: IgLikes,
  }),
  defineSlide({
    id: "ig-posts",
    seconds: 7,
    select: ({ year, instagram: i }) =>
      i && i.own_media.posts.total + i.own_media.stories.total + i.own_media.reels.total > 0 ? { year, own: i.own_media } : null,
    Component: IgOwn,
  }),
  defineSlide({
    id: "ig-follow",
    seconds: 7,
    select: ({ year, instagram: i }) => (i && i.connections.followers > 0 ? { year, c: i.connections } : null),
    Component: IgFollow,
  }),

  // Reddit
  defineSlide({
    id: "rd-communities",
    seconds: 7,
    select: ({ year, reddit: r }) =>
      r && r.first_activity && r.top_subreddits.length
        ? { year, since: inYear(r.first_activity, year), comments: r.comments.total, posts: r.posts.total, subs: r.top_subreddits }
        : null,
    Component: RdCommunities,
  }),
  defineSlide({
    id: "rd-comments",
    seconds: 8,
    select: ({ year, reddit: r }) =>
      r && r.comment_words.longest
        ? {
            year,
            since: inYear(r.first_activity, year),
            words: r.comment_words,
            months: r.comments.months,
            activeDays: r.active_days,
            streak: r.longest_streak.days,
          }
        : null,
    Component: RdComments,
  }),
  defineSlide({
    id: "rd-votes",
    seconds: 7,
    select: ({ year, reddit: r }) => (r && r.votes.up + r.votes.down > 0 ? { year, votes: r.votes, chat: r.chat } : null),
    Component: RdVotes,
  }),

  // YouTube + Google
  defineSlide({
    id: "yt-music",
    seconds: 8,
    select: ({ year, youtube: y }) =>
      y && y.music.top_artists.length ? { year, since: y.first_activity, plays: y.watches.music, music: y.music } : null,
    Component: YtMusic,
  }),
  defineSlide({
    id: "yt-channels",
    seconds: 7,
    select: ({ year, youtube: y }) =>
      y && y.top_channels.length
        ? { year, videos: y.watches.video, channels: y.channels, top: y.top_channels, streak: y.longest_streak }
        : null,
    Component: YtChannels,
  }),
  defineSlide({
    id: "google-search",
    seconds: 8,
    select: ({ year, google: g }) => (g?.search ? { year, search: g.search, apps: g.apps } : null),
    Component: GoogleSearch,
  }),
  defineSlide({
    id: "google-photos",
    seconds: 7,
    select: ({ year, google: g }) => (g?.photos && g.photos.total > 0 ? { year, photos: g.photos } : null),
    Component: Photos,
  }),

  // Steam
  defineSlide({
    id: "steam-purchases",
    seconds: 8,
    select: ({ year, steam }) => (steam && steam.orders > 0 ? { year, steam } : null),
    Component: SteamPurchases,
  }),

  // GitHub
  defineSlide({
    id: "gh-code",
    seconds: 8,
    select: ({ year, github }) => (github && github.commits > 0 ? { year, github } : null),
    Component: GitHubCode,
  }),

  // Coda
  defineSlide({
    id: "coda-people",
    seconds: 7,
    select: ({ year, overall: o }) => (o.top_people.length ? { year, people: o.top_people } : null),
    Component: CodaPeople,
  }),
  defineSlide({
    id: "coda-hours",
    seconds: 8,
    // Notifications already shows the hourly chart on the opening slide
    skip: ["notifications"],
    select: ({ year, overall: o }) => (o.hours.some((h) => h > 0) ? { year, hours: o.hours } : null),
    Component: CodaHours,
  }),
  defineSlide({
    id: "coda-summary",
    seconds: 9,
    select: (s) =>
      s.overall.totals.messages > 0
        ? {
            year: s.year,
            messages: s.overall.totals.messages,
            interactions: s.overall.totals.interactions,
            lead: s.overall.platforms[0]?.name ?? null,
            person: s.overall.top_people[0]?.name ?? null,
            artist: s.youtube?.music.top_artists[0]?.name ?? null,
            searches: s.google?.search?.total ?? null,
            peak: s.overall.hours.indexOf(Math.max(...s.overall.hours)),
          }
        : null,
    Component: CodaSummary,
  }),
];

/** Filter slides to those with available data */
export function playableSlides(stats: Stats, slides: SlideDef[] = SLIDES): SlideDef[] {
  return slides.filter((s) => s.available(stats));
}
