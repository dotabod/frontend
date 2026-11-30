// Settings can contain legacy or partially edited values. Validate before formatting
// a date or sending a challenge window to the preview socket.
export const getChallengeEndDate = function getChallengeEndDate(
  startDate: string | null,
  durationDays: number | null,
): string | null {
  if (startDate === null || !/^\d{4}-\d{2}-\d{2}$/u.test(startDate)) {
    return null
  }
  if (
    durationDays === null ||
    !Number.isInteger(durationDays) ||
    durationDays < 1 ||
    durationDays > 365
  ) {
    return null
  }

  const date = new Date(`${startDate}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== startDate) {
    return null
  }
  date.setUTCDate(date.getUTCDate() + durationDays)
  const endDate = date.toISOString().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/u.test(endDate) ? endDate : null
}
