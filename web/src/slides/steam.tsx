/** Steam: yearly purchases. Payment details and gift recipients are discarded in the pipeline. */
import type { FC } from "react";
import type { Stats } from "../stats";
import { Accent, BigNumber, Caption, Sheet, Split, Strong, Title } from "./kit";
import { dayMonth, formatCurrency } from "./utils";

type ST = NonNullable<Stats["steam"]>;

export const SteamPurchases: FC<{ year: number; steam: ST }> = ({ year, steam: s }) => {
  const currency = s.currency ?? "USD";
  return (
    <Sheet year={year} section="steam">
      <Title>
        Certified <Accent>deal hunter.</Accent>
      </Title>
      <BigNumber value={s.items} unit={`games & DLC at an avg ${s.average_discount}% off.`} note="your library" />
      <Split heading={`List value (${currency})`} a={{ label: "you paid", value: Math.round(s.spent) }} b={{ label: "you saved", value: Math.round(s.saved) }} />
      <Caption>
        Biggest cart on {dayMonth(s.biggest_cart.date)}: <Strong>{s.biggest_cart.items.length} items</Strong> for {formatCurrency(s.biggest_cart.paid, currency)}.
        {s.deepest_discount && (
          <>
            {" "}
            Deepest discount: <Strong>{s.deepest_discount.percent}% off</Strong> {s.deepest_discount.item}.
          </>
        )}
        {s.gifted > 0 && <> Plus {s.gifted} gifted.</>}
      </Caption>
    </Sheet>
  );
};
