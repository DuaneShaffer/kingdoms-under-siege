import { describe, expect, it } from 'vitest';
import { type NoteFrame, noteSide } from './notePlacement';

const frame: NoteFrame = { top: 64, height: 60, width: 380, inset: 12, viewportWidth: 844 };
const underLeft = { x: 40, y: 90 };
const underRight = { x: 800, y: 100 };
const clear = { x: 420, y: 400 };

describe('note placement', () => {
  it('keeps the note where it is when no gate is under it', () => {
    expect(noteSide([clear], frame, 'left')).toBe('left');
    expect(noteSide([clear], frame, 'right')).toBe('right');
    expect(noteSide([], frame, 'left')).toBe('left');
    expect(noteSide([underRight], frame, 'left')).toBe('left');
  });

  it('moves the note right when a gate sits under it on the left', () => {
    expect(noteSide([underLeft], frame, 'left')).toBe('right');
    expect(noteSide([{ x: 12 + 380 + 20, y: 64 - 20 }], frame, 'left')).toBe('right');
  });

  it('stays put when both sides cover a gate', () => {
    expect(noteSide([underLeft, underRight], frame, 'left')).toBe('left');
    expect(noteSide([underLeft, underRight], frame, 'right')).toBe('right');
  });

  it('returns left only when the right covers a gate and the left does not', () => {
    expect(noteSide([underRight], frame, 'right')).toBe('left');
    expect(noteSide([underRight, underLeft], frame, 'right')).toBe('right');
    expect(noteSide([clear], frame, 'right')).toBe('right');
  });
});
