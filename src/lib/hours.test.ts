import assert from "node:assert/strict";
import { test } from "node:test";
import { shiftMinutes, totalMinutes } from "./hours";

const at = (time: string) => new Date(`2026-12-21T${time}:00Z`);
const now = at("18:00");
const shift = {
  clockIn: at("09:00"),
  clockOut: at("17:00"),
  breaks: [
    { startAt: at("12:00"), endAt: at("12:30") },
    { startAt: at("15:00"), endAt: at("15:15") },
  ],
};

test("unpaid breaks are subtracted from worked time", () => {
  assert.deepEqual(shiftMinutes(shift, { now, breaksPaid: false }), {
    worked: 435,
    onBreak: 45,
  });
});

test("paid breaks are reported but not subtracted", () => {
  assert.deepEqual(shiftMinutes(shift, { now, breaksPaid: true }), {
    worked: 480,
    onBreak: 45,
  });
});

test("open shifts and open breaks run to now", () => {
  const open = {
    clockIn: at("09:00"),
    clockOut: null,
    breaks: [{ startAt: at("17:30"), endAt: null }],
  };
  assert.deepEqual(shiftMinutes(open, { now, breaksPaid: false }), {
    worked: 510,
    onBreak: 30,
  });
});

test("a window clips both the shift and its breaks", () => {
  const window = { from: at("12:15"), to: at("13:15") };
  assert.deepEqual(shiftMinutes(shift, { now, breaksPaid: false, ...window }), {
    worked: 45,
    onBreak: 15,
  });
});

test("shifts outside the window add nothing to the total", () => {
  const window = { from: at("17:30"), to: at("18:00") };
  assert.deepEqual(
    totalMinutes([shift, shift], { now, breaksPaid: false, ...window }),
    { worked: 0, onBreak: 0 }
  );
});
