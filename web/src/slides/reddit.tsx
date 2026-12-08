/** Three Reddit slides. Subreddit names are anonymized in the pipeline as "Community N". */
import type { FC } from "react";
import type { Stats } from "../stats";
import { Accent, BigNumber, Caption, Ranking, Series, Sheet, Split, Strong, Title } from "./kit";
import { formatNumber, monthName } from "./utils";

type RD = NonNullable<Stats["reddit"]>;
type Base = { year: number };

export const RdCommunities: FC<Base & { since: string | null; comments: number; posts: number; subs: RD["top_subreddits"] }> = ({
  year,
  since,
  comments,
  posts,
  subs,
}) => (
  <Sheet year={year} section="reddit">
    <Title>
      {since ? (
        <>
          You joined Reddit <Accent>in {monthName(since)}.</Accent>
        </>
      ) : (
        <>
          A year <Accent>on Reddit.</Accent>
        </>
      )}
    </Title>
    <Caption>
      {since ? "Since then:" : "This year:"} <Strong>{formatNumber(comments)}</Strong> comments, <Strong>{formatNumber(posts)}</Strong> posts.
    </Caption>
    <Ranking rows={subs.slice(0, 5).map((s, i) => ({ label: s.name, value: s.count, note: i === 0 ? "comments + posts" : undefined }))} />
  </Sheet>
);

export const RdComments: FC<
  Base & { since: string | null; words: RD["comment_words"]; months: number[]; activeDays: number; streak: number }
> = ({ year, since, words, months, activeDays, streak }) => {
  const first = since ? Number(since.slice(5, 7)) - 1 : 0;
  return (
    <Sheet year={year} section="reddit">
      <Title>
        Short answers <Accent>aren't your thing.</Accent>
      </Title>
      <BigNumber value={words.longest ?? 0} unit="words: your longest comment." note="record" mood="record" />
      <Series values={months.slice(first)} heading="Comments by month" labels={[since ? monthName(since) : "January", "December"]} />
      <Caption>
        Average comment: <Strong>{words.average !== null ? Math.round(words.average) : "?"} words</Strong>. Active {activeDays} days, longest streak{" "}
        {streak} days.
      </Caption>
    </Sheet>
  );
};

export const RdVotes: FC<Base & { votes: RD["votes"]; chat: RD["chat"] }> = ({ year, votes, chat }) => (
  <Sheet year={year} section="reddit">
    <Title>
      Generous with <Accent>the upvotes.</Accent>
    </Title>
    <BigNumber value={Math.round(100 * (votes.up_ratio ?? 0))} suffix="%" unit="of your votes went up." note="all time" />
    <Split heading="Votes" a={{ label: "upvotes", value: votes.up }} b={{ label: "downvotes", value: votes.down }} />
    {chat.messages.total > 0 && (
      <Caption>
        Plus <Strong>{formatNumber(chat.messages.total)}</Strong> messages across <Strong>{chat.conversations}</Strong> chats.
      </Caption>
    )}
  </Sheet>
);
