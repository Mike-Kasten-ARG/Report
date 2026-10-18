import { nyCalendarIso } from "../years";
import { MCUBED_AR_TZ } from "./types";

export function todayEt(now: Date = new Date()) {
  return nyCalendarIso(now);
}

export function arTimezone() {
  return MCUBED_AR_TZ;
}
