import type { Block } from "@/lib/view/adapters";
import { ZoomableImage } from "@/components/ZoomableImage";

/** 只负责把结构化块渲染出来：换展示方式时改这里即可 */
export function Blocks({ blocks, className = "" }: { blocks: Block[]; className?: string }) {
  return (
    <div className={`space-y-2 ${className}`}>
      {blocks.map((block, i) => (
        <p key={i} className="text-[15px] leading-7">
          {block.inlines.map((inline, j) =>
            inline.kind === "text" ? (
              <span key={j}>{inline.text}</span>
            ) : (
              <ZoomableImage key={j} src={inline.src} />
            ),
          )}
        </p>
      ))}
    </div>
  );
}
