'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { FaChartBar } from 'react-icons/fa'
import {
  getRevenueChartData,
  getBookingsChartData,
  getServicesChartData,
  getDealerPerformanceData,
  getInventoryChartData,
  type RevenueChartData,
  type BookingsChartData,
  type ServicesChartData,
  type DealerPerformanceData,
  type InventoryChartData,
} from '@/app/actions/dashboard'

interface DateRange {
  from: string
  to: string
  label: string
}

const DATE_RANGES: DateRange[] = [
  { from: new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0], to: new Date().toISOString().split('T')[0], label: '7 أيام' },
  { from: new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0], to: new Date().toISOString().split('T')[0], label: '30 يوم' },
  { from: new Date(Date.now() - 90 * 86400000).toISOString().split('T')[0], to: new Date().toISOString().split('T')[0], label: '3 أشهر' },
]

/** One cohesive palette, brand red first. */
const PALETTE = ['#C4121A', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#84CC16']

const PIE_COLORS = PALETTE

interface BarChartProps {
  labels: string[]
  values: number[]
  color?: string
  title: string
  subtitle?: string
  height?: number
}

function ChartHeader({ title, subtitle, color }: { title: string; subtitle?: string; color?: string }) {
  return (
    <div className="flex items-start justify-between gap-2 mb-4">
      <div className="min-w-0">
        <h3 className="text-[#111214] font-black text-sm truncate">{title}</h3>
        {subtitle && <p className="text-[#9CA3AF] text-[11px] mt-0.5 truncate">{subtitle}</p>}
      </div>
      {color && (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F5] border border-[#E7E8EA] px-2.5 py-1 text-[10px] font-bold text-[#62666D] shrink-0">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
          مخطط
        </span>
      )}
    </div>
  )
}

function EmptyChart() {
  return (
    <div className="flex flex-col items-center justify-center h-32 text-center">
      <div className="w-10 h-10 rounded-xl bg-[#F7F7F5] border border-[#E7E8EA] flex items-center justify-center mb-2">
        <FaChartBar className="text-[#D4D6DA]" />
      </div>
      <p className="text-[#62666D] text-xs">لا توجد بيانات لهذه الفترة</p>
    </div>
  )
}

function BarChart({ labels, values, color = '#C4121A', title, subtitle, height = 180 }: BarChartProps) {
  const maxVal = Math.max(...values, 1)
  const summary = labels.map((l, i) => `${l}: ${values[i].toLocaleString('en-GB')}`).join(', ')
  const gridValues = [maxVal, Math.round(maxVal / 2), 0]

  return (
    <div className="card-light p-5" role="figure" aria-label={`${title}: ${summary}`}>
      <ChartHeader title={title} subtitle={subtitle} color={color} />
      {labels.length === 0 ? (
        <EmptyChart />
      ) : (
        <>
          <div className="relative" style={{ height }}>
            {/* dashed grid + axis values */}
            <div className="absolute inset-x-0 top-1 bottom-6 flex flex-col justify-between pointer-events-none" aria-hidden="true">
              {gridValues.map((v, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-[#9CA3AF] text-[9px] w-9 text-left tabular-nums shrink-0">{v.toLocaleString('en-GB')}</span>
                  <div className="flex-1 border-t border-dashed border-[#EDEFF2]" />
                </div>
              ))}
            </div>

            {/* bars */}
            <div className="absolute inset-x-0 top-1 bottom-6 flex items-end gap-2 pr-10" aria-hidden="true">
              {labels.map((label, i) => {
                const pct = maxVal > 0 ? (values[i] / maxVal) * 100 : 0
                return (
                  <div key={i} className="flex-1 h-full flex flex-col items-center justify-end min-w-0 group">
                    <span className="text-[#111214] text-[10px] font-black mb-1 tabular-nums">
                      {values[i].toLocaleString('en-GB')}
                    </span>
                    <div
                      className="w-full max-w-[42px] rounded-t-lg transition-all duration-500 group-hover:brightness-110"
                      style={{
                        height: `calc(${pct}% - 20px)`,
                        minHeight: values[i] > 0 ? '6px' : '2px',
                        backgroundImage: `linear-gradient(180deg, ${color} 0%, ${color}99 100%)`,
                      }}
                    />
                  </div>
                )
              })}
            </div>

            {/* category labels */}
            <div className="absolute inset-x-0 bottom-0 flex gap-2 pr-10" aria-hidden="true">
              {labels.map((label, i) => (
                <span key={i} className="flex-1 text-center text-[#9CA3AF] text-[10px] truncate" title={label}>
                  {label.length > 8 ? label.slice(0, 7) + '…' : label}
                </span>
              ))}
            </div>
          </div>
          <table className="sr-only">
            <caption>{title}</caption>
            <thead><tr><th>الفترة</th><th>القيمة</th></tr></thead>
            <tbody>{labels.map((l, i) => <tr key={i}><td>{l}</td><td>{values[i]}</td></tr>)}</tbody>
          </table>
        </>
      )}
    </div>
  )
}

interface PieChartProps {
  labels: string[]
  values: number[]
  title: string
  subtitle?: string
}

function PieChart({ labels, values, title, subtitle }: PieChartProps) {
  const total = values.reduce((s, v) => s + v, 0)

  const segments = useMemo(() => {
    const totalVal = values.reduce((s, v) => s + v, 0)
    return values.map((val, i) => {
      const pct = totalVal > 0 ? (val / totalVal) * 100 : 0
      const prevPcts = values.slice(0, i).map(v => totalVal > 0 ? (v / totalVal) * 100 : 0)
      const start = prevPcts.reduce((s, p) => s + p, 0)
      return { pct, color: PIE_COLORS[i % PIE_COLORS.length], label: labels[i], value: val, start }
    })
  }, [values, labels])

  const gradientParts = useMemo(() => {
    const parts: string[] = []
    let angle = 0
    for (const seg of segments) {
      const end = angle + (seg.pct / 100) * 360
      parts.push(`${seg.color} ${angle}deg ${end}deg`)
      angle = end
    }
    return parts
  }, [segments])

  const summary = labels.map((l, i) => `${l}: ${values[i]}`).join(', ')

  return (
    <div className="card-light p-5" role="figure" aria-label={`${title}: ${summary}`}>
      <ChartHeader title={title} subtitle={subtitle} color="#111214" />
      {total === 0 ? (
        <EmptyChart />
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          {/* donut with total in the middle */}
          <div className="relative w-32 h-32 shrink-0">
            <div
              className="absolute inset-0 rounded-full transition-transform duration-500 hover:scale-[1.03]"
              style={{ background: gradientParts.length > 0 ? `conic-gradient(${gradientParts.join(', ')})` : '#E7E8EA' }}
              aria-hidden="true"
            />
            <div className="absolute inset-[15px] rounded-full bg-white flex flex-col items-center justify-center">
              <span className="text-[#111214] text-xl font-black leading-none tabular-nums">{total.toLocaleString('en-GB')}</span>
              <span className="text-[#9CA3AF] text-[10px] font-semibold mt-1">الإجمالي</span>
            </div>
          </div>

          {/* legend */}
          <div className="flex-1 w-full space-y-2" role="list">
            {segments.map((seg, i) => (
              <div key={i} className="flex items-center gap-2.5" role="listitem">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} aria-hidden="true" />
                <span className="text-[#62666D] text-xs flex-1 truncate">{seg.label}</span>
                <span className="text-[#9CA3AF] text-[10px] font-bold tabular-nums">{Math.round(seg.pct)}%</span>
                <span className="text-[#111214] text-xs font-black w-8 text-left tabular-nums">{seg.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>الفئة</th><th>العدد</th></tr></thead>
        <tbody>{labels.map((l, i) => <tr key={i}><td>{l}</td><td>{values[i]}</td></tr>)}</tbody>
      </table>
    </div>
  )
}

interface HorizontalBarChartProps {
  labels: string[]
  values: number[]
  color?: string
  title: string
  subtitle?: string
}

function HorizontalBarChart({ labels, values, color = '#3B82F6', title, subtitle }: HorizontalBarChartProps) {
  const maxVal = Math.max(...values, 1)
  const summary = labels.map((l, i) => `${l}: ${values[i].toLocaleString('en-GB')}`).join(', ')

  return (
    <div className="card-light p-5" role="figure" aria-label={`${title}: ${summary}`}>
      <ChartHeader title={title} subtitle={subtitle} color={color} />
      {labels.length === 0 ? (
        <EmptyChart />
      ) : (
        <div className="space-y-3.5" role="list">
          {labels.map((label, i) => (
            <div key={i} role="listitem">
              <div className="flex items-center justify-between mb-1.5 gap-2">
                <span className="text-[#62666D] text-xs font-semibold truncate">{label}</span>
                <span className="inline-flex items-center rounded-md bg-[#F7F7F5] border border-[#E7E8EA] px-2 py-0.5 text-[#111214] text-[11px] font-black tabular-nums shrink-0">
                  {values[i].toLocaleString('en-GB')}
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#F1F2F3] rounded-full overflow-hidden" aria-hidden="true">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.max((values[i] / maxVal) * 100, values[i] > 0 ? 4 : 0)}%`,
                    backgroundImage: `linear-gradient(270deg, ${color} 0%, ${color}99 100%)`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>الوكيل</th><th>الإحالات</th></tr></thead>
        <tbody>{labels.map((l, i) => <tr key={i}><td>{l}</td><td>{values[i]}</td></tr>)}</tbody>
      </table>
    </div>
  )
}

interface DualBarChartProps {
  labels: string[]
  series1: number[]
  series2: number[]
  label1: string
  label2: string
  color1?: string
  color2?: string
  title: string
  subtitle?: string
  height?: number
}

function DualBarChart({ labels, series1, series2, label1, label2, color1 = '#3B82F6', color2 = '#E5E7EB', title, subtitle, height = 180 }: DualBarChartProps) {
  const allVals = [...series1, ...series2]
  const maxVal = Math.max(...allVals, 1)
  const summary = labels.map((l, i) => `${l}: ${label1}=${series1[i]}, ${label2}=${series2[i]}`).join('؛ ')
  const gridValues = [maxVal, Math.round(maxVal / 2), 0]

  return (
    <div className="card-light p-5" role="figure" aria-label={`${title}: ${summary}`}>
      <ChartHeader title={title} subtitle={subtitle} color={color1} />
      <div className="flex items-center gap-3 mb-4" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F5] border border-[#E7E8EA] px-2.5 py-1 text-[10px] font-bold text-[#62666D]">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color1 }} />
          {label1}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F5] border border-[#E7E8EA] px-2.5 py-1 text-[10px] font-bold text-[#62666D]">
          <span className="w-2 h-2 rounded-full border border-[#D4D6DA]" style={{ backgroundColor: color2 }} />
          {label2}
        </span>
      </div>

      {labels.length === 0 ? (
        <EmptyChart />
      ) : (
        <>
          <div className="relative" style={{ height }}>
            <div className="absolute inset-x-0 top-1 bottom-6 flex flex-col justify-between pointer-events-none" aria-hidden="true">
              {gridValues.map((v, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-[#9CA3AF] text-[9px] w-9 text-left tabular-nums shrink-0">{v.toLocaleString('en-GB')}</span>
                  <div className="flex-1 border-t border-dashed border-[#EDEFF2]" />
                </div>
              ))}
            </div>

            <div className="absolute inset-x-0 top-1 bottom-6 flex items-end gap-3 pr-10" aria-hidden="true">
              {labels.map((lbl, i) => {
                const p1 = maxVal > 0 ? (series1[i] / maxVal) * 100 : 0
                const p2 = maxVal > 0 ? (series2[i] / maxVal) * 100 : 0
                return (
                  <div key={i} className="flex-1 h-full flex items-end justify-center gap-1 min-w-0 group">
                    <div
                      className="w-full max-w-[16px] rounded-t-md transition-all duration-500"
                      style={{
                        height: `calc(${p1}% - 4px)`,
                        minHeight: series1[i] > 0 ? '6px' : '2px',
                        backgroundImage: `linear-gradient(180deg, ${color1} 0%, ${color1}99 100%)`,
                      }}
                      title={`${label1}: ${series1[i]}`}
                    />
                    <div
                      className="w-full max-w-[16px] rounded-t-md transition-all duration-500"
                      style={{
                        height: `calc(${p2}% - 4px)`,
                        minHeight: series2[i] > 0 ? '6px' : '2px',
                        backgroundColor: color2,
                        border: '1px solid #E1E4E8',
                      }}
                      title={`${label2}: ${series2[i]}`}
                    />
                  </div>
                )
              })}
            </div>

            <div className="absolute inset-x-0 bottom-0 flex gap-3 pr-10" aria-hidden="true">
              {labels.map((lbl, i) => (
                <span key={i} className="flex-1 text-center text-[#9CA3AF] text-[10px] truncate" title={lbl}>
                  {lbl.length > 8 ? lbl.slice(0, 7) + '…' : lbl}
                </span>
              ))}
            </div>
          </div>
          <table className="sr-only">
            <caption>{title}</caption>
            <thead><tr><th>المادة</th><th>{label1}</th><th>{label2}</th></tr></thead>
            <tbody>{labels.map((l, i) => <tr key={i}><td>{l}</td><td>{series1[i]}</td><td>{series2[i]}</td></tr>)}</tbody>
          </table>
        </>
      )}
    </div>
  )
}

interface ChartBundle {
  revenue: RevenueChartData | null
  bookings: BookingsChartData | null
  services: ServicesChartData | null
  dealerPerf: DealerPerformanceData | null
  inventory: InventoryChartData | null
}

interface DashboardChartsProps {
  permissions: string[]
  initialBundle?: ChartBundle
}

function ChartsSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" role="status" aria-label="جاري تحميل الرسوم البيانية">
      {[1, 2, 3, 4].map(i => (
        <div key={i} className="card-light p-5 animate-pulse">
          <div className="w-32 h-4 bg-[#F1F2F3] rounded mb-4" />
          <div className="h-40 bg-[#F7F7F5] rounded-xl" />
        </div>
      ))}
    </div>
  )
}

export default function DashboardCharts({ permissions, initialBundle }: DashboardChartsProps) {
  const [rangeIdx, setRangeIdx] = useState(1)
  const [tab, setTab] = useState<'all' | 'money' | 'bookings' | 'stock'>('all')
  const [bundle, setBundle] = useState<ChartBundle | null>(initialBundle ?? null)
  const [isPending, setIsPending] = useState(false)
  const skipInitialLoad = useRef(initialBundle !== undefined)

  const canViewBookings = permissions.includes('bookings:read')
  const canViewInvoices = permissions.includes('invoices:read')
  const canViewReferrals = permissions.includes('referrals:read')
  const canViewMaterials = permissions.includes('materials:read')

  const range = DATE_RANGES[rangeIdx]

  const load = useCallback(async (from: string, to: string) => {
    setIsPending(true)
    const results = await Promise.all([
      canViewInvoices ? getRevenueChartData(from, to) : null,
      canViewBookings ? getBookingsChartData(from, to) : null,
      canViewBookings ? getServicesChartData(from, to) : null,
      canViewReferrals ? getDealerPerformanceData() : null,
      canViewMaterials ? getInventoryChartData() : null,
    ])
    setBundle({
      revenue: results[0]?.success ? results[0]!.data! : null,
      bookings: results[1]?.success ? results[1]!.data! : null,
      services: results[2]?.success ? results[2]!.data! : null,
      dealerPerf: results[3]?.success ? results[3]!.data! : null,
      inventory: results[4]?.success ? results[4]!.data! : null,
    })
    setIsPending(false)
  }, [canViewBookings, canViewInvoices, canViewReferrals, canViewMaterials])

  useEffect(() => {
    if (skipInitialLoad.current) {
      skipInitialLoad.current = false
      return
    }
    load(range.from, range.to)
  }, [load, range.from, range.to])

  const handleRangeChange = useCallback((idx: number) => {
    setRangeIdx(idx)
  }, [])

  return (
    <div className="mb-2">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-lg font-black text-[#111214]">الرسوم البيانية</h2>
          <p className="text-[#62666D] text-xs mt-1">نظرة على أداء العمل خلال الفترة المختارة</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#F1F2F3] border border-[#E7E8EA] rounded-xl p-1" role="tablist" aria-label="تصفية الرسوم">
            {([
              ['all', 'الكل'],
              ['money', 'المالية'],
              ['bookings', 'الحجوزات'],
              ['stock', 'المخزون'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                role="tab"
                aria-selected={tab === key}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  tab === key
                    ? 'bg-[#111214] text-white shadow-sm'
                    : 'text-[#62666D] hover:text-[#111214] hover:bg-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-[#F1F2F3] border border-[#E7E8EA] rounded-xl p-1" role="radiogroup" aria-label="نطاق التاريخ">
            {DATE_RANGES.map((r, i) => (
              <button
                key={i}
                onClick={() => handleRangeChange(i)}
                role="radio"
                aria-checked={i === rangeIdx}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all focus:outline-none focus:ring-2 focus:ring-[#DC2626]/40 ${
                  i === rangeIdx
                    ? 'bg-[#DC2626] text-white shadow-sm'
                    : 'text-[#62666D] hover:text-[#111214] hover:bg-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!bundle ? (
        <ChartsSkeleton />
      ) : (
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-4 ${isPending ? 'opacity-50 pointer-events-none' : ''}`}>
          {canViewInvoices && bundle.revenue && (tab === 'all' || tab === 'money') && (
            <BarChart
              labels={bundle.revenue.labels.map(l => l.slice(5))}
              values={bundle.revenue.values}
              color="#C4121A"
              title="الإيرادات اليومية"
              subtitle="المبالغ المحصّلة يومياً (ر.س)"
            />
          )}

          {canViewBookings && bundle.bookings && (tab === 'all' || tab === 'bookings') && (
            <PieChart
              labels={bundle.bookings.labels}
              values={bundle.bookings.values}
              title="الحجوزات حسب الحالة"
              subtitle="توزيع حجوزات الفترة المختارة"
            />
          )}

          {canViewBookings && bundle.services && (tab === 'all' || tab === 'bookings') && (
            <BarChart
              labels={bundle.services.labels}
              values={bundle.services.values}
              color="#10B981"
              title="الخدمات المكتملة"
              subtitle="أكثر الخدمات إنجازاً خلال الفترة"
              height={170}
            />
          )}

          {canViewReferrals && bundle.dealerPerf && bundle.dealerPerf.names.length > 0 && (tab === 'all' || tab === 'bookings') && (
            <HorizontalBarChart
              labels={bundle.dealerPerf.names}
              values={bundle.dealerPerf.referralCounts}
              color="#3B82F6"
              title="أداء الوكلاء"
              subtitle="عدد الإحالات لكل وكيل"
            />
          )}

          {canViewMaterials && bundle.inventory && bundle.inventory.names.length > 0 && (tab === 'all' || tab === 'stock') && (
            <DualBarChart
              labels={bundle.inventory.names.map(n => n.length > 10 ? n.slice(0, 9) + '…' : n)}
              series1={bundle.inventory.currentStock}
              series2={bundle.inventory.minStock}
              label1="المخزون الحالي"
              label2="الحد الأدنى"
              color1="#3B82F6"
              color2="#E5E7EB"
              title="مستويات المخزون"
              subtitle="مقارنة الرصيد الحالي بالحد الأدنى"
              height={170}
            />
          )}
        </div>
      )}
    </div>
  )
}

export { ChartsSkeleton as DashboardChartsSkeleton }
