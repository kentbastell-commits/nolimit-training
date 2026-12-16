import { describe, expect, it } from "vitest";
import { angleDegrees, bounds, clampToFrame, dragHandle, handles, hitTest, isWorthKeeping, moveShape, snapPoint, wrapText, type Shape } from "../../../src/markupShapes";
import { frameSize } from "../../../src/videoFrame";

const frame = { w: 720, h: 1280 };
const shape = (kind: Shape["kind"], pts: Array<[number, number]>, extra: Partial<Shape> = {}): Shape => ({ id: kind, kind, pts: pts.map(([x, y]) => ({ x, y })), color: "#ff3b30", size: 2, ...extra });

describe("joint angle", () => {
  it.each([
    [[0, 0], [0, 100], [100, 100], 90],
    [[0, 0], [0, 100], [0, 200], 180],
    [[100, 99], [0, 100], [100, 101], 1], // straddles the ±180° seam the other way round
    [[-100, 99], [0, 100], [-100, 101], 1],
  ] as Array<[[number, number], [number, number], [number, number], number]>)("hip %j, knee %j, ankle %j = %i°", (a, v, b, degrees) => {
    expect(angleDegrees({ x: a[0], y: a[1] }, { x: v[0], y: v[1] }, { x: b[0], y: b[1] })).toBe(degrees);
  });
});

describe("selecting", () => {
  const arrow = shape("arrow", [[100, 100], [300, 100]]), circle = shape("circle", [[50, 50], [400, 400]]), angle = shape("angle", [[500, 500], [500, 700], [600, 700]]);
  it("finds a line near the finger and nothing on empty ground", () => {
    expect(hitTest([arrow], { x: 200, y: 108 }, frame, 10)?.id).toBe("arrow");
    expect(hitTest([arrow, angle], { x: 200, y: 900 }, frame, 10)).toBeNull();
    expect(hitTest([angle], { x: 503, y: 600 }, frame, 10)?.id).toBe("angle");
  });
  it("prefers the arrow inside a circle over the circle around it", () => {
    expect(hitTest([arrow, circle], { x: 200, y: 100 }, frame, 10)?.id).toBe("arrow");
    expect(hitTest([arrow, circle], { x: 225, y: 300 }, frame, 10)?.id).toBe("circle");
    expect(hitTest([arrow, circle], { x: 400, y: 225 }, frame, 10)?.id).toBe("circle");
  });
});

describe("changing a mark", () => {
  it("resizes a box from any corner while the opposite corner stays put", () => {
    const box = shape("box", [[100, 100], [300, 200]]);
    const opposite = [[300, 200], [100, 200], [100, 100], [300, 100]];
    handles(box).forEach((_, i) => {
      const next = bounds(dragHandle(box, i, { x: 500, y: 600 }), frame);
      expect([next.x, next.y, next.x + next.w, next.y + next.h]).toEqual([Math.min(500, opposite[i][0]), Math.min(600, opposite[i][1]), Math.max(500, opposite[i][0]), Math.max(600, opposite[i][1])]);
    });
  });
  it("moves one end of an arrow, or the whole arrow", () => {
    const arrow = shape("arrow", [[0, 0], [100, 0]]);
    expect(dragHandle(arrow, 1, { x: 50, y: 50 }).pts).toEqual([{ x: 0, y: 0 }, { x: 50, y: 50 }]);
    expect(moveShape(arrow, 10, 20).pts).toEqual([{ x: 10, y: 20 }, { x: 110, y: 20 }]);
  });
  it("snaps to 15 degrees without changing the length", () => {
    const p = snapPoint({ x: 0, y: 0 }, { x: 100, y: 4 });
    expect(p.y).toBeCloseTo(0); expect(p.x).toBeCloseTo(Math.hypot(100, 4));
  });
  it("keeps points on the picture", () => { expect(clampToFrame({ x: -5, y: 2000 }, frame)).toEqual({ x: 0, y: 1280 }); });
});

it("drops accidental taps but keeps real marks", () => {
  expect(isWorthKeeping(shape("arrow", [[10, 10], [12, 11]]), frame)).toBe(false);
  expect(isWorthKeeping(shape("arrow", [[10, 10], [90, 11]]), frame)).toBe(true);
  expect(isWorthKeeping(shape("angle", [[0, 0], [10, 10]]), frame)).toBe(false);
  expect(isWorthKeeping(shape("text", [[0, 0]], { text: "  " }), frame)).toBe(false);
});

describe("labels", () => {
  const width = (s: string) => s.length * 10;
  it("breaks English at spaces and Chinese between characters", () => {
    expect(wrapText("Keep the back flat", 90, width)).toEqual(["Keep the", "back flat"]);
    expect(wrapText("膝盖向外不要内扣", 40, width)).toEqual(["膝盖向外", "不要内扣"]);
  });
  it("stays fully on the picture when placed at the edge", () => {
    const b = bounds(shape("text", [[719, 1279]], { text: "膝盖向外" }), frame);
    expect(b.x + b.w).toBeLessThanOrEqual(720); expect(b.y + b.h).toBeLessThanOrEqual(1280);
  });
});

it("shrinks large clips to 1280 on the long side and never enlarges", () => {
  expect(frameSize(1080, 1920)).toEqual({ w: 720, h: 1280 });
  expect(frameSize(540, 960)).toEqual({ w: 540, h: 960 });
});
