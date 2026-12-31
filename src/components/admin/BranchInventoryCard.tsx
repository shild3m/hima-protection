'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { FaBoxes, FaExclamationTriangle, FaSync, FaArrowLeft, FaCheckCircle } from 'react-icons/fa'
import { getBranchInventorySummary, type BranchInventoryRow } from '@/app/actions/dashboard'

export default function BranchInventoryCard() {
  const [rows, setRows] = useState<BranchInventoryRow[] | null>(null)
  const [pending, setPending] = useState(false)
  const started = useRef(false)

  const load = useCallback(async () => {
    setPending(true)
    try {
      const res = await getBranchInventorySummary()
      if (res.success && res.data) setRows(res.data)
    } catch {
      // hidden on failure
    } finally {
      setPending(false)
    }
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    load()
  }, [load])

  if (!rows || rows.length === 0) return null

  const multi = rows.length > 1
  const totalLow = rows.reduce((sum, r) => sum + r.lowStock, 0)
  const totalOut = rows.reduce((sum, r) => sum + r.outOfStock, 0)
  const healthy = totalLow === 0 && totalOut === 0

  return (
    <section className="card-light p-5" aria-label="المخزون حسب الفرع">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${healthy ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#FFFBEB] text-[#D97706]'}`}>
            <FaBoxes />
          </span>
          <div>
            <h2 className="text-[#111214] font-black text-base">المخزون حسب الفرع</h2>
            <p className="text-[#62666D] text-xs mt-0.5">
              {healthy
                ? 'كل المواد فوق الحد الأدنى في كل الفروع'
                : `${totalOut} مادة نافدة · ${totalLow} مادة منخفضة${multi ? ' (كل الفروع)' : ''}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/materials"
            className="h-8 px-3 rounded-lg border border-[#E7E8EA] text-[#62666D] hover:border-[#DC2626]/40 hover:text-[#DC2626] text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            عرض المخزون
            <FaArrowLeft className="text-[10px]" />
          </Link>
          <button
            type="button"
            onClick={load}
            aria-label="تحديث المخزون"
            className="w-8 h-8 rounded-lg border border-[#E7E8EA] text-[#62666D] hover:text-[#111214] hover:bg-[#F7F7F5] transition-colors flex items-center justify-center"
          >
            <FaSync className={`text-xs ${pending ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className={`grid gap-3 ${multi ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        {rows.map((row) => {
          const issues = row.lowStock + row.outOfStock
          return (
            <div key={row.branchId || 'none'} className="rounded-2xl border border-[#E7E8EA] p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[#111214] text-sm font-black truncate">{row.branchName}</span>
                {issues === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] text-[#047857] px-2.5 py-0.5 text-[11px] font-black shrink-0">
                    <FaCheckCircle className="text-[10px]" /> سليم
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] text-[#DC2626] px-2.5 py-0.5 text-[11px] font-black shrink-0">
                    <FaExclamationTriangle className="text-[10px]" /> {issues} تحتاج طلب
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-[#F7F7F5] border border-[#E7E8EA] py-2">
                  <p className="text-[#111214] text-sm font-black">{row.tracked}</p>
                  <p className="text-[#62666D] text-[10px] font-bold mt-0.5">مادة مسجّلة</p>
                </div>
                <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] py-2">
                  <p className="text-[#B45309] text-sm font-black">{row.lowStock}</p>
                  <p className="text-[#B45309] text-[10px] font-bold mt-0.5">منخفضة</p>
                </div>
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] py-2">
                  <p className="text-[#DC2626] text-sm font-black">{row.outOfStock}</p>
                  <p className="text-[#DC2626] text-[10px] font-bold mt-0.5">نافدة</p>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
