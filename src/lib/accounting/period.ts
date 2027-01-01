export const ACCOUNTING_TIME_ZONE = 'Asia/Riyadh' as const
export const RIYADH_UTC_OFFSET = '+03:00' as const

export type AccountingPeriodType = 'month' | 'quarter' | 'year'

export interface AccountingPeriodDefinition {
  type: AccountingPeriodType
  key: string
  startDate: string
  endDate: string
  label: string
}

export interface AccountingPeriodUtcRange {
  startUtc: Date
  endUtcExclusive: Date
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const

const ARABIC_QUARTERS = ['الأول', 'الثاني', 'الثالث', 'الرابع'] as const

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatDateParts(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

export function parseDateString(dateString: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return { year, month, day }
}

export function isValidDateString(dateString: string): boolean {
  return parseDateString(dateString) !== null
}

export function getRiyadhDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ACCOUNTING_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  return `${year}-${month}-${day}`
}

export function getRiyadhYear(date: Date = new Date()): number {
  return Number(getRiyadhDateString(date).slice(0, 4))
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function getMonthPeriod(year: number, month: number): AccountingPeriodDefinition | null {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  return {
    type: 'month',
    key: `${year}-${pad2(month)}`,
    startDate: formatDateParts(year, month, 1),
    endDate: formatDateParts(year, month, daysInMonth(year, month)),
    label: `${ARABIC_MONTHS[month - 1]} ${year}`,
  }
}

export function getQuarterPeriod(year: number, quarter: number): AccountingPeriodDefinition | null {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null
  if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4) return null
  const startMonth = (quarter - 1) * 3 + 1
  const endMonth = quarter * 3
  return {
    type: 'quarter',
    key: `${year}-Q${quarter}`,
    startDate: formatDateParts(year, startMonth, 1),
    endDate: formatDateParts(year, endMonth, daysInMonth(year, endMonth)),
    label: `الربع ${ARABIC_QUARTERS[quarter - 1]} ${year}`,
  }
}

export function getYearPeriod(year: number): AccountingPeriodDefinition | null {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null
  return {
    type: 'year',
    key: String(year),
    startDate: formatDateParts(year, 1, 1),
    endDate: formatDateParts(year, 12, 31),
    label: `السنة ${year}`,
  }
}

export function getPeriodForDate(
  type: AccountingPeriodType,
  dateString: string,
): AccountingPeriodDefinition | null {
  const parsed = parseDateString(dateString)
  if (!parsed) return null
  if (type === 'month') return getMonthPeriod(parsed.year, parsed.month)
  if (type === 'quarter') return getQuarterPeriod(parsed.year, Math.floor((parsed.month - 1) / 3) + 1)
  return getYearPeriod(parsed.year)
}

export function getCurrentPeriod(
  type: AccountingPeriodType,
  now: Date = new Date(),
): AccountingPeriodDefinition | null {
  return getPeriodForDate(type, getRiyadhDateString(now))
}

export function parsePeriodKey(
  type: AccountingPeriodType,
  key: string,
): AccountingPeriodDefinition | null {
  const value = key.trim()
  if (type === 'month') {
    const match = /^(\d{4})-(\d{2})$/.exec(value)
    if (!match) return null
    return getMonthPeriod(Number(match[1]), Number(match[2]))
  }
  if (type === 'quarter') {
    const match = /^(\d{4})-Q([1-4])$/.exec(value)
    if (!match) return null
    return getQuarterPeriod(Number(match[1]), Number(match[2]))
  }
  const match = /^(\d{4})$/.exec(value)
  if (!match) return null
  return getYearPeriod(Number(match[1]))
}

export function getPreviousPeriod(
  definition: AccountingPeriodDefinition,
): AccountingPeriodDefinition | null {
  const start = parseDateString(definition.startDate)
  if (!start) return null
  if (definition.type === 'month') {
    return start.month === 1
      ? getMonthPeriod(start.year - 1, 12)
      : getMonthPeriod(start.year, start.month - 1)
  }
  if (definition.type === 'quarter') {
    const current = parsePeriodKey('quarter', definition.key)
    if (!current) return null
    const quarter = Number(current.key.slice(-1))
    return quarter === 1
      ? getQuarterPeriod(start.year - 1, 4)
      : getQuarterPeriod(start.year, quarter - 1)
  }
  return getYearPeriod(start.year - 1)
}

export function getPeriodUtcRange(definition: AccountingPeriodDefinition): AccountingPeriodUtcRange {
  const nextDay = new Date(`${definition.endDate}T00:00:00.000Z`)
  nextDay.setUTCDate(nextDay.getUTCDate() + 1)
  const nextDate = formatDateParts(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate())
  return {
    startUtc: new Date(`${definition.startDate}T00:00:00.000${RIYADH_UTC_OFFSET}`),
    endUtcExclusive: new Date(`${nextDate}T00:00:00.000${RIYADH_UTC_OFFSET}`),
  }
}

export function isDateWithinPeriod(dateString: string, definition: AccountingPeriodDefinition): boolean {
  if (!isValidDateString(dateString)) return false
  return dateString >= definition.startDate && dateString <= definition.endDate
}
