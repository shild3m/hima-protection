// Store the owner's contact number in settings (same row the settings screen uses).
import { readFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'

const PHONE = process.argv[2]
if (!PHONE) { console.log('usage: node _tmp_set_contact.mjs 0530313343'); process.exit(1) }

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }),
)
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const value = {
  phone: PHONE,
  whatsapp_custom: false,   // WhatsApp = same number
  whatsapp: '',
  updated_at: new Date().toISOString(),
}

const { error } = await sb.from('system_settings')
  .upsert({ key: 'contact_numbers', value: JSON.stringify(value), updated_at: new Date().toISOString() })
if (error) { console.log('ERROR:', error.message); process.exit(1) }

const { data } = await sb.from('system_settings').select('value').eq('key', 'contact_numbers').maybeSingle()
console.log('saved →', data?.value)

const digits = PHONE.replace(/[^\d]/g, '').replace(/^0/, '966')
console.log('tel link  → tel:' + PHONE)
console.log('wa link   → https://wa.me/' + digits)
