import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { isValidIsoCalendarDate } from "./travel-date-validation.ts";

Deno.test("accepts valid ISO calendar dates", () => {
  for (const value of ["2026-12-31", "2024-02-29", "2000-02-29", "2025-04-30"]) {
    assertEquals(isValidIsoCalendarDate(value), true, value);
  }
});

Deno.test("rejects impossible calendar dates and malformed values", () => {
  for (const value of ["2025-02-29", "2026-02-31", "2026-04-31", "2026-13-01", "2026-00-10", "2026-01-00", "0000-01-01", "26-01-01", "2026-1-01", "", "not-a-date"]) {
    assertEquals(isValidIsoCalendarDate(value), false, value);
  }
});
