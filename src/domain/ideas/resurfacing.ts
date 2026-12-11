/**
 * 021 resurfacing rule (contracts/resurfacing-rule.md, research R7): at most one open idea a
 * day on Aujourd'hui. Pure: no I/O, no clock, no `Intl`; the caller supplies the day keys.
 */

/** « A few weeks ago »: an idea can come back from 21 days old. */
export const MIN_AGE_DAYS = 21;
/** Ideas aged 21–90 days come first. */
export const PREFERRED_MAX_AGE_DAYS = 90;
/** A new idea at most every 3 days. */
export const RESURFACE_EVERY_DAYS = 3;
/** An idea shown waits 14 days before it can come back. */
export const REPEAT_GAP_DAYS = 14;
/** « Plus tard » keeps the idea asleep for 30 days. */
export const SNOOZE_DAYS = 30;
