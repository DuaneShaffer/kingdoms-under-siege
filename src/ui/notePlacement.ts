export type NoteSide = 'left' | 'right';

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface NoteFrame {
  top: number;
  height: number;
  width: number;
  inset: number;
  viewportWidth: number;
}

export function noteSide(points: readonly ScreenPoint[], frame: NoteFrame, current: NoteSide, pad = 24): NoteSide {
  const hits = (side: NoteSide) => {
    const left = side === 'left' ? frame.inset : frame.viewportWidth - frame.inset - frame.width;
    return points.filter((p) => p.x >= left - pad && p.x <= left + frame.width + pad && p.y >= frame.top - pad && p.y <= frame.top + frame.height + pad).length;
  };
  const other: NoteSide = current === 'left' ? 'right' : 'left';
  const here = hits(current);
  return here > 0 && hits(other) < here ? other : current;
}
