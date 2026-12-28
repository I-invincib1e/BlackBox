import React from "react";
import { getActiveRipples, getCursorState } from "../motion";
import { COLORS } from "../timeline";

export const CursorOverlay: React.FC<{ frame: number }> = ({ frame }) => {
  const cursor = getCursorState(frame);
  const ripples = getActiveRipples(frame);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: 80,
      }}
    >
      {ripples.map((r) => {
        const size = 16 + r.progress * 56;
        return (
          <div
            key={`${r.id}-${r.x}`}
            style={{
              position: "absolute",
              left: r.x - size / 2,
              top: r.y - size / 2,
              width: size,
              height: size,
              borderRadius: "50%",
              border: `2px solid ${COLORS.blue}`,
              backgroundColor: `rgba(88, 155, 255, ${0.18 * (1 - r.progress)})`,
              opacity: r.opacity,
            }}
          />
        );
      })}

      {cursor.visible && (
        <div
          style={{
            position: "absolute",
            left: cursor.x,
            top: cursor.y,
            opacity: cursor.opacity,
            transform: `translate(-4px, -3px) scale(${1.5 * cursor.scale})`,
            transformOrigin: "4px 3px",
            filter: "drop-shadow(0 6px 12px rgba(0, 0, 0, 0.72))",
          }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path
              d="M4.5 2.5L19.5 11.2L12.3 13.3L9.4 20.3L4.5 2.5Z"
              fill={COLORS.ink}
              stroke="#09090B"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}
    </div>
  );
};
