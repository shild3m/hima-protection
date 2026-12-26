import { randomBytes } from 'node:crypto'

// Shared policy lives in password-rules.ts (client + server safe).
export { validatePassword, passwordChecks } from './password-rules'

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
