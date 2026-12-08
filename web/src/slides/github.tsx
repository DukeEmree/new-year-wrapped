/** GitHub: yearly code activity. Commit messages, files, and private repo names are discarded in the pipeline. */
import type { FC } from "react";
import type { Stats } from "../stats";
import { Accent, BigNumber, Caption, Ranking, Sheet, Strong, Title } from "./kit";
import { dayMonth, MONTHS } from "./utils";

type GH = NonNullable<Stats["github"]>;

export const GitHubCode: FC<{ year: number; github: GH }> = ({ year, github: g }) => {
  const peak = g.months.indexOf(Math.max(...g.months));
  return (
    <Sheet year={year} section="github">
      <Title>
        Deep in the code <Accent>in {MONTHS[peak]}.</Accent>
      </Title>
      <BigNumber value={g.commits} unit={`commits across ${g.active_days} days; ${g.repos_created} new repos.`} note={`since ${dayMonth(g.first_commit)}`} />
      <Ranking rows={g.languages.slice(0, 3).map((l, i) => ({ label: l.name, value: l.commits, note: i === 0 ? "commits" : undefined, kind: "metric" }))} />
      <Caption>
        Longest streak: <Strong>{g.longest_streak.days} days</Strong>. Busiest day: {dayMonth(g.busiest_day.date)} with{" "}
        <Strong>{g.busiest_day.commits} commits</Strong>.
      </Caption>
    </Sheet>
  );
};
