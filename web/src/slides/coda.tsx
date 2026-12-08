/** Coda: people of the year, combined hourly rhythm, and summary card. */
import type { FC } from "react";
import type { Stats } from "../stats";
import { Accent, Caption, Clock, Ranking, Series, Sheet, Strong, Summary, Title } from "./kit";
import { formatNumber, nightShare } from "./utils";
import { PlatformLabel } from "./world";

type OV = Stats["overall"];
type Base = { year: number };

export const CodaPeople: FC<Base & { people: OV["top_people"] }> = ({ year, people }) => (
  <Sheet year={year} section="coda">
    <Title>
      Your people <Accent>of the year.</Accent>
    </Title>
    <Caption>Direct messages across WhatsApp and Instagram, person by person.</Caption>
    <Ranking rows={people.slice(0, 5).map((p, i) => ({ label: p.name, value: p.total, note: i === 0 ? "messages" : undefined }))} />
  </Sheet>
);

export const CodaHours: FC<Base & { hours: number[] }> = ({ year, hours }) => (
  <Sheet year={year} section="coda">
    <Title>
      Your <Accent>peak hour.</Accent>
    </Title>
    <Clock hour={hours.indexOf(Math.max(...hours))} caption="messages, comments, and watches combined" />
    <Series values={hours} heading="Everything, hour by hour" labels={["00:00", "23:00"]} />
    <Caption>
      <Strong>{nightShare(hours)}</Strong> of it happened after midnight.
    </Caption>
  </Sheet>
);

type SummaryProps = Base & {
  messages: number;
  interactions: number;
  lead: OV["platforms"][number]["name"] | null;
  person: string | null;
  artist: string | null;
  searches: number | null;
  peak: number;
};

export const CodaSummary: FC<SummaryProps> = ({ year, messages, interactions, lead, person, artist, searches, peak }) => (
  <Sheet year={year} section="coda">
    <Title>
      {year}, <Accent>on one screen.</Accent>
    </Title>
    <Summary
      rows={[
        { label: "Messages", value: formatNumber(messages) },
        { label: "Likes & comments", value: formatNumber(interactions) },
        ...(lead ? [{ label: "Top platform", value: PlatformLabel[lead] }] : []),
        ...(person ? [{ label: "Person of the year", value: person }] : []),
        ...(artist ? [{ label: "Artist of the year", value: artist }] : []),
        ...(searches !== null ? [{ label: "Google searches", value: formatNumber(searches) }] : []),
        { label: "Peak hour", value: `${String(peak).padStart(2, "0")}:00` },
      ]}
    />
  </Sheet>
);
