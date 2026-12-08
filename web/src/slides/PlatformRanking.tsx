import type { FC } from "react";
import type { Platform } from "../stats";
import { Accent, Ranking, Sheet, Title } from "./kit";
import { PlatformLabel } from "./world";

type Props = { year: number; platforms: { name: Platform; messages: number }[] };

const SOURCE: Record<Platform, string> = {
  whatsapp: "chats + groups",
  instagram: "DMs",
  reddit: "comments + posts + chat",
};

/** Platforms ranked by message count, each row colored by its own section */
export const PlatformRanking: FC<Props> = ({ year, platforms }) => (
  <Sheet year={year} section="platforms">
    <Title>
      Taking the lead
      <br />
      <Accent>{PlatformLabel[platforms[0].name]}</Accent>
    </Title>
    <Ranking
      heading="By message count"
      rows={platforms.map((p) => ({ label: PlatformLabel[p.name], value: p.messages, note: SOURCE[p.name], section: p.name, kind: "source" }))}
    />
  </Sheet>
);
