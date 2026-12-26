/**
 * Shared password policy — safe for client AND server (no Node imports).
 * Same approved special symbols used across the system: @ $ ! % * ? & _
 */

export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 72
export const PASSWORD_SPECIAL = '@$!%*?&_'

const ALLOWED_RE = /^[A-Za-z0-9@$!%*?&_]*$/
const ARABIC_RE = /[ء-ي]/

export type PasswordCheck = { label: string; ok: boolean }

/** Live checklist for password forms (client UI). */
export function passwordChecks(password: string): PasswordCheck[] {
  const pw = password || ''
  return [
    { label: '8 أحرف على الأقل (وحده أقصى 72)', ok: pw.length >= PASSWORD_MIN_LENGTH && pw.length <= PASSWORD_MAX_LENGTH },
    { label: 'حرف كبير واحد على الأقل (A-Z)', ok: /[A-Z]/.test(pw) },
    { label: 'حرف صغير واحد على الأقل (a-z)', ok: /[a-z]/.test(pw) },
    { label: 'رقم واحد على الأقل (0-9)', ok: /[0-9]/.test(pw) },
    { label: 'رمز خاص واحد على الأقل (@ $ ! % * ? & _)', ok: /[@$!%*?&_]/.test(pw) },
    { label: 'بدون أحرف عربية', ok: !ARABIC_RE.test(pw) },
  ]
}

/** Full validation with a clear Arabic error message (null = valid). */
export function validatePassword(password: string): string | null {
  const pw = (password || '').trim()
  if (!pw) return 'كلمة المرور مطلوبة'
  if (pw.length < PASSWORD_MIN_LENGTH) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل'
  if (pw.length > PASSWORD_MAX_LENGTH) return 'كلمة المرور طويلة جداً (72 حرفاً كحد أقصى)'
  if (ARABIC_RE.test(pw)) return 'ممنوع استخدام الأحرف العربية في كلمة المرور'
  if (!ALLOWED_RE.test(pw)) return 'كلمة المرور تقبل الحروف الإنجليزية والأرقام والرموز فقط (@ $ ! % * ? & _)'
  if (!/[A-Z]/.test(pw)) return 'كلمة المرور يجب أن تحتوي على حرف كبير واحد على الأقل'
  if (!/[a-z]/.test(pw)) return 'كلمة المرور يجب أن تحتوي على حرف صغير واحد على الأقل'
  if (!/[0-9]/.test(pw)) return 'كلمة المرور يجب أن تحتوي على رقم واحد على الأقل'
  if (!/[@$!%*?&_]/.test(pw)) return 'كلمة المرور يجب أن تحتوي على رمز خاص واحد على الأقل (@ $ ! % * ? & _)'
  return null
}
