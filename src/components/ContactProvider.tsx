'use client'

import { createContext, useContext, type ReactNode } from 'react'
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
 * reads them through `useContact()` without an extra request.
 *
 * The provider is stateless: the server value is the truth, and navigating to
 * another page re-renders the layout with fresh data (Next re-renders layouts
 * on navigation). The settings screen keeps its own local state while editing.
 */
export default function ContactProvider({ value, children }: { value: ContactInfo; children: ReactNode }) {
  return <ContactContext.Provider value={value}>{children}</ContactContext.Provider>
}

export function useContact(): ContactInfo {
  return useContext(ContactContext)
}
