/** Six WhatsApp slides. */
import type { FC } from "react";
import type { Stats } from "../stats";
import { Accent, BigNumber, Caption, Ranking, Series, Sheet, Split, Strong, Tiles, Title } from "./kit";
import { dateRange, formatClock, formatDuration, formatNumber, formatPercent } from "./utils";

type WA = NonNullable<Stats["whatsapp"]>;
type Base = { year: number };

function balance(me: number, total: number): string {
  const p = total > 0 ? me / total : 0;
  if (p >= 0.45 && p <= 0.55) return "Half from you, half from them.";
  const share = formatPercent(me, total);
  return p > 0.55 ? `${share} were yours — you did the talking.` : `${share} were yours — more of a listener.`;
}

export const WaPeople: FC<Base & { total: number; me: number | null; contacts: WA["top_contacts"] }> = ({ year, total, me, contacts }) => (
  <Sheet year={year} section="whatsapp">
    <Title>
      Your <Accent>top five</Accent> people.
    </Title>
    <Caption>
      <Strong>{formatNumber(total)}</Strong> messages this year.{me !== null && <> {balance(me, total)}</>}
    </Caption>
    <Ranking rows={contacts.slice(0, 5).map((c, i) => ({ label: c.name, value: c.total, note: i === 0 ? "messages" : undefined }))} />
  </Sheet>
);

export const WaGroups: FC<Base & { groups: WA["top_groups"]; groupTotal: number; total: number }> = ({ year, groups, groupTotal, total }) => (
  <Sheet year={year} section="whatsapp">
    <Title>
      Crowded in the
      <br />
      <Accent>group chats.</Accent>
    </Title>
    <Ranking rows={groups.slice(0, 3).map((g) => ({ label: g.name, value: g.total, note: g.me === null ? undefined : `${formatNumber(g.me)} from you` }))} />
    <Caption>
      <Strong>{formatPercent(groupTotal, total)}</Strong> of your messages happened in groups. Group names stay numbered.
    </Caption>
  </Sheet>
);

export const WaNight: FC<Base & { hours: number[]; night: number; streak: WA["totals"]["longest_streak"] }> = ({ year, hours, night, streak }) => (
  <Sheet year={year} section="whatsapp">
    <Title>
      Still texting <Accent>past midnight.</Accent>
    </Title>
    <BigNumber value={night} unit="messages between 00:00 and 05:00." note="late night" mood="night" />
    <Series values={hours} heading="Messages by hour" labels={["00:00", "23:00"]} />
    {streak.start && streak.end && (
      <Caption>
        <Strong>{streak.days} days</Strong> in a row without missing a beat: {dateRange(streak.start, streak.end)}.
      </Caption>
    )}
  </Sheet>
);

export const WaInitiations: FC<Base & { me: number; others: number; meMean: number | null; othersMean: number | null }> = ({
  year,
  me,
  others,
  meMean,
  othersMean,
}) => (
  <Sheet year={year} section="whatsapp">
    <Title>
      Who <Accent>texts first?</Accent>
    </Title>
    <BigNumber value={Math.round((100 * me) / Math.max(1, me + others))} suffix="%" unit="of conversations started by you." />
    <Split heading="Conversation starters" a={{ label: "you", value: me }} b={{ label: "them", value: others }} />
    {meMean !== null && othersMean !== null && (
      <Caption>
        Your average reply took <Strong>{formatDuration(meMean)}</Strong>; theirs took {formatDuration(othersMean)}.
      </Caption>
    )}
  </Sheet>
);

export const WaEmoji: FC<Base & { emojis: WA["totals"]["top_emojis"]; words: WA["totals"]["top_words"] }> = ({ year, emojis, words }) => (
  <Sheet year={year} section="whatsapp">
    <Title>
      Your <Accent>most used.</Accent>
    </Title>
    <Tiles heading="Emojis" items={emojis.slice(0, 5).map((e) => ({ key: e.emoji, emoji: e.emoji, count: e.count }))} />
    <Tiles heading="Words" items={words.slice(0, 4).map((w) => ({ key: w.word, word: w.word, count: w.count }))} />
  </Sheet>
);

export const WaMedia: FC<
  Base & {
    stickers: WA["totals"]["media"]["sticker"];
    top: NonNullable<WA["totals"]["top_stickers"]>;
    voice: WA["voice_notes"];
  }
> = ({ year, stickers, top, voice }) => (
  <Sheet year={year} section="whatsapp">
    <Title>
      When words <Accent>weren't enough.</Accent>
    </Title>
    <BigNumber value={stickers.total} unit="stickers." />
    <Tiles heading="Most sent" items={top.slice(0, 5).map((st) => ({ key: st.path, image: st.path, count: st.count }))} />
    <Caption>
      You sent <Strong>{formatNumber(stickers.me ?? 0)}</Strong> of them.
      {voice && voice.count > 0 && (
        <>
          {" "}
          Plus <Strong>{formatNumber(voice.count)}</Strong> voice notes: avg {formatDuration(voice.average_seconds ?? 0)}, longest{" "}
          {formatClock(voice.longest_seconds ?? 0)}.
        </>
      )}
    </Caption>
  </Sheet>
);
