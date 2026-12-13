/**
 * The questions deadline rule, shared by every field where a PM sets it.
 *
 * Departments answer their questions by the questions deadline; the PM then
 * builds the report by the cycle's submission deadline. So a questions
 * deadline must be today or later AND strictly before the submission deadline
 * (the same day leaves no time to build the report).
 *
 * The backend refuses the same dates (cycle_service
 * `_assert_before_submission_deadline`), but the forms must check first: both
 * kickoff paths run the long kickoff BEFORE saving the deadline, so a date the
 * server refuses would arrive after the questions were already generated.
 *
 * Dates are "YYYY-MM-DD" strings. Compared as text, that order is date order.
 */

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * Read the day out of a date string ("2027-03-15" or "2027-03-15T00:00:00Z").
 *
 * @returns "YYYY-MM-DD", or null when it is empty, junk or not a real day
 */
function readIsoDay(value: string | null | undefined): string | null {
  if (!value) return null
  const day = value.trim().slice(0, 10)
  if (!ISO_DAY.test(day)) return null
  const parsed = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return null
  // Date rolls "2027-02-30" over to 2 March; a real day comes back unchanged.
  if (parsed.toISOString().slice(0, 10) !== day) return null
  return day
}

/**
 * "2027-03-15" → "Mar 15, 2027": the same style as formatDate, read in UTC so
 * a browser west of London doesn't show the day before.
 *
 * @returns the readable date
 */
export function readableDay(isoDay: string): string {
  return new Date(`${isoDay}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
}

/**
 * The day before a "YYYY-MM-DD" day, across month and year ends.
 *
 * @returns "YYYY-MM-DD"
 */
function dayBefore(isoDay: string): string {
  const parsed = new Date(`${isoDay}T00:00:00Z`)
  parsed.setUTCDate(parsed.getUTCDate() - 1)
  return parsed.toISOString().slice(0, 10)
}

/**
 * The latest questions deadline the cycle allows: the day before its
 * submission deadline. For the date input's `max`, so the calendar greys out
 * the days that would be refused.
 *
 * @returns "YYYY-MM-DD", or undefined when the cycle deadline is unknown (no limit)
 */
export function latestQuestionsDeadline(
  submissionDeadline: string | null | undefined,
): string | undefined {
  const cycleDeadline = readIsoDay(submissionDeadline)
  return cycleDeadline ? dayBefore(cycleDeadline) : undefined
}

/**
 * The line under a deadline field that names the limit before the PM picks.
 *
 * @returns e.g. "Must be before the cycle deadline (Mar 15, 2027).", or null when unknown
 */
export function questionsDeadlineHint(
  submissionDeadline: string | null | undefined,
): string | null {
  const cycleDeadline = readIsoDay(submissionDeadline)
  return cycleDeadline ? `Must be before the cycle deadline (${readableDay(cycleDeadline)}).` : null
}

/**
 * What is wrong with a picked questions deadline, in words the PM can act on.
 * An empty value is not reported here: each form says "required" its own way.
 *
 * @param value - the picked date from the input ("" when nothing is picked)
 * @param todayIso - today as "YYYY-MM-DD"
 * @param submissionDeadline - the cycle's submission deadline; missing means no upper limit
 * @returns the message, or null when the date is fine
 */
export function questionsDeadlineProblem(
  value: string | null | undefined,
  todayIso: string,
  submissionDeadline: string | null | undefined,
): string | null {
  if (!value || !value.trim()) return null
  const picked = readIsoDay(value)
  if (!picked) return "That isn't a valid date. Pick one from the calendar."
  if (picked < todayIso) return "The deadline can't be in the past. Pick today or a later date."

  const cycleDeadline = readIsoDay(submissionDeadline)
  if (!cycleDeadline) return null
  const readableCycleDeadline = readableDay(cycleDeadline)
  if (cycleDeadline <= todayIso) {
    return (
      `The cycle's submission deadline (${readableCycleDeadline}) is today or already passed, ` +
      "so there is no day left for questions. Ask an admin to move the cycle deadline first."
    )
  }
  if (picked >= cycleDeadline) {
    return (
      `The questions deadline must be before the cycle's submission deadline (${readableCycleDeadline}). ` +
      `Pick ${readableDay(dayBefore(cycleDeadline))} or earlier.`
    )
  }
  return null
}
