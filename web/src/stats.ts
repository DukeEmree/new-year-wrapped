/**
 * stats.json contract: strict Zod schema matching pipeline/SCHEMA.md.
 * TypeScript types are inferred directly from this schema.
 */
import { z } from "zod";

const int = z.number().int().nonnegative();
const num = z.number().nonnegative();
const nullableInt = int.nullable();
const hours = z.array(int).length(24);
const months = z.array(int).length(12);

/** me/others: null when me_configured is false */
const Split = z.strictObject({ total: int, me: nullableInt, others: nullableInt });
const Ranked = z.strictObject({ name: z.string(), count: int });
const Streak = z.strictObject({ days: int, start: z.string().nullable(), end: z.string().nullable() });
const Times = z.strictObject({ count: int, mean: num.nullable(), median: num.nullable() });
const MediaPath = z.strictObject({ path: z.string(), count: int });
const Contact = z.strictObject({ name: z.string(), total: int, me: nullableInt, others: nullableInt });

const MEDIA_TYPES = ["sticker", "gif", "photo", "video", "voice", "audio", "document", "unknown"] as const;

const chatStatsShape = {
  messages: Split,
  hours,
  weekdays: z.array(int).length(7),
  months,
  night_messages: int,
  active_days: int,
  longest_streak: Streak,
  initiations: z.strictObject({
    total: int,
    me: nullableInt,
    others: nullableInt,
    me_percent: num.nullable().optional(), // present only when me_configured is true
  }),
  response_seconds: z.strictObject({ me: Times, others: Times }).nullable(),
  top_emojis: z.array(z.strictObject({ emoji: z.string(), count: int })),
  top_words: z.array(z.strictObject({ word: z.string(), count: int })),
};

const WaChatStats = z.strictObject({
  ...chatStatsShape,
  media: z.strictObject(Object.fromEntries(MEDIA_TYPES.map((t) => [t, Split])) as Record<(typeof MEDIA_TYPES)[number], typeof Split>),
  deleted: int,
  edited: int,
});
/** Instagram DMs do not track media/deleted/edited */
const IgChatStats = z.strictObject(chatStatsShape);

const chatEntry = <T extends z.ZodType>(stats: T) =>
  z.strictObject({ name: z.string(), type: z.enum(["direct", "group"]), stats });

const WhatsApp = z.strictObject({
  me_configured: z.boolean(),
  totals: z.strictObject({ ...WaChatStats.shape, top_stickers: z.array(MediaPath).nullable() }),
  top_contacts: z.array(Contact),
  top_groups: z.array(Contact),
  chats: z.array(chatEntry(WaChatStats)),
  gifs: z
    .strictObject({ sent: int, received: int, gif_of_the_year: MediaPath.nullable() })
    .nullable(),
  sticker_collection: z.strictObject({ unique_total: int, unique_in_year: int, samples: z.array(z.string()) }).nullable(),
  voice_notes: z
    .strictObject({
      count: int,
      total_seconds: num,
      average_seconds: num.nullable(),
      longest_seconds: num.nullable(),
      busiest_week: z.strictObject({ year: int, week: int, count: int }).nullable(),
    })
    .nullable(),
});

const MonthlyTotal = z.strictObject({ total: int, months });

const Instagram = z.strictObject({
  me_configured: z.boolean(),
  dms: z.strictObject({
    totals: IgChatStats,
    shares: z.strictObject({ reel: Split, post: Split }),
    top_reel_contact: Ranked.nullable(),
    top_contacts: z.array(Contact),
    top_groups: z.array(Contact),
    chats: z.array(chatEntry(IgChatStats)),
  }),
  activity: z.strictObject({
    liked_posts: int,
    liked_comments: int,
    comments: int,
    story_likes: int,
    stories_viewed: int,
    stories_viewed_months: months,
    searches: int,
    top_liked_accounts: z.array(Ranked),
    top_viewed_stories: z.array(Ranked),
  }),
  own_media: z.strictObject({ posts: MonthlyTotal, stories: MonthlyTotal, reels: MonthlyTotal }),
  connections: z.strictObject({ followers: int, following: int, mutual: int, not_following_back: int }),
});

const Reddit = z.strictObject({
  me_configured: z.boolean(),
  first_activity: z.string().nullable(),
  comments: MonthlyTotal,
  posts: MonthlyTotal,
  hours,
  night_activity: int,
  active_days: int,
  longest_streak: Streak,
  top_subreddits: z.array(Ranked),
  comment_words: z.strictObject({ average: num.nullable(), longest: nullableInt }),
  top_emojis: z.array(z.strictObject({ emoji: z.string(), count: int })),
  top_words: z.array(z.strictObject({ word: z.string(), count: int })),
  votes: z.strictObject({
    scope: z.literal("all_time"),
    up: int,
    down: int,
    up_ratio: num.nullable(),
    top_subreddits: z.array(Ranked),
  }),
  chat: z.strictObject({
    messages: Split,
    conversations: int,
    top_chats: z.array(Contact).nullable(),
  }),
  subscribed_subreddits: int,
  saved_posts: int,
});

const YouTube = z.strictObject({
  first_activity: z.string(),
  watches: z.strictObject({ total: int, music: int, video: int, months }),
  unique_videos: int,
  hours,
  night_activity: int,
  active_days: int,
  longest_streak: Streak,
  music: z.strictObject({
    artists: int,
    songs: int,
    top_artists: z.array(Ranked),
    top_songs: z.array(z.strictObject({ title: z.string(), artist: z.string(), count: int })),
  }),
  channels: int,
  top_channels: z.array(Ranked),
  searches: int,
  comments: int,
  votes: z.strictObject({ liked: int, disliked: int, poll_votes: int }).nullable(),
});

const Google = z.strictObject({
  search: z
    .strictObject({
      total: int,
      months,
      hours,
      night_activity: int,
      active_days: int,
      busiest_day: z.strictObject({ date: z.string(), count: int }).nullable(),
    })
    .nullable(),
  apps: z.strictObject({ events: int, apps: int, top_apps: z.array(Ranked), months, hours }).nullable(),
  photos: z
    .strictObject({
      total: int,
      photos: int,
      videos: int,
      months,
      hours,
      active_days: int,
      busiest_day: z.strictObject({ date: z.string(), count: int }),
      sources: z.array(Ranked),
      favorites: int,
    })
    .nullable(),
});

const Steam = z.strictObject({
  currency: z.string().optional(),
  orders: int,
  items: int,
  gifted: int,
  refunds: int,
  spent: z.number(),
  list_value: z.number(),
  saved: z.number(),
  average_discount: int,
  deepest_discount: z.strictObject({ percent: int, item: z.string(), date: z.string() }).nullable(),
  biggest_cart: z.strictObject({ date: z.string(), items: z.array(z.string()), paid: z.number() }),
  months: z.array(z.number()).length(12),
  first_purchase: z.string(),
});

const GitHub = z.strictObject({
  commits: int,
  repos_active: int,
  repos_created: int,
  repos_created_private: int,
  active_days: int,
  longest_streak: z.strictObject({ days: int, start: z.string().nullable(), end: z.string().nullable() }),
  busiest_day: z.strictObject({ date: z.string(), commits: int }),
  months: z.array(int).length(12),
  hours,
  night_share: int,
  languages: z.array(z.strictObject({ name: z.string(), commits: int })),
  top_repo: z.strictObject({ name: z.string().nullable(), commits: int, private: z.boolean() }),
  first_commit: z.string(),
});

const PLATFORMS = ["whatsapp", "instagram", "reddit"] as const;

const Overall = z.strictObject({
  totals: z.strictObject({ messages: int, interactions: int }),
  platforms: z.array(z.strictObject({ name: z.enum(PLATFORMS), messages: int })),
  hours,
  top_people: z.array(
    z.strictObject({
      name: z.string(),
      total: int,
      platforms: z.strictObject({ whatsapp: int, instagram: int }),
      interactions: z.strictObject({ story_likes: int, liked_posts: int }).nullable(),
    }),
  ),
});

export const StatsSchema = z.strictObject({
  schema_version: z.literal(1),
  generated_at: z.string(),
  year: int,
  whatsapp: WhatsApp.nullable(),
  instagram: Instagram.nullable(),
  reddit: Reddit.nullable(),
  youtube: YouTube.nullable(),
  google: Google.nullable(),
  steam: Steam.nullable(),
  github: GitHub.nullable(),
  overall: Overall,
});

export type Stats = z.infer<typeof StatsSchema>;
export type Platform = (typeof PLATFORMS)[number];

/** Shared loader for browser and Remotion: public/stats.json -> validated Stats. */
export async function loadStats(url: string): Promise<Stats> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load stats.json (${res.status}). Run "bun run demo" or "bun run stats" first.`);
  return StatsSchema.parse(await res.json());
}
