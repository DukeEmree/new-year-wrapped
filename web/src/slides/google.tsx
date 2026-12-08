/** YouTube and Google slides. Artist, channel, and app names are public metadata. */
import type { FC } from "react";
import type { Stats } from "../stats";
import { Accent, BigNumber, Caption, Ranking, Sheet, Strong, Title } from "./kit";
import type { Section } from "./world";
import { dateRange, dayMonth, formatNumber, MONTHS, monthName } from "./utils";

type YT = NonNullable<Stats["youtube"]>;
type GG = NonNullable<Stats["google"]>;
type Base = { year: number };

const OWN: Record<string, Section> = { WhatsApp: "whatsapp", Instagram: "instagram", Reddit: "reddit", GitHub: "github", Steam: "steam" };
const appSection = (name: string): Section | undefined => OWN[name];

export const YtMusic: FC<Base & { since: string; plays: number; music: YT["music"] }> = ({ year, since, plays, music }) => {
  const song = music.top_songs[0];
  return (
    <Sheet year={year} section="google">
      <Title>
        Who was in <Accent>your headphones?</Accent>
      </Title>
      <Caption>
        Since {monthName(since)}: <Strong>{formatNumber(plays)}</Strong> plays across <Strong>{formatNumber(music.artists)}</Strong> artists.
      </Caption>
      <Ranking rows={music.top_artists.slice(0, 4).map((a, i) => ({ label: a.name, value: a.count, note: i === 0 ? "plays" : undefined }))} />
      {song && (
        <Caption>
          Song of the year: <Strong>“{song.title}”</Strong> by {song.artist}. {formatNumber(song.count)} plays.
        </Caption>
      )}
    </Sheet>
  );
};

export const YtChannels: FC<Base & { videos: number; channels: number; top: YT["top_channels"]; streak: YT["longest_streak"] }> = ({
  year,
  videos,
  channels,
  top,
  streak,
}) => (
  <Sheet year={year} section="google">
    <Title>
      Beyond <Accent>the music.</Accent>
    </Title>
    <Caption>
      <Strong>{formatNumber(videos)}</Strong> videos across <Strong>{formatNumber(channels)}</Strong> channels.
    </Caption>
    <Ranking rows={top.slice(0, 5).map((c, i) => ({ label: c.name, value: c.count, note: i === 0 ? "videos" : undefined, kind: "source" }))} />
    {streak.days >= 30 && streak.start && streak.end && (
      <Caption>
        <Strong>{streak.days} days</Strong> straight on YouTube: {dateRange(streak.start, streak.end)}.
      </Caption>
    )}
  </Sheet>
);

export const GoogleSearch: FC<Base & { search: NonNullable<GG["search"]>; apps: GG["apps"] }> = ({ year, search, apps }) => (
  <Sheet year={year} section="google">
    <Title>
      Google had <Accent>its hands full.</Accent>
    </Title>
    <BigNumber value={search.total} unit="searches." />
    <Caption>
      <Strong>{formatNumber(search.night_activity)}</Strong> after midnight.
      {search.busiest_day && (
        <>
          {" "}
          Most curious day: {dayMonth(search.busiest_day.date)} with <Strong>{formatNumber(search.busiest_day.count)}</Strong> searches.
        </>
      )}
    </Caption>
    {apps && (
      <Ranking
        heading="Most opened apps"
        rows={apps.top_apps.slice(0, 3).map((a, i) => ({ label: a.name, value: a.count, note: i === 0 ? "opens" : undefined, kind: "source", section: appSection(a.name) }))}
      />
    )}
  </Sheet>
);

/** Google Photos: metadata counts only (pipeline never reads photo or video files) */
export const Photos: FC<Base & { photos: NonNullable<GG["photos"]> }> = ({ year, photos: p }) => {
  const peak = p.months.indexOf(Math.max(...p.months));
  return (
    <Sheet year={year} section="google">
      <Title>
        Your camera peaked <Accent>in {MONTHS[peak]}.</Accent>
      </Title>
      <BigNumber value={p.total} unit={`photos & videos; ${formatNumber(p.videos)} were videos.`} note="Google Photos" />
      <Ranking heading="Where they came from" rows={p.sources.slice(0, 3).map((s) => ({ label: s.name, value: s.count, kind: "source", section: appSection(s.name) }))} />
      <Caption>
        <Strong>{p.active_days} active days</Strong>. Busiest day: {dayMonth(p.busiest_day.date)} with <Strong>{formatNumber(p.busiest_day.count)}</Strong>{" "}
        captures.
      </Caption>
    </Sheet>
  );
};
