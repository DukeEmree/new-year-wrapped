import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { StatsSchema, type Stats } from "./stats";

const REAL = new URL("../public/stats.json", import.meta.url).pathname;

export const SAMPLE_STATS: Stats = {
  schema_version: 1,
  generated_at: "2026-12-31T23:59:00+00:00",
  year: 2026,
  whatsapp: null,
  instagram: null,
  reddit: null,
  youtube: null,
  google: null,
  steam: {
    currency: "USD",
    orders: 2,
    items: 3,
    gifted: 0,
    refunds: 0,
    spent: 25,
    list_value: 50,
    saved: 25,
    average_discount: 50,
    deepest_discount: { percent: 50, item: "Hades II", date: "2026-06-20" },
    biggest_cart: { date: "2026-06-20", items: ["Hades II", "Celeste"], paid: 20 },
    months: [0, 0, 0, 0, 0, 25, 0, 0, 0, 0, 0, 0],
    first_purchase: "2026-06-20",
  },
  github: null,
  overall: {
    totals: { messages: 120, interactions: 15 },
    platforms: [{ name: "whatsapp", messages: 120 }],
    hours: Array.from({ length: 24 }, (_, h) => (h === 22 ? 40 : 3)),
    top_people: [{ name: "A.", total: 80, platforms: { whatsapp: 80, instagram: 0 }, interactions: null }],
  },
};

describe("stats.json schema", () => {
  test("validates minimal nullable-platform stats and rejects unknown keys", () => {
    expect(StatsSchema.safeParse(SAMPLE_STATS).success).toBe(true);
    const bad = structuredClone(SAMPLE_STATS) as unknown as Record<string, Record<string, unknown>>;
    bad.overall.unknown_field = 1;
    expect(StatsSchema.safeParse(bad).success).toBe(false);
  });

  test("allows whatsapp.sticker_collection to be null (iOS / chat-only exports)", () => {
    const emptySplit = { total: 1, me: null, others: null };
    const chatStats = {
      messages: emptySplit,
      hours: Array(24).fill(0),
      weekdays: Array(7).fill(0),
      months: Array(12).fill(0),
      night_messages: 0,
      active_days: 1,
      longest_streak: { days: 1, start: "2026-01-01", end: "2026-01-01" },
      initiations: emptySplit,
      response_seconds: null,
      top_emojis: [],
      top_words: [],
      media: Object.fromEntries(
        ["sticker", "gif", "photo", "video", "voice", "audio", "document", "unknown"].map((k) => [k, emptySplit]),
      ),
      deleted: 0,
      edited: 0,
    };
    const withNullStickers = {
      ...SAMPLE_STATS,
      whatsapp: {
        me_configured: false,
        totals: { ...chatStats, top_stickers: null },
        top_contacts: [],
        top_groups: [],
        chats: [],
        gifs: null,
        sticker_collection: null,
        voice_notes: null,
      },
    };
    expect(StatsSchema.safeParse(withNullStickers).success).toBe(true);
  });

  test.skipIf(!existsSync(REAL))("local stats.json matches StatsSchema", () => {
    const result = StatsSchema.safeParse(JSON.parse(readFileSync(REAL, "utf8")));
    if (!result.success) console.error(result.error.issues.slice(0, 10));
    expect(result.success).toBe(true);
  });
});
