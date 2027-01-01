'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { FaChartBar, FaChartLine, FaCalendarAlt, FaSpinner, FaArrowUp, FaArrowDown, FaCoins, FaReceipt, FaBalanceScale, FaBuilding } from 'react-icons/fa'
import DatePicker from '@/components/ui/DatePicker'
import {
  getSalesExpensesChartData,
  getBookingsChartData,
  getServicesChartData,
  getDealerPerformanceData,
  getInventoryChartData,
  type SalesExpensesChartData,
  type BookingsChartData,
  type ServicesChartData,
  type DealerPerformanceData,
  type InventoryChartData,
} from '@/app/actions/dashboard'

type RangeKey = '7d' | '30d' | '3m' | '1y' | 'first' | 'custom'

const RANGE_PRESETS: { key: Exclude<RangeKey, 'first' | 'custom'>; label: string; days: number }[] = [
  { key: '7d', label: '7 أيام', days: 7 },
  { key: '30d', label: '30 يوم', days: 30 },
  { key: '3m', label: '3 أشهر', days: 90 },
  { key: '1y', label: 'سنة', days: 365 },
]

function todayIso(): string {
  return new Date().toISOString().split('T')[0]
}

const PALETTE = ['#C4121A', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#84CC16']

function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat('ar-SA', { maximumFractionDigits: decimals }).format(value)
}

function formatMoney(value: number): string {
  return `${formatNumber(value, 2)} ر.س`
}

function ChartHeader({ title, subtitle, unit }: { title: string; subtitle?: string; unit?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h3 className="text-[#111214] font-black text-base">{title}</h3>
        {subtitle && <p className="text-[#9CA3AF] text-xs mt-1 leading-relaxed">{subtitle}</p>}
      </div>
      {unit && (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F5] border border-[#E7E8EA] px-2.5 py-1 text-[10px] font-bold text-[#62666D] shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" />
          {unit}
        </span>
      )}
    </div>
  )
}

function EmptyChart() {
  return (
    <div className="flex flex-col items-center justify-center h-40 text-center rounded-2xl bg-[#FBFBFA] border border-dashed border-[#E7E8EA]">
      <div className="w-11 h-11 rounded-2xl bg-white border border-[#E7E8EA] flex items-center justify-center mb-3">
        <FaChartBar className="text-[#C7C9CC]" />
      </div>
      <p className="text-[#62666D] text-sm font-bold">لا توجد بيانات لهذه الفترة</p>
      <p className="text-[#9CA3AF] text-xs mt-1">جرّب اختيار فترة أخرى</p>
    </div>
  )
}

function SalesEmptyNotice() {
  return (
    <div className="mb-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2.5 text-sm font-bold text-[#B45309]">
      لا يوجد سجل مبيعات خلال هذه الفترة
    </div>
  )
}

function niceMaximum(value: number): number {
  if (value <= 0) return 1
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)))
  const normalized = value / magnitude
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10
  return nice * magnitude
}

interface SalesExpensesChartProps {
  data: SalesExpensesChartData
}

function SalesExpensesChart({ data }: SalesExpensesChartProps) {
  const [activeDayIndex, setActiveDayIndex] = useState<number | null>(null)
  useEffect(() => { setActiveDayIndex(null) }, [data])
  const labels = data.labels || []
  const sales = (data.sales || []).map((value) => Number(value) || 0)
  const expenses = (data.expenses || []).map((value) => Number(value) || 0)
  const fullLabels = data.fullLabels || labels
  const dailyDetails = data.daily && data.daily.length > 0
    ? data.daily
    : labels.map((label, index) => ({ label, fullLabel: fullLabels[index], sales: sales[index] || 0, expenses: expenses[index] || 0 }))
  const totalSales = sales.reduce((sum, value) => sum + value, 0)
  const totalExpenses = expenses.reduce((sum, value) => sum + value, 0)
  const net = totalSales - totalExpenses
  const hasData = labels.length > 0 && (totalSales > 0 || totalExpenses > 0)
  const maxY = niceMaximum(Math.max(...sales, ...expenses, 0))

  const width = 720
  const height = 240
  const padding = { top: 18, right: 18, bottom: 38, left: 54 }
  const chartWidth = width - padding.left - padding.right
  const chartHeight = height - padding.top - padding.bottom
  const bottom = padding.top + chartHeight

  const makePoints = (series: number[]) => series.map((value, index) => ({
    x: labels.length === 1 ? padding.left + chartWidth / 2 : padding.left + (index / Math.max(1, labels.length - 1)) * chartWidth,
    y: padding.top + chartHeight - (value / maxY) * chartHeight,
  }))
  const makePath = (points: { x: number; y: number }[]) => points.map((point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`
    const previous = points[index - 1]
    const middle = (previous.x + point.x) / 2
    return `C ${middle} ${previous.y}, ${middle} ${point.y}, ${point.x} ${point.y}`
  }).join(' ')

  const salesPoints = makePoints(sales)
  const expensesPoints = makePoints(expenses)
  const salesPath = makePath(salesPoints)
  const salesAreaPath = salesPoints.length > 0
    ? `${salesPath} L ${salesPoints[salesPoints.length - 1].x} ${bottom} L ${salesPoints[0].x} ${bottom} Z`
    : ''
  const expensesPath = makePath(expensesPoints)
  const yTicks = [0, 1, 2, 3, 4].map((tick) => ({
    value: (maxY / 4) * tick,
    y: padding.top + chartHeight - (tick / 4) * chartHeight,
  }))
  const labelStep = Math.max(1, Math.ceil(labels.length / 6))
  const granularityLabel = data.granularity === 'month' ? 'شهري' : data.granularity === 'week' ? 'أسبوعي' : 'يومي'
  const activeDay = activeDayIndex !== null ? dailyDetails[activeDayIndex] : null
  const activeSalesPointIndex = activeDayIndex === null || salesPoints.length === 0
    ? null
    : Math.min(salesPoints.length - 1, Math.round((activeDayIndex / Math.max(1, dailyDetails.length - 1)) * (salesPoints.length - 1)))
  const activeX = activeDayIndex === null
    ? null
    : padding.left + (activeDayIndex / Math.max(1, dailyDetails.length - 1)) * chartWidth

  const updateHoveredDay = (clientX: number, element: HTMLDivElement) => {
    if (dailyDetails.length === 0) return
    const rect = element.getBoundingClientRect()
    const relativeX = ((clientX - rect.left) / rect.width) * width
    const ratio = (relativeX - padding.left) / chartWidth
    const nextIndex = Math.max(0, Math.min(dailyDetails.length - 1, Math.round(ratio * (dailyDetails.length - 1))))
    setActiveDayIndex(nextIndex)
  }

  return (
    <div className="card-light p-5 sm:p-6 lg:col-span-2 relative overflow-hidden">
      <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-l from-[#3B82F6] via-[#C4121A] to-transparent" />
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
              <FaChartLine className="text-sm" />
            </span>
            <div>
              <h3 className="text-[#111214] font-black text-base">حركة المبيعات والمصاريف</h3>
              <p className="text-[#9CA3AF] text-xs mt-1">المبيعات والمصروفات خلال الفترة، بتجميع {granularityLabel}</p>
              {data.firstBookingDate && (
                <p className="text-[10px] font-bold text-[#62666D] mt-1.5 flex items-center gap-1.5">
                  <FaBuilding className="text-[10px] text-[#DC2626]" />
                  أول حجز: {new Date(`${data.firstBookingDate}T00:00:00`).toLocaleDateString('ar-SA', { day: 'numeric', month: 'long', year: 'numeric', calendar: 'gregory' })}
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 w-full lg:w-auto">
          <div className="rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] px-3 py-2.5 min-w-0">
            <div className="flex items-center gap-1.5 text-[#2563EB] mb-1">
              <FaCoins className="text-[10px]" />
              <span className="text-[10px] font-bold">المبيعات</span>
            </div>
            <p className="text-sm font-black text-[#1D4ED8] truncate">{formatMoney(totalSales)}</p>
          </div>
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 min-w-0">
            <div className="flex items-center gap-1.5 text-[#DC2626] mb-1">
              <FaReceipt className="text-[10px]" />
              <span className="text-[10px] font-bold">المصاريف</span>
            </div>
            <p className="text-sm font-black text-[#B91C1C] truncate">{formatMoney(totalExpenses)}</p>
          </div>
          <div className={`rounded-xl border px-3 py-2.5 min-w-0 ${net >= 0 ? 'bg-[#ECFDF5] border-[#A7F3D0]' : 'bg-[#FEF2F2] border-[#FECACA]'}`}>
            <div className={`flex items-center gap-1.5 mb-1 ${net >= 0 ? 'text-[#047857]' : 'text-[#DC2626]'}`}>
              {net >= 0 ? <FaArrowUp className="text-[10px]" /> : <FaArrowDown className="text-[10px]" />}
              <span className="text-[10px] font-bold">صافي الربح</span>
            </div>
            <p className={`text-sm font-black truncate ${net >= 0 ? 'text-[#065F46]' : 'text-[#B91C1C]'}`}>{formatMoney(net)}</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 mb-4">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#4B4F55]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6]" /> المبيعات
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#4B4F55]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#C4121A]" /> المصاريف
        </span>
      </div>

      {!hasData ? (
        <EmptyChart />
      ) : (
        <>
          <div
            className="relative cursor-crosshair"
            onMouseMove={(event) => updateHoveredDay(event.clientX, event.currentTarget)}
            onMouseLeave={() => setActiveDayIndex(null)}
            onTouchMove={(event) => {
              const touch = event.touches[0]
              if (touch) updateHoveredDay(touch.clientX, event.currentTarget)
            }}
          >
            {activeDay && activeX !== null && (
              <div
                className="absolute top-0 z-10 rounded-xl bg-[#111214] text-white px-3 py-2 shadow-xl pointer-events-none min-w-40"
                style={{ left: `${Math.min(65, Math.max(0, (activeX / width) * 100 - 14))}%` }}
              >
                <p className="text-[10px] font-bold text-white/70">{activeDay.fullLabel}</p>
                <div className="flex items-center justify-between gap-4 mt-1.5">
                  <span className="text-[10px] text-blue-200">المبيعات</span>
                  <span className="text-xs font-black text-white">{formatMoney(activeDay.sales)}</span>
                </div>
                <div className="flex items-center justify-between gap-4 mt-1">
                  <span className="text-[10px] text-red-200">المصاريف</span>
                  <span className="text-xs font-black text-white">{formatMoney(activeDay.expenses)}</span>
                </div>
              </div>
            )}
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible" role="img" aria-label="رسم المبيعات والمصاريف خلال الفترة المختارة">
              <defs>
                <linearGradient id="salesAreaGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {yTicks.map((tick, index) => (
                <g key={index}>
                  <line x1={padding.left} x2={width - padding.right} y1={tick.y} y2={tick.y} stroke="#EDEFF2" strokeDasharray="4 5" />
                  <text x={padding.left - 10} y={tick.y + 4} textAnchor="end" fontSize="10" fontWeight="700" fill="#9CA3AF">
                    {formatNumber(Math.round(tick.value))}
                  </text>
                </g>
              ))}

              <path d={salesAreaPath} fill="url(#salesAreaGradient)" />
              <path d={salesPath} fill="none" stroke="#3B82F6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <path d={expensesPath} fill="none" stroke="#C4121A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />

              {activeX !== null && (
                <line
                  x1={activeX}
                  x2={activeX}
                  y1={padding.top}
                  y2={bottom}
                  stroke="#111214"
                  strokeOpacity="0.2"
                  strokeDasharray="4 4"
                />
              )}

              {salesPoints.map((point, index) => (
                <g key={index}>
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={activeSalesPointIndex === index ? 5.5 : 3}
                    fill="#FFFFFF"
                    stroke="#3B82F6"
                    strokeWidth="2.5"
                  />
                  {index % labelStep === 0 && (
                    <text x={point.x} y={height - 10} textAnchor="middle" fontSize="10" fontWeight="700" fill="#9CA3AF">
                      {labels[index].length > 12 ? labels[index].slice(0, 11) + '…' : labels[index]}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 mt-3 pt-3 border-t border-[#F1F2F3]">
            {activeDay ? (
              <>
                <p className="text-[11px] text-[#9CA3AF]">
                  يوم <b className="text-[#4B4F55]">{activeDay.fullLabel}</b>
                </p>
                <div className="flex items-center gap-4 text-[11px] font-black">
                  <span className="text-[#2563EB]">مبيعات {formatMoney(activeDay.sales)}</span>
                  <span className="text-[#DC2626]">مصاريف {formatMoney(activeDay.expenses)}</span>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-[#9CA3AF]">
                إجمالي الفترة: <b className="text-[#2563EB]">مبيعات {formatMoney(totalSales)}</b>
                <span className="mx-1 text-[#D4D6DA]">·</span>
                <b className="text-[#DC2626]">مصاريف {formatMoney(totalExpenses)}</b>
              </p>
            )}
          </div>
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
  const total = values.reduce((sum, value) => sum + value, 0)
  const segments = useMemo(() => {
    let start = 0
    return values.map((value, index) => {
      const pct = total > 0 ? (value / total) * 100 : 0
      const segment = { label: labels[index], value, pct, start, color: PALETTE[index % PALETTE.length] }
      start += pct
      return segment
    })
  }, [labels, values, total])

  const gradient = segments.map((segment) => `${segment.color} ${segment.start * 3.6}deg ${(segment.start + segment.pct) * 3.6}deg`).join(', ')

  return (
    <div className="card-light p-5">
      <ChartHeader title={title} subtitle={subtitle} unit={`${formatNumber(total)} حجز`} />
      {total === 0 ? (
        <EmptyChart />
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-36 h-36 shrink-0">
            <div className="absolute inset-0 rounded-full" style={{ background: `conic-gradient(${gradient})` }} />
            <div className="absolute inset-[17px] rounded-full bg-white flex flex-col items-center justify-center shadow-inner">
              <span className="text-[#111214] text-2xl font-black leading-none">{formatNumber(total)}</span>
              <span className="text-[#9CA3AF] text-[10px] font-bold mt-1.5">إجمالي الحجوزات</span>
            </div>
          </div>
          <div className="flex-1 w-full space-y-2.5">
            {segments.map((segment) => (
              <div key={segment.label} className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: segment.color }} />
                <span className="text-[#62666D] text-xs flex-1 truncate">{segment.label}</span>
                <span className="text-[#9CA3AF] text-[10px] font-bold">{formatNumber(Math.round(segment.pct))}٪</span>
                <span className="text-[#111214] text-xs font-black min-w-8 text-left">{formatNumber(segment.value)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

interface HorizontalBarChartProps {
  labels: string[]
  values: number[]
  color?: string
  title: string
  subtitle?: string
  valueSuffix?: string
}

function HorizontalBarChart({ labels, values, color = '#3B82F6', title, subtitle, valueSuffix = '' }: HorizontalBarChartProps) {
  const maxValue = Math.max(...values, 1)
  return (
    <div className="card-light p-5">
      <ChartHeader title={title} subtitle={subtitle} unit={`${formatNumber(labels.length)} عناصر`} />
      {labels.length === 0 ? (
        <EmptyChart />
      ) : (
        <div className="space-y-4">
          {labels.map((label, index) => (
            <div key={`${label}-${index}`}>
              <div className="flex items-center justify-between mb-1.5 gap-3">
                <span className="text-[#4B4F55] text-xs font-bold truncate">{label}</span>
                <span className="text-[#111214] text-xs font-black shrink-0">{formatNumber(values[index])}{valueSuffix}</span>
              </div>
              <div className="w-full h-2.5 bg-[#F1F2F3] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.max((values[index] / maxValue) * 100, values[index] > 0 ? 4 : 0)}%`,
                    background: `linear-gradient(270deg, ${color} 0%, ${color}99 100%)`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface InventoryComparisonChartProps {
  labels: string[]
  series1: number[]
  series2: number[]
  label1: string
  label2: string
  title: string
  subtitle?: string
}

function InventoryComparisonChart({ labels, series1, series2, label1, label2, title, subtitle }: InventoryComparisonChartProps) {
  const maxValue = Math.max(...series1, ...series2, 1)
  return (
    <div className="card-light p-5">
      <ChartHeader title={title} subtitle={subtitle} />
      <div className="flex items-center gap-3 mb-5">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#62666D]">
          <span className="w-2 h-2 rounded-full bg-[#3B82F6]" /> {label1}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#62666D]">
          <span className="w-2 h-2 rounded-full bg-[#F59E0B]" /> {label2}
        </span>
      </div>
      {labels.length === 0 ? (
        <EmptyChart />
      ) : (
        <div className="space-y-4 max-h-64 overflow-y-auto pl-1">
          {labels.map((label, index) => (
            <div key={`${label}-${index}`} className="rounded-xl border border-[#F1F2F3] bg-[#FBFBFA] p-3">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-bold text-[#111214] truncate">{label}</span>
                <span className={`text-[10px] font-bold ${series1[index] <= series2[index] ? 'text-[#DC2626]' : 'text-[#059669]'}`}>
                  {series1[index] <= series2[index] ? 'منخفض' : 'جيد'}
                </span>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[#9A9DA3] w-16 shrink-0">{label1}</span>
                  <div className="flex-1 h-2 bg-white rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-[#3B82F6]" style={{ width: `${Math.max((series1[index] / maxValue) * 100, 2)}%` }} />
                  </div>
                  <span className="text-[11px] font-black text-[#111214] w-8 text-left">{formatNumber(series1[index])}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[#9A9DA3] w-16 shrink-0">{label2}</span>
                  <div className="flex-1 h-2 bg-white rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-[#F59E0B]" style={{ width: `${Math.max((series2[index] / maxValue) * 100, 2)}%` }} />
                  </div>
                  <span className="text-[11px] font-black text-[#111214] w-8 text-left">{formatNumber(series2[index])}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface ChartBundle {
  salesExpenses: SalesExpensesChartData | null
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
      <div className="card-light p-6 animate-pulse lg:col-span-2">
        <div className="w-40 h-5 bg-[#F1F2F3] rounded mb-3" />
        <div className="w-64 h-3 bg-[#F7F7F5] rounded mb-6" />
        <div className="h-56 bg-[#F7F7F5] rounded-2xl" />
      </div>
      {[1, 2].map((index) => (
        <div key={index} className="card-light p-5 animate-pulse">
          <div className="w-32 h-4 bg-[#F1F2F3] rounded mb-5" />
          <div className="h-40 bg-[#F7F7F5] rounded-2xl" />
        </div>
      ))}
    </div>
  )
}

export default function DashboardCharts({ permissions, initialBundle }: DashboardChartsProps) {
  const [rangeKey, setRangeKey] = useState<RangeKey>('30d')
  const [customFrom, setCustomFrom] = useState(new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0])
  const [customTo, setCustomTo] = useState(todayIso())
  const [appliedCustomRange, setAppliedCustomRange] = useState({ from: customFrom, to: customTo })
  const [rangeError, setRangeError] = useState('')
  const [tab, setTab] = useState<'all' | 'money' | 'bookings' | 'stock'>('all')
  const [bundle, setBundle] = useState<ChartBundle | null>(initialBundle ?? null)
  const [isPending, setIsPending] = useState(false)
  const skipInitialLoad = useRef(initialBundle !== undefined)

  const canViewBookings = permissions.includes('bookings:read')
  const canViewInvoices = permissions.includes('invoices:read')
  const canViewExpenses = permissions.includes('expenses:read')
  const canViewSalesExpenses = canViewInvoices && canViewExpenses
  const canViewReferrals = permissions.includes('referrals:read')
  const canViewMaterials = permissions.includes('materials:read')
  const firstBookingDate = bundle?.salesExpenses?.firstBookingDate || null
  const salesHasRecords = !!bundle?.salesExpenses && bundle.salesExpenses.sales.some((value) => Number(value) > 0)
  const showSalesEmptyNotice = canViewSalesExpenses && !isPending && (!bundle?.salesExpenses || !salesHasRecords)

  useEffect(() => {
    if (!firstBookingDate) return
    setCustomFrom((current) => !current || current < firstBookingDate ? firstBookingDate : current)
  }, [firstBookingDate])

  const selectedRange = useMemo(() => {
    if (rangeKey === 'first') return { from: 'first', to: todayIso() }
    if (rangeKey === 'custom') return appliedCustomRange
    const preset = RANGE_PRESETS.find((item) => item.key === rangeKey) || RANGE_PRESETS[1]
    const presetFrom = new Date(Date.now() - preset.days * 86400000).toISOString().split('T')[0]
    return {
      from: firstBookingDate && presetFrom < firstBookingDate ? firstBookingDate : presetFrom,
      to: todayIso(),
    }
  }, [rangeKey, appliedCustomRange, firstBookingDate])

  const load = useCallback(async (from: string, to: string) => {
    setIsPending(true)
    const results = await Promise.all([
      canViewSalesExpenses ? getSalesExpensesChartData(from, to) : null,
      canViewBookings ? getBookingsChartData(from, to) : null,
      canViewBookings ? getServicesChartData(from, to) : null,
      canViewReferrals ? getDealerPerformanceData() : null,
      canViewMaterials ? getInventoryChartData() : null,
    ])
    setBundle((current) => ({
      salesExpenses: results[0]?.success ? results[0]!.data! : current?.salesExpenses ?? null,
      bookings: results[1]?.success ? results[1]!.data! : current?.bookings ?? null,
      services: results[2]?.success ? results[2]!.data! : current?.services ?? null,
      dealerPerf: results[3]?.success ? results[3]!.data! : current?.dealerPerf ?? null,
      inventory: results[4]?.success ? results[4]!.data! : current?.inventory ?? null,
    }))
    setIsPending(false)
  }, [canViewBookings, canViewSalesExpenses, canViewReferrals, canViewMaterials])

  useEffect(() => {
    if (skipInitialLoad.current) {
      skipInitialLoad.current = false
      return
    }
    load(selectedRange.from, selectedRange.to)
  }, [load, selectedRange.from, selectedRange.to])

  const applyCustomRange = () => {
    const today = todayIso()
    if (!customFrom || !customTo) {
      setRangeError('اختر تاريخ البداية والنهاية')
      return
    }
    if (firstBookingDate && (customFrom < firstBookingDate || customTo < firstBookingDate)) {
      setRangeError('')
      return
    }
    if (customFrom > customTo) {
      setRangeError('تاريخ البداية يجب أن يكون قبل تاريخ النهاية')
      return
    }
    if (customFrom > today || customTo > today) {
      setRangeError('لا يمكن اختيار تاريخ بعد اليوم')
      return
    }
    setAppliedCustomRange({ from: customFrom, to: customTo })
    setRangeError('')
    setRangeKey('custom')
  }

  return (
    <section className="mb-2" aria-label="الرسوم البيانية">
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4 mb-5">
        <div>
          <h2 className="text-lg font-black text-[#111214]">الرسوم البيانية</h2>
          <p className="text-[#62666D] text-xs mt-1">أداء العمل خلال الفترة المختارة بشكل واضح ومبسط</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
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
                className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex-1 sm:flex-none ${
                  tab === key ? 'bg-[#111214] text-white shadow-sm' : 'text-[#62666D] hover:text-[#111214] hover:bg-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-[#F1F2F3] border border-[#E7E8EA] rounded-xl p-1 flex-wrap" role="radiogroup" aria-label="نطاق التاريخ">
            <FaCalendarAlt className="text-[#9CA3AF] text-xs mr-1 ml-1" />
            {RANGE_PRESETS.map((preset) => (
              <button
                key={preset.key}
                onClick={() => { setRangeKey(preset.key); setRangeError('') }}
                role="radio"
                aria-checked={rangeKey === preset.key}
                className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex-1 sm:flex-none ${
                  rangeKey === preset.key ? 'bg-[#DC2626] text-white shadow-sm' : 'text-[#62666D] hover:text-[#111214] hover:bg-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <button
              onClick={() => { setRangeKey('first'); setRangeError('') }}
              role="radio"
              aria-checked={rangeKey === 'first'}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex-1 sm:flex-none ${
                rangeKey === 'first' ? 'bg-[#DC2626] text-white shadow-sm' : 'text-[#62666D] hover:text-[#111214] hover:bg-white'
              }`}
            >
              من أول حجز
            </button>
            <button
              onClick={() => {
                setCustomFrom(firstBookingDate || customFrom || todayIso())
                setCustomTo('')
                setRangeError('')
                setRangeKey('custom')
              }}
              role="radio"
              aria-checked={rangeKey === 'custom'}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex-1 sm:flex-none ${
                rangeKey === 'custom' ? 'bg-[#DC2626] text-white shadow-sm' : 'text-[#62666D] hover:text-[#111214] hover:bg-white'
              }`}
            >
              تاريخ مخصص
            </button>
          </div>
        </div>
      </div>

      {rangeKey === 'custom' && (
        <div className="card-light p-4 mb-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
            <DatePicker
              label="من تاريخ"
              value={customFrom}
              minDate={firstBookingDate}
              maxDate={todayIso()}
              onChange={(value) => { setCustomFrom(value); setCustomTo(''); setRangeError('') }}
            />
            <DatePicker
              label="إلى تاريخ"
              value={customTo}
              minDate={firstBookingDate}
              maxDate={todayIso()}
              onChange={(value) => { setCustomTo(value); setRangeError('') }}
            />
            <button
              onClick={applyCustomRange}
              className="min-h-11 px-5 rounded-xl bg-[#111214] hover:bg-[#DC2626] text-white text-sm font-bold transition-colors"
            >
              تطبيق
            </button>
          </div>
          {rangeError && <p className="text-[#DC2626] text-xs font-bold mt-3">{rangeError}</p>}
        </div>
      )}

      {isPending && (
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white border border-[#E7E8EA] px-3 py-1.5 text-[11px] font-bold text-[#62666D] shadow-sm">
          <FaSpinner className="animate-spin text-[#DC2626] text-xs" />
          جاري تحديث البيانات
        </div>
      )}

      {showSalesEmptyNotice && <SalesEmptyNotice />}

      {!bundle ? (
        <ChartsSkeleton />
      ) : (
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-4 transition-opacity ${isPending ? 'opacity-50 pointer-events-none' : ''}`}>
          {canViewSalesExpenses && (tab === 'all' || tab === 'money') && (
            bundle.salesExpenses ? (
              <SalesExpensesChart data={bundle.salesExpenses} />
            ) : (
              <div className="card-light p-5 sm:p-6 lg:col-span-2">
                <ChartHeader title="حركة المبيعات والمصاريف" subtitle="المبيعات والمصروفات خلال الفترة المختارة" />
                <EmptyChart />
              </div>
            )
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
            <HorizontalBarChart
              labels={bundle.services.labels}
              values={bundle.services.values}
              color="#10B981"
              title="الخدمات المكتملة"
              subtitle="أكثر الخدمات إنجازاً خلال الفترة"
              valueSuffix=" خدمة"
            />
          )}

          {canViewReferrals && bundle.dealerPerf && bundle.dealerPerf.names.length > 0 && (tab === 'all' || tab === 'bookings') && (
            <HorizontalBarChart
              labels={bundle.dealerPerf.names}
              values={bundle.dealerPerf.referralCounts}
              color="#3B82F6"
              title="أداء الوكلاء"
              subtitle="عدد الإحالات لكل وكيل"
              valueSuffix=" إحالة"
            />
          )}

          {canViewMaterials && bundle.inventory && bundle.inventory.names.length > 0 && (tab === 'all' || tab === 'stock') && (
            <InventoryComparisonChart
              labels={bundle.inventory.names}
              series1={bundle.inventory.currentStock}
              series2={bundle.inventory.minStock}
              label1="المخزون الحالي"
              label2="الحد الأدنى"
              title="مستويات المخزون"
              subtitle="مقارنة الرصيد الحالي بالحد الأدنى"
            />
          )}
        </div>
      )}
    </section>
  )
}

export { ChartsSkeleton as DashboardChartsSkeleton }
