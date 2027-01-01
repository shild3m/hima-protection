const DURATION_UNITS = [
  {
    minutes: 365 * 24 * 60,
    one: 'سنة',
    two: 'سنتين',
    few: 'سنوات',
    many: 'سنة',
  },
  {
    minutes: 30 * 24 * 60,
    one: 'شهر',
    two: 'شهرين',
    few: 'أشهر',
    many: 'شهراً',
  },
  {
    minutes: 7 * 24 * 60,
    one: 'أسبوع',
    two: 'أسبوعين',
    few: 'أسابيع',
    many: 'أسبوعاً',
  },
  {
    minutes: 24 * 60,
    one: 'يوم',
    two: 'يومين',
    few: 'أيام',
    many: 'يوماً',
  },
  {
    minutes: 60,
    one: 'ساعة',
    two: 'ساعتين',
    few: 'ساعات',
    many: 'ساعة',
  },
  {
    minutes: 1,
    one: 'دقيقة',
    two: 'دقيقتين',
    few: 'دقائق',
    many: 'دقيقة',
  },
] as const

type DurationUnit = (typeof DURATION_UNITS)[number]

function formatUnitValue(value: number, unit: DurationUnit): string {
  if (value === 1) return unit.one
  if (value === 2) return unit.two
  if (value >= 3 && value <= 10) return `${value} ${unit.few}`
  return `${value} ${unit.many}`
}

/**
 * Formats elapsed minutes using the largest suitable unit, followed by at most
 * one smaller unit. Months use 30 days and years use 365 days for display.
 */
export function formatArabicDuration(totalMinutes: number): string {
  let remaining = Math.max(0, Math.floor(Number(totalMinutes) || 0))
  if (remaining === 0) return 'أقل من دقيقة'

  const parts: string[] = []
  for (const unit of DURATION_UNITS) {
    const value = Math.floor(remaining / unit.minutes)
    if (value > 0) {
      parts.push(formatUnitValue(value, unit))
      remaining %= unit.minutes
    }
    if (parts.length === 2) break
  }

  return parts.join(' و')
}

export function formatElapsedDuration(totalMinutes: number): string {
  const minutes = Math.max(0, Math.floor(Number(totalMinutes) || 0))
  if (minutes < 1) return 'الآن'
  return `منذ ${formatArabicDuration(minutes)}`
}
