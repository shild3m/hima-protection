'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import PageHeader from '@/components/admin/PageHeader'
import {
 FaSpinner,
 FaCalendarCheck,
 FaFileInvoiceDollar,
  FaChartBar,
} from 'react-icons/fa'

interface BookingStats {
 counts: Record<string, number>
 total: number
}

interface InvoiceStats {
 counts: Record<string, number>
 total: number
}

export default function ReportsManager({ initialBookingStats, initialInvoiceStats }: {
 initialBookingStats?: BookingStats | null
 initialInvoiceStats?: InvoiceStats | null
} = {}) {
 const skipInitialFetch = useRef(
   initialBookingStats !== undefined || initialInvoiceStats !== undefined
 )
 const [bookingStats, setBookingStats] = useState<BookingStats | null>(initialBookingStats ?? null)
 const [invoiceStats, setInvoiceStats] = useState<InvoiceStats | null>(initialInvoiceStats ?? null)
 const [loading, setLoading] = useState(initialBookingStats === undefined && initialInvoiceStats === undefined)

 const loadStats = useCallback(async () => {
 setLoading(true)
 try {
 const [{ getBookingStats }, { getInvoiceStats }] = await Promise.all([
 import('@/app/actions/bookings'),
 import('@/app/actions/invoices'),
 ])
 const [bookingsRes, invoicesRes] = await Promise.all([
 getBookingStats(),
 getInvoiceStats(),
 ])
 if (bookingsRes.success) setBookingStats(bookingsRes.data)
 if (invoicesRes.success) setInvoiceStats(invoicesRes.data)
 } finally {
 setLoading(false)
 }
 }, [])

 useEffect(() => {
   if (skipInitialFetch.current) {
     skipInitialFetch.current = false
     return
   }
   loadStats()
 }, [loadStats])

 const statusLabels: Record<string, string> = {
 new: 'جديد',
 contacted: 'تم التواصل',
 confirmed: 'مؤكد',
 arrived: 'وصل',
 in_progress: 'قيد التنفيذ',
 completed: 'مكتمل',
 cancelled: 'ملغي',
 no_show: 'لم يحضر',
 draft: 'مسودة',
 issued: 'صادرة',
 partially_paid: 'مدفوع جزئياً',
 paid: 'مدفوعة',
 refunded: 'مستردة',
 }

 return (
 <div className="space-y-4 sm:space-y-6">
 <PageHeader
 breadcrumb="الرئيسية › التقارير"
 title="التقارير"
 description="نظرة عامة على أداء النظام"
 icon={<FaChartBar className="text-white text-lg" />}
 />

 {loading ? (
 <div className="p-12 text-center">
 <FaSpinner className="animate-spin text-[#DC2626] text-2xl mx-auto mb-2" />
 <p className="text-[#62666D] text-sm">جاري تحميل التقارير...</p>
 </div>
 ) : (
 <div className="space-y-6">
 {bookingStats && (
 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
 <div className="flex items-center gap-3 mb-4">
 <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 flex items-center justify-center text-[#059669]">
 <FaCalendarCheck className="text-sm" />
 </div>
 <div>
 <h2 className="text-[#111214] font-black">الحجوزات</h2>
 <p className="text-[#62666D] text-xs">{bookingStats.total} إجمالي</p>
 </div>
 </div>
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
 {Object.entries(bookingStats.counts).map(([status, count]) => (
 <div key={status} className="bg-white border border-[#E7E8EA] shadow-sm rounded-xl p-3">
 <p className="text-[#62666D] text-[10px] mb-1">{statusLabels[status] || status}</p>
 <p className="text-[#111214] text-lg font-black">{count}</p>
 </div>
 ))}
 </div>
 </div>
 )}

 {invoiceStats && (
 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
 <div className="flex items-center gap-3 mb-4">
 <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-600/10 flex items-center justify-center text-[#D97706]">
 <FaFileInvoiceDollar className="text-sm" />
 </div>
 <div>
 <h2 className="text-[#111214] font-black">الفواتير</h2>
 <p className="text-[#62666D] text-xs">{invoiceStats.total} إجمالي</p>
 </div>
 </div>
 <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
 {Object.entries(invoiceStats.counts).map(([status, count]) => (
 <div key={status} className="bg-white border border-[#E7E8EA] shadow-sm rounded-xl p-3">
 <p className="text-[#62666D] text-[10px] mb-1">{statusLabels[status] || status}</p>
 <p className="text-[#111214] text-lg font-black">{count}</p>
 </div>
 ))}
 </div>
 </div>
 )}
 </div>
 )}
 </div>
 )
}
