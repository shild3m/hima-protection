'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { FaCar, FaExclamationTriangle, FaUserClock, FaSync, FaArrowLeft } from 'react-icons/fa'
import { getWorkshopStatus, type WorkshopBranchStatus } from '@/app/actions/workshop'
import { formatArabicDuration } from '@/lib/duration-format'

interface StatusData {
  branches: WorkshopBranchStatus[]
  capacity: number
  graceMinutes: number
}

function BranchRow({ branch, capacity }: { branch: WorkshopBranchStatus; capacity: number }) {
  const used = Math.min(branch.occupiedNow, capacity)
  const ratio = capacity > 0 ? used / capacity : 0
  const barColor = ratio >= 1 ? 'bg-[#DC2626]' : ratio >= 0.6 ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
  const full = branch.occupiedNow >= capacity

  return (
    <div className="rounded-2xl border border-[#E7E8EA] p-3.5">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[#111214] text-sm font-black truncate">{branch.branchName}</span>
        <span className={`inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-black shrink-0 ${full ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#F7F7F5] text-[#111214]'}`}>
          {branch.occupiedNow} / {capacity}
        </span>
      </div>
      <div className="h-2 rounded-full bg-[#F1F2F3] overflow-hidden mb-2">
        <div className={`h-full rounded-full transition-all duration-700 ${barColor}`} style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
      </div>
      <p className="text-[#62666D] text-[11px]">
        {full ? 'ممتلئة — تحتاج موافقتك لأي سيارة إضافية' : `${branch.inProgressNow} قيد التنفيذ · ${capacity - branch.occupiedNow} مكان متاح`}
      </p>
    </div>
  )
}

export default function WorkshopStatusCard() {
  const [data, setData] = useState<StatusData | null>(null)
  const [pending, setPending] = useState(false)
  const [activeBranch, setActiveBranch] = useState<string>('all')
  const started = useRef(false)

  const load = useCallback(async () => {
    setPending(true)
    try {
      const res = await getWorkshopStatus()
      if (res.success && res.data) setData(res.data)
    } catch {
      // silent: the card simply stays hidden
    } finally {
      setPending(false)
    }
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    load()
  }, [load])

  if (!data || data.branches.length === 0) return null

  const multi = data.branches.length > 1
  const visible = multi && activeBranch !== 'all'
    ? data.branches.filter((b) => (b.branchId || 'none') === activeBranch)
    : data.branches

  const totalOccupied = data.branches.reduce((sum, b) => sum + b.occupiedNow, 0)
  const totalCapacity = data.capacity * data.branches.length
  const anyFull = data.branches.some((b) => b.occupiedNow >= data.capacity)

  return (
    <section className="card-light p-5" aria-label="حالة المركز الآن">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${anyFull ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#ECFDF5] text-[#059669]'}`}>
            <FaCar />
          </span>
          <div>
            <h2 className="text-[#111214] font-black text-base flex items-center gap-2">
              المركز الآن
              <span className={`inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-black ${anyFull ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#F7F7F5] text-[#111214]'}`}>
                {multi ? `${totalOccupied} / ${totalCapacity}` : `${data.branches[0].occupiedNow} / ${data.capacity}`}
              </span>
            </h2>
            <p className="text-[#62666D] text-xs mt-0.5">
              {multi ? `${data.branches.length} فروع · القدرة ${data.capacity} سيارة لكل فرع` : 'القدرة القصوى محددة من الإعدادات'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          aria-label="تحديث حالة المركز"
          className="w-8 h-8 rounded-lg border border-[#E7E8EA] text-[#62666D] hover:text-[#111214] hover:bg-[#F7F7F5] transition-colors flex items-center justify-center"
        >
          <FaSync className={`text-xs ${pending ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Branch switcher (only when the user sees more than one branch) */}
      {multi && (
        <div className="flex flex-wrap items-center gap-1.5 mb-4" role="tablist" aria-label="تبديل الفرع">
          <button
            type="button"
            role="tab"
            aria-selected={activeBranch === 'all'}
            onClick={() => setActiveBranch('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
              activeBranch === 'all'
                ? 'bg-[#111214] text-white border-[#111214]'
                : 'bg-white text-[#62666D] border-[#E7E8EA] hover:border-[#DC2626]/40 hover:text-[#DC2626]'
            }`}
          >
            كل الفروع
          </button>
          {data.branches.map((branch) => {
            const key = branch.branchId || 'none'
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeBranch === key}
                onClick={() => setActiveBranch(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                  activeBranch === key
                    ? 'bg-[#DC2626] text-white border-[#DC2626]'
                    : 'bg-white text-[#62666D] border-[#E7E8EA] hover:border-[#DC2626]/40 hover:text-[#DC2626]'
                }`}
              >
                {branch.branchName}
              </button>
            )
          })}
        </div>
      )}

      {/* Per-branch rows */}
      <div className={`grid gap-3 ${visible.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        {visible.map((branch) => (
          <BranchRow key={branch.branchId || 'none'} branch={branch} capacity={data.capacity} />
        ))}
      </div>

      {/* Alerts for the selected branches */}
      {visible.some((b) => b.overdue.length > 0 || b.noShows.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          {visible.filter((b) => b.overdue.length > 0).map((branch) => (
            <div key={`od-${branch.branchId || 'none'}`} className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
              <div className="flex items-center gap-2 mb-2">
                <FaExclamationTriangle className="text-[#D97706] text-xs" />
                <h3 className="text-[#B45309] text-xs font-black">
                  تجاوزت الوقت المتوقع {multi ? `· ${branch.branchName}` : ''}
                </h3>
              </div>
              <ul className="space-y-1.5">
                {branch.overdue.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#111214] font-bold truncate">{item.customerName}</span>
                    <span className="text-[#B45309] font-bold shrink-0">{item.expectedFinishLabel}</span>
                  </li>
                ))}
              </ul>
              <Link href="/admin/bookings" className="mt-2 inline-flex items-center gap-1 text-[11px] font-black text-[#B45309] hover:text-[#92400E]">
                متابعة الحجوزات <FaArrowLeft className="text-[9px]" />
              </Link>
            </div>
          ))}

          {visible.filter((b) => b.noShows.length > 0).map((branch) => (
            <div key={`ns-${branch.branchId || 'none'}`} className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-3.5">
              <div className="flex items-center gap-2 mb-2">
                <FaUserClock className="text-[#DC2626] text-xs" />
                <h3 className="text-[#B91C1C] text-xs font-black">
                  تأخروا ولم يحضروا {multi ? `· ${branch.branchName}` : ''}
                </h3>
              </div>
              <ul className="space-y-1.5">
                {branch.noShows.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#111214] font-bold truncate">{item.customerName}</span>
                    <span className="text-[#DC2626] font-bold shrink-0">تأخر منذ {formatArabicDuration(item.minutesLate)}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[#DC2626]/70 text-[10px] mt-2">تم تحرير أماكنهم تلقائياً بعد انتهاء المهلة ({formatArabicDuration(data.graceMinutes)})</p>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
