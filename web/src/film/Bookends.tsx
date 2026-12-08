/** Film intro and closing credits rendered inside the active world's Sheet. */
import type { FC } from "react";
import { interpolate, useVideoConfig } from "remotion";
import { Sheet } from "../slides/kit";
import { formatNumber, progressAt } from "../slides/utils";
import { useLocalFrame, useWorld } from "../slides/world";

const GLYPHS = "#%&@$*+=?<>/";

const Decrypt: FC<{ text: string; start: number; step: number }> = ({ text, start, step }) => {
  const frame = useLocalFrame();
  return (
    <>
      {[...text].map((ch, i) => {
        const settled = frame >= start + i * step + 14;
        const seed = Math.floor(frame / 2) * 31 + i * 7;
        return (
          <span key={i} className="inline-block" style={{ opacity: frame < start + i * step ? 0 : 1, width: "0.62em", textAlign: "center" }}>
            {settled ? ch : GLYPHS[seed % GLYPHS.length]}
          </span>
        );
      })}
    </>
  );
};

export const Intro: FC<{ year: number; messages: number }> = ({ year, messages }) => {
  const frame = useLocalFrame();
  const world = useWorld();
  const sub = progressAt(frame, 46, 20);
  const zoom = interpolate(frame, [0, 160], [1.15, 1], { extrapolateRight: "clamp" });
  return (
    <Sheet year={year} section="overture">
      <div className="text-center" style={{ transform: `scale(${zoom})` }}>
        <p
          className={world !== "notifications" ? "text-[330px] leading-[0.9] font-black tracking-[-0.06em]" : "text-[300px] leading-[0.95] font-bold tracking-[-0.05em]"}
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          <Decrypt text={String(year)} start={4} step={6} />
        </p>
        <p className="mt-6 text-[56px] font-bold" style={{ opacity: sub, transform: `translateY(${(1 - sub) * 30}px)` }}>
          {messages > 0 ? `your year, in ${formatNumber(messages)} messages.` : "your year in review."}
        </p>
      </div>
    </Sheet>
  );
};

export const Outro: FC<{ year: number; credits: [string, string][] }> = ({ year, credits }) => {
  const frame = useLocalFrame();
  const { fps } = useVideoConfig();
  const roll = interpolate(frame, [0, 6 * fps], [1300, -credits.length * 150 - 80], { extrapolateRight: "clamp" });
  const end = progressAt(frame, 6.2 * fps, 24);
  return (
    <Sheet year={year} section="coda">
      <div className="relative h-[1250px] overflow-hidden text-center" style={{ maskImage: "linear-gradient(transparent, #000 12%, #000 88%, transparent)" }}>
        <div className="absolute inset-x-0" style={{ top: roll }}>
          {credits.map(([role, name]) => (
            <div key={role} className="mb-[54px]">
              <p className="text-[34px] font-semibold opacity-70">{role}</p>
              <p className="text-[64px] leading-[1.1] font-extrabold tracking-[-0.02em]">{name}</p>
            </div>
          ))}
        </div>
        <div className="absolute inset-x-0 top-[470px]" style={{ opacity: end, transform: `scale(${0.9 + end * 0.1})` }}>
          <p className="text-[64px] font-bold">See you in</p>
          <p className="mt-2 text-[150px] leading-none font-black tracking-[-0.05em]">{year + 1}.</p>
        </div>
      </div>
    </Sheet>
  );
};
