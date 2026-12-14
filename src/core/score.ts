import type { ImageFrame } from "./prompt";
import type { Decision } from "./types";

/** A circle in CSS px relative to the region. */
export interface Circle {
  x: number;
  y: number;
  r: number;
}

/**
 * The right answer for a fixture, written by a person who looked at the screenshot.
 * Every given field must hold; omitted fields are not checked.
 */
export interface Expected {
  /** Exactly these targets are clicked (any order, each once). */
  clicks?: string[];
  /** Typed text; compared case-insensitively unless `caseSensitive`. */
  text?: string;
  caseSensitive?: boolean;
  /** Each circle (CSS px relative to the region) gets exactly one clickPoint, and no click misses all. */
  points?: Circle[];
  /** Each drag starts in `from` and ends in `to` exactly once ("drag the piece onto…"), and no drag misses all. */
  drags?: { from: Circle; to: Circle }[];
}

export interface Score {
  pass: boolean;
  problems: string[];
}

export function score(decision: Decision, expected: Expected, frame: ImageFrame): Score {
  const problems: string[] = [];
  if (expected.clicks) {
    const clicked = decision.actions.filter((a) => a.kind === "click").map((a) => a.target!);
    const want = [...expected.clicks].sort();
    const got = [...clicked].sort();
    if (JSON.stringify(want) !== JSON.stringify(got)) {
      const missing = want.filter((id) => !got.includes(id));
      const extra = got.filter((id, i) => !want.includes(id) || got.indexOf(id) !== i);
      problems.push(`clicks: missing [${missing.join(", ")}], extra [${extra.join(", ")}]`);
    }
  }
  if (expected.text !== undefined) {
    const typed = decision.actions.filter((a) => a.kind === "type").map((a) => a.text ?? "").join("");
    const norm = (s: string) => (expected.caseSensitive ? s.trim() : s.trim().toLowerCase());
    if (norm(typed) !== norm(expected.text)) problems.push(`text: typed "${typed}", expected "${expected.text}"`);
  }
  if (expected.points) {
    const clicks = decision.actions
      .filter((a) => a.kind === "clickPoint")
      .map((a) => ({ x: a.x! / frame.scale, y: a.y! / frame.scale }));
    const hits = expected.points.map((p) => clicks.filter((c) => Math.hypot(c.x - p.x, c.y - p.y) <= p.r).length);
    hits.forEach((n, i) => n !== 1 && problems.push(`point ${i + 1}: ${n} clicks inside, expected 1`));
    const misses = clicks.filter((c) => !expected.points!.some((p) => Math.hypot(c.x - p.x, c.y - p.y) <= p.r));
    if (misses.length) problems.push(`clicks outside every expected point: ${misses.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`).join(" ")}`);
  }
  if (expected.drags) {
    const inside = (x: number, y: number, c: Circle) => Math.hypot(x - c.x, y - c.y) <= c.r;
    const drags = decision.actions
      .filter((a) => a.kind === "drag")
      .map((a) => ({ x: a.x! / frame.scale, y: a.y! / frame.scale, toX: a.toX! / frame.scale, toY: a.toY! / frame.scale }));
    const fits = (d: (typeof drags)[number], e: NonNullable<Expected["drags"]>[number]) => inside(d.x, d.y, e.from) && inside(d.toX, d.toY, e.to);
    expected.drags.forEach((e, i) => {
      const n = drags.filter((d) => fits(d, e)).length;
      if (n !== 1) problems.push(`drag ${i + 1}: ${n} drags from its start to its end, expected 1`);
    });
    const misses = drags.filter((d) => !expected.drags!.some((e) => fits(d, e)));
    const at = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;
    if (misses.length) problems.push(`drags matching no expected drag: ${misses.map((d) => `${at(d.x, d.y)}->${at(d.toX, d.toY)}`).join(" ")}`);
  }
  return { pass: problems.length === 0, problems };
}
