import { randomBytes } from 'node:crypto'

/** Shared password policy for staff and partner (dealer) accounts. */
export function validatePassword(password: string): string | null {
  const pw = password.trim()
  if (pw.length < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل'
  if (pw.length > 72) return 'كلمة المرور طويلة جداً (72 حرفاً كحد أقصى)'
  if (!/^[A-Za-z0-9@$!%*?&_]+$/.test(pw)) {
    return 'كلمة المرور تقبل الحروف الإنجليزية والأرقام والرموز فقط (@ $ ! % * ? & _)'
  }
  if (!/[A-Z]/.test(pw)) return 'كلمة المرور يجب أن تحتوي على حرف كبير واحد على الأقل'
  if (!/[a-z]/.test(pw)) return 'كلمة المرور يجب أن تحتوي على حرف صغير واحد على الأقل'
  if (!/[0-9]/.test(pw)) return 'كلمة المرور يجب أن تحتوي على رقم واحد على الأقل'
  if (!/[@$!%*?&_]/.test(pw)) return 'كلمة المرور يجب أن تحتوي على رمز خاص واحد على الأقل (@ $ ! % * ? & _)'
  return null
}

/** Generates a strong initial password that satisfies validatePassword(). */
export function generateInitialPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const special = '@$!%*?&_'
  const all = upper + lower + digits + special
  const pick = (chars: string) => chars[randomBytes(1)[0] % chars.length]
  const chars = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(special),
    ...Array.from({ length: 8 }, () => pick(all)),
  ]
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBytes(1)[0] % (i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}
