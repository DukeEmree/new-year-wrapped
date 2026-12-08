/** Four Instagram slides. */
import type { FC } from "react";
import type { Stats } from "../stats";
import { Accent, BigNumber, Caption, Ranking, Series, Sheet, Split, Strong, Title } from "./kit";
import { formatNumber, formatPercent } from "./utils";

type IG = NonNullable<Stats["instagram"]>;
type Base = { year: number };

export const IgDms: FC<
  Base & { total: number; me: number; others: number; reels: IG["dms"]["shares"]["reel"]; topReel: IG["dms"]["top_reel_contact"] }
> = ({ year, total, me, others, reels, topReel }) => (
  <Sheet year={year} section="instagram">
    <Title>
      Your DMs <Accent>never went quiet.</Accent>
    </Title>
    <BigNumber value={total} unit="messages." mood="flood" />
    <Split heading="Who wrote more" a={{ label: "you", value: me }} b={{ label: "them", value: others }} />
    <Caption>
      <Strong>{formatPercent(me, total)}</Strong> came from you. <Strong>{formatNumber(reels.total)}</Strong> reels traded
      {reels.me !== null && <>, {formatNumber(reels.me)} sent by you</>}
      {topReel && (
        <>
          ; mostly with <Strong>{topReel.name}</Strong> ({formatNumber(topReel.count)})
        </>
      )}
      .
    </Caption>
  </Sheet>
);

export const IgLikes: FC<Base & { activity: IG["activity"] }> = ({ year, activity: a }) => (
  <Sheet year={year} section="instagram">
    <Title>
      Double-tap <Accent>champion.</Accent>
    </Title>
    <Ranking
      rows={[
        { kind: "metric" as const, label: "Stories viewed", value: a.stories_viewed },
        { kind: "metric" as const, label: "Comment likes", value: a.liked_comments },
        { kind: "metric" as const, label: "Post likes", value: a.liked_posts },
        { kind: "metric" as const, label: "Story likes", value: a.story_likes },
      ].sort((x, y) => y.value - x.value)}
    />
    <Caption>Story views cover the recent months Instagram retains in exports.</Caption>
  </Sheet>
);

export const IgOwn: FC<Base & { own: IG["own_media"] }> = ({ year, own }) => {
  const total = own.posts.total + own.stories.total + own.reels.total;
  const months = own.posts.months.map((v, i) => v + own.stories.months[i] + own.reels.months[i]);
  return (
    <Sheet year={year} section="instagram">
      <Title>
        Short and sweet <Accent>on the feed.</Accent>
      </Title>
      <BigNumber value={total} unit="uploads all year." />
      <Series values={months} heading="Your uploads by month" labels={["Jan", "Dec"]} />
      <Caption>
        <Strong>{own.stories.total}</Strong> stories, <Strong>{own.posts.total}</Strong> posts, <Strong>{own.reels.total}</Strong> reels.
      </Caption>
    </Sheet>
  );
};

export const IgFollow: FC<Base & { c: IG["connections"] }> = ({ year, c }) => (
  <Sheet year={year} section="instagram">
    <Title>
      The follow <Accent>balance.</Accent>
    </Title>
    <Ranking
      rows={[
        { kind: "metric", label: "Following", value: c.following },
        { kind: "metric", label: "Followers", value: c.followers },
        { kind: "metric", label: "Not following back", value: c.not_following_back },
      ]}
    />
    <Caption>
      {c.mutual === c.followers
        ? "You follow back everyone who follows you."
        : `${formatNumber(c.mutual)} mutual connections.`}
    </Caption>
  </Sheet>
);
