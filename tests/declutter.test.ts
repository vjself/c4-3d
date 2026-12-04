import { expect, it } from 'vitest';
import { declutter, type Box } from '../src/app/scene/declutter';
const box = (id: number, x: number, priority: number, o: Partial<Box> = {}): Box => ({ id, x, y: 0, w: 10, h: 10, priority, near: 1, shown: false, ...o });
it('keeps the more important of two overlapping labels', () => expect([...declutter([box(1, 0, 1), box(2, 5, 9)], 100, 100)]).toEqual([2]));
it('keeps both when they only touch', () => expect(declutter([box(1, 0, 1), box(2, 10, 1)], 100, 100).size).toBe(2));
it('prefers the nearer of equals', () => expect([...declutter([box(1, 0, 1), box(2, 5, 1, { near: 0.5 })], 100, 100)]).toEqual([2]));
it('does not swap a shown label for a slightly better one', () => expect([...declutter([box(1, 0, 1, { shown: true }), box(2, 5, 3)], 100, 100)]).toEqual([1]));
it('lets nothing off screen take up room', () => expect([...declutter([box(1, -20, 9), box(2, 0, 1)], 100, 100)]).toEqual([2]));
