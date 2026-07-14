import { CANVAS_NODE_HEIGHT, CANVAS_NODE_WIDTH } from "../../workflowGraph";

export type StepDropPreviewState = {
  label: string;
  x: number;
  y: number;
};

type StepDropPreviewProps = {
  preview: StepDropPreviewState | null;
};

export function StepDropPreview({ preview }: StepDropPreviewProps) {
  if (!preview) return null;

  return (
    <div
      className="dropPreview"
      style={{
        left: preview.x,
        top: preview.y,
        width: CANVAS_NODE_WIDTH,
        minHeight: CANVAS_NODE_HEIGHT,
      }}
      aria-hidden
    >
      <span className="dropPreviewTitle">{preview.label}</span>
      <span className="dropPreviewMeta">Release to place</span>
    </div>
  );
}
