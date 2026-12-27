export type MenuAlign = "start" | "center" | "end";
export type MenuSide = "bottom" | "top";

export interface MenuAnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface MenuPosition {
  top: number;
  left: number;
  maxHeight: number;
  side: MenuSide;
}

const VIEWPORT_MARGIN = 8;
const ANCHOR_GAP = 6;
const MIN_VISIBLE_HEIGHT = 120;

/** Computes a collision-aware position for a floating menu. */
export function computeMenuPosition(
  anchor: MenuAnchorRect,
  size: { width: number; height: number },
  align: MenuAlign = "start",
  preferredSide: MenuSide = "bottom",
): MenuPosition {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const usableWidth = Math.max(0, viewportWidth - VIEWPORT_MARGIN * 2);
  const width = Math.min(size.width || 180, usableWidth);

  const spaceBelow = Math.max(0, viewportHeight - anchor.bottom - VIEWPORT_MARGIN - ANCHOR_GAP);
  const spaceAbove = Math.max(0, anchor.top - VIEWPORT_MARGIN - ANCHOR_GAP);
  const side: MenuSide =
    preferredSide === "top"
      ? spaceAbove >= spaceBelow || spaceAbove >= MIN_VISIBLE_HEIGHT
        ? "top"
        : "bottom"
      : spaceBelow >= Math.min(size.height || 0, MIN_VISIBLE_HEIGHT) || spaceBelow >= spaceAbove
        ? "bottom"
        : "top";

  const maxHeight = Math.max(
    0,
    Math.min(side === "bottom" ? spaceBelow : spaceAbove, viewportHeight - VIEWPORT_MARGIN * 2),
  );

  let left =
    align === "end"
      ? anchor.right - width
      : align === "center"
        ? anchor.left + anchor.width / 2 - width / 2
        : anchor.left;
  left = Math.max(VIEWPORT_MARGIN, Math.min(left, viewportWidth - width - VIEWPORT_MARGIN));

  const visibleHeight = Math.min(size.height || 0, maxHeight);
  let top = side === "bottom" ? anchor.bottom + ANCHOR_GAP : anchor.top - ANCHOR_GAP - visibleHeight;
  top = Math.max(VIEWPORT_MARGIN, Math.min(top, viewportHeight - visibleHeight - VIEWPORT_MARGIN));

  return { top, left, maxHeight, side };
}
