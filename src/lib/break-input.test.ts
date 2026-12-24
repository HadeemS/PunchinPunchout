import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBreaks } from "./break-input";

const shift = {
  clockIn: new Date("2026-12-21T14:00:00Z"), // 9 AM in New York
  clockOut: new Date("2026-12-21T22:00:00Z"), // 5 PM
};

function parse(rows: [string, string][], over = shift as { clockIn: Date; clockOut: Date | null }) {
  const form = new FormData();
  for (const [start, end] of rows) {
    form.append("breakStart", start && `2026-12-21T${start}`);
    form.append("breakEnd", end && `2026-12-21T${end}`);
  }
  return parseBreaks(form, over, "America/New_York");
}

test("reads times in the business timezone, sorted", () => {
  const result = parse([["15:00", "15:15"], ["12:00", "12:30"]]);
  assert.ok(result.ok);
  assert.equal(result.breaks[0]!.startAt.toISOString(), "2026-12-21T17:00:00.000Z");
  assert.equal(result.breaks.length, 2);
});

test("a break with no end closes with the shift, or stays open with it", () => {
  const closed = parse([["16:00", ""]]);
  assert.ok(closed.ok);
  assert.deepEqual(closed.breaks[0]!.endAt, shift.clockOut);
  const open = parse([["16:00", ""]], { ...shift, clockOut: null });
  assert.ok(open.ok);
  assert.equal(open.breaks[0]!.endAt, null);
});

test("rejects breaks that are backwards, outside the shift, overlapping or blank", () => {
  assert.equal(parse([["12:30", "12:00"]]).ok, false);
  assert.equal(parse([["08:00", "08:30"]]).ok, false);
  assert.equal(parse([["16:45", "17:30"]]).ok, false);
  assert.equal(parse([["12:00", "13:00"], ["12:30", "13:30"]]).ok, false);
  assert.equal(parse([["", ""]]).ok, false);
});
