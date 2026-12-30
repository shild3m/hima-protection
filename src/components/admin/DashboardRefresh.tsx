'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FaSync } from 'react-icons/fa'

function sinceText(ts: number): string {
  const mins = Math.floor((Date.now() - ts) / 60000)
  if (mins < 1) return 'الآن'
  if (mins === 1) return 'منذ دقيقة'
  if (mins < 60) return `منذ ${mins} دقيقة`
  const hrs = Math.floor(mins / 60)
  if (hrs === 1) return 'منذ ساعة'
  if (hrs < 24) return `منذ ${hrs} ساعة`
  return `منذ ${Math.floor(hrs / 24)} يوم`
}

/** Global refresh control for the dashboard sections rendered on the server. */
export default function DashboardRefresh() {
  const router = useRouter()
  const [refreshedAt, setRefreshedAt] = useState(() => Date.now())
  const [pending, setPending] = useState(false)
  const [, setTick] = useState(0)
  const mounted = useRef(false)

  // Keep the "آخر تحديث" label ticking without re-rendering the page.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    const timer = setInterval(() => setTick((v) => v + 1), 30000)
    return () => clearInterval(timer)
  }, [])

  const refresh = () => {
    setPending(true)
    router.refresh()
    setRefreshedAt(Date.now())
    // The server refresh resolves in the background; clear the spinner shortly.
    setTimeout(() => setPending(false), 900)
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-[#9CA3AF] text-[11px] font-semibold">آخر تحديث: {sinceText(refreshedAt)}</span>
      <button
        type="button"
        onClick={refresh}
        disabled={pending}
        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#E7E8EA] bg-white hover:border-[#DC2626]/40 hover:text-[#DC2626] text-[#62666D] text-xs font-bold transition-colors disabled:opacity-60"
        aria-label="تحديث كل أقسام اللوحة"
      >
        <FaSync className={`text-[11px] ${pending ? 'animate-spin' : ''}`} />
        تحديث
      </button>
    </div>
  )
}
