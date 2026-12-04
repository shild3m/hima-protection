'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { ContactInfo } from '@/lib/contact-info'

const DEFAULT_CONTACT: ContactInfo = {
  phone: '+966500000000',
  whatsapp: '966500000000',
  whatsappCustom: false,
}

const ContactContext = createContext<ContactInfo>(DEFAULT_CONTACT)

/**
 * The root layout reads the contact numbers on the server and passes them down
 * here, so every client component (header, footer, home, offers, contact page)
 * reads them through `useContact()` without waiting for a request.
 *
 * Public pages are static (rendered at build time), so that first value can be
 * stale — on mount we refresh through a public action, which also picks up any
 * edit made in the settings screen within seconds.
 */
export default function ContactProvider({ value, children }: { value: ContactInfo; children: ReactNode }) {
  const [contact, setContact] = useState<ContactInfo>(value)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { getPublicContactInfo } = await import('@/app/actions/settings')
        const res = await getPublicContactInfo()
        if (!cancelled && res.success) setContact(res.data)
      } catch {
        /* keep the server-provided value */
      }
    })()
    return () => { cancelled = true }
  }, [])

  return <ContactContext.Provider value={contact}>{children}</ContactContext.Provider>
}

export function useContact(): ContactInfo {
  return useContext(ContactContext)
}
