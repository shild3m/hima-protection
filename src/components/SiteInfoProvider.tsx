'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_SITE_INFO, type SiteInfo } from '@/lib/site-info'

const SiteInfoContext = createContext<SiteInfo>(DEFAULT_SITE_INFO)

export default function SiteInfoProvider({ value, children }: { value: SiteInfo; children: ReactNode }) {
  const [info, setInfo] = useState<SiteInfo>(value)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { getPublicSiteInfo } = await import('@/app/actions/settings')
        const res = await getPublicSiteInfo()
        if (!cancelled && res.success) setInfo(res.data)
      } catch {
        /* keep server-provided value */
      }
    })()
    return () => { cancelled = true }
  }, [])

  return <SiteInfoContext.Provider value={info}>{children}</SiteInfoContext.Provider>
}

export function useSiteInfo(): SiteInfo {
  return useContext(SiteInfoContext)
}
