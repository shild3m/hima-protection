'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/components/AuthProvider'
import SaudiPlate from '@/components/ui/SaudiPlate'
import SelectList from '@/components/ui/SelectList'
import PageHeader from '@/components/admin/PageHeader'
import PageToolbar from '@/components/admin/PageToolbar'
import DateDisplay from '@/components/ui/DateDisplay'
import {
 FaFileInvoiceDollar,
 FaSearch,
 FaEye,
 FaEyeSlash,
 FaTimes,
 FaExclamationTriangle,
 FaSpinner,
 FaBoxOpen,
 FaUser,
 FaCar,
 FaCalendarAlt,
 FaChevronRight,
 FaChevronLeft,
  FaCheckCircle,
  FaBan,
  FaPlus,
  FaTrash,
  FaPen,
  FaUndo,
  FaMoneyBill,
  FaWrench,
  FaFileExport,
   FaCreditCard,
   FaUniversity,
   FaGlobe,
   FaMobileAlt,
 } from 'react-icons/fa'

interface Invoice {
 id: string
 invoice_number: string
 customer_id: string
 vehicle_id: string | null
 booking_id: string | null
 subtotal: number
 discount: number
 tax_rate: number
 tax_amount: number
 total: number
 paid_amount: number
 status: string
 issued_at: string | null
 cancelled_at: string | null
 notes: string | null
 created_at: string
customer?: { id: string; full_name: string; phone: string }
  vehicle?: { id: string; make: string; model: string; plate_number: string | null }
  booking?: { id: string; status: string }
  items?: { id: string; description: string; quantity: number }[]
}

interface InvoiceDetail extends Invoice {
 customer?: { id: string; full_name: string; phone: string; email: string | null }
 vehicle?: { id: string; make: string; model: string; year: number | null; plate_number: string | null }
 items?: { id: string; description: string; quantity: number; unit_price: number; discount: number; tax_rate: number; total: number; service?: { id: string; name: string } }[]
 payments?: { id: string; amount: number; payment_method: string; reference_number: string | null; notes: string | null; paid_at: string | null; created_at: string }[]
}

interface Pagination {
 page: number
 pageSize: number
 total: number
 totalPages: number
}

interface Stats {
 counts: Record<string, number>
 total: number
}

type Notification = { type: 'success' | 'error'; message: string; action?: { label: string; href: string } } | null

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
 draft: { label: 'مسودة', color: 'text-[#62666D]', bg: 'bg-[#F1F2F3] border-[#E7E8EA]' },
 issued: { label: 'صادرة', color: 'text-[#2563EB]', bg: 'bg-[#EFF6FF] border-[#BFDBFE]' },
 partially_paid: { label: 'مدفوعة جزئياً', color: 'text-[#D97706]', bg: 'bg-[#FFFBEB] border-[#FDE68A]' },
 paid: { label: 'مدفوعة', color: 'text-[#059669]', bg: 'bg-[#ECFDF5] border-[#A7F3D0]' },
 cancelled: { label: 'ملغاة', color: 'text-[#DC2626]', bg: 'bg-[#FEF2F2] border-[#FECACA]' },
 refunded: { label: 'مسترجعة', color: 'text-[#7C3AED]', bg: 'bg-[#FAF5FF] border-[#DDD6FE]' },
}

const INVOICE_STATUS_META: Record<string, { icon: React.ReactNode; iconBg: string; iconColor: string }> = {
 draft: { icon: <FaPen />, iconBg: 'bg-[#F1F2F3]', iconColor: 'text-[#62666D]' },
 issued: { icon: <FaFileInvoiceDollar />, iconBg: 'bg-[#EFF6FF]', iconColor: 'text-[#2563EB]' },
 partially_paid: { icon: <FaMoneyBill />, iconBg: 'bg-[#FFFBEB]', iconColor: 'text-[#D97706]' },
 paid: { icon: <FaCheckCircle />, iconBg: 'bg-[#ECFDF5]', iconColor: 'text-[#059669]' },
 cancelled: { icon: <FaBan />, iconBg: 'bg-[#FEF2F2]', iconColor: 'text-[#DC2626]' },
 refunded: { icon: <FaUndo />, iconBg: 'bg-[#FAF5FF]', iconColor: 'text-[#7C3AED]' },
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  bank_transfer: 'تحويل بنكي',
  online: 'أونلاين',
  tabby: 'تابي',
  tamara: 'تمارا',
}

const VALID_TRANSITIONS: Record<string, string[]> = {
 draft: ['issued', 'cancelled'],
 issued: ['partially_paid', 'paid', 'cancelled'],
 partially_paid: ['paid', 'cancelled'],
 paid: [],
 cancelled: [],
 refunded: [],
}

function formatCurrency(amount: number): string {
 return new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
}

export default function InvoicesManager({ initialInvoices, initialPagination, initialStats }: {
  initialInvoices?: Invoice[]
  initialPagination?: Pagination
  initialStats?: Stats
} = {}) {
 const { hasPermission, staffInfo } = useAuth()
 const isSuperAdmin = staffInfo?.role === 'super_admin'
 const skipInitialInvoicesFetch = useRef(initialInvoices !== undefined)
 const skipInitialStatsFetch = useRef(initialStats !== undefined)
 const [invoices, setInvoices] = useState<Invoice[]>(initialInvoices ?? [])
 const [loading, setLoading] = useState(initialInvoices === undefined)
 const [search, setSearch] = useState('')
 const [debouncedSearch, setDebouncedSearch] = useState('')
 const [statusFilter, setStatusFilter] = useState('all')
 const [page, setPage] = useState(1)
 const [pagination, setPagination] = useState<Pagination | null>(initialPagination ?? null)
 const [stats, setStats] = useState<Stats | null>(initialStats ?? null)
 const [notification, setNotification] = useState<Notification>(null)
 const [viewingInvoice, setViewingInvoice] = useState<InvoiceDetail | null>(null)
 const [loadingDetail, setLoadingDetail] = useState(false)
 const [actionLoading, setActionLoading] = useState<string | null>(null)
 const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

const canUpdate = hasPermission('invoices', 'update')
  const canCreate = hasPermission('invoices', 'create')
  const canExport = canUpdate && hasPermission('payments', 'create') && hasPermission('inventory', 'usage')
 const totalPages = pagination?.totalPages || 1
 const [showCreateForm, setShowCreateForm] = useState(false)
 const [customers, setCustomers] = useState<{ id: string; full_name: string; phone: string; is_active: boolean }[]>([])
 const [services, setServices] = useState<{ id: string; name: string; base_price: number }[]>([])
 const [createFormData, setCreateFormData] = useState({
   customer_id: '',
   vehicle_id: '',
   notes: '',
   discount: 0,
   tax_rate: 0,
   items: [{ description: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 0, service_id: '' }] as { description: string; quantity: number; unit_price: number; discount: number; tax_rate: number; service_id: string }[],
 })
 const [createErrors, setCreateErrors] = useState<Record<string, string>>({})
 const [createSubmitting, setCreateSubmitting] = useState(false)

 const [editingInvoice, setEditingInvoice] = useState<InvoiceDetail | null>(null)
 const [editFormData, setEditFormData] = useState({ discount: 0, tax_rate: 0, notes: '' })
 const [editItems, setEditItems] = useState<{ description: string; quantity: number; unit_price: number; discount: number; tax_rate: number; service_id: string }[]>([])
 const [editSubmitting, setEditSubmitting] = useState(false)

const [showRefundModal, setShowRefundModal] = useState(false)
  const [refundInvoiceId, setRefundInvoiceId] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [refundSubmitting, setRefundSubmitting] = useState(false)

  const [exportTarget, setExportTarget] = useState<Invoice | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [deleteToken, setDeleteToken] = useState('')
  const [showDeleteToken, setShowDeleteToken] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
   const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara'>('cash')
  const [exporting, setExporting] = useState(false)

 useEffect(() => {
   if (canCreate && window.location.search.includes('create=true')) {
     setShowCreateForm(true)
   }
 }, [canCreate])

 useEffect(() => {
   if (showCreateForm && customers.length === 0) {
     ;(async () => {
       const [{ getCustomerOptions }, { getServices }] = await Promise.all([
         import('@/app/actions/customers'),
         import('@/app/actions/services'),
       ])
       const [cRes, sRes] = await Promise.all([getCustomerOptions(), getServices()])
       if (cRes.success && cRes.data) setCustomers(cRes.data.map((c: { id: string; full_name: string; phone: string; is_active: boolean }) => ({ id: c.id, full_name: c.full_name, phone: c.phone, is_active: c.is_active })))
       if (sRes.success) setServices(sRes.data || [])
     })()
   }
 }, [showCreateForm, customers.length])

 const handleCreateInvoice = async () => {
   setCreateErrors({})
   const errs: Record<string, string> = {}
   if (!createFormData.customer_id) errs.customer_id = 'يرجى اختيار العميل'
   if (createFormData.items.length === 0) errs.items = 'يجب إضافة عنصر واحد على الأقل'
   const validItems = createFormData.items.filter(i => i.description.trim())
   if (validItems.length === 0) errs.items = 'يجب إضافة عنصر واحد على الأقل مع وصف'
   if (Object.keys(errs).length > 0) { setCreateErrors(errs); return }
   setCreateSubmitting(true)
   try {
     const { createInvoice } = await import('@/app/actions/invoices')
     const result = await createInvoice({
       customer_id: createFormData.customer_id,
       vehicle_id: createFormData.vehicle_id || null,
       booking_id: null,
       discount: createFormData.discount,
       tax_rate: createFormData.tax_rate,
       notes: createFormData.notes || null,
       items: validItems.map(i => ({
         service_id: i.service_id || null,
         description: i.description,
         quantity: i.quantity,
         unit_price: i.unit_price,
         discount: i.discount,
         tax_rate: i.tax_rate,
       })),
     })
     if (result.success) {
       setNotification({ type: 'success', message: 'تم إنشاء الفاتورة بنجاح' })
       setShowCreateForm(false)
       setCreateFormData({ customer_id: '', vehicle_id: '', notes: '', discount: 0, tax_rate: 0, items: [{ description: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 0, service_id: '' }] })
       fetchInvoices()
       fetchStats()
     } else {
       setNotification({ type: 'error', message: result.error || 'حدث خطأ' })
     }
   } catch {
     setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
   } finally {
     setCreateSubmitting(false)
   }
 }

 useEffect(() => {
 if (debounceRef.current) clearTimeout(debounceRef.current)
 debounceRef.current = setTimeout(() => {
 setDebouncedSearch(search)
 setPage(1)
 }, 300)
 return () => {
 if (debounceRef.current) clearTimeout(debounceRef.current)
 }
 }, [search])

 const fetchInvoices = useCallback(async () => {
 try {
 setLoading(true)
 const { getInvoices } = await import('@/app/actions/invoices')
 const result = await getInvoices(debouncedSearch, statusFilter, page)
 if (result.success) {
 setInvoices(result.data)
 if (result.pagination) setPagination(result.pagination)
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 } catch {
 setNotification({ type: 'error', message: 'تعذر جلب الفواتير' })
 } finally {
 setLoading(false)
 }
 }, [debouncedSearch, statusFilter, page])

 const fetchStats = useCallback(async () => {
 try {
 const { getInvoiceStats } = await import('@/app/actions/invoices')
 const result = await getInvoiceStats()
 if (result.success) setStats(result.data)
 } catch {}
 }, [])

 useEffect(() => {
 if (skipInitialInvoicesFetch.current) {
   skipInitialInvoicesFetch.current = false
   return
 }
 fetchInvoices()
 }, [fetchInvoices])
 useEffect(() => {
 if (skipInitialStatsFetch.current) {
   skipInitialStatsFetch.current = false
   return
 }
 fetchStats()
 }, [fetchStats])
 useEffect(() => {
 if (!notification) return
 const t = setTimeout(() => setNotification(null), 4000)
 return () => clearTimeout(t)
 }, [notification])

 const handleViewInvoice = async (invoice: Invoice) => {
 setViewingInvoice(invoice as InvoiceDetail)
 setLoadingDetail(true)
 try {
 const { getInvoice } = await import('@/app/actions/invoices')
 const result = await getInvoice(invoice.id)
 if (result.success) setViewingInvoice(result.data)
 } catch {} finally {
 setLoadingDetail(false)
 }
 }

 const handleIssueInvoice = async (id: string) => {
 setActionLoading(id)
 try {
 const { issueInvoice } = await import('@/app/actions/invoices')
 const result = await issueInvoice(id)
 if (result.success) {
 setNotification({ type: 'success', message: 'تم إصدار الفاتورة بنجاح' })
 fetchInvoices()
 fetchStats()
  } else {
  setNotification({
    type: 'error',
    message: result.error || 'حدث خطأ غير متوقع',
    action: result.error?.includes('المخزون غير كافٍ') ? { label: 'الذهاب للمخزون', href: '/admin/inventory' } : undefined,
  })
 }
 } catch {
 setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
 } finally {
 setActionLoading(null)
 }
 }

 const handleCancelInvoice = async (id: string) => {
 setActionLoading(id)
 try {
 const { cancelInvoice } = await import('@/app/actions/invoices')
 const result = await cancelInvoice(id)
 if (result.success) {
 setNotification({ type: 'success', message: 'تم إلغاء الفاتورة بنجاح' })
 fetchInvoices()
 fetchStats()
 } else {
 setNotification({ type: 'error', message: result.error || 'حدث خطأ غير متوقع' })
 }
 } catch {
 setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
 } finally {
 setActionLoading(null)
 }
 }

 const handleDeleteInvoices = async () => {
    if (selectedIds.size === 0) return
    setDeleteLoading(true)
    setDeleteError('')
    try {
      const { sha256 } = await import('@/lib/crypto')
      const tokenHash = await sha256(deleteToken)
      const { deleteInvoices } = await import('@/app/actions/invoices')
      const result = await deleteInvoices(Array.from(selectedIds), tokenHash)
      if (result.success) {
        setNotification({ type: 'success', message: `تم حذف ${result.deleted ?? selectedIds.size} فاتورة بنجاح` })
        setBulkDeleteOpen(false)
        setDeleteToken('')
        setSelectedIds(new Set())
        fetchInvoices()
        fetchStats()
      } else {
        setDeleteError(result.error || 'تعذر الحذف')
      }
    } catch {
      setDeleteError('حدث خطأ غير متوقع')
    } finally {
      setDeleteLoading(false)
    }
  }

 const handleOpenEdit = async (invoice: Invoice) => {
   setActionLoading(invoice.id)
   try {
     const { getInvoice } = await import('@/app/actions/invoices')
     const result = await getInvoice(invoice.id)
     if (result.success && result.data) {
       const detail = result.data as InvoiceDetail
       setEditingInvoice(detail)
       setEditFormData({ discount: detail.discount || 0, tax_rate: detail.tax_rate || 0, notes: detail.notes || '' })
       setEditItems(detail.items?.map(i => ({
         description: i.description,
         quantity: i.quantity,
         unit_price: i.unit_price,
         discount: i.discount || 0,
         tax_rate: i.tax_rate || 0,
         service_id: i.service?.id || '',
       })) || [])
     } else {
       setNotification({ type: 'error', message: 'تعذر جلب تفاصيل الفاتورة' })
     }
   } catch {
     setNotification({ type: 'error', message: 'حدث خطأ' })
   } finally {
     setActionLoading(null)
   }
 }

 const handleEditSubmit = async () => {
   if (!editingInvoice) return
   const validItems = editItems.filter(i => i.description.trim())
   if (validItems.length === 0) {
     setNotification({ type: 'error', message: 'يجب أن تحتوي الفاتورة على عنصر واحد على الأقل' })
     return
   }
   setEditSubmitting(true)
   try {
     const { updateInvoice } = await import('@/app/actions/invoices')
     const result = await updateInvoice(editingInvoice.id, {
       discount: editFormData.discount,
       tax_rate: editFormData.tax_rate,
       notes: editFormData.notes || undefined,
       items: validItems.map(i => ({
         service_id: i.service_id || null,
         description: i.description,
         quantity: i.quantity,
         unit_price: i.unit_price,
         discount: i.discount,
         tax_rate: i.tax_rate,
       })),
     })
     if (result.success) {
       setNotification({ type: 'success', message: 'تم تحديث الفاتورة بنجاح' })
       setEditingInvoice(null)
       fetchInvoices()
     } else {
       setNotification({ type: 'error', message: result.error || 'حدث خطأ' })
     }
   } catch {
     setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
   } finally {
     setEditSubmitting(false)
   }
 }

const handleOpenRefund = (invoiceId: string) => {
    setRefundInvoiceId(invoiceId)
    setRefundReason('')
    setShowRefundModal(true)
  }

  const handleExport = async () => {
    if (!exportTarget) return
    setExporting(true)
    // Open the print window IMMEDIATELY (synchronous user gesture) so the browser
    // does not treat it as a blocked popup. We redirect it after the export succeeds.
    const printWindow = window.open('', '_blank')
    try {
      const { exportInvoice } = await import('@/app/actions/invoices')
      const result = await exportInvoice({ invoice_id: exportTarget.id, payment_method: paymentMethod })
      if (result.success) {
        setNotification({
          type: 'success',
          message: `تم التصدير والدفع (${PAYMENT_METHOD_LABELS[paymentMethod]})، خصمت المواد من المخزون`,
        })
        setExportTarget(null)
        if (printWindow) {
          printWindow.location.href = `/invoices/${exportTarget.id}/print`
        } else {
          window.open(`/invoices/${exportTarget.id}/print`, '_blank')
        }
        await fetchInvoices()
        await fetchStats()
      } else {
       setNotification({
         type: 'error',
         message: result.error || 'تعذر تصدير الفاتورة',
         action: result.error?.includes('المخزون غير كافٍ') ? { label: 'الذهاب للمخزون', href: '/admin/inventory' } : undefined,
       })
      }
    } catch {
      setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
    } finally {
      setExporting(false)
    }
  }

 const handleRefundSubmit = async () => {
   if (!refundInvoiceId) return
   setRefundSubmitting(true)
   try {
     const { refundInvoice } = await import('@/app/actions/invoices')
     const result = await refundInvoice(refundInvoiceId, refundReason || undefined)
     if (result.success) {
       setNotification({ type: 'success', message: 'تم استرجاع الفاتورة بنجاح' })
       setShowRefundModal(false)
       fetchInvoices()
       fetchStats()
     } else {
       setNotification({ type: 'error', message: result.error || 'حدث خطأ' })
     }
   } catch {
     setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
   } finally {
     setRefundSubmitting(false)
   }
 }

 const statusBadge = (status: string) => {
 const c = STATUS_CONFIG[status] || STATUS_CONFIG.draft
 return (
 <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-bold border ${c.bg} ${c.color}`}>
 {c.label}
 </span>
 )
 }

 return (
 <div className="space-y-4 sm:space-y-6">
 {notification && (
 <div className={`p-3 rounded-xl border text-sm font-bold ${
 notification.type === 'success'
 ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
 : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
 }`}>
  {notification.type === 'success' ? <FaCheckCircle className="inline ml-2" /> : <FaExclamationTriangle className="inline ml-2" />}
  {notification.message}
  {notification.action && (
  <a href={notification.action.href} className="mr-3 inline-flex rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-black text-white hover:bg-[#B91C1C]">
  {notification.action.label}
  </a>
  )}
  </div>
 )}



 <PageHeader
 breadcrumb="الرئيسية › الفواتير"
 title="إدارة الفواتير"
 description="إصدار ومتابعة فواتير العملاء"
 icon={<FaFileInvoiceDollar className="text-white text-lg" />}
 action={
 canCreate && (
 <button onClick={() => setShowCreateForm(true)} className="h-11 px-5 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] hover:shadow-lg hover:shadow-red-500/25 text-white text-sm font-bold transition-all inline-flex items-center gap-2">
 <FaPlus className="text-xs" />
 فاتورة جديدة
 </button>
 )
 } />

 {stats && (
 <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
 {(['draft', 'issued', 'partially_paid', 'paid', 'cancelled', 'refunded'] as const).map(key => {
 const meta = INVOICE_STATUS_META[key]
 const active = statusFilter === key
 return (
 <button
 key={key}
 onClick={() => { setStatusFilter(active ? 'all' : key); setPage(1) }}
 className={`group relative overflow-hidden rounded-2xl p-4 border-2 text-right transition-all duration-200 ${
 active
 ? `${STATUS_CONFIG[key].bg} border-current shadow-lg shadow-black/[0.06] -translate-y-0.5`
 : 'bg-white border-[#E7E8EA] hover:border-[#D4D6DA] hover:shadow-lg hover:shadow-black/[0.05] hover:-translate-y-0.5'
 }`}
 >
 {active && <div className="absolute top-0 right-0 left-0 h-1 bg-current opacity-70" />}
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <div className={`text-2xl sm:text-3xl font-black leading-none tracking-tight ${active ? STATUS_CONFIG[key].color : 'text-[#62666D]'}`}>{stats.counts[key] || 0}</div>
 <div className={`text-xs sm:text-sm font-black mt-2 truncate ${active ? STATUS_CONFIG[key].color : 'text-[#62666D]'}`}>{STATUS_CONFIG[key].label}</div>
 </div>
 <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-base shrink-0 transition-all duration-200 ${meta.iconBg} ${meta.iconColor} ${active ? 'opacity-100 scale-105' : 'opacity-60 group-hover:opacity-100 group-hover:scale-105'}`}>
 {meta.icon}
 </div>
 </div>
 </button>
 )
 })}
 </div>
 )}

 
 <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden shadow-sm">
 <PageToolbar
 flush
  count={pagination?.total ?? invoices.length}
  countLabel="فاتورة"
  onClear={() => { setSearch(''); setStatusFilter('all'); setPage(1) }}
 >
  <div className="flex flex-col sm:flex-row gap-3">
 <div className="relative flex-1">
 <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#62666D] text-sm" />
 <input
 type="text"
 placeholder="بحث برقم الفاتورة أو اسم العميل أو الجوال..."
 value={search}
 onChange={e => setSearch(e.target.value)}
 className="w-full bg-white border border-[#E7E8EA] shadow-sm rounded-xl pr-10 pl-4 py-2.5 text-sm text-[#111214] placeholder-slate-500 focus:outline-none focus:border-[#DC2626] transition"
  autoComplete="off"/>
 </div>
 <SelectList
 value={String(statusFilter)}
 onChange={v => { setStatusFilter(v); setPage(1) }}
 options={[
 { value: 'all', label: 'جميع الحالات' },
 ...Object.entries(STATUS_CONFIG).map(([key, val]) => ({ value: key, label: val.label })),
 ]}
 ariaLabel="حالة الفاتورة"
 />
   </div>
 </PageToolbar>

 

 {/* ===== Bulk selection bar (super admin) ===== */}
 {isSuperAdmin && !loading && invoices.length > 0 && (
   <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-[#E7E8EA] bg-[#FCFCFB]">
     <label className="flex items-center gap-2.5 cursor-pointer select-none">
       <input
         type="checkbox"
         className="w-4 h-4 rounded border-[#D1D5DB] text-[#DC2626] focus:ring-[#DC2626]/20"
         checked={invoices.length > 0 && invoices.every((inv) => selectedIds.has(inv.id))}
         onChange={(e) => {
           const checked = e.target.checked
           setSelectedIds((prev) => {
             const next = new Set(prev)
             for (const inv of invoices) {
               if (checked) next.add(inv.id)
               else next.delete(inv.id)
             }
             return next
           })
         }}
         autoComplete="off"
       />
       <span className="text-xs font-bold text-[#62666D]">تحديد الكل</span>
       {selectedIds.size > 0 && (
         <span className="text-[11px] font-black text-[#DC2626]">({selectedIds.size} محدد)</span>
       )}
     </label>
     {selectedIds.size > 0 && (
       <div className="flex items-center gap-2">
         <button
           type="button"
           onClick={() => setSelectedIds(new Set())}
           className="px-3 py-2 rounded-xl text-xs font-bold text-[#62666D] hover:bg-[#F7F7F5] border border-transparent hover:border-[#E7E8EA] transition-all"
         >
           إلغاء التحديد
         </button>
         <button
           type="button"
           onClick={() => { setDeleteError(''); setDeleteToken(''); setBulkDeleteOpen(true) }}
           className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] hover:bg-[#DC2626] hover:text-white transition-all flex items-center gap-1.5"
         >
           <FaTrash className="text-[10px]" />
           حذف المحدد ({selectedIds.size})
         </button>
       </div>
     )}
   </div>
 )}

 {loading ? (
 <div className="flex items-center justify-center py-16">
 <div className="w-10 h-10 border-2 border-[#FECACA] border-t-red-500 rounded-full animate-spin"></div>
 </div>
 ) : invoices.length === 0 ? (
 <div className="text-center py-16">
 <FaBoxOpen className="text-5xl text-[#62666D] mx-auto mb-4" />
 <p className="text-[#62666D] font-bold">لا توجد فواتير</p>
 </div>
 ) : (
 <>
 <div>
 {invoices.map(invoice => (
 <div key={invoice.id} className="px-4 sm:px-5 py-3.5 transition-colors hover:bg-[#FCFCFB] border-b border-[#F0F0EE] last:border-b-0 group">
 {isSuperAdmin && (
   <label className="inline-flex items-center gap-2 cursor-pointer select-none mb-2">
     <input
       type="checkbox"
       className="w-4 h-4 rounded border-[#D1D5DB] text-[#DC2626] focus:ring-[#DC2626]/20 cursor-pointer"
       checked={selectedIds.has(invoice.id)}
       onChange={() => {
         setSelectedIds((prev) => {
           const next = new Set(prev)
           if (next.has(invoice.id)) next.delete(invoice.id)
           else next.add(invoice.id)
           return next
         })
       }}
       autoComplete="off"
     />
     <span className="text-[10px] font-bold text-[#62666D]">تحديد</span>
   </label>
 )}
 <div className="flex items-start justify-between gap-3">
 <div className="flex-1 min-w-0">
 <div className="flex items-center gap-2 mb-1.5 flex-wrap">
 <FaFileInvoiceDollar className="text-[#DC2626] text-xs" />
 <span className="text-sm font-bold text-[#111214]">{invoice.invoice_number}</span>
 {statusBadge(invoice.status)}
 </div>
 <div className="flex items-center gap-3 text-xs text-[#62666D] flex-wrap">
 {invoice.customer && (
 <span className="flex items-center gap-1">
 <FaUser className="text-[9px]" />
 {invoice.customer.full_name}
 </span>
 )}
 {invoice.vehicle && (
 <span className="flex items-center gap-1">
 <FaCar className="text-[9px]" />
 {invoice.vehicle.make} {invoice.vehicle.model}
 </span>
 )}
 </div>
<div className="flex items-center gap-4 mt-2 text-xs">
  <span className="text-[#111214] font-bold">{formatCurrency(invoice.total)} ر.س</span>
  {invoice.paid_amount >= invoice.total && invoice.paid_amount > 0 && (
  <span className="text-[#059669] font-bold bg-[#ECFDF5] border border-[#A7F3D0] rounded-md px-1.5 py-0.5">مدفوع بالكامل</span>
  )}
  {invoice.paid_amount > 0 && invoice.paid_amount < invoice.total && (
  <span className="text-[#D97706] font-bold bg-[#FFFBEB] border border-[#FDE68A] rounded-md px-1.5 py-0.5">عربون: {formatCurrency(invoice.paid_amount)} ر.س</span>
  )}
  {invoice.paid_amount > 0 && invoice.paid_amount < invoice.total && (
  <span className="text-[#DC2626]">متبقي: {formatCurrency(invoice.total - invoice.paid_amount)} ر.س</span>
  )}
  {invoice.paid_amount === 0 && invoice.status !== 'cancelled' && invoice.status !== 'paid' && (
  <span className="text-[#62666D] bg-[#F7F7F5] border border-[#E7E8EA] rounded-md px-1.5 py-0.5">لم يُدفع بعد</span>
  )}
  </div>
  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
  {invoice.items && invoice.items.length > 0 && (
  <>
  <FaWrench className="text-[9px] text-[#62666D]" />
  {invoice.items.map(item => (
  <span key={item.id} className="text-[10px] text-[#62666D] bg-[#F7F7F5] border border-[#E7E8EA] rounded-md px-1.5 py-0.5">
  {item.description}{item.quantity > 1 ? ` ×${item.quantity}` : ''}
  </span>
  ))}
  </>
  )}
  {invoice.booking && (
  <span className="text-[10px] text-[#9CA3AF] border border-[#E7E8EA] rounded-md px-1.5 py-0.5">
  من حجز
  </span>
  )}
  </div>
  </div>
  <div className="flex items-center gap-2 shrink-0">
  {invoice.status === 'draft' && canExport && (
  <button
  onClick={() => setExportTarget(invoice)}
  disabled={actionLoading === invoice.id}
  className="px-3 py-1.5 bg-[#C4121A] hover:bg-red-700 text-white rounded-lg text-xs font-bold transition-all disabled:opacity-30 flex items-center gap-1"
  >
  <FaFileExport className="text-[9px]" />
  تصدير
  </button>
  )}
 {invoice.status === 'draft' && canUpdate && (
 <>
   <button
     onClick={() => handleOpenEdit(invoice)}
     disabled={actionLoading === invoice.id}
     className="px-3 py-1.5 bg-[#EFF6FF] hover:bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] rounded-lg text-xs font-bold transition-all disabled:opacity-30 flex items-center gap-1"
   >
     <FaPen className="text-[9px]" />
     تعديل
   </button>
   <button
     onClick={() => handleIssueInvoice(invoice.id)}
     disabled={actionLoading === invoice.id}
     className="px-3 py-1.5 bg-[#ECFDF5] hover:bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] rounded-lg text-xs font-bold transition-all disabled:opacity-30 flex items-center gap-1"
   >
     {actionLoading === invoice.id ? <FaSpinner className="animate-spin text-[9px]" /> : <FaCheckCircle className="text-[9px]" />}
     إصدار
   </button>
 </>
 )}
 {(invoice.status === 'draft' || invoice.status === 'issued') && invoice.paid_amount === 0 && canUpdate && (
 <button
   onClick={() => handleCancelInvoice(invoice.id)}
   disabled={actionLoading === invoice.id}
   className="px-3 py-1.5 bg-[#FEF2F2] hover:bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded-lg text-xs font-bold transition-all disabled:opacity-30 flex items-center gap-1"
 >
   <FaBan className="text-[9px]" />
   إلغاء
 </button>
 )}
 {(invoice.status === 'paid' || invoice.status === 'partially_paid') && canUpdate && (
 <button
   onClick={() => handleOpenRefund(invoice.id)}
   disabled={actionLoading === invoice.id}
   className="px-3 py-1.5 bg-[#FAF5FF] hover:bg-[#FAF5FF] border border-[#DDD6FE] text-[#7C3AED] rounded-lg text-xs font-bold transition-all disabled:opacity-30 flex items-center gap-1"
 >
   <FaUndo className="text-[9px]" />
   استرجاع
 </button>
 )}
 <button
   onClick={() => handleViewInvoice(invoice)}
   title="عرض"
   aria-label="عرض الفاتورة"
   className="p-2 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] hover:text-[#111214] rounded-lg transition-all"
 >
   <FaEye className="text-[10px]" />
 </button>
 </div>
 </div>
 </div>
 ))}
 </div>

 {pagination && pagination.total > 0 && (
 <div className="flex items-center justify-between px-5 py-4 border-t border-[#E7E8EA] bg-[#FCFCFB]">
 <span className="text-xs text-[#62666D]">
 {pagination.total} نتيجة · صفحة {pagination.page} من {pagination.totalPages}
 </span>
 <div className="flex items-center gap-2">
 <button
 onClick={() => setPage(p => Math.max(1, p - 1))}
 disabled={page <= 1}
 className="px-3 py-1.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-lg text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
 >
 <FaChevronRight className="text-[10px]" />
 السابق
 </button>
 <button
 onClick={() => setPage(p => Math.min(totalPages, p + 1))}
 disabled={page >= totalPages}
 className="px-3 py-1.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-lg text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
 >
 التالي
 <FaChevronLeft className="text-[10px]" />
 </button>
 </div>
 </div>
 )}
 </>
 )}

 </div>

{exportTarget && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn" onClick={() => setExportTarget(null)}>
  <div className="bg-white border border-[#E7E8EA] rounded-2xl p-6 w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()}>
  <div className="flex items-center justify-between mb-4">
  <h3 className="text-lg font-bold text-[#111214] flex items-center gap-2">
  <div className="w-8 h-8 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center">
  <FaFileExport className="text-[#DC2626] text-sm" />
  </div>
  تصدير الفاتورة
  </h3>
  <button onClick={() => setExportTarget(null)} className="text-[#62666D] hover:text-[#111214] transition">
  <FaTimes />
  </button>
  </div>

  <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl p-3 mb-4 text-sm">
  <div className="flex justify-between">
  <span className="text-[#62666D]">الفاتورة:</span>
  <span className="font-bold text-[#111214]">{exportTarget.invoice_number}</span>
  </div>
  <div className="flex justify-between mt-1">
  <span className="text-[#62666D]">المبلغ:</span>
  <span className="font-bold text-[#111214]">{formatCurrency(exportTarget.total)} ر.س</span>
  </div>
  </div>

  <p className="text-xs font-bold text-[#62666D] mb-2">طريقة الدفع</p>
  <div className="grid grid-cols-3 gap-2 mb-5">
  {([
   { key: 'cash' as const, label: 'نقدي', icon: FaMoneyBill },
   { key: 'card' as const, label: 'بطاقة', icon: FaCreditCard },
   { key: 'bank_transfer' as const, label: 'تحويل بنكي', icon: FaUniversity },
   { key: 'online' as const, label: 'أونلاين', icon: FaGlobe },
   { key: 'tabby' as const, label: 'تابي', icon: FaMobileAlt },
   { key: 'tamara' as const, label: 'تمارا', icon: FaMobileAlt },
  ]).map(({ key, label, icon: Icon }) => (
  <button
  key={key}
  type="button"
  onClick={() => setPaymentMethod(key)}
  className={`flex flex-col items-center gap-1.5 py-3 rounded-xl border text-xs font-bold transition-all ${
  paymentMethod === key
  ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626] shadow-sm'
  : 'border-[#E7E8EA] bg-white text-[#62666D] hover:border-[#FECACA]'
  }`}
  >
  <Icon className="text-base" />
  {label}
  </button>
  ))}
  </div>

  <p className="text-[10px] text-[#9CA3AF] mb-4 leading-relaxed">
  سيتم تسجيل الدفعة تلقائياً وخصم المواد المطلوبة من المخزون حسب حجم السيارة، ثم فتح نسخة الطباعة.
  </p>

  <div className="flex items-center gap-2">
  <button
  onClick={() => setExportTarget(null)}
  disabled={exporting}
  className="flex-1 px-4 py-2.5 bg-white border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold hover:bg-[#F1F2F3] transition disabled:opacity-40"
  >
  إلغاء
  </button>
  <button
  onClick={handleExport}
  disabled={exporting}
  className="flex-1 px-4 py-2.5 bg-[#C4121A] text-white rounded-xl text-sm font-bold hover:bg-red-700 transition disabled:opacity-40 flex items-center justify-center gap-2"
  >
  {exporting ? <FaSpinner className="animate-spin text-xs" /> : <FaFileExport className="text-xs" />}
  تأكيد التصدير
  </button>
  </div>
  </div>
  </div>
  )}

 {viewingInvoice && (
 <div
 role="presentation"
 className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
 onClick={() => setViewingInvoice(null)}
 >
 <div
 role="dialog"
 aria-modal="true"
 aria-label="تفاصيل الفاتورة"
 className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-2xl shadow-2xl max-h-[88vh] overflow-y-auto"
 onClick={e => e.stopPropagation()}
 >
 {/* Header */}
 <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[#E7E8EA] bg-white/95 backdrop-blur">
 <div className="flex items-center gap-3 min-w-0">
 <span className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center shrink-0">
 <FaFileInvoiceDollar className="text-[#DC2626] text-sm" />
 </span>
 <div className="min-w-0">
 <h3 className="text-base font-bold text-[#111214] leading-tight">تفاصيل الفاتورة</h3>
 <p className="text-[10px] text-[#9A9DA3] font-medium mt-0.5 truncate" dir="ltr">{viewingInvoice.invoice_number}</p>
 </div>
 </div>
 <button
 onClick={() => setViewingInvoice(null)}
 aria-label="إغلاق"
 className="w-8 h-8 rounded-lg text-[#62666D] hover:text-[#111214] hover:bg-[#F1F2F3] flex items-center justify-center transition shrink-0"
 >
 <FaTimes className="text-sm" />
 </button>
 </div>

 {loadingDetail ? (
 <div className="flex flex-col items-center justify-center py-20 gap-3">
 <div className="w-8 h-8 border-2 border-[#FECACA] border-t-red-500 rounded-full animate-spin"></div>
 <p className="text-[11px] font-bold text-[#9A9DA3]">جاري تحميل تفاصيل الفاتورة...</p>
 </div>
 ) : (
 <div className="px-5 sm:px-6 py-5 space-y-6">
 {/* Profile */}
 <div className="flex items-center gap-4">
 <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#FEF2F2] to-[#FEE2E2] border border-[#FECACA] flex items-center justify-center shrink-0">
 <FaFileInvoiceDollar className="text-[#DC2626] text-xl" />
 </div>
 <div className="min-w-0 flex-1">
 <div className="flex items-center gap-x-2.5 gap-y-2 flex-wrap">
 <h4 className="text-lg font-black text-[#111214] truncate" dir="ltr">{viewingInvoice.invoice_number}</h4>
 {statusBadge(viewingInvoice.status)}
 </div>
 <p className="text-[11px] text-[#62666D] font-medium mt-1">
 {viewingInvoice.issued_at
 ? <>صادرة بتاريخ <DateDisplay date={viewingInvoice.issued_at} /></>
 : <>أُنشئت بتاريخ <DateDisplay date={viewingInvoice.created_at} /></>}
 </p>
 </div>
 </div>

 {/* Amount summary */}
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
 <div className="rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-3.5 py-3">
 <p className="text-[10px] font-bold text-[#9A9DA3]">إجمالي الفاتورة</p>
 <p className="text-base font-black text-[#111214] mt-1">{formatCurrency(viewingInvoice.total)} <span className="text-[10px] font-bold text-[#62666D]">ر.س</span></p>
 </div>
 <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-3">
 <p className="text-[10px] font-bold text-[#059669]">المدفوع</p>
 <p className="text-base font-black text-[#059669] mt-1">{formatCurrency(viewingInvoice.paid_amount)} <span className="text-[10px] font-bold">ر.س</span></p>
 </div>
 <div className={`rounded-xl border px-3.5 py-3 ${
 viewingInvoice.total - viewingInvoice.paid_amount > 0
 ? 'border-[#FDE68A] bg-[#FFFBEB]'
 : 'border-[#E7E8EA] bg-[#FBFBFA]'
 }`}>
 <p className={`text-[10px] font-bold ${viewingInvoice.total - viewingInvoice.paid_amount > 0 ? 'text-[#B45309]' : 'text-[#9A9DA3]'}`}>المتبقي</p>
 <p className={`text-base font-black mt-1 ${viewingInvoice.total - viewingInvoice.paid_amount > 0 ? 'text-[#B45309]' : 'text-[#62666D]'}`}>{formatCurrency(Math.max(viewingInvoice.total - viewingInvoice.paid_amount, 0))} <span className="text-[10px] font-bold">ر.س</span></p>
 </div>
 </div>

 {/* Customer */}
 <div>
 <div className="flex items-center gap-2 mb-2">
 <span className="w-1 h-3.5 rounded-full bg-[#DC2626]" />
 <h5 className="text-xs font-bold text-[#111214]">بيانات العميل</h5>
 </div>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
 <div className="flex items-center gap-3 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-3.5 py-3">
 <span className="w-8 h-8 rounded-lg bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0">
 <FaUser className="text-[#7C3AED] text-[11px]" />
 </span>
 <div className="min-w-0">
 <p className="text-[10px] font-bold text-[#9A9DA3]">العميل</p>
 <p className="text-xs font-bold text-[#111214] truncate mt-0.5">{viewingInvoice.customer?.full_name || '---'}</p>
 </div>
 </div>
 <div className="flex items-center gap-3 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-3.5 py-3">
 <span className="w-8 h-8 rounded-lg bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0">
 <FaMobileAlt className="text-[#059669] text-[11px]" />
 </span>
 <div className="min-w-0">
 <p className="text-[10px] font-bold text-[#9A9DA3]">رقم الجوال</p>
 <p className="text-xs font-bold text-[#111214] truncate mt-0.5" dir="ltr">{viewingInvoice.customer?.phone || '---'}</p>
 </div>
 </div>
 </div>
 </div>

 {/* Vehicle */}
 {viewingInvoice.vehicle && (
 <div>
 <div className="flex items-center gap-2 mb-2">
 <span className="w-1 h-3.5 rounded-full bg-[#DC2626]" />
 <h5 className="text-xs font-bold text-[#111214]">المركبة</h5>
 </div>
 <div className="rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] p-4">
 <div className="flex items-center gap-3">
 <span className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center shrink-0">
 <FaCar className="text-[#DC2626] text-sm" />
 </span>
 <div className="min-w-0">
 <p className="text-sm font-black text-[#111214] truncate">
 {[viewingInvoice.vehicle.make, viewingInvoice.vehicle.model].filter(Boolean).join(' ') || 'مركبة بدون اسم'}
 </p>
 {viewingInvoice.vehicle.year && (
 <p className="text-[10px] font-bold text-[#9A9DA3] mt-0.5">موديل {viewingInvoice.vehicle.year}</p>
 )}
 </div>
 </div>
 {viewingInvoice.vehicle.plate_number && (
 <div className="mt-4 flex justify-center">
 <SaudiPlate plate={viewingInvoice.vehicle.plate_number} />
 </div>
 )}
 </div>
 </div>
 )}

 {/* Items */}
 {viewingInvoice.items && viewingInvoice.items.length > 0 && (
 <div>
 <div className="flex items-center justify-between gap-2 mb-2">
 <div className="flex items-center gap-2">
 <span className="w-1 h-3.5 rounded-full bg-[#DC2626]" />
 <h5 className="text-xs font-bold text-[#111214]">العناصر</h5>
 </div>
 <span className="inline-flex items-center rounded-full bg-[#F7F7F5] border border-[#E7E8EA] px-2.5 py-1 text-[10px] font-bold text-[#62666D]">
 {viewingInvoice.items.length} {viewingInvoice.items.length === 1 ? 'عنصر' : 'عناصر'}
 </span>
 </div>
 <div className="rounded-xl border border-[#E7E8EA] divide-y divide-[#E7E8EA] overflow-hidden">
 {viewingInvoice.items.map((item, idx) => (
 <div key={idx} className="flex items-start justify-between gap-3 px-3.5 py-3 bg-[#FBFBFA]">
 <div className="min-w-0">
 <p className="text-xs font-bold text-[#111214] break-words">{item.description}</p>
 <p className="text-[10px] text-[#9A9DA3] font-medium mt-1">
 {item.quantity} × {formatCurrency(item.unit_price)} ر.س
 </p>
 </div>
 <span className="text-xs font-black text-[#111214] shrink-0">{formatCurrency(item.total)} <span className="text-[9px] font-bold text-[#9A9DA3]">ر.س</span></span>
 </div>
 ))}
 </div>
 </div>
 )}

 {/* Totals */}
 <div>
 <div className="flex items-center gap-2 mb-2">
 <span className="w-1 h-3.5 rounded-full bg-[#DC2626]" />
 <h5 className="text-xs font-bold text-[#111214]">ملخص المبالغ</h5>
 </div>
 <div className="rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-4 py-3.5 space-y-2.5 text-xs">
 <div className="flex justify-between">
 <span className="text-[#62666D]">المجموع الفرعي</span>
 <span className="font-bold text-[#111214]">{formatCurrency(viewingInvoice.subtotal)} ر.س</span>
 </div>
 {viewingInvoice.discount > 0 && (
 <div className="flex justify-between">
 <span className="text-[#62666D]">الخصم</span>
 <span className="font-bold text-[#DC2626]">-{formatCurrency(viewingInvoice.discount)} ر.س</span>
 </div>
 )}
 {viewingInvoice.tax_rate > 0 && (
 <div className="flex justify-between">
 <span className="text-[#62666D]">الضريبة ({viewingInvoice.tax_rate}%)</span>
 <span className="font-bold text-[#111214]">{formatCurrency(viewingInvoice.tax_amount)} ر.س</span>
 </div>
 )}
 <div className="flex items-center justify-between border-t border-[#E7E8EA] pt-2.5">
 <span className="text-sm font-black text-[#111214]">الإجمالي</span>
 <span className="text-base font-black text-[#DC2626]">{formatCurrency(viewingInvoice.total)} <span className="text-[10px] font-bold">ر.س</span></span>
 </div>
 {viewingInvoice.paid_amount > 0 && viewingInvoice.payments && viewingInvoice.payments.length > 0 && (
 <div className="flex justify-between pt-0.5">
 <span className="text-[#62666D]">نوع السداد</span>
 <span className={`font-bold ${viewingInvoice.paid_amount >= viewingInvoice.total ? 'text-[#059669]' : 'text-[#D97706]'}`}>
 {viewingInvoice.paid_amount >= viewingInvoice.total ? 'المبلغ كامل' : 'سداد جزئي'}
 </span>
 </div>
 )}
 {viewingInvoice.payments && viewingInvoice.payments.length > 0 && viewingInvoice.payments[0]?.payment_method && (
 <div className="flex justify-between">
 <span className="text-[#62666D]">طريقة الدفع</span>
 <span className="font-bold text-[#111214]">{PAYMENT_METHOD_LABELS[viewingInvoice.payments[0].payment_method] || viewingInvoice.payments[0].payment_method}</span>
 </div>
 )}
 </div>
 </div>

 {/* Payments history */}
 {viewingInvoice.payments && viewingInvoice.payments.length > 0 && (
 <div>
 <div className="flex items-center gap-2 mb-2">
 <span className="w-1 h-3.5 rounded-full bg-[#059669]" />
 <h5 className="text-xs font-bold text-[#111214]">سجل الدفعات</h5>
 </div>
 <div className="rounded-xl border border-[#E7E8EA] divide-y divide-[#E7E8EA] overflow-hidden">
 {viewingInvoice.payments.map((payment, idx) => (
 <div key={idx} className="flex items-center justify-between gap-3 px-3.5 py-3 bg-white">
 <div className="flex items-center gap-2.5 min-w-0">
 <span className="w-7 h-7 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center shrink-0">
 <FaMoneyBill className="text-[#059669] text-[10px]" />
 </span>
 <div className="min-w-0">
 <p className="text-xs font-black text-[#111214]">{formatCurrency(payment.amount)} <span className="text-[9px] font-bold text-[#9A9DA3]">ر.س</span></p>
 <p className="text-[10px] text-[#62666D] font-medium mt-0.5">{PAYMENT_METHOD_LABELS[payment.payment_method] || payment.payment_method}</p>
 </div>
 </div>
 <span className="text-[10px] font-bold text-[#9A9DA3] shrink-0">{payment.paid_at ? <DateDisplay date={payment.paid_at} /> : '---'}</span>
 </div>
 ))}
 </div>
 </div>
 )}

 {/* Action */}
 {viewingInvoice.total - viewingInvoice.paid_amount > 0 && viewingInvoice.status !== 'cancelled' && viewingInvoice.status !== 'refunded' && canUpdate && (
 <a
 href="/admin/payments"
 className="flex items-center justify-center gap-2 w-full px-4 py-3 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs font-bold transition-all shadow-sm"
 onClick={() => setViewingInvoice(null)}
 >
 <FaMoneyBill className="text-[11px]" />
 تسجيل دفعة، متبقي {formatCurrency(viewingInvoice.total - viewingInvoice.paid_amount)} ر.س
 </a>
 )}

 {/* Notes */}
 {viewingInvoice.notes && (
 <div>
 <div className="flex items-center gap-2 mb-2">
 <span className="w-1 h-3.5 rounded-full bg-[#DC2626]" />
 <h5 className="text-xs font-bold text-[#111214]">ملاحظات</h5>
 </div>
 <p className="text-xs leading-relaxed text-[#4B4F55] bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl px-3.5 py-3 whitespace-pre-wrap break-words">
 {viewingInvoice.notes}
 </p>
 </div>
 )}

 {/* Footer */}
 <div className="border-t border-[#E7E8EA] pt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[10px] font-medium text-[#9A9DA3]">
 <span className="flex items-center gap-1.5">
 <FaCalendarAlt className="text-[9px]" />
 تاريخ الإنشاء: <span className="font-bold text-[#62666D]"><DateDisplay date={viewingInvoice.created_at} /></span>
 </span>
 {viewingInvoice.cancelled_at && (
 <span>
 تاريخ الإلغاء: <span className="font-bold text-[#DC2626]"><DateDisplay date={viewingInvoice.cancelled_at} /></span>
 </span>
 )}
 </div>
 </div>
 )}
 </div>
 </div>
 )}

   {showCreateForm && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn" onClick={() => setShowCreateForm(false)}>
  <div className="bg-white border border-[#E7E8EA] rounded-2xl p-6 w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
  <div className="flex items-center justify-between mb-4">
  <h3 className="text-lg font-bold text-[#111214] flex items-center gap-2">
  <FaFileInvoiceDollar className="text-[#DC2626] text-sm" />
  فاتورة جديدة
  </h3>
  <button onClick={() => setShowCreateForm(false)} className="text-[#62666D] hover:text-[#111214] transition"><FaTimes /></button>
  </div>

  <div className="space-y-4">
  <div>
  <label className="text-xs font-bold text-[#62666D] mb-1 block">العميل *</label>
  <SelectList
  value={String(createFormData.customer_id)}
  onChange={v => {
  if (customers.find(c => c.id === v && !c.is_active)) return
  setCreateFormData(p => ({ ...p, customer_id: v }))
  }}
  options={customers.map(c => ({ value: String(c.id), label: `${c.full_name} · ${c.phone}${!c.is_active ? ' (معطّل)' : ''}` }))}
  placeholder="اختر العميل"
  ariaLabel="العميل"
  portal
  />
  {createErrors.customer_id && <p className="text-[#DC2626] text-xs mt-1">{createErrors.customer_id}</p>}
  </div>

  <div className="border-t border-[#E7E8EA] pt-4">
  <div className="flex items-center justify-between mb-3">
  <h4 className="text-sm font-bold text-[#111214]">عناصر الفاتورة</h4>
  {createErrors.items && <p className="text-[#DC2626] text-xs">{createErrors.items}</p>}
  </div>
  {createFormData.items.map((item, idx) => (
  <div key={idx} className="bg-[#F7F7F5] rounded-xl p-3 mb-3 space-y-2">
  <div className="flex items-center justify-between">
  <span className="text-xs font-bold text-[#62666D]">عنصر {idx + 1}</span>
  {createFormData.items.length > 1 && (
  <button type="button" onClick={() => setCreateFormData(p => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))} className="text-[#DC2626] hover:text-[#9B1B30]"><FaTrash className="text-xs" /></button>
  )}
  </div>
  <div>
  <label className="text-[10px] font-bold text-[#62666D] mb-0.5 block">الوصف *</label>
  <input type="text" value={item.description} onChange={e => { const items = [...createFormData.items]; items[idx].description = e.target.value; setCreateFormData(p => ({ ...p, items })) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2.5 py-2 text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]" placeholder="وصف العنصر"  autoComplete="off"/>
  </div>
  <div className="grid grid-cols-3 gap-2">
  <div>
  <label className="text-[10px] font-bold text-[#62666D] mb-0.5 block">الكمية</label>
  <input type="number" min="1" value={item.quantity} onChange={e => { const items = [...createFormData.items]; items[idx].quantity = parseInt(e.target.value) || 1; setCreateFormData(p => ({ ...p, items })) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2.5 py-2 text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]" dir="ltr"  autoComplete="off"/>
  </div>
  <div>
  <label className="text-[10px] font-bold text-[#62666D] mb-0.5 block">سعر الوحدة</label>
  <input type="number" min="0" step="0.01" value={item.unit_price} onChange={e => { const items = [...createFormData.items]; items[idx].unit_price = parseFloat(e.target.value) || 0; setCreateFormData(p => ({ ...p, items })) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2.5 py-2 text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]" dir="ltr"  autoComplete="off"/>
  </div>
  <div>
  <label className="text-[10px] font-bold text-[#62666D] mb-0.5 block">خدمة مرفقة</label>
  <SelectList
  value={String(item.service_id)}
  onChange={v => { const items = [...createFormData.items]; items[idx].service_id = v; setCreateFormData(p => ({ ...p, items })) }}
  options={[{ value: '', label: 'بدون' }, ...services.map(s => ({ value: String(s.id), label: s.name }))]}
  ariaLabel="خدمة مرفقة"
  portal
  />
  </div>
  </div>
  </div>
  ))}
  <button type="button" onClick={() => setCreateFormData(p => ({ ...p, items: [...p.items, { description: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 0, service_id: '' }] }))} className="w-full py-2 border border-dashed border-[#E7E8EA] rounded-xl text-xs font-bold text-[#62666D] hover:bg-[#F7F7F5] transition flex items-center justify-center gap-1">
  <FaPlus className="text-[10px]" /> إضافة عنصر
  </button>
  </div>

  <div className="grid grid-cols-2 gap-3">
  <div>
  <label className="text-xs font-bold text-[#62666D] mb-1 block">الخصم</label>
  <input type="number" min="0" step="0.01" value={createFormData.discount} onChange={e => setCreateFormData(p => ({ ...p, discount: parseFloat(e.target.value) || 0 }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]" dir="ltr"  autoComplete="off"/>
  </div>
  <div>
  <label className="text-xs font-bold text-[#62666D] mb-1 block">نسبة الضريبة (%)</label>
  <input type="number" min="0" max="100" step="0.01" value={createFormData.tax_rate} onChange={e => setCreateFormData(p => ({ ...p, tax_rate: parseFloat(e.target.value) || 0 }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]" dir="ltr"  autoComplete="off"/>
  </div>
  </div>

  <div>
  <label className="text-xs font-bold text-[#62666D] mb-1 block">ملاحظات</label>
  <textarea rows={2} value={createFormData.notes} onChange={e => setCreateFormData(p => ({ ...p, notes: e.target.value }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] resize-none" placeholder="ملاحظات..." />
  </div>

  <div className="flex gap-3 pt-2">
  <button onClick={handleCreateInvoice} disabled={createSubmitting} className="flex-1 px-4 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2">
  {createSubmitting ? <><FaSpinner className="animate-spin" /> جاري الإنشاء...</> : 'إنشاء الفاتورة'}
  </button>
  <button onClick={() => setShowCreateForm(false)} className="px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all">إلغاء</button>
  </div>
  </div>
  </div>
 </div>
 )}

 {editingInvoice && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setEditingInvoice(null)}>
 <div className="bg-white border border-[#E7E8EA] rounded-2xl p-6 w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
 <div className="flex items-center justify-between mb-4">
 <h3 className="text-lg font-bold text-[#111214] flex items-center gap-2">
 <FaPen className="text-[#2563EB] text-sm" />
 تعديل الفاتورة، {editingInvoice.invoice_number}
 </h3>
 <button onClick={() => setEditingInvoice(null)} className="text-[#62666D] hover:text-[#111214] transition"><FaTimes /></button>
 </div>

 <div className="space-y-4">
 {editItems.map((item, idx) => (
 <div key={idx} className="bg-[#F7F7F5] rounded-xl p-3 space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-[#62666D]">عنصر {idx + 1}</span>
 {editItems.length > 1 && (
 <button type="button" onClick={() => setEditItems(p => p.filter((_, i) => i !== idx))} className="text-[#DC2626] hover:text-[#9B1B30]"><FaTrash className="text-xs" /></button>
 )}
 </div>
 <input type="text" value={item.description} onChange={e => { const items = [...editItems]; items[idx].description = e.target.value; setEditItems(items) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2.5 py-2 text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]" placeholder="وصف العنصر"  autoComplete="off"/>
 <div className="grid grid-cols-2 gap-2">
 <div>
 <label className="text-[10px] font-bold text-[#62666D] mb-0.5 block">الكمية</label>
 <input type="number" min="1" value={item.quantity} onChange={e => { const items = [...editItems]; items[idx].quantity = parseInt(e.target.value) || 1; setEditItems(items) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2.5 py-2 text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]" dir="ltr"  autoComplete="off"/>
 </div>
 <div>
 <label className="text-[10px] font-bold text-[#62666D] mb-0.5 block">سعر الوحدة</label>
 <input type="number" min="0" step="0.01" value={item.unit_price} onChange={e => { const items = [...editItems]; items[idx].unit_price = parseFloat(e.target.value) || 0; setEditItems(items) }} className="w-full bg-white border border-[#E7E8EA] rounded-lg px-2.5 py-2 text-xs text-[#111214] focus:outline-none focus:border-[#DC2626]" dir="ltr"  autoComplete="off"/>
 </div>
 </div>
 </div>
 ))}
 <button type="button" onClick={() => setEditItems(p => [...p, { description: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 0, service_id: '' }])} className="w-full py-2 border border-dashed border-[#E7E8EA] rounded-xl text-xs font-bold text-[#62666D] hover:bg-[#F7F7F5] transition flex items-center justify-center gap-1">
 <FaPlus className="text-[10px]" /> إضافة عنصر
 </button>

 <div className="grid grid-cols-2 gap-3">
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">الخصم</label>
 <input type="number" min="0" step="0.01" value={editFormData.discount} onChange={e => setEditFormData(p => ({ ...p, discount: parseFloat(e.target.value) || 0 }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]" dir="ltr"  autoComplete="off"/>
 </div>
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">نسبة الضريبة (%)</label>
 <input type="number" min="0" max="100" step="0.01" value={editFormData.tax_rate} onChange={e => setEditFormData(p => ({ ...p, tax_rate: parseFloat(e.target.value) || 0 }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]" dir="ltr"  autoComplete="off"/>
 </div>
 </div>

 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">ملاحظات</label>
 <textarea rows={2} value={editFormData.notes} onChange={e => setEditFormData(p => ({ ...p, notes: e.target.value }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] resize-none" placeholder="ملاحظات..." />
 </div>

 <div className="flex gap-3 pt-2">
 <button onClick={handleEditSubmit} disabled={editSubmitting} className="flex-1 px-4 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2">
 {editSubmitting ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : 'حفظ التعديلات'}
 </button>
 <button onClick={() => setEditingInvoice(null)} className="px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all">إلغاء</button>
 </div>
 </div>
 </div>
 </div>
 )}

 {showRefundModal && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setShowRefundModal(false)}>
 <div className="bg-white border border-[#E7E8EA] rounded-2xl p-6 w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()}>
 <div className="flex items-center justify-between mb-4">
 <h3 className="text-lg font-bold text-[#111214] flex items-center gap-2">
 <FaUndo className="text-[#7C3AED] text-sm" />
 استرجاع الفاتورة
 </h3>
 <button onClick={() => setShowRefundModal(false)} className="text-[#62666D] hover:text-[#111214] transition"><FaTimes /></button>
 </div>
 <div className="space-y-4">
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">سبب الاسترجاع</label>
 <textarea rows={3} value={refundReason} onChange={e => setRefundReason(e.target.value)} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] resize-none" placeholder="سبب الاسترجاع (اختياري)..." />
 </div>
 <div className="flex gap-3 pt-2">
 <button onClick={handleRefundSubmit} disabled={refundSubmitting} className="flex-1 px-4 py-2.5 bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2">
 {refundSubmitting ? <><FaSpinner className="animate-spin" /> جاري الاسترجاع...</> : 'تأكيد الاسترجاع'}
 </button>
 <button onClick={() => setShowRefundModal(false)} className="px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all">إلغاء</button>
 </div>
 </div>
 </div>
 </div>
 )}

 {/* ===== Delete Modal (bulk, super admin) ===== */}
 {bulkDeleteOpen && (
   <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={() => { setBulkDeleteOpen(false); setDeleteToken(''); setDeleteError('') }}>
     <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden border-t-4 border-t-[#DC2626]" onClick={e => e.stopPropagation()}>
       <div className="px-6 pt-6 pb-4 flex items-center gap-3.5">
         <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#DC2626] to-[#9B1B30] flex items-center justify-center shrink-0 shadow-lg shadow-red-500/25">
           <FaTrash className="text-white" />
         </div>
         <div>
           <h3 className="text-base font-black text-[#111214]">تأكيد الحذف</h3>
           <p className="text-xs text-[#62666D] mt-0.5">لا يمكن التراجع عن هذا الإجراء</p>
         </div>
       </div>

       <div className="px-6 mb-4">
         <div className="p-3.5 bg-[#FEF2F2] rounded-2xl border border-[#FECACA] flex items-center gap-2.5">
           <FaExclamationTriangle className="text-[#DC2626] shrink-0" />
           <div>
             <p className="text-xs text-[#DC2626] font-bold">سيتم حذف {selectedIds.size} فاتورة محددة</p>
             <p className="text-[10px] text-[#DC2626]/70 mt-0.5">هذا الإجراء يحذف الفواتير المحددة ودفعاتها نهائياً</p>
           </div>
         </div>
       </div>

       <div className="px-6 mb-3">
         <label className="text-xs font-bold text-[#62666D] mb-1.5 block">أدخل الرمز الخاص</label>
         <div className="relative">
           <input
             type={showDeleteToken ? 'text' : 'password'}
             autoComplete="new-password"
             value={deleteToken}
             onChange={e => { setDeleteToken(e.target.value); setDeleteError('') }}
             className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 pl-10 text-sm text-[#111214] text-right focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-red-500/10 transition-all"
             placeholder="الرمز الخاص..."
             autoFocus
             onKeyDown={e => { if (e.key === 'Enter' && deleteToken.trim()) handleDeleteInvoices() }}
             dir="ltr"
           />
           <button type="button" onClick={() => setShowDeleteToken(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#62666D] hover:text-[#111214]" aria-label={showDeleteToken ? 'إخفاء الرمز' : 'إظهار الرمز'}>
             {showDeleteToken ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
           </button>
         </div>
         {deleteError && <p className="text-xs text-[#DC2626] mt-2 font-bold">{deleteError}</p>}
       </div>

       <div className="px-6 pb-6 pt-2 flex gap-3">
         <button
           onClick={handleDeleteInvoices}
           disabled={!deleteToken.trim() || deleteLoading}
           className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#DC2626] to-[#9B1B30] hover:from-[#9B1B30] hover:to-[#7A1526] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-red-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2"
         >
           {deleteLoading ? <><FaSpinner className="animate-spin" /> جاري الحذف...</> : `حذف ${selectedIds.size} فاتورة نهائياً`}
         </button>
         <button
           onClick={() => { setBulkDeleteOpen(false); setDeleteToken(''); setDeleteError('') }}
           className="px-5 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all"
         >
           إلغاء
         </button>
       </div>
     </div>
   </div>
 )}
 </div>
 )
}
