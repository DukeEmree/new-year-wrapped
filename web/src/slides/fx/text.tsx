/**
 * React Bits'in BlurText ve SplitText efektlerinden uyarlanmış, kareye bağlı metin girişleri. Metin
 * içindeki öğeler (<Accent>, <br />) korunur; yalnızca düz metin kelimelere ya da harflere bölünür.
 */
import { Children, cloneElement, isValidElement, type CSSProperties, type FC, type ReactElement, type ReactNode } from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import { useEnter, useLocalFrame } from "../world";

type Piece = (i: number, text: string) => ReactNode;

/** Düz metni parçalara böler, her parçaya sıra numarası verir; öğelerin içine de iner */
function split(node: ReactNode, by: "words" | "chars", piece: Piece, counter: { i: number }): ReactNode {
  return Children.map(node, (child) => {
    if (typeof child === "string" || typeof child === "number") {
      const parts = String(child).split(/(\s+)/);
      return parts.map((part) => {
        if (!part) return null;
        if (/^\s+$/.test(part)) return part;
        if (by === "words") return piece(counter.i++, part);
        // Harfler, kelime satır sonunda bölünmesin diye bir kelime kabının içinde
        return (
          <span key={counter.i} className="inline-block whitespace-nowrap">
            {[...part].map((ch) => piece(counter.i++, ch))}
          </span>
        );
      });
    }
    if (isValidElement(child)) {
      const el = child as ReactElement<{ children?: ReactNode }>;
      if (el.props.children === undefined) return el;
      return cloneElement(el, {}, split(el.props.children, by, piece, counter));
    }
    return child;
  });
}

/** Kelime kelime: bulanık ve hafif yukarıdan, netleşerek oturur */
export const BlurWords: FC<{ children: ReactNode; step?: number; blur?: number }> = ({ children, step = 4, blur = 14 }) => {
  const frame = useLocalFrame();
  const { fps } = useVideoConfig();
  const start = useEnter();
  const piece: Piece = (i, text) => {
    const s = spring({ frame: frame - start - i * step, fps, config: { damping: 20, mass: 0.8 } });
    const style: CSSProperties = {
      display: "inline-block",
      opacity: interpolate(s, [0, 0.6], [0, 1], { extrapolateRight: "clamp" }),
      filter: `blur(${(1 - Math.min(1, s)) * blur}px)`,
      transform: `translateY(${interpolate(s, [0, 1], [-24, 0])}px)`,
    };
    return (
      <span key={i} style={style}>
        {text}
      </span>
    );
  };
  return <>{split(children, "words", piece, { i: 0 })}</>;
};

/** Harf harf: aşağıdan yaylanarak, hafif dönerek fırlar */
export const SplitChars: FC<{ children: ReactNode; step?: number }> = ({ children, step = 1.2 }) => {
  const frame = useLocalFrame();
  const { fps } = useVideoConfig();
  const start = useEnter();
  const piece: Piece = (i, ch) => {
    const s = spring({ frame: frame - start - i * step, fps, config: { damping: 13, mass: 0.6, stiffness: 140 } });
    const style: CSSProperties = {
      display: "inline-block",
      opacity: Math.min(1, s * 2),
      transform: `translateY(${interpolate(s, [0, 1], [0.9, 0])}em) rotate(${interpolate(s, [0, 1], [8, 0])}deg)`,
    };
    return (
      <span key={i} style={style}>
        {ch}
      </span>
    );
  };
  return <>{split(children, "chars", piece, { i: 0 })}</>;
};
