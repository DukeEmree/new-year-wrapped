import type { FC } from "react";
import { Accent, BigNumber, Caption, Series, Sheet, Strong, Title } from "./kit";
import { formatNumber, peakHour } from "./utils";
import { hh } from "./world";

type Props = { year: number; messages: number; interactions: number; hours: number[]; platforms: number };

const COUNT = ["", "one", "two", "three", "four", "five"];

/** Opening: total messages for the year and hourly distribution */
export const Opening: FC<Props> = ({ year, messages, interactions, hours, platforms }) => (
  <Sheet year={year} section="overture">
    <Title>
      Your thumbs never
      <br />
      <Accent>took a break.</Accent>
    </Title>
    <BigNumber value={messages} unit={`messages across ${COUNT[platforms] ?? platforms} ${platforms === 1 ? "platform" : "platforms"}.`} />
    <Series values={hours} heading="By hour of day" note={`peak ${hh(peakHour(hours))}`} labels={["00:00", "23:00"]} />
    <Caption>
      Plus <Strong>{formatNumber(interactions)}</Strong> likes and comments.
    </Caption>
  </Sheet>
);
