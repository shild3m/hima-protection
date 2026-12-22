/**
 * Arabic-only text used for the car fields (manufacturer, model, colour).
 *
 * Rules: letters only — digits, dashes, dots and Latin letters are rejected.
 * Spaces are allowed between words. Arabic-Indic digits (٠١٢…) and Arabic
 * punctuation are rejected as well, because a digit is not a letter.
 */
const WORD_LETTERS = /^[\p{Letter}\p{Mark}]+$/u
const WORD_ARABIC = /^\p{Script=Arabic}+$/u

export const ARABIC_ONLY_ERROR = 'يُسمح بالحروف العربية فقط (بدون أرقام أو شرطات) — والمسافة مسموحة'

/** True when the value is one or more Arabic-letter words separated by spaces. */
export function isArabicText(value: string | null | undefined): boolean {
  const trimmed = (value || '').trim()
  if (!trimmed) return false
  return trimmed.split(/\s+/).every(
    (word) => WORD_LETTERS.test(word) && WORD_ARABIC.test(word),
  )
}

/**
 * Same rule for an optional colour: an empty value is accepted, anything else
 * must be Arabic letters (and spaces).
 */
export function isArabicTextOrNull(value: string | null | undefined): boolean {
  const trimmed = (value || '').trim()
  if (!trimmed) return true
  return isArabicText(trimmed)
}
