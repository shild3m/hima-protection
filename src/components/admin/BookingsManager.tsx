'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/components/AuthProvider'
import {
  availableBookingStatuses,
  bookingHasRegisteredVehicle,
  bookingNeedsReferralConfirmation,
  decideServicePaymentStep,
  defaultWarrantySelection,
  isLiveInvoiceStatus,
  shouldAskWarranty,
  type ServicePaymentInput,
  type ServiceTargetStatus,
} from '@/lib/booking-flow'
import { isArabicText, isArabicTextOrNull, ARABIC_ONLY_ERROR } from '@/lib/arabic-text'
import type { VehicleCompletionInput } from '@/app/actions/bookings'
import SaudiPlate from '@/components/ui/SaudiPlate'
import SelectList from '@/components/ui/SelectList'
import PageHeader from '@/components/admin/PageHeader'
import PageToolbar from '@/components/admin/PageToolbar'
import DateDisplay from '@/components/ui/DateDisplay'
import DatePicker from '@/components/ui/DatePicker'
import AppointmentModal from '@/components/admin/AppointmentModal'
import { removeWorkshopMarker } from '@/lib/workshop'
import {
 FaCalendarAlt,
 FaCalendarCheck,
 FaSearch,
 FaEye,
 FaEyeSlash,
 FaTimes,
 FaExclamationTriangle,
 FaSpinner,
 FaBoxOpen,
 FaCar,
 FaPhone,
 FaChevronRight,
 FaChevronLeft,
 FaChevronDown,
 FaClock,
 FaPlus,
 FaUser,
 FaTrash,
 FaExchangeAlt,
 FaCalendarPlus,
 FaCheckCircle,
 FaBan,
 FaWrench,
 FaHistory,
 FaInfoCircle,
FaUserTag,
  FaGlobe,
  FaFileInvoiceDollar,
FaShieldAlt,
  FaEdit,
  FaCheck,
  FaHandshake,
} from 'react-icons/fa'

interface Booking {
 id: string
 customer_id: string
 vehicle_id: string | null
 service_id: string
status: string
  preferred_date: string | null
  preferred_time: string | null
  customer_notes: string | null
  admin_notes: string | null
  source: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  created_by_name?: string | null
  referral_id?: string | null
  referral?: {
    id: string
    referral_code: string
    status: string
    dealer_name: string | null
    vin: string | null
    size: 'small' | 'medium' | 'large' | null
    car_make: string | null
    car_model: string | null
    car_year: number | null
    car_color: string | null
    plate_number?: string | null
  } | null
 customer?: { id: string; full_name: string; phone: string }
 vehicle?: { id: string; make: string; model: string; year: number | null; plate_number: string | null; vin: string | null; size?: 'small' | 'medium' | 'large' | null; is_active?: boolean; branch_id?: string | null; customer_id?: string | null }
 service?: { id: string; name: string; base_price: number }
 service_name_snapshot?: string | null
 service_date?: string | null
 warranty_start_date?: string | null
 warranty_end_date?: string | null
  linked_invoice?: { id: string; invoice_number: string; status: string; total: number; paid_amount: number; created_at?: string | null } | null
  booking_items?: { id: string; service_id: string; quantity: number; unit_price: number; total: number; service?: { id: string; name: string; base_price: number }; service_name_snapshot?: string | null }[]
}

interface BookingDetail extends Booking {
 customer?: { id: string; full_name: string; phone: string; email: string | null }
 vehicle?: { id: string; make: string; model: string; year: number | null; color: string | null; plate_number: string | null; vin: string | null; size?: 'small' | 'medium' | 'large' | null; is_active?: boolean; branch_id?: string | null; customer_id?: string | null }
 service?: { id: string; name: string; base_price: number; duration_minutes: number | null }
 status_history?: { id: string; old_status: string | null; new_status: string; changed_by: string | null; changed_by_name: string | null; notes: string | null; created_at: string }[]
 booking_items?: { id: string; service_id: string; quantity: number; unit_price: number; total: number; service?: { id: string; name: string; base_price: number }; service_name_snapshot?: string | null }[]
 linked_invoice?: { id: string; invoice_number: string; status: string; total: number; paid_amount: number; created_at: string } | null
 warranty_start_date?: string | null
 warranty_end_date?: string | null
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

type Notification = { type: 'success' | 'error'; message: string } | null

function NotificationBanner({
  notification,
  onClose,
  overlay = false,
}: {
  notification: NonNullable<Notification>
  onClose: () => void
  overlay?: boolean
}) {
  return (
    <div
      dir="rtl"
      className={`${overlay ? 'fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[min(560px,calc(100vw-2rem))] shadow-2xl shadow-black/30' : 'relative shadow-lg shadow-black/[0.04]'} overflow-hidden rounded-2xl border-2 px-5 py-4 animate-slide-up ${
        notification.type === 'success' ? 'bg-[#F0FDF4] border-[#A7F3D0]' : 'bg-[#FEF2F2] border-[#FECACA]'
      }`}
    >
      <div className="flex items-center gap-3">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
        notification.type === 'success' ? 'bg-[#A7F3D0]/40 text-[#059669]' : 'bg-[#FECACA]/40 text-[#DC2626]'
      }`}>
      {notification.type === 'success' ? <FaCheckCircle className="text-lg" /> : <FaExclamationTriangle className="text-lg" />}
      </div>
       <p className="flex-1 min-w-0 font-black text-[14px] text-[#111214] whitespace-nowrap overflow-hidden text-ellipsis" title={notification.message}>{notification.message}</p>
       <button onClick={onClose} className="opacity-40 hover:opacity-100 transition shrink-0" aria-label="إغلاق">
      <FaTimes className="text-sm" />
      </button>
      </div>
      <span className={`absolute bottom-0 left-0 right-0 h-1 ${notification.type === 'success' ? 'bg-[#34D399]' : 'bg-[#F87171]'} animate-toast-progress`} />
    </div>
  )
}

const toArabicDate = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** All service names for a booking: the primary service plus its booking_items. */
const bookingServiceNames = (booking?: Booking | BookingDetail): string[] => {
  if (!booking) return []
  const primary = booking.service_name_snapshot || booking.service?.name
  const extras = (booking.booking_items || []).map((item) => {
    const svc = Array.isArray(item.service) ? item.service[0] : item.service
    return item.service_name_snapshot || svc?.name || 'خدمة إضافية'
  })
  return [primary, ...extras].filter((name): name is string => Boolean(name))
}

/** Primary price + every booking_items total (quantity is already in `total`). */
const bookingGrandTotal = (booking?: Booking | BookingDetail): number => {
  if (!booking) return 0
  const primary = Number(booking.service?.base_price) || 0
  const extras = (booking.booking_items || []).reduce(
    (sum, item) => sum + (Number(item.total) || 0),
    0
  )
  return primary + extras
}

/** Short label for the payment prompt under the amount. */
const bookingServiceLabel = (booking?: Booking | BookingDetail): string => {
  if (!booking) return 'خدمة'
  const primary = booking.service_name_snapshot || booking.service?.name || 'خدمة'
  const extraCount = (booking.booking_items || []).length
  if (extraCount === 0) return primary
  return `${primary} + ${extraCount} ${extraCount === 1 ? 'خدمة إضافية' : 'خدمات إضافية'}`
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  new: { label: 'جديد', color: 'text-[#2563EB]', bg: 'bg-[#EFF6FF] border-[#BFDBFE]' },
  contacted: { label: 'تم التواصل', color: 'text-[#7C3AED]', bg: 'bg-[#FAF5FF] border-[#DDD6FE]' },
  in_progress: { label: 'قيد التنفيذ', color: 'text-[#EA580C]', bg: 'bg-[#FFF7ED] border-orange-500/20' },
  completed: { label: 'مكتمل', color: 'text-[#059669]', bg: 'bg-[#ECFDF5] border-[#A7F3D0]' },
  cancelled: { label: 'ملغي', color: 'text-[#62666D]', bg: 'bg-[#F1F2F3] border-[#E7E8EA]' },
}

const STATUS_META: Record<string, { icon: React.ReactNode; iconBg: string; iconColor: string }> = {
  new: { icon: <FaClock />, iconBg: 'bg-[#EFF6FF]', iconColor: 'text-[#2563EB]' },
  contacted: { icon: <FaPhone />, iconBg: 'bg-[#FAF5FF]', iconColor: 'text-[#7C3AED]' },
  in_progress: { icon: <FaWrench />, iconBg: 'bg-[#FFF7ED]', iconColor: 'text-[#EA580C]' },
  completed: { icon: <FaCheckCircle />, iconBg: 'bg-[#ECFDF5]', iconColor: 'text-[#059669]' },
  cancelled: { icon: <FaBan />, iconBg: 'bg-[#F6F6F6]', iconColor: 'text-[#62666D]' },
}

const INVOICE_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  draft: { label: 'مسودة', color: 'text-[#62666D]', bg: 'bg-[#F1F2F3] border-[#E7E8EA]' },
  issued: { label: 'صادرة', color: 'text-[#2563EB]', bg: 'bg-[#EFF6FF] border-[#BFDBFE]' },
  partially_paid: { label: 'مدفوعة جزئياً', color: 'text-[#D97706]', bg: 'bg-[#FFFBEB] border-[#FDE68A]' },
  paid: { label: 'مدفوعة', color: 'text-[#059669]', bg: 'bg-[#ECFDF5] border-[#A7F3D0]' },
  cancelled: { label: 'ملغاة', color: 'text-[#DC2626]', bg: 'bg-[#FEF2F2] border-[#FECACA]' },
  refunded: { label: 'مسترجعة', color: 'text-[#7C3AED]', bg: 'bg-[#FAF5FF] border-[#DDD6FE]' },
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة ائتمانية',
  bank_transfer: 'تحويل بنكي',
  online: 'دفع إلكتروني',
  tabby: 'تابي',
  tamara: 'تمارا',
}

interface BookingsManagerProps {
  initialBookings?: Booking[]
  initialPagination?: Pagination
  initialStats?: Stats
}

export default function BookingsManager({ initialBookings, initialPagination, initialStats }: BookingsManagerProps = {}) {
  const { hasPermission, staffInfo } = useAuth()
  const isSuperAdmin = staffInfo?.role === 'super_admin'
 // Server-rendered first page: skip the client-side duplicate fetch on mount.
 const skipInitialBookingsFetch = useRef(initialBookings !== undefined)
 const skipInitialStatsFetch = useRef(initialStats !== undefined)
 const [bookings, setBookings] = useState<Booking[]>(initialBookings ?? [])
 const [loading, setLoading] = useState(initialBookings === undefined)
 const [search, setSearch] = useState('')
 const [debouncedSearch, setDebouncedSearch] = useState('')
 const [statusFilter, setStatusFilter] = useState('all')
 const [referralsOnly, setReferralsOnly] = useState(false)
 const [page, setPage] = useState(1)
 const [pagination, setPagination] = useState<Pagination | null>(initialPagination ?? null)
 const [stats, setStats] = useState<Stats | null>(initialStats ?? null)
 const [notification, setNotification] = useState<Notification>(null)
 const [viewingBooking, setViewingBooking] = useState<BookingDetail | null>(null)
 const [loadingDetail, setLoadingDetail] = useState(false)
const [updatingStatus, setUpdatingStatus] = useState<string | null>(null)
 const [completePrompt, setCompletePrompt] = useState<{
   bookingId: string
   targetStatus: ServiceTargetStatus
   hasSavedWarranty?: boolean
 } | null>(null)
 const [capacityConfirm, setCapacityConfirm] = useState<{ bookingId: string; occupiedNow: number; capacity: number; branchName: string } | null>(null)
 const capacityConfirmedRef = useRef<string | null>(null)
 const [appointmentPrompt, setAppointmentPrompt] = useState<{
   bookingId: string
   mode: 'contacted' | 'edit' | ServiceTargetStatus
   customerName: string
   serviceName: string
   initialDate: string | null
   initialTime: string | null
   durationMinutes: number
 } | null>(null)
 const appointmentConfirmedRef = useRef<{ bookingId: string; targetStatus: ServiceTargetStatus } | null>(null)
 const serviceFlowBookingRef = useRef<{ bookingId: string; booking: BookingDetail } | null>(null)
 const pendingPaymentRef = useRef<{ bookingId: string; input?: ServicePaymentInput } | null>(null)
 // Car data is completed when a booking enters service/completes, but it is
 // written only after the user confirms the final status.
 const [vehiclePrompt, setVehiclePrompt] = useState<{
   bookingId: string
   targetStatus: ServiceTargetStatus
   isReferral: boolean
   referral: Booking['referral']
 } | null>(null)
 const [vehicleForm, setVehicleForm] = useState({ vin: '', make: '', model: '', size: 'medium', year: '', color: '', plateLetters: '', plateDigits: '' })
 const [vehicleFormErrors, setVehicleFormErrors] = useState<Record<string, string>>({})
 const [vehicleSubmitting, setVehicleSubmitting] = useState(false)
 const pendingVehicleRef = useRef<{ bookingId: string; input: VehicleCompletionInput } | null>(null)
 const [completeWarrantyYears, setCompleteWarrantyYears] = useState(1)
 const [completeNoWarranty, setCompleteNoWarranty] = useState(true)
 const [completeSubmitting, setCompleteSubmitting] = useState(false)
  const [completeYearsOpen, setCompleteYearsOpen] = useState(false)
  const [newProgressPaidAmount, setNewProgressPaidAmount] = useState('')
  const [newProgressSubmitting, setNewProgressSubmitting] = useState(false)
  const [invoiceSubmitting, setInvoiceSubmitting] = useState(false)
  const [serviceMenuOpen, setServiceMenuOpen] = useState(false)
  const [expandedBookingItems, setExpandedBookingItems] = useState<Set<string>>(new Set())
 const [serviceSearch, setServiceSearch] = useState('')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

 const [activeStatusDropdown, setActiveStatusDropdown] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Booking | null>(null)
  const [deleteToken, setDeleteToken] = useState('')
  const [showDeleteToken, setShowDeleteToken] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [paymentPrompt, setPaymentPrompt] = useState<{
    bookingId: string
    targetStatus: ServiceTargetStatus
    askWarranty: boolean
    serviceName: string
    basePrice: number
  } | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<string>('cash')
  const [paymentType, setPaymentType] = useState<'full' | 'deposit'>('full')
  const [depositAmount, setDepositAmount] = useState('')
  const [paymentSubmitting, setPaymentSubmitting] = useState(false)
  const [unpaidMethod, setUnpaidMethod] = useState<string>('cash')
 const [invoiceStatusPrompt, setInvoiceStatusPrompt] = useState<{
    bookingId: string
    targetStatus: ServiceTargetStatus
    askWarranty: boolean
    invoiceId: string
    total: number
    paid: number
    remaining: number
    mode: 'new_to_progress' | 'in_progress' | 'completed'
    step: 1 | 2 | 3
    remainingConfirmed?: boolean
  } | null>(null)
 const [warrantyStart, setWarrantyStart] = useState('')
 const [warrantyEnd, setWarrantyEnd] = useState('')
 const [warrantyYears, setWarrantyYears] = useState(1)
 const [warrantyEditing, setWarrantyEditing] = useState(false)
 const [savingWarranty, setSavingWarranty] = useState(false)
 const [invoiceView, setInvoiceView] = useState<{ loading: boolean; data: { id: string; invoice_number: string; status: string; total: number; paid_amount: number; created_at: string; items?: { id: string; description: string; quantity: number; unit_price: number; total: number; service?: { id: string; name: string } }[]; payments?: { id: string; amount: number; payment_method: string | null; paid_at: string | null }[] } | null }>({ loading: false, data: null })

 const canUpdate = hasPermission('bookings', 'update')
 const canCreate = hasPermission('bookings', 'create')
 const canManage = hasPermission('bookings', 'manage')
 const [showCreateForm, setShowCreateForm] = useState(false)
 const [services, setServices] = useState<{ id: string; name: string; base_price: number }[]>([])
  const [createFormData, setCreateFormData] = useState({
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    serviceIds: [] as string[],
    notes: '',
  })
 const [createErrors, setCreateErrors] = useState<Record<string, string>>({})
 const [createSubmitting, setCreateSubmitting] = useState(false)
 const [createNotification, setCreateNotification] = useState<Notification>(null)
 useEffect(() => {
   if (canCreate && window.location.search.includes('create=true')) {
     setShowCreateForm(true)
   }
 }, [canCreate])

useEffect(() => {
    if (showCreateForm) {
      setCreateNotification(null)
      setCreateErrors({})
      if (services.length === 0) {
        import('@/app/actions/services').then(({ getServices }) => {
          getServices().then(res => {
            if (res.success) setServices(res.data || [])
          })
        })
      }
    }
  }, [showCreateForm, services.length])

 useEffect(() => {
   if (!createNotification) return
   const t = setTimeout(() => setCreateNotification(null), 4000)
   return () => clearTimeout(t)
 }, [createNotification])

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

 const fetchBookings = useCallback(async () => {
 try {
 setLoading(true)
 const { getBookings } = await import('@/app/actions/bookings')
 const result = await getBookings(debouncedSearch, statusFilter, page, undefined, referralsOnly)
 if (result.success) {
 setBookings(result.data)
 if (result.pagination) {
 setPagination(result.pagination)
 }
 } else {
 setNotification({ type: 'error', message: result.error })
 }
 } catch {
 setNotification({ type: 'error', message: 'تعذر جلب الحجوزات' })
 } finally {
 setLoading(false)
 }
 }, [debouncedSearch, statusFilter, page, referralsOnly])

 const fetchStats = useCallback(async () => {
 try {
 const { getBookingStats } = await import('@/app/actions/bookings')
 const result = await getBookingStats()
 if (result.success) {
 setStats(result.data)
 }
 } catch {
 }
 }, [])

 useEffect(() => {
 if (skipInitialBookingsFetch.current) {
   skipInitialBookingsFetch.current = false
   return
 }
 fetchBookings()
 }, [fetchBookings])

 useEffect(() => {
 if (skipInitialStatsFetch.current) {
   skipInitialStatsFetch.current = false
   return
 }
 fetchStats()
 }, [fetchStats])

 useEffect(() => {
 if (!notification) return
 const t = setTimeout(() => setNotification(null), notification.type === 'error' ? 6000 : 4000)
 return () => clearTimeout(t)
  }, [notification])

  const getAvailableStatuses = (booking: Booking): string[] => {
    if (!canUpdate) return []
    return availableBookingStatuses(booking.status, isSuperAdmin)
  }

  useEffect(() => {
    if (!activeStatusDropdown) return
    const handler = (e: MouseEvent) => {
      if (!(e.target as Element)?.closest('[data-status-dropdown]')) {
        setActiveStatusDropdown(null)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [activeStatusDropdown])

  useEffect(() => {
    if (!completeYearsOpen) return
    const handler = (e: MouseEvent) => {
      if (!(e.target as Element)?.closest('[data-complete-years-menu]')) {
        setCompleteYearsOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [completeYearsOpen])

  useEffect(() => {
    if (!serviceMenuOpen) return
    const handler = (e: MouseEvent) => {
      if (!(e.target as Element)?.closest('[data-service-menu]')) {
        setServiceMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [serviceMenuOpen])

  const handleViewBooking = async (booking: Booking) => {
 setViewingBooking(booking as BookingDetail)
 setWarrantyEditing(false)
 setInvoiceView({ loading: false, data: null })
 setLoadingDetail(true)
 try {
 const { getBooking } = await import('@/app/actions/bookings')
 const result = await getBooking(booking.id)
 if (result.success) {
 setViewingBooking(result.data)
 }
 } catch {
 } finally {
 setLoadingDetail(false)
 }
 }

const clearServiceFlow = (bookingId?: string) => {
    if (!bookingId || pendingVehicleRef.current?.bookingId === bookingId) pendingVehicleRef.current = null
    if (!bookingId || pendingPaymentRef.current?.bookingId === bookingId) pendingPaymentRef.current = null
    if (!bookingId || appointmentConfirmedRef.current?.bookingId === bookingId) appointmentConfirmedRef.current = null
    if (!bookingId || capacityConfirmedRef.current === bookingId) capacityConfirmedRef.current = null
    if (!bookingId || serviceFlowBookingRef.current?.bookingId === bookingId) serviceFlowBookingRef.current = null
  }

  const applyStatusUpdate = async (
    bookingId: string,
    newStatus: string,
    warrantyInput?: { years?: number; noWarranty?: boolean },
    paymentInput?: ServicePaymentInput,
  ): Promise<boolean> => {
    setUpdatingStatus(bookingId)
    try {
      const { updateBookingStatus } = await import('@/app/actions/bookings')
      const pendingVehicle = pendingVehicleRef.current?.bookingId === bookingId ? pendingVehicleRef.current.input : undefined
      const result = await updateBookingStatus(bookingId, newStatus, undefined, warrantyInput, paymentInput, pendingVehicle)
      if (result.success) {
        clearServiceFlow(bookingId)
        if (newStatus === 'new') {
          const clearAppointmentNotes = (notes: string | null | undefined) => {
            if (!notes) return null
            return removeWorkshopMarker(notes).trim() || null
          }
          setAppointmentPrompt(null)
          setBookings((previous) => previous.map((booking) => booking.id === bookingId
            ? {
                ...booking,
                status: 'new',
                preferred_date: null,
                preferred_time: null,
                admin_notes: clearAppointmentNotes(booking.admin_notes),
              }
            : booking))
          setViewingBooking((previous) => previous && previous.id === bookingId
            ? {
                ...previous,
                status: 'new',
                preferred_date: null,
                preferred_time: null,
                admin_notes: clearAppointmentNotes(previous.admin_notes),
              }
            : previous)
        }
        const hasWarranty = !!warrantyInput?.years && !warrantyInput.noWarranty
        const baseMsg = newStatus === 'completed'
          ? (hasWarranty ? 'تم إكمال الحجز وتسجيل الضمان' : 'تم إكمال الحجز بنجاح')
          : 'تم تحديث حالة الحجز بنجاح'
        const msg = result.invoiceWarning ? `${baseMsg} ⚠️ ${result.invoiceWarning}` : baseMsg
        setNotification({ type: result.invoiceWarning ? 'error' : 'success', message: msg })
        fetchBookings()
        fetchStats()
        if (viewingBooking?.id === bookingId) handleViewBooking({ id: bookingId } as Booking)
        return true
      }
      setNotification({ type: 'error', message: result.error || 'حدث خطأ غير متوقع' })
      return false
    } catch {
      setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
      return false
    } finally {
      setUpdatingStatus(null)
    }
  }

  /** Open the workshop appointment picker with the booking's current data. */
  const openAppointment = async (
    bookingId: string,
    mode: 'contacted' | 'edit' | ServiceTargetStatus,
    sourceOverride?: Booking | BookingDetail,
  ) => {
    const listBooking = bookings.find((b) => b.id === bookingId)
    const detailBooking = viewingBooking && viewingBooking.id === bookingId ? viewingBooking : null
    const flowBooking = serviceFlowBookingRef.current?.bookingId === bookingId
      ? serviceFlowBookingRef.current.booking
      : null
    let info: {
      appointmentDate: string | null
      appointmentTime: string | null
      durationMinutes: number
    } | null = null
    try {
      const { getBookingWorkshopInfo } = await import('@/app/actions/workshop')
      const res = await getBookingWorkshopInfo(bookingId)
      if (res.success && res.data) info = res.data
    } catch {
      // fall back to the booking data already loaded
    }
    let source: Booking | BookingDetail | null = sourceOverride || flowBooking || detailBooking || listBooking || null
    if (!source) {
      try {
        const { getBooking } = await import('@/app/actions/bookings')
        const res = await getBooking(bookingId)
        if (res.success && res.data) source = res.data
      } catch {
        // the generic fallback below is safe when no detail can be loaded
      }
    }
    setAppointmentPrompt({
      bookingId,
      mode,
      customerName: source?.customer?.full_name || 'عميل',
      serviceName: source ? bookingServiceLabel(source) : 'الخدمة',
      initialDate: info?.appointmentDate ?? source?.preferred_date ?? null,
      initialTime: info?.appointmentTime ?? (source?.preferred_time ? String(source.preferred_time).slice(0, 5) : null),
      durationMinutes: info?.durationMinutes || 60,
    })
  }

  const openWarrantyPrompt = (targetStatus: ServiceTargetStatus) => {
    const booking = serviceFlowBookingRef.current?.booking
    if (!booking) {
      setNotification({ type: 'error', message: 'تعذر تحميل بيانات الحجز' })
      return
    }
    const savedYears = booking.warranty_start_date && booking.warranty_end_date
      ? yearsFromDates(booking.warranty_start_date, booking.warranty_end_date)
      : 1
    const selection = defaultWarrantySelection({
      warrantyStart: booking.warranty_start_date,
      warrantyEnd: booking.warranty_end_date,
      years: savedYears,
    })
    setCompleteWarrantyYears(selection.years)
    setCompleteNoWarranty(selection.noWarranty)
    setCompleteYearsOpen(false)
    setCompleteSubmitting(false)
    setPaymentPrompt(null)
    setInvoiceStatusPrompt(null)
    setCompletePrompt({
      bookingId: booking.id,
      targetStatus,
      hasSavedWarranty: !selection.noWarranty,
    })
  }

  const openServicePaymentStep = async (booking: BookingDetail, targetStatus: ServiceTargetStatus): Promise<boolean> => {
    let linkedInvoice = booking.linked_invoice
    let suggestedPaymentMethod: string | null = null

    // Re-read the invoice before every payment/warranty decision. A failed read
    // stops the flow; it never silently skips a remaining balance.
    if (linkedInvoice && isLiveInvoiceStatus(linkedInvoice.status)) {
      try {
        const { getInvoicePaidStatus } = await import('@/app/actions/invoice-draft')
        const result = await getInvoicePaidStatus(linkedInvoice.id)
        if (!result.success || !result.data) {
          setNotification({ type: 'error', message: 'تعذر التحقق من حالة الفاتورة، حاول مرة أخرى' })
          return false
        }
        suggestedPaymentMethod = result.data.payment_method || null
        linkedInvoice = isLiveInvoiceStatus(result.data.status)
          ? {
              ...linkedInvoice,
              status: result.data.status,
              total: result.data.total,
              paid_amount: result.data.paid_amount,
            }
          : null
      } catch {
        setNotification({ type: 'error', message: 'تعذر التحقق من حالة الفاتورة، حاول مرة أخرى' })
        return false
      }
    }

    const currentBooking = { ...booking, linked_invoice: linkedInvoice }
    serviceFlowBookingRef.current = { bookingId: booking.id, booking: currentBooking }
    const askWarranty = shouldAskWarranty(booking.status, targetStatus)
    pendingPaymentRef.current = null
    setPaymentPrompt(null)
    setInvoiceStatusPrompt(null)
    setCompletePrompt(null)

    const decision = decideServicePaymentStep({
      targetStatus,
      linkedInvoice,
      bookingTotal: bookingGrandTotal(currentBooking),
    })

    if (decision.type === 'warranty') {
      pendingPaymentRef.current = { bookingId: booking.id }
      if (!askWarranty) return applyStatusUpdate(booking.id, targetStatus)
      openWarrantyPrompt(targetStatus)
      return true
    }

    if (decision.type === 'invoice_review') {
      if (!decision.invoiceId) {
        setNotification({ type: 'error', message: 'تعذر تحديد الفاتورة المطلوبة' })
        return false
      }
      setUnpaidMethod(suggestedPaymentMethod || 'cash')
      setInvoiceStatusPrompt({
        bookingId: booking.id,
        targetStatus,
        askWarranty,
        invoiceId: decision.invoiceId,
        total: decision.total,
        paid: decision.paid,
        remaining: decision.remaining,
        mode: 'new_to_progress',
        step: 1,
        remainingConfirmed: false,
      })
      return true
    }

    setPaymentMethod('cash')
    setPaymentType('full')
    setDepositAmount('')
    setPaymentPrompt({
      bookingId: booking.id,
      targetStatus,
      askWarranty,
      serviceName: bookingServiceLabel(currentBooking),
      basePrice: bookingGrandTotal(currentBooking),
    })
    return true
  }

  const closeVehiclePrompt = () => {
    if (!vehiclePrompt || vehicleSubmitting) return
    clearServiceFlow(vehiclePrompt.bookingId)
    setVehiclePrompt(null)
  }

  const closeCapacityPrompt = () => {
    if (!capacityConfirm) return
    clearServiceFlow(capacityConfirm.bookingId)
    setCapacityConfirm(null)
  }

  const handleStatusUpdate = async (bookingId: string, newStatus: string): Promise<boolean> => {
    // New/contacted/cancelled keep their simple, existing behaviour.
    if (newStatus !== 'in_progress' && newStatus !== 'completed') {
      if (newStatus === 'contacted') {
        let currentStatus: string | undefined
        try {
          const { getBooking } = await import('@/app/actions/bookings')
          const result = await getBooking(bookingId)
          if (result.success && result.data) currentStatus = result.data.status
        } catch {
          // fall back to the already loaded booking below
        }
        if (!currentStatus) {
          currentStatus = (viewingBooking?.id === bookingId ? viewingBooking.status : undefined)
            || bookings.find((booking) => booking.id === bookingId)?.status
        }
        if (currentStatus === 'new') {
          await openAppointment(bookingId, 'contacted')
          return true
        }
        return applyStatusUpdate(bookingId, 'contacted')
      }
      return applyStatusUpdate(bookingId, newStatus)
    }

    const targetStatus = newStatus as ServiceTargetStatus
    let flowBooking: BookingDetail
    try {
      const { getBooking } = await import('@/app/actions/bookings')
      const result = await getBooking(bookingId)
      if (!result.success || !result.data) {
        setNotification({ type: 'error', message: 'تعذر تحميل بيانات الحجز، حاول مرة أخرى' })
        return false
      }
      flowBooking = result.data as BookingDetail
      serviceFlowBookingRef.current = { bookingId, booking: flowBooking }
    } catch {
      setNotification({ type: 'error', message: 'تعذر تحميل بيانات الحجز، حاول مرة أخرى' })
      return false
    }

    if (flowBooking.status === 'completed') {
      setNotification({ type: 'error', message: 'لا يمكن تغيير حالة حجز مكتمل إلى حالة أخرى' })
      return false
    }

    const isCompletingInProgressBooking = flowBooking.status === 'in_progress' && targetStatus === 'completed'
    const needsAppointment = flowBooking.status === 'new'
    const appointmentAlreadyConfirmed = appointmentConfirmedRef.current?.bookingId === bookingId
      && appointmentConfirmedRef.current.targetStatus === targetStatus
    if (needsAppointment && !appointmentAlreadyConfirmed) {
      await openAppointment(bookingId, targetStatus, flowBooking)
      return true
    }
    // Keep the confirmation for the whole flow. Vehicle submission or the
    // center-capacity confirmation re-enters this function and must not reopen
    // the appointment. It is cleared only after success or cancellation.

    if (targetStatus === 'in_progress') {
      if (capacityConfirmedRef.current === bookingId) {
        capacityConfirmedRef.current = null
      } else {
        try {
          const { getCenterLoadForBooking } = await import('@/app/actions/workshop')
          const load = await getCenterLoadForBooking(bookingId)
          if (load.success && load.data && load.data.occupiedNow >= load.data.capacity) {
            setCapacityConfirm({
              bookingId,
              occupiedNow: load.data.occupiedNow,
              capacity: load.data.capacity,
              branchName: load.data.branchName,
            })
            return true
          }
        } catch {
          // never block the flow because of a failed load check
        }
      }
    }

    const pendingVehicle = pendingVehicleRef.current?.bookingId === bookingId
      ? pendingVehicleRef.current.input
      : undefined
    const isReferral = bookingNeedsReferralConfirmation({
      referralId: flowBooking.referral_id,
      source: flowBooking.source,
      referral: flowBooking.referral,
    })
    const hasRegisteredVehicle = bookingHasRegisteredVehicle({
      vehicleId: flowBooking.vehicle_id,
      vin: flowBooking.vehicle?.vin,
      make: flowBooking.vehicle?.make,
      model: flowBooking.vehicle?.model,
    })

    // A referral is always shown for confirmation. A normal booking is shown
    // when it has no registered vehicle or the registered serial is missing.
    if (!isCompletingInProgressBooking && !pendingVehicle && (isReferral || !hasRegisteredVehicle)) {
      const ref = flowBooking.referral
      const vehicle = flowBooking.vehicle
      const plateRaw = (ref?.plate_number || vehicle?.plate_number || '').trim()
      const plateParts = plateRaw ? plateRaw.split(/\s+/) : []
      setVehicleForm({
        vin: ref?.vin || vehicle?.vin || '',
        make: ref?.car_make || vehicle?.make || '',
        model: ref?.car_model || vehicle?.model || '',
        size: ref?.size || vehicle?.size || 'medium',
        year: ref?.car_year ? String(ref.car_year) : vehicle?.year ? String(vehicle.year) : '',
        color: ref?.car_color || vehicle?.color || '',
        plateLetters: plateParts[0] || '',
        plateDigits: (plateParts.slice(1).join('') || '').replace(/[^0-9]/g, '').slice(0, 4),
      })
      setVehicleFormErrors({})
      setVehiclePrompt({ bookingId, targetStatus, isReferral, referral: flowBooking.referral || null })
      return true
    }

    // Stock is checked before entering service, never again when a car that is
    // already in service is completed.
    if (!isCompletingInProgressBooking) {
      const { checkBookingInventory } = await import('@/app/actions/bookings')
      const check = await checkBookingInventory(bookingId, pendingVehicle)
      if (!check.success) {
        setNotification({ type: 'error', message: check.error })
        return false
      }
    }

    return openServicePaymentStep(flowBooking, targetStatus)
  }

  const submitVehiclePrompt = () => {
    if (!vehiclePrompt) return

    const errs: Record<string, string> = {}
    const vin = vehicleForm.vin.trim()
    const make = vehicleForm.make.trim()
    const model = vehicleForm.model.trim()
    const yearRaw = vehicleForm.year.trim()

    if (!vin) errs.vin = 'الرقم التسلسلي مطلوب'
    else if (vin.length > 32) errs.vin = 'الرقم التسلسلي طويل (32 حرفاً كحد أقصى)'
    else if (!/^[0-9]+$/.test(vin)) errs.vin = 'الرقم التسلسلي يقبل أرقاماً فقط'
    if (!make) errs.make = 'الشركة الصانعة مطلوبة'
    else if (!isArabicText(make)) errs.make = ARABIC_ONLY_ERROR
    if (!model) errs.model = 'نوع السيارة مطلوب'
    else if (!isArabicText(model)) errs.model = ARABIC_ONLY_ERROR
    if (!isArabicTextOrNull(vehicleForm.color)) errs.color = ARABIC_ONLY_ERROR
    const yearNum = yearRaw ? parseInt(yearRaw, 10) : null
    if (yearRaw && (!/^[0-9]+$/.test(yearRaw) || !yearNum || isNaN(yearNum) || yearNum < 1900 || yearNum > new Date().getFullYear() + 2)) {
      errs.year = 'سنة الصنع تقبل أرقاماً فقط (1900 فأحدث)'
    }

    if (Object.keys(errs).length > 0) {
      setVehicleFormErrors(errs)
      return
    }

    const { bookingId, targetStatus } = vehiclePrompt
    if (vehicleSubmitting) return
    pendingVehicleRef.current = {
      bookingId,
      input: {
        vin,
        make,
        model,
        size: (vehicleForm.size === 'small' || vehicleForm.size === 'large' ? vehicleForm.size : 'medium'),
        year: yearNum,
        color: vehicleForm.color.trim() || null,
        plate_number: ((vehicleForm.plateLetters.trim() + ' ' + vehicleForm.plateDigits.trim()).trim()) || null,
      },
    }
    // Keep the popup open while the stock check runs: on a shortage the error
    // appears on top of this popup and the same data can be retried directly.
    setVehicleSubmitting(true)
    void (async () => {
      try {
        const ok = await handleStatusUpdate(bookingId, targetStatus)
        if (ok) setVehiclePrompt(null)
      } finally {
        setVehicleSubmitting(false)
      }
    })()
  }

  const prepareInvoiceWarrantyStep = (prompt: NonNullable<typeof invoiceStatusPrompt>) => {
    const booking = serviceFlowBookingRef.current?.booking
    const savedYears = booking?.warranty_start_date && booking?.warranty_end_date
      ? yearsFromDates(booking.warranty_start_date, booking.warranty_end_date)
      : 1
    const selection = defaultWarrantySelection({
      warrantyStart: booking?.warranty_start_date,
      warrantyEnd: booking?.warranty_end_date,
      years: savedYears,
    })
    setCompleteWarrantyYears(selection.years)
    setCompleteNoWarranty(selection.noWarranty)
    setCompleteYearsOpen(false)
    setInvoiceStatusPrompt({ ...prompt, step: 3 })
  }

  const continueInvoiceFlow = async (
    prompt: NonNullable<typeof invoiceStatusPrompt>,
    paymentInput?: ServicePaymentInput,
  ) => {
    pendingPaymentRef.current = paymentInput
      ? { bookingId: prompt.bookingId, input: paymentInput }
      : { bookingId: prompt.bookingId }
    if (prompt.askWarranty) {
      prepareInvoiceWarrantyStep(prompt)
      return true
    }
    setInvoiceSubmitting(true)
    const ok = await applyStatusUpdate(prompt.bookingId, prompt.targetStatus, undefined, paymentInput)
    setInvoiceSubmitting(false)
    if (ok) setInvoiceStatusPrompt(null)
    return ok
  }

  const handleNewToProgressSave = async () => {
    if (!invoiceStatusPrompt) return
    if (invoiceStatusPrompt.remaining > 0 && invoiceStatusPrompt.targetStatus === 'completed') {
      pendingPaymentRef.current = { bookingId: invoiceStatusPrompt.bookingId }
      setInvoiceStatusPrompt({
        ...invoiceStatusPrompt,
        mode: 'completed',
        step: 2,
        remainingConfirmed: false,
      })
      return
    }
    await continueInvoiceFlow(invoiceStatusPrompt)
  }

  const handleNewToProgressEdit = () => {
    if (!invoiceStatusPrompt) return
    setNewProgressPaidAmount(String(invoiceStatusPrompt.paid))
    setPaymentMethod('cash')
    setInvoiceStatusPrompt({ ...invoiceStatusPrompt, mode: 'new_to_progress', step: 2 })
  }

  const handleNewToProgressConfirmEdit = async () => {
    if (!invoiceStatusPrompt) return
    const amount = Number(newProgressPaidAmount)
    if (!amount || amount <= 0) {
      setNotification({ type: 'error', message: 'أدخل مبلغ صحيح' })
      return
    }
    if (amount > invoiceStatusPrompt.total) {
      setNotification({ type: 'error', message: `المبلغ (${amount}) أكبر من إجمالي الفاتورة (${invoiceStatusPrompt.total})` })
      return
    }
    const isFull = amount >= invoiceStatusPrompt.total
    const remaining = Math.max(0, invoiceStatusPrompt.total - amount)
    const editPayment: ServicePaymentInput = {
      method: paymentMethod,
      type: isFull ? 'full' : 'deposit',
      amount: isFull ? undefined : amount,
    }
    setNewProgressSubmitting(true)

    if (invoiceStatusPrompt.targetStatus === 'completed' && remaining > 0) {
      pendingPaymentRef.current = { bookingId: invoiceStatusPrompt.bookingId, input: editPayment }
      setInvoiceStatusPrompt({
        ...invoiceStatusPrompt,
        paid: amount,
        remaining,
        mode: 'completed',
        step: 2,
        remainingConfirmed: false,
      })
      setNewProgressPaidAmount('')
      setNewProgressSubmitting(false)
      return
    }

    try {
      const { createInvoiceWithPayment, getInvoicePaidStatus } = await import('@/app/actions/invoice-draft')
      const result = await createInvoiceWithPayment(
        invoiceStatusPrompt.bookingId,
        editPayment.method as 'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara',
        editPayment.type as 'full' | 'deposit',
        editPayment.amount,
      )
      if (!result.success || !result.data) {
        setNotification({ type: 'error', message: result.error || 'تعذر تسجيل الدفعة' })
        setNewProgressSubmitting(false)
        return
      }
      pendingPaymentRef.current = { bookingId: invoiceStatusPrompt.bookingId }
      setNewProgressPaidAmount('')
      setNewProgressSubmitting(false)

      if (invoiceStatusPrompt.targetStatus === 'completed') {
        const paidStatus = await getInvoicePaidStatus(result.data.invoice_id)
        if (!paidStatus.success || !paidStatus.data?.is_fully_paid) {
          setNotification({ type: 'error', message: 'لم يكتمل سداد الفاتورة' })
          return
        }
        prepareInvoiceWarrantyStep({
          ...invoiceStatusPrompt,
          total: paidStatus.data.total,
          paid: paidStatus.data.paid_amount,
          remaining: paidStatus.data.remaining,
          remainingConfirmed: true,
        })
        return
      }

      const ok = await applyStatusUpdate(invoiceStatusPrompt.bookingId, invoiceStatusPrompt.targetStatus)
      if (ok) setInvoiceStatusPrompt(null)
    } catch {
      setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
      setNewProgressSubmitting(false)
    }
  }

  const handleInvoiceStatusComplete = async () => {
    await handleNewToProgressSave()
  }

  const handleInvoiceStatusChange = () => {
    handleNewToProgressEdit()
  }

  const handleInvoiceStatusPayRemaining = async () => {
    await handleNewToProgressSave()
  }

  const handleInvoiceStatusConfirmPayment = async () => {
    if (!invoiceStatusPrompt) return
    const prompt = invoiceStatusPrompt
    setInvoiceSubmitting(true)
    try {
      const { createInvoiceWithPayment, recordRemainingPayment, getInvoicePaidStatus } = await import('@/app/actions/invoice-draft')
      const editPayment = pendingPaymentRef.current?.bookingId === prompt.bookingId
        ? pendingPaymentRef.current.input
        : undefined
      let invoiceId = prompt.invoiceId

      if (editPayment) {
        const editResult = await createInvoiceWithPayment(
          prompt.bookingId,
          editPayment.method as 'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara',
          editPayment.type as 'full' | 'deposit',
          editPayment.amount,
        )
        if (!editResult.success || !editResult.data) {
          setNotification({ type: 'error', message: editResult.error || 'تعذر تسجيل الدفعة' })
          setInvoiceSubmitting(false)
          return
        }
        invoiceId = editResult.data.invoice_id
      }

      if (!editPayment || prompt.remaining > 0) {
        const remainingResult = await recordRemainingPayment(
          invoiceId,
          unpaidMethod as 'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara',
        )
        if (!remainingResult.success) {
          setNotification({ type: 'error', message: remainingResult.error || 'تعذر تسجيل المبلغ المتبقي' })
          setInvoiceSubmitting(false)
          return
        }
      }

      const paidStatus = await getInvoicePaidStatus(invoiceId)
      if (!paidStatus.success || !paidStatus.data) {
        setNotification({ type: 'error', message: 'تعذر التحقق من حالة الفاتورة' })
        setInvoiceSubmitting(false)
        return
      }
      if (!paidStatus.data.is_fully_paid) {
        setNotification({ type: 'error', message: 'لم يكتمل سداد الفاتورة' })
        setInvoiceSubmitting(false)
        return
      }

      pendingPaymentRef.current = { bookingId: prompt.bookingId }
      const updatedPrompt = {
        ...prompt,
        invoiceId,
        total: paidStatus.data.total,
        paid: paidStatus.data.paid_amount,
        remaining: paidStatus.data.remaining,
        remainingConfirmed: true,
      }
      setInvoiceSubmitting(false)
      if (prompt.askWarranty) {
        prepareInvoiceWarrantyStep(updatedPrompt)
        return
      }
      const ok = await applyStatusUpdate(prompt.bookingId, prompt.targetStatus)
      if (ok) setInvoiceStatusPrompt(null)
    } catch {
      setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
      setInvoiceSubmitting(false)
    }
  }

  const handleInvoiceStatusConfirmWarranty = async () => {
    if (!invoiceStatusPrompt) return
    setInvoiceSubmitting(true)
    const pendingPayment = pendingPaymentRef.current?.bookingId === invoiceStatusPrompt.bookingId
      ? pendingPaymentRef.current.input
      : undefined
    const ok = await applyStatusUpdate(
      invoiceStatusPrompt.bookingId,
      invoiceStatusPrompt.targetStatus,
      completeNoWarranty ? { noWarranty: true } : { years: completeWarrantyYears },
      pendingPayment,
    )
    if (ok) setInvoiceStatusPrompt(null)
    setInvoiceSubmitting(false)
  }

  const handleInvoiceStatusEnd = () => {
    pendingPaymentRef.current = null
    setInvoiceStatusPrompt(null)
  }

  const confirmPayment = async () => {
    if (!paymentPrompt) return
    setPaymentSubmitting(true)
    const requireFull = paymentPrompt.targetStatus === 'completed'
    if (!requireFull && paymentType === 'deposit' && (!depositAmount || Number(depositAmount) <= 0)) {
      setNotification({ type: 'error', message: 'أدخل مبلغاً صحيحاً' })
      setPaymentSubmitting(false)
      return
    }
    const paymentInput: ServicePaymentInput = {
      method: paymentMethod,
      type: requireFull ? 'full' : paymentType,
      amount: !requireFull && paymentType === 'deposit' ? Number(depositAmount) : undefined,
    }
    const { bookingId, targetStatus, askWarranty } = paymentPrompt
    try {
      const { createInvoiceWithPayment, getInvoicePaidStatus } = await import('@/app/actions/invoice-draft')
      const result = await createInvoiceWithPayment(
        bookingId,
        paymentInput.method as 'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara',
        paymentInput.type as 'full' | 'deposit',
        paymentInput.amount,
      )
      if (!result.success || !result.data) {
        setNotification({ type: 'error', message: result.error || 'تعذر تسجيل الدفعة' })
        setPaymentSubmitting(false)
        return
      }
      pendingPaymentRef.current = { bookingId }
      if (askWarranty) {
        const paidStatus = await getInvoicePaidStatus(result.data.invoice_id)
        if (!paidStatus.success || !paidStatus.data?.is_fully_paid) {
          setNotification({ type: 'error', message: 'لم يكتمل سداد الفاتورة' })
          setPaymentSubmitting(false)
          return
        }
        setPaymentPrompt(null)
        setPaymentMethod('cash')
        setPaymentType('full')
        setDepositAmount('')
        setPaymentSubmitting(false)
        openWarrantyPrompt(targetStatus)
        return
      }
      const ok = await applyStatusUpdate(bookingId, targetStatus)
      setPaymentSubmitting(false)
      if (ok) {
        setPaymentPrompt(null)
        setPaymentMethod('cash')
        setPaymentType('full')
        setDepositAmount('')
      }
    } catch {
      setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
      setPaymentSubmitting(false)
    }
  }

  const confirmComplete = async () => {
    if (!completePrompt) return
    setCompleteSubmitting(true)
    const pendingPayment = pendingPaymentRef.current?.bookingId === completePrompt.bookingId
      ? pendingPaymentRef.current.input
      : undefined
    const ok = await applyStatusUpdate(
      completePrompt.bookingId,
      completePrompt.targetStatus,
      completeNoWarranty ? { noWarranty: true } : { years: completeWarrantyYears },
      pendingPayment,
    )
    setCompleteSubmitting(false)
    if (ok) setCompletePrompt(null)
  }

  const closeWarrantyPrompt = () => {
    if (!completePrompt || completeSubmitting) return
    clearServiceFlow(completePrompt.bookingId)
    setCompletePrompt(null)
  }

  const closePaymentPrompt = () => {
    if (!paymentPrompt || paymentSubmitting) return
    clearServiceFlow(paymentPrompt.bookingId)
    setPaymentPrompt(null)
  }

  const closeInvoiceRemainingPrompt = () => {
    if (!invoiceStatusPrompt) return
    clearServiceFlow(invoiceStatusPrompt.bookingId)
    setInvoiceStatusPrompt(null)
  }

 const handleSaveWarranty = async () => {
  if (!viewingBooking) return
  setSavingWarranty(true)
  try {
  const { updateBookingWarranty } = await import('@/app/actions/bookings')
  const result = await updateBookingWarranty(viewingBooking.id, warrantyStart || null, warrantyEnd || null)
  if (result.success) {
  setNotification({ type: 'success', message: 'تم حفظ الضمان بنجاح' })
  setViewingBooking(prev => prev ? { ...prev, warranty_start_date: warrantyStart || null, warranty_end_date: warrantyEnd || null } : prev)
  setWarrantyEditing(false)
  } else {
  setNotification({ type: 'error', message: result.error || 'حدث خطأ غير متوقع' })
  }
  } catch {
  setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
  } finally {
  setSavingWarranty(false)
  }
 }

 const computeWarrantyEnd = (start: string, years: number) => {
  if (!start || !years || years <= 0) return ''
  const [y, m, d] = start.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  date.setUTCFullYear(date.getUTCFullYear() + years)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

const yearsFromDates = (start: string, end: string) => {
  if (!start || !end) return 1
  const s = Date.parse(start)
  const e = Date.parse(end)
  const years = Math.max(1, Math.round((e - s) / (365.25 * 24 * 3600 * 1000)))
  return Math.min(10, years)
}

const handleWarrantyStartChange = (v: string) => {
  setWarrantyStart(v)
  setWarrantyEnd(computeWarrantyEnd(v, warrantyYears))
}

const handleWarrantyYearsChange = (y: number) => {
  setWarrantyYears(y)
  setWarrantyEnd(computeWarrantyEnd(warrantyStart, y))
}


 const formatEndDisplay = (iso: string) => {
  if (!iso) return '—'
  return toArabicDate(iso)
}

 const handleOpenInvoice = async (invoiceIdArg?: string) => {
 const id = invoiceIdArg || viewingBooking?.linked_invoice?.id
 if (!id) return
 setInvoiceView({ loading: true, data: null })
 try {
 const { getInvoice } = await import('@/app/actions/invoices')
 const result = await getInvoice(id)
 if (result.success) {
 setInvoiceView({ loading: false, data: result.data })
 } else {
 setInvoiceView({ loading: false, data: null })
 setNotification({ type: 'error', message: result.error || 'تعذر جلب الفاتورة' })
 }
 } catch {
 setInvoiceView({ loading: false, data: null })
 setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
 }
 }

   const handleDeleteBooking = async () => {
    const isBulk = bulkDeleteOpen && !deleteTarget
    if (!deleteTarget && !isBulk) return
    setDeleteLoading(true)
    setDeleteError('')
    try {
      const { sha256 } = await import('@/lib/crypto')
      const tokenHash = await sha256(deleteToken)
      if (isBulk) {
        const ids = Array.from(selectedIds)
        const { deleteBookings } = await import('@/app/actions/bookings')
        const result = await deleteBookings(ids, tokenHash)
        if (result.success) {
          setNotification({ type: 'success', message: `تم حذف ${result.deleted ?? ids.length} حجز بنجاح` })
          setBulkDeleteOpen(false)
          setDeleteToken('')
          setSelectedIds(new Set())
          fetchBookings()
          fetchStats()
        } else {
          setDeleteError(result.error || 'تعذر الحذف')
        }
      } else {
        const { deleteBooking } = await import('@/app/actions/bookings')
        const result = await deleteBooking(deleteTarget!.id, tokenHash)
        if (result.success) {
          setNotification({ type: 'success', message: 'تم حذف الحجز بنجاح' })
          setDeleteTarget(null)
          setDeleteToken('')
          setSelectedIds((prev) => {
            const next = new Set(prev)
            next.delete(deleteTarget!.id)
            return next
          })
          fetchBookings()
          fetchStats()
        } else {
          setDeleteError(result.error || 'تعذر الحذف')
        }
      }
    } catch {
      setDeleteError('حدث خطأ غير متوقع')
    } finally {
      setDeleteLoading(false)
    }
  }

const handleCreateBookingSubmit = async (e: React.FormEvent) => {
  e.preventDefault()
  setCreateErrors({})
  const errs: Record<string, string> = {}
  if (!createFormData.customerName.trim() || createFormData.customerName.trim().length < 2) errs.customerName = 'اسم العميل مطلوب (حرفين على الأقل)'
  const phoneDigits = (createFormData.customerPhone || '').replace(/[^0-9]/g, '')
  if (!phoneDigits) errs.customerPhone = 'رقم الجوال مطلوب'
  else if (phoneDigits.length !== 10) errs.customerPhone = 'رقم الجوال يجب أن يتكون من 10 أرقام'
  if (!createFormData.serviceIds.length) errs.serviceId = 'يرجى اختيار خدمة واحدة على الأقل'
  if (Object.keys(errs).length > 0) { setCreateErrors(errs); setCreateNotification({ type: 'error', message: 'أكمل الحقول المطلوبة بشكل صحيح' }); return }
  setCreateSubmitting(true)
  try {
  const { adminCreateBooking } = await import('@/app/actions/bookings')
  const result = await adminCreateBooking({
  customerName: createFormData.customerName.trim(),
  customerPhone: createFormData.customerPhone.trim(),
  customerEmail: createFormData.customerEmail.trim() || undefined,
  serviceId: createFormData.serviceIds[0],
  serviceIds: createFormData.serviceIds,
  notes: createFormData.notes.trim() || undefined,
  })
  if (result.success) {
  setCreateNotification({ type: 'success', message: 'تم إنشاء الحجز بنجاح' })
  setShowCreateForm(false)
  setNotification({ type: 'success', message: 'تم إنشاء الحجز بنجاح' })
  setCreateFormData({ customerName: '', customerPhone: '', customerEmail: '', serviceIds: [], notes: '' })
  fetchBookings()
  fetchStats()
  } else {
  if ('fieldErrors' in result && result.fieldErrors) {
  setCreateErrors(result.fieldErrors)
  setCreateNotification({ type: 'error', message: result.message || 'أكمل الحقول المطلوبة بشكل صحيح' })
  } else {
  setCreateNotification({ type: 'error', message: result.error || 'حدث خطأ' })
  }
  }
  } catch {
  setCreateNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
  } finally {
  setCreateSubmitting(false)
  }
 }

const statusBadge = (status: string) => {
  const config = STATUS_CONFIG[status] || { label: status, color: 'text-[#62666D]', bg: 'bg-[#F1F2F3] border-[#E7E8EA]' }
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black border ${config.bg} ${config.color}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70"></span>
      {config.label}
    </span>
  )
  }

const statusIcon = (status: string) => {
  switch (status) {
    case 'new': return <FaClock className="text-current" />
    case 'contacted': return <FaPhone className="text-current" />
    case 'in_progress': return <FaWrench className="text-current" />
    case 'completed': return <FaCheckCircle className="text-current" />
    case 'cancelled': return <FaBan className="text-current" />
    default: return <FaInfoCircle className="text-current" />
  }
}

  const TERMINAL_STATUSES = ['completed', 'cancelled']

  // Revert target for an accidentally cancelled booking: the status it was
  // cancelled from (matching the server rule in updateBookingStatus), else 'new'.
  const cancelRevertTarget = (booking: Booking | BookingDetail): string => {
  if (booking.status !== 'cancelled') return 'new'
  const history = (booking as BookingDetail).status_history
  if (!history?.length) return 'new'
  const lastCancel = [...history].reverse().find(h => h.new_status === 'cancelled')
  const prev = lastCancel?.old_status
  return prev && !TERMINAL_STATUSES.includes(prev) ? prev : 'new'
  }

 const totalPages = pagination?.totalPages || 1

 const invoicePayments = invoiceView.data?.payments || []
 const invoiceIsPartial = !!invoiceView.data && (invoicePayments.length > 1 || invoiceView.data.paid_amount < invoiceView.data.total)

const anyPopupOpen = Boolean(
  viewingBooking || showCreateForm || deleteTarget || bulkDeleteOpen ||
  invoiceView.data || vehiclePrompt || completePrompt || paymentPrompt ||
  invoiceStatusPrompt || appointmentPrompt || capacityConfirm,
)

// Errors shown while a popup is open must not linger on the page afterwards.
const popupWasOpen = useRef(false)
useEffect(() => {
  if (anyPopupOpen) {
    popupWasOpen.current = true
    return
  }
  if (popupWasOpen.current) {
    popupWasOpen.current = false
    setNotification(prev => prev?.type === 'error' ? null : prev)
  }
}, [anyPopupOpen])

return (
  <div className="space-y-6">

  {/* ===== Header ===== */}
<PageHeader
 breadcrumb="الرئيسية › الحجوزات"
 title="إدارة الحجوزات"
 description="عرض وإدارة حجوزات العملاء"
 icon={<FaCalendarAlt className="text-white text-lg" />}
 action={
 canCreate && (
 <button
 onClick={() => setShowCreateForm(true)}
 className="h-11 px-5 rounded-xl bg-gradient-to-br from-[#DC2626] to-[#9B1B30] hover:from-[#9B1B30] hover:to-[#7A1526] text-white text-sm font-bold transition-all duration-200 shadow-lg shadow-red-500/25 hover:shadow-red-500/30 inline-flex items-center justify-center gap-2"
 >
 <FaPlus className="text-xs" />
 حجز جديد
 </button>
 )
 }
 />

 {/* ===== Stats ===== */}
 {stats && (
 <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
 {Object.entries(STATUS_CONFIG).map(([key, config]) => {
 const meta = STATUS_META[key] || STATUS_META.new
 const active = statusFilter === key
 return (
 <button
 key={key}
 onClick={() => { setStatusFilter(active ? 'all' : key); setPage(1) }}
 className={`group relative overflow-hidden rounded-2xl p-5 border-2 text-right transition-all duration-200 ${
 active
 ? `${config.bg} ${config.color} border-current shadow-lg shadow-black/[0.06] -translate-y-0.5`
 : 'bg-white border-[#E7E8EA] hover:border-[#D4D6DA] hover:shadow-lg hover:shadow-black/[0.05] hover:-translate-y-0.5'
 }`}
 >
 {active && (
 <div className="absolute top-0 right-0 left-0 h-1 bg-current opacity-70"></div>
 )}
 <div className="flex items-start justify-between gap-3">
 <div>
 <div className={`text-3xl sm:text-[34px] font-black leading-none tracking-tight ${active ? config.color : 'text-[#62666D]'}`}>{stats.counts[key] || 0}</div>
 <div className={`text-sm sm:text-[15px] font-black mt-3 ${active ? config.color : 'text-[#62666D]'}`}>{config.label}</div>
 </div>
 <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl transition-all duration-200 ${meta.iconBg} ${meta.iconColor} ${active ? 'opacity-100 scale-105' : 'opacity-60 group-hover:opacity-100 group-hover:scale-105'}`}>
 {meta.icon}
 </div>
 </div>
 </button>
 )
 })}
 </div>
 )}

{/* ===== Search ===== */}
<div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm">
 <PageToolbar
 flush
 count={pagination?.total ?? bookings.length}
 countLabel="حجز"
 onClear={() => { setSearch(''); setReferralsOnly(false); setPage(1) }}
>
<div className="flex flex-wrap items-center gap-3 w-full">
<div className="relative flex-1 min-w-[260px] max-w-xl">
  <FaSearch className="absolute right-4 top-1/2 -translate-y-1/2 text-[#62666D] text-base" />
  <input
  type="text"
  placeholder="بحث بالاسم أو الجوال أو الماركة أو كود الإحالة..."
  autoComplete="off"
  value={search}
  onChange={(e) => setSearch(e.target.value)}
  className="w-full bg-white border border-[#E7E8EA] shadow-sm shadow-black/[0.02] rounded-2xl pr-11 pl-11 py-4 text-[17px] font-semibold text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-red-500/10 transition-all placeholder:text-[17px] placeholder:text-[#62666D] placeholder:font-medium"
  />
{search && (
  <button onClick={() => setSearch('')} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#62666D] hover:text-[#111214] transition">
  <FaTimes className="text-sm" />
  </button>
  )}
  </div>
  <button
    type="button"
    onClick={() => { setReferralsOnly(v => !v); setPage(1) }}
    className={`h-[58px] px-4 rounded-2xl border text-sm font-bold flex items-center gap-2 transition-all ${
      referralsOnly
        ? 'bg-[#C4121A]/10 border-[#C4121A] text-[#C4121A]'
        : 'bg-white border-[#E7E8EA] text-[#62666D] hover:border-[#D4D6DA]'
    }`}
  >
    <FaHandshake className="text-xs" />
    الإحالات فقط
  </button>
</div>
</PageToolbar>

 

  {/* ===== Toast (under search, or above an open popup) ===== */}
  {notification && !anyPopupOpen && (
    <NotificationBanner notification={notification} onClose={() => setNotification(null)} />
  )}
  {notification && anyPopupOpen && (
    <NotificationBanner notification={notification} onClose={() => setNotification(null)} overlay />
  )}

  {/* ===== Bulk selection bar (super admin) ===== */}
  {isSuperAdmin && !loading && bookings.length > 0 && (
    <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-[#E7E8EA] bg-[#FCFCFB]">
      <label className="flex items-center gap-2.5 cursor-pointer select-none">
        <input
          type="checkbox"
          className="w-4 h-4 rounded border-[#D1D5DB] text-[#DC2626] focus:ring-[#DC2626]/20"
          checked={bookings.length > 0 && bookings.every((b) => selectedIds.has(b.id))}
          onChange={(e) => {
            const checked = e.target.checked
            setSelectedIds((prev) => {
              const next = new Set(prev)
              for (const b of bookings) {
                if (checked) next.add(b.id)
                else next.delete(b.id)
              }
              return next
            })
          }}
         autoComplete="off"/>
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

  {/* ===== List ===== */}
 {loading ? (
 <div className="flex items-center justify-center py-24">
 <div className="flex flex-col items-center gap-4">
 <div className="w-11 h-11 border-[3px] border-[#FECACA] border-t-[#DC2626] rounded-full animate-spin shadow-sm"></div>
 <span className="text-sm text-[#62666D] font-medium">جاري تحميل الحجوزات...</span>
 </div>
 </div>
 ) : bookings.length === 0 ? (
 <div className="flex flex-col items-center justify-center py-20 text-[#62666D]">
 <div className="w-20 h-20 rounded-3xl bg-white border border-[#E7E8EA] shadow-sm flex items-center justify-center mb-5">
 <FaBoxOpen className="text-3xl text-[#D4D6DA]" />
 </div>
 <p className="font-bold text-[#111214]">لا توجد حجوزات</p>
 <p className="text-xs text-[#62666D] mt-1">لم يتم العثور على حجوزات تطابق البحث الحالي</p>
 </div>
 ) : (
 <>
 <div>
{bookings.map((booking) => {
  const meta = STATUS_META[booking.status] || STATUS_META.new
  const warrantyYears = booking.warranty_start_date && booking.warranty_end_date
  ? yearsFromDates(booking.warranty_start_date, booking.warranty_end_date)
  : 0
  const serviceNames = bookingServiceNames(booking)
  const grandTotal = bookingGrandTotal(booking)
  const invoice = booking.linked_invoice
  const invoiceTotal = Number(invoice?.total) || 0
  const paidAmount = Number(invoice?.paid_amount) || 0
  const displayTotal = invoice ? invoiceTotal || grandTotal : grandTotal
  const isFullyPaid = !!invoice && (invoice.status === 'paid' || (invoiceTotal > 0 && paidAmount >= invoiceTotal))
  const isPartiallyPaid = !!invoice && !isFullyPaid && (invoice.status === 'partially_paid' || paidAmount > 0)
  const totalTone = isFullyPaid
    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
    : isPartiallyPaid
      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]'
      : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
  const totalBadge = displayTotal > 0 ? (
  <span className={`flex items-center rounded-lg border px-2 py-0.5 font-black text-[12px] ${totalTone}`} dir="rtl">
  <span dir="ltr">{displayTotal.toLocaleString('en-US')} ر.س</span>
  </span>
  ) : null
  return (
 <div
 key={booking.id}
 className="group relative px-4 sm:px-5 py-4 transition-colors hover:bg-[#FCFCFB] border-b border-[#F0F0EE] last:border-b-0"
 >
 <div className="flex items-center gap-4">
 {isSuperAdmin && (
   <label className="shrink-0 flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
     <input
       type="checkbox"
       className="w-4 h-4 rounded border-[#D1D5DB] text-[#DC2626] focus:ring-[#DC2626]/20 cursor-pointer"
       checked={selectedIds.has(booking.id)}
       onChange={() => {
         setSelectedIds((prev) => {
           const next = new Set(prev)
           if (next.has(booking.id)) next.delete(booking.id)
           else next.add(booking.id)
           return next
         })
       }}
      autoComplete="off"/>
   </label>
 )}
 <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border border-black/[0.04] ${meta.iconBg} ${meta.iconColor} group-hover:scale-105 transition-transform duration-200`}>
 {meta.icon}
 </div>
 <div className="flex-1 min-w-0">
  <div className="flex items-center gap-2 flex-wrap">
  <h4 className="text-[17px] font-bold text-[#111214] truncate">
  {booking.customer?.full_name || 'عميل'}
  </h4>
  {statusBadge(booking.status)}
  {booking.linked_invoice?.invoice_number && (
  <span className="inline-flex items-center gap-1 text-[10px] font-black text-[#2563EB] bg-[#EFF6FF] border border-[#BFDBFE] rounded-full px-2 py-0.5">
  <FaFileInvoiceDollar className="text-[9px]" />
  {booking.linked_invoice.invoice_number}
  </span>
  )}
  {totalBadge}
  </div>
 <div className="flex items-center gap-x-3 gap-y-1 mt-2 text-[14px] text-[#62666D] font-semibold flex-wrap">
 {booking.customer?.phone && (
 <span className="flex items-center gap-1.5 font-bold" dir="ltr">
 <FaPhone className="text-[#059669] text-[10px]" />
 {booking.customer.phone}
 </span>
 )}
 {booking.vehicle && (
 <span className="flex items-center gap-1.5 font-bold">
 <FaCar className="text-[#62666D] text-[10px]" />
 {booking.vehicle.make} {booking.vehicle.model}
 </span>
 )}
  {serviceNames.length > 0 && (
  <span className="flex items-center gap-1.5 font-bold min-w-0">
  <FaWrench className="text-[#62666D] text-[10px] shrink-0" />
  <span className="min-w-0 break-words">{serviceNames[0]}</span>
  {(booking.booking_items?.length || 0) > 0 && (
  <button
  type="button"
  onClick={(e) => {
  e.stopPropagation()
  setExpandedBookingItems(prev => {
  const next = new Set(prev)
  if (next.has(booking.id)) next.delete(booking.id)
  else next.add(booking.id)
  return next
  })
  }}
  className="flex items-center gap-1 text-[#62666D] text-[10px] font-bold hover:text-[#111214] transition-colors"
  >
  <FaChevronDown className={`text-[9px] transition-transform duration-200 ${expandedBookingItems.has(booking.id) ? 'rotate-180' : ''}`} />
  <span dir="ltr">+{booking.booking_items?.length}</span> إضافية
  </button>
  )}
  </span>
  )}
{(booking.status === 'new' && !booking.created_by_name && booking.preferred_date) ? (
   <span className="flex items-center gap-1 rounded-lg bg-[#FFF5F5] border border-[#FECACA] px-2 py-0.5 font-black text-[11px] text-[#DC2626]">
   <FaCalendarAlt className="text-[10px]" />
   الزيارة المفضلة: <DateDisplay date={booking.preferred_date} />
   </span>
   ) : (
   <span className="flex items-center gap-1.5 font-bold">
   <FaClock className="text-[#62666D] text-[10px]" />
   <DateDisplay date={booking.created_at} />
   </span>
   )}
  {(booking.referral || booking.source === 'referral') && (
  <span className="flex items-center gap-1.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 font-black text-[11px] text-[#B45309]" title={booking.referral?.dealer_name ? `الوكيل: ${booking.referral.dealer_name}` : 'إحالة'}>
  <FaHandshake className="text-[10px]" />
  إحالة {booking.referral && <span dir="ltr">{booking.referral.referral_code}</span>}
  {booking.referral?.dealer_name ? ` · ${booking.referral.dealer_name}` : ''}
  </span>
  )}
  {booking.created_by_name ? (
  <span className="flex items-center gap-1.5 font-bold">
  <FaUserTag className="text-[#059669] text-[10px]" />
  {booking.created_by_name}
  </span>
  ) : booking.source === 'online' ? (
  <span className="flex items-center gap-1.5 font-bold">
  <FaGlobe className="text-[#62666D] text-[10px]" />
  عبر الموقع
  </span>
  ) : null}
  </div>
 </div>

 <div className="flex items-center gap-2 shrink-0">
 {canUpdate && getAvailableStatuses(booking).length > 0 && (
 <div className="relative" data-status-dropdown>
 <button
 type="button"
 onClick={() => setActiveStatusDropdown(activeStatusDropdown === booking.id ? null : booking.id)}
 className="h-9 px-3 bg-[#F7F7F5] hover:bg-[#111214] hover:text-white border border-[#E7E8EA] text-[#111214] rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5"
 >
 <FaExchangeAlt className="text-[10px]" />
 <span className="hidden sm:inline">تغيير</span>
 <FaChevronDown className={`text-[8px] transition-transform duration-200 ${activeStatusDropdown === booking.id ? 'rotate-180' : ''}`} />
 </button>
 {activeStatusDropdown === booking.id && (
 <div className="absolute top-full left-0 mt-2 z-50 bg-white border border-[#E7E8EA] rounded-2xl shadow-2xl shadow-black/10 min-w-[190px] py-1.5 animate-fadeIn overflow-hidden">
 <div className="px-3.5 py-2 text-[10px] font-bold text-[#62666D] bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center gap-1.5">
 <FaExchangeAlt className="text-[9px]" />
 تغيير الحالة إلى
 </div>
 {getAvailableStatuses(booking).map((nextStatus) => {
 const cfg = STATUS_CONFIG[nextStatus]
 return (
 <button
 key={nextStatus}
 onClick={() => { setActiveStatusDropdown(null); handleStatusUpdate(booking.id, nextStatus) }}
 disabled={updatingStatus === booking.id}
 className={`w-full text-right px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 hover:bg-[#F7F7F5] transition-all disabled:opacity-50 ${cfg.color}`}
 >
 <span className="w-2 h-2 rounded-full bg-current opacity-60 shrink-0"></span>
 {cfg.label}
 {updatingStatus === booking.id && <FaSpinner className="animate-spin mr-auto text-[10px]" />}
 </button>
 )
 })}
 </div>
 )}
 </div>
 )}
 <button
 onClick={() => handleViewBooking(booking)}
 title="عرض التفاصيل"
 className="w-9 h-9 rounded-xl bg-[#F7F7F5] hover:bg-[#DC2626] hover:text-white border border-[#E7E8EA] text-[#111214] transition-all duration-200 flex items-center justify-center"
 >
 <FaEye className="text-[13px]" />
 </button>
 {isSuperAdmin && (
 <button
 onClick={() => { setDeleteTarget(booking); setDeleteError('') }}
 title="حذف الحجز"
 className="w-9 h-9 rounded-xl bg-[#FEF2F2] hover:bg-[#DC2626] hover:text-white border border-[#FECACA] text-[#DC2626] transition-all duration-200 flex items-center justify-center"
 >
<FaTrash className="text-[13px]" />
  </button>
  )}
  </div>
  </div>

  {expandedBookingItems.has(booking.id) && booking.booking_items && booking.booking_items.length > 0 && (
  <div className="mt-3 pt-3 border-t border-[#F1F2F3] space-y-1 ps-6">
    {booking.service && (
    <div className="flex items-center justify-between text-xs bg-[#FBFBFA] border border-[#F1F2F3] rounded-lg px-3 py-1.5">
      <span className="text-[#4B4F55] font-bold">{booking.service_name_snapshot || booking.service.name}</span>
      <span className="text-[#111214] font-black" dir="ltr">{Number(booking.service.base_price || 0).toLocaleString('en-US')} ر.س</span>
    </div>
    )}
    {booking.booking_items.map(item => {
      const itemService = Array.isArray(item.service) ? item.service?.[0] : item.service
      return (
      <div key={item.id} className="flex items-center justify-between text-xs bg-[#FBFBFA] border border-[#F1F2F3] rounded-lg px-3 py-1.5">
        <span className="text-[#4B4F55] font-bold">{item.service_name_snapshot || itemService?.name || 'خدمة إضافية'}</span>
        <span className="text-[#111214] font-black" dir="ltr">{Number(item.total).toLocaleString('en-US')} ر.س</span>
      </div>
      )
    })}
  </div>
  )}

  {booking.status === 'completed' && (
  <div className="mt-3 pt-3 border-t border-[#F1F2F3]">
  <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap">
{booking.warranty_start_date && booking.warranty_end_date ? (
  <>
  <span className="text-[#B45309] font-black text-xs flex items-center gap-1.5">
  <FaShieldAlt className="text-[13px]" />
  ضمان: {warrantyYears === 1 ? 'سنة واحدة' : warrantyYears === 2 ? 'سنتان' : `${warrantyYears} سنوات`}
  </span>
  <span className="h-4 w-px bg-[#E7E8EA]"></span>
  <span className="text-[#62666D] font-bold text-xs flex items-center gap-1.5">
  <FaCalendarAlt className="text-[#B45309] text-[11px]" />
  من {toArabicDate(booking.warranty_start_date)}
  </span>
  <span className="h-4 w-px bg-[#E7E8EA]"></span>
  <span className="text-[#62666D] font-bold text-xs flex items-center gap-1.5">
  <FaClock className="text-[#B45309] text-[11px]" />
  إلى {toArabicDate(booking.warranty_end_date)}
  </span>
  </>
  ) : (
  <span className="text-[#62666D] font-black text-xs flex items-center gap-1.5">
  <FaShieldAlt className="text-[#9CA1A6] text-[12px]" />
  ضمان: لا يوجد
  </span>
  )}
  {booking.linked_invoice && (
  <>
  <span className="h-4 w-px bg-[#E7E8EA]"></span>
  <button
  onClick={() => handleOpenInvoice(booking.linked_invoice?.id)}
  className="flex items-center gap-1.5 text-xs font-bold text-[#2563EB] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-2.5 py-1 hover:bg-[#DBEAFE] transition-all"
  >
  <FaFileInvoiceDollar className="text-[11px]" />
  عرض الفاتورة
  </button>
  </>)}
  </div>
  </div>
  )}
  </div>
  )
  })}
  </div>

 {/* ===== Pagination ===== */}
 {pagination && pagination.total > 0 && (
 <div className="flex items-center justify-between px-5 py-4 border-t border-[#E7E8EA] bg-[#FCFCFB] rounded-b-2xl gap-3">
 <span className="text-xs text-[#62666D] font-semibold">
 <span className="font-black text-[#111214]">{pagination.total}</span> نتيجة · صفحة <span className="font-black text-[#111214]">{pagination.page}</span> من {pagination.totalPages}
 </span>
 <div className="flex items-center gap-2">
 <button
 onClick={() => setPage(p => Math.max(1, p - 1))}
 disabled={page <= 1}
 className="h-9 px-4 bg-white hover:bg-[#111214] hover:text-white border border-[#E7E8EA] text-[#111214] rounded-xl text-xs font-bold transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:text-[#111214] flex items-center gap-1.5"
 >
 <FaChevronRight className="text-[10px]" />
 السابق
 </button>
 <button
 onClick={() => setPage(p => Math.min(totalPages, p + 1))}
 disabled={page >= totalPages}
 className="h-9 px-4 bg-white hover:bg-[#111214] hover:text-white border border-[#E7E8EA] text-[#111214] rounded-xl text-xs font-bold transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:text-[#111214] flex items-center gap-1.5"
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

  {/* ===== Detail Modal ===== */}
 {viewingBooking && (
 <div
 role="presentation"
 className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
 onClick={() => setViewingBooking(null)}
 >
 <div
 role="dialog"
 aria-modal="true"
 aria-label="تفاصيل الحجز"
 className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] overflow-hidden flex flex-col"
 onClick={e => e.stopPropagation()}
 >

 <div className="sticky top-0 z-10 bg-white border-b border-[#E7E8EA] px-5 sm:px-6 py-4 flex items-center justify-between">
 <div className="flex items-center gap-3">
 <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center shrink-0">
 <FaCalendarAlt className="text-[#DC2626] text-sm" />
 </div>
 <div>
 <h3 className="text-base font-bold text-[#111214] leading-tight">تفاصيل الحجز</h3>
 <p className="text-[10px] text-[#9A9DA3] font-medium mt-0.5">{viewingBooking.customer?.full_name || 'عميل'}</p>
 </div>
 </div>
 <div className="flex items-center gap-1">
 {isSuperAdmin && (
 <button
 onClick={() => { setDeleteTarget(viewingBooking); setDeleteError('') }}
 className="text-[#DC2626] hover:bg-[#FEF2F2] p-2.5 rounded-xl transition-all"
 title="حذف الحجز"
 >
 <FaTrash className="text-sm" />
 </button>
 )}
 <button onClick={() => setViewingBooking(null)} className="text-[#62666D] hover:text-[#111214] hover:bg-[#F7F7F5] p-2.5 rounded-xl transition-all">
 <FaTimes className="text-sm" />
 </button>
 </div>
 </div>

{loadingDetail ? (
  <div className="flex items-center justify-center py-24">
  <div className="w-9 h-9 border-[3px] border-[#FECACA] border-t-[#DC2626] rounded-full animate-spin"></div>
  </div>
  ) : (
  <>
  {/* ملف الحجز */}
  <div className="px-5 sm:px-6 pt-5">
  <div className="flex items-center gap-4">
  <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#FEF2F2] to-[#FEE2E2] border border-[#FECACA] flex items-center justify-center shrink-0">
  <span className="text-lg font-black text-[#DC2626]">
  {(viewingBooking.customer?.full_name || 'عميل').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('')}
  </span>
  </div>
  <div className="min-w-0 flex-1">
  <div className="flex items-center gap-x-2.5 gap-y-2 flex-wrap">
  <h4 className="text-lg font-black text-[#111214] truncate">{viewingBooking.customer?.full_name || 'عميل'}</h4>
  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold ${STATUS_CONFIG[viewingBooking.status]?.bg || 'bg-[#F1F2F3] border-[#E7E8EA]'} ${STATUS_CONFIG[viewingBooking.status]?.color || 'text-[#62666D]'}`}>
  <span className="w-1.5 h-1.5 rounded-full bg-current" />
  {STATUS_CONFIG[viewingBooking.status]?.label || viewingBooking.status}
  </span>
  </div>
  <p className="text-[11px] text-[#62666D] font-medium mt-1 truncate">
  {viewingBooking.service_name_snapshot || viewingBooking.service?.name || 'خدمة'}، حجز بتاريخ <DateDisplay date={viewingBooking.created_at} />
  </p>
  </div>
  </div>
  </div>

  {/* حالة الحجز */}
  <div className="px-5 sm:px-6 pt-3">
  <div className={`rounded-2xl border-2 ${STATUS_CONFIG[viewingBooking.status]?.bg || 'bg-[#F1F2F3] border-[#E7E8EA]'} ${STATUS_CONFIG[viewingBooking.status]?.color || 'text-[#62666D]'} px-4 py-4 flex items-center justify-between gap-3 shadow-sm`}>
  <div>
  <p className="text-[11px] font-bold tracking-wide opacity-70">حالة الحجز</p>
  <p className="text-xl font-black mt-1.5 flex items-center gap-2.5">
  <span className="w-2.5 h-2.5 rounded-full bg-current animate-pulse"></span>
  {STATUS_CONFIG[viewingBooking.status]?.label || viewingBooking.status}
  </p>
  </div>
  <div className="w-12 h-12 rounded-2xl bg-white/70 border border-current/20 flex items-center justify-center text-2xl shadow-sm">
  {statusIcon(viewingBooking.status)}
  </div>
  </div>
  </div>

  {/* Sections */}
 <div className="flex-1 min-h-0 px-5 sm:px-6 py-5 space-y-4 overflow-y-auto overscroll-contain">
 <div className="rounded-2xl border border-[#E7E8EA] overflow-hidden">
 <div className="px-4 py-2.5 bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center gap-2">
 <FaUser className="text-[#DC2626] text-xs" />
 <h4 className="text-sm font-bold text-[#111214]">بيانات العميل</h4>
 </div>
 <div className="px-4 py-3 space-y-2.5">
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">الاسم:</span>
 <span className="text-[#111214] font-bold">{viewingBooking.customer?.full_name || '---'}</span>
 </div>
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">الجوال:</span>
 <span className="text-[#111214] font-bold" dir="ltr">{viewingBooking.customer?.phone || '---'}</span>
 </div>
 {viewingBooking.customer?.email && (
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">البريد:</span>
 <span className="text-[#111214] font-bold break-all" dir="ltr">{viewingBooking.customer.email}</span>
 </div>
 )}
 </div>
 </div>

 <div className="rounded-2xl border border-[#E7E8EA] overflow-hidden">
 <div className="px-4 py-2.5 bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center gap-2">
 <FaCar className="text-[#DC2626] text-xs" />
 <h4 className="text-sm font-bold text-[#111214]">بيانات السيارة</h4>
 </div>
 <div className="px-4 py-3 space-y-2.5">
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">المركبة:</span>
 <span className="text-[#111214] font-bold">{viewingBooking.vehicle?.make} {viewingBooking.vehicle?.model}</span>
 </div>
 {viewingBooking.vehicle?.year && (
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">السنة:</span>
 <span className="text-[#111214] font-bold" dir="ltr">{viewingBooking.vehicle.year}</span>
 </div>
 )}
 {viewingBooking.vehicle?.color && (
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">اللون:</span>
 <span className="text-[#111214] font-bold">{viewingBooking.vehicle.color}</span>
 </div>
 )}
 {viewingBooking.vehicle?.plate_number && (
 <div className="pt-1.5">
 <div className="rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-4 py-3.5">
 <p className="text-[10px] font-bold text-[#9A9DA3] text-center mb-2.5">رقم اللوحة</p>
 <div className="flex justify-center">
 <SaudiPlate plate={viewingBooking.vehicle.plate_number} />
 </div>
 </div>
 </div>
 )}
 </div>
 </div>

 <div className="rounded-2xl border border-[#E7E8EA] overflow-hidden">
 <div className="px-4 py-2.5 bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center gap-2">
 <FaCalendarAlt className="text-[#DC2626] text-xs" />
 <h4 className="text-sm font-bold text-[#111214]">تفاصيل الحجز</h4>
 </div>
 <div className="px-4 py-3 space-y-2.5">
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">الخدمة:</span>
 <span className="text-[#111214] font-bold">{viewingBooking.service_name_snapshot || viewingBooking.service?.name || '---'}</span>
 </div>
 {viewingBooking.service?.base_price && (
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">السعر:</span>
 <span className="text-[#DC2626] font-bold" dir="ltr">{viewingBooking.service.base_price.toLocaleString('en-US')} ر.س</span>
 </div>
 )}
{/* Workshop appointment (available for every status) */}
<div className="rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] p-3.5 space-y-2">
  <div className="flex items-center justify-between gap-2 flex-wrap">
    <span className="flex items-center gap-1.5 text-sm font-black text-[#111214]">
      <FaCalendarCheck className="text-[#DC2626] text-xs" />
      موعد الحضور
    </span>
    {canUpdate && (
    <button
      type="button"
      onClick={() => openAppointment(viewingBooking.id, 'edit')}
      className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#E7E8EA] hover:border-[#DC2626]/40 hover:text-[#DC2626] px-3 py-1.5 text-xs font-bold text-[#62666D] transition-colors"
    >
      <FaCalendarAlt className="text-[11px]" />
      {viewingBooking.preferred_date ? 'تعديل الموعد' : 'تحديد الموعد'}
    </button>
    )}
  </div>
  {viewingBooking.preferred_date ? (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
    <span className="text-[#4B4F55] font-bold">التاريخ: <span className="text-[#111214] font-black"><DateDisplay date={viewingBooking.preferred_date} /></span></span>
    {viewingBooking.preferred_time && (
    <span className="text-[#4B4F55] font-bold">الوقت: <span className="text-[#111214] font-black" dir="ltr">{String(viewingBooking.preferred_time).slice(0, 5)}</span></span>
    )}
  </div>
  ) : (
  <p className="text-[#62666D] text-xs">لا يوجد موعد محدد لهذا الحجز بعد</p>
  )}
</div>

<div className="flex justify-between text-[16px]">
  <span className="text-[#4B4F55] font-bold">المصدر:</span>
  <span className="text-[#111214] font-bold flex items-center gap-1.5">
  <FaUserTag className="text-[#62666D] text-[10px]" />
  {viewingBooking.source === 'online' ? 'أونلاين' : viewingBooking.source || '---'}
  </span>
  </div>
  {viewingBooking.referral && (
  <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-3.5 space-y-2 text-sm">
  <div className="flex items-center justify-between gap-2">
  <span className="flex items-center gap-1.5 font-black text-[#B45309]"><FaHandshake className="text-xs" /> حجز من إحالة</span>
  <span className="font-black text-[#111214]" dir="ltr">{viewingBooking.referral.referral_code}</span>
  </div>
  {viewingBooking.referral.dealer_name && (
  <div className="flex justify-between text-xs"><span className="text-[#4B4F55] font-bold">الوكيل:</span><span className="font-bold text-[#111214]">{viewingBooking.referral.dealer_name}</span></div>
  )}
  {(viewingBooking.referral.vin || viewingBooking.referral.size || viewingBooking.referral.car_make) && (
  <div className="flex flex-wrap gap-1.5 pt-1">
  {viewingBooking.referral.vin && <span className="bg-white border border-[#FDE68A] rounded-lg px-2 py-1 text-[11px] font-bold text-[#62666D]">الرقم التسلسلي: <span dir="ltr">{viewingBooking.referral.vin}</span></span>}
  {viewingBooking.referral.size && <span className="bg-white border border-[#FDE68A] rounded-lg px-2 py-1 text-[11px] font-bold text-[#62666D]">الحجم: {viewingBooking.referral.size === 'small' ? 'صغير' : viewingBooking.referral.size === 'large' ? 'كبير' : 'متوسط'}</span>}
  {[viewingBooking.referral.car_make, viewingBooking.referral.car_model, viewingBooking.referral.car_year, viewingBooking.referral.car_color].filter(Boolean).join(' ') && (
  <span className="bg-white border border-[#FDE68A] rounded-lg px-2 py-1 text-[11px] font-bold text-[#62666D]">
  {[viewingBooking.referral.car_make, viewingBooking.referral.car_model, viewingBooking.referral.car_year, viewingBooking.referral.car_color].filter(Boolean).join(' ')}
  </span>
  )}
  </div>
  )}
  </div>
  )}
  {viewingBooking.created_by_name && (
  <div className="flex justify-between text-[16px]">
  <span className="text-[#4B4F55] font-bold">تم الحجز بواسطة:</span>
  <span className="text-[#111214] font-bold flex items-center gap-1.5">
  <FaUser className="text-[#059669] text-[12px]" />
  {viewingBooking.created_by_name}
  </span>
  </div>
  )}
 <div className="flex justify-between text-[16px]">
 <span className="text-[#4B4F55] font-bold">تاريخ الإنشاء:</span>
 <span className="text-[#111214] font-bold"><DateDisplay date={viewingBooking.created_at} /></span>
 </div>
 {viewingBooking.customer_notes && (
 <div className="text-sm pt-1 border-t border-[#F1F2F3]">
 <span className="text-[#4B4F55] font-bold">ملاحظات العميل:</span>
 <p className="text-[#111214] mt-1.5 bg-[#FBFBFA] border border-[#F1F2F3] rounded-xl p-3 text-sm leading-relaxed">{viewingBooking.customer_notes}</p>
 </div>
 )}
 </div>
 </div>

{canUpdate && viewingBooking.status === 'cancelled' && (
 <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5]/50 overflow-hidden">
 <div className="px-4 py-3.5">
 <div className="flex items-center justify-between gap-3 flex-wrap">
 <span className="text-xs font-bold text-[#059669]">استرجاع الحجز</span>
 <button
 onClick={() => handleStatusUpdate(viewingBooking.id, cancelRevertTarget(viewingBooking))}
 disabled={updatingStatus === viewingBooking.id}
 className="px-3.5 py-2 rounded-xl text-xs font-bold border transition-all duration-200 hover:scale-105 disabled:opacity-50 bg-white border-[#A7F3D0] text-[#059669] shadow-sm"
 >
 {updatingStatus === viewingBooking.id ? <FaSpinner className="animate-spin inline" /> : null}
 {' '}إلغاء الإلغاء، {STATUS_CONFIG[cancelRevertTarget(viewingBooking)]?.label || 'جديد'}
 </button>
 </div>
<p className="text-[10px] text-[#059669]/80 mt-2">يُرجِع الحجز للحالة التي كانت قبل الإلغاء.</p>
  </div>
  </div>
  )}

  {viewingBooking.status === 'completed' && (
  <div className="rounded-2xl border border-[#E7E8EA] overflow-hidden">
  <div className="px-4 py-2.5 bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center justify-between gap-2">
  <div className="flex items-center gap-2">
  <FaCheckCircle className="text-[#059669] text-xs" />
  <h4 className="text-sm font-bold text-[#111214]">الخدمات المقدمة</h4>
  </div>
  {viewingBooking.linked_invoice && (
  <button onClick={() => handleOpenInvoice()} className="flex items-center gap-1.5 text-xs font-bold text-[#2563EB] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-2.5 py-1.5 hover:bg-[#DBEAFE] transition-all">
  <FaFileInvoiceDollar className="text-[11px]" />
  عرض الفاتورة
  </button>
  )}
  </div>
  <div className="px-4 py-3 space-y-2.5">
  {[
  ...(viewingBooking.service ? [{ key: 'main', name: viewingBooking.service_name_snapshot || viewingBooking.service.name, price: viewingBooking.service.base_price, total: viewingBooking.service.base_price, qty: 1 }] : []),
  ...(viewingBooking.booking_items || []).map(i => ({ key: i.id, name: i.service_name_snapshot || i.service?.name || 'خدمة إضافية', price: Number(i.unit_price), total: Number(i.total), qty: Number(i.quantity) })),
  ].map(s => (
  <div key={s.key} className="flex items-center justify-between gap-2 text-[14px] bg-[#FBFBFA] border border-[#F1F2F3] rounded-xl px-3 py-2.5">
  <div className="flex items-center gap-2 min-w-0">
  <FaWrench className="text-[#059669] text-[11px] shrink-0" />
  <span className="text-[#111214] font-bold truncate">{s.name}</span>
  {s.qty > 1 && <span className="text-[#62666D] text-xs font-bold shrink-0">× {s.qty}</span>}
  </div>
  <span className="text-[#DC2626] font-bold shrink-0" dir="ltr">{s.total.toLocaleString('en-US')} ر.س</span>
  </div>
  ))}
  <div className="flex justify-between text-[16px] px-1">
  <span className="text-[#4B4F55] font-bold">تاريخ الخدمة:</span>
  <span className="text-[#111214] font-bold"><DateDisplay date={(viewingBooking.warranty_start_date || viewingBooking.service_date || viewingBooking.created_at.slice(0, 10))} /></span>
  </div>

  <div className="border-t border-[#F1F2F3] pt-3">
  <div className="flex items-center justify-between gap-2 px-1">
  <span className="text-[#4B4F55] font-bold flex items-center gap-1.5"><FaShieldAlt className="text-[#059669]" /> الضمان:</span>
  {canManage && (
  <button onClick={() => { setWarrantyStart(viewingBooking.warranty_start_date || ''); setWarrantyEnd(viewingBooking.warranty_end_date || ''); setWarrantyYears(yearsFromDates(viewingBooking.warranty_start_date || '', viewingBooking.warranty_end_date || '')); setWarrantyEditing(v => !v) }} className="text-xs font-bold text-[#2563EB] flex items-center gap-1 hover:text-[#1D4ED8] transition-all">
  <FaEdit /> {warrantyEditing ? 'إغلاق' : 'تعديل'}
  </button>
  )}
  </div>

  {warrantyEditing ? (
  <div className="mt-2.5 space-y-3">
  <div>
  <DatePicker
    label="بداية الضمان"
    value={warrantyStart}
    onChange={handleWarrantyStartChange}
    placeholder="اضغط لاختيار التاريخ"
  />
  </div>
  <div>
  <label className="text-xs font-bold text-[#62666D] mb-1 block text-center">مدة الضمان</label>
  <div className="flex items-center justify-center gap-1 bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl px-2 pt-3 pb-8">
  <button type="button" onClick={() => handleWarrantyYearsChange(Math.max(1, warrantyYears - 1))} disabled={warrantyYears <= 1} title="السنة السابقة" className="w-8 h-8 flex items-center justify-center rounded-full bg-white border border-[#E7E8EA] text-[#62666D] shadow-sm hover:text-[#DC2626] disabled:opacity-25 transition-all">
  <FaChevronRight className="text-[10px]" />
  </button>
  {[-2, -1, 0, 1, 2].map(offset => {
    const val = warrantyYears + offset
    if (val < 1 || val > 10) return null
    const dist = Math.abs(offset)
    return (
    <button
    key={val}
    type="button"
    onClick={() => handleWarrantyYearsChange(val)}
    className={`relative flex flex-col items-center justify-center rounded-full transition-all duration-300 ${dist === 0 ? 'w-16 h-16 bg-gradient-to-br from-[#DC2626] to-[#9B1B30] text-white shadow-lg shadow-red-500/30 scale-110' : dist === 1 ? 'w-10 h-10 text-[#4B4F55] opacity-60' : 'w-8 h-8 text-[#9CA1A6] opacity-25'}`}
    >
    <span className={dist === 0 ? 'text-xl font-black leading-none' : 'text-xs font-bold leading-none'}>{val}</span>
    </button>
    )
  })}
  <button type="button" onClick={() => handleWarrantyYearsChange(Math.min(10, warrantyYears + 1))} disabled={warrantyYears >= 10} title="السنة التالية" className="w-8 h-8 flex items-center justify-center rounded-full bg-white border border-[#E7E8EA] text-[#62666D] shadow-sm hover:text-[#DC2626] disabled:opacity-25 transition-all">
  <FaChevronLeft className="text-[10px]" />
  </button>
  </div>
  <p className="text-center mt-1 text-sm font-black text-[#DC2626]">{warrantyYears} {warrantyYears === 1 ? 'سنة' : warrantyYears === 2 ? 'سنتان' : 'سنوات'}</p>
  </div>
  <div>
  <label className="text-xs font-bold text-[#62666D] mb-1 block">نهاية الضمان</label>
  <div className="w-full bg-[#F7F7F5] border border-[#E7E8EA] rounded-xl px-3 py-2.5 flex items-center justify-between select-none">
  <span className="flex items-center gap-2 text-sm text-[#111214] font-bold">
  <FaCalendarAlt className="text-[#DC2626]/70 text-xs" />
  {formatEndDisplay(warrantyEnd)}
  </span>
  <span className="flex items-center gap-1 text-[10px] font-bold text-[#62666D]"><FaCheck className="text-[#059669] text-[9px]" /> تلقائياً</span>
  </div>
  </div>
  <div className="flex gap-2">
  <button onClick={handleSaveWarranty} disabled={savingWarranty} className="flex-1 bg-gradient-to-br from-[#DC2626] to-[#9B1B30] text-white rounded-xl px-3 py-2 text-sm font-bold flex items-center justify-center gap-2 hover:from-[#9B1B30] hover:to-[#7A1526] disabled:opacity-60 transition-all">
  {savingWarranty ? <FaSpinner className="animate-spin" /> : <FaCheck />} حفظ الضمان
  </button>
  <button onClick={() => setWarrantyEditing(false)} className="px-3 py-2 rounded-xl text-sm font-bold border border-[#E7E8EA] text-[#62666D] hover:bg-[#F7F7F5] transition-all">إلغاء</button>
  </div>
  </div>
  ) : (
  <div className="mt-1.5 px-1">
  {viewingBooking.warranty_start_date && viewingBooking.warranty_end_date ? (
  <span className="text-[#111214] font-bold text-[15px]">
  من <DateDisplay date={viewingBooking.warranty_start_date} /> إلى <DateDisplay date={viewingBooking.warranty_end_date} />
  </span>
  ) : (
  <span className="text-[#62666D] text-sm font-medium">لا يوجد ضمان مسجل لهذا الحجز{canManage ? '، اضغط تعديل لإضافته' : ''}</span>
  )}
  </div>
  )}
  </div>
  </div>
  </div>
  )}

  {viewingBooking.status_history && viewingBooking.status_history.length > 0 && (
 <div className="rounded-2xl border border-[#E7E8EA] overflow-hidden">
 <div className="px-4 py-2.5 bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center gap-2">
 <FaHistory className="text-[#DC2626] text-xs" />
 <h4 className="text-sm font-bold text-[#111214]">سجل الحالة</h4>
 </div>
 <div className="px-4 py-3.5 space-y-2.5">
 {viewingBooking.status_history.map((h) => (
 <div key={h.id} className="flex items-center gap-2.5 text-sm bg-[#FBFBFA] border border-[#F1F2F3] rounded-xl px-3 py-2 flex-wrap">
 <span className="font-bold text-[#111214]">{h.changed_by_name || 'النظام'}</span>
 <span className="text-[#9CA1A6]">•</span>
 <span className="text-[#62666D] font-medium">{new Date(h.created_at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</span>
 <span className="text-[#62666D]">→</span>
 {statusBadge(h.new_status)}
 {h.notes && <span className="text-[#62666D]">({h.notes})</span>}
</div>
   ))}
   </div>
   </div>
   )}
   </div>
   </>
   )}
   </div>
   </div>
   )}

   {/* ===== Create Modal ===== */}
 {showCreateForm && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={() => setShowCreateForm(false)}>
 <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
 <div className="sticky top-0 z-10 bg-white border-b border-[#E7E8EA] px-6 py-4 flex items-center justify-between">
 <div className="flex items-center gap-3">
 <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#DC2626] to-[#9B1B30] flex items-center justify-center shrink-0">
 <FaCalendarPlus className="text-white" />
 </div>
 <h3 className="font-bold text-[#111214]">حجز جديد</h3>
 </div>
 <button onClick={() => setShowCreateForm(false)} className="text-[#62666D] hover:text-[#111214] hover:bg-[#F7F7F5] p-2.5 rounded-xl transition-all">
 <FaTimes className="text-sm" />
 </button>
 </div>

 <div className="px-6 py-5">
{createNotification?.type === 'success' && (
  <div className="p-3.5 rounded-2xl border text-sm font-bold mb-4 flex items-center gap-2 bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]">
  <FaCheckCircle />
  {createNotification.message}
  </div>
  )}

 <form onSubmit={handleCreateBookingSubmit} className="space-y-4" autoComplete="off">
 <div className="rounded-2xl border border-[#E7E8EA] overflow-hidden">
 <div className="px-4 py-2.5 bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center gap-2">
 <FaUser className="text-[#DC2626] text-xs" />
 <h4 className="text-sm font-bold text-[#111214]">بيانات العميل</h4>
 </div>
 <div className="px-4 py-4 space-y-3">
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1.5 block">اسم العميل *</label>
 <input type="text" value={createFormData.customerName} onChange={e => { const v = e.target.value.replace(/[^a-zA-Z\u0600-\u06FF\u0750-\u077F ]/g, '').slice(0, 40); setCreateFormData(p => ({ ...p, customerName: v })); setCreateErrors(err => ({ ...err, customerName: '' })) }} className={`w-full bg-white border ${createErrors.customerName ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-red-500/10 transition-all`} placeholder="الاسم الكامل"  autoComplete="off"/>
 {createErrors.customerName && <p className="text-[#DC2626] text-xs mt-1.5">{createErrors.customerName}</p>}
 </div>
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1.5 block">رقم الهاتف *</label>
<input type="tel" inputMode="numeric" value={createFormData.customerPhone} onChange={e => { const v = e.target.value.replace(/[^0-9]/g, '').slice(0, 10); setCreateFormData(p => ({ ...p, customerPhone: v })); setCreateErrors(err => ({ ...err, customerPhone: '' })) }} className={`w-full bg-white border ${createErrors.customerPhone ? 'border-[#DC2626] focus:ring-red-500/10' : 'border-[#E7E8EA]'} rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 transition-all`} placeholder="05XXXXXXXX" dir="ltr"  autoComplete="off"/>
  {createErrors.customerPhone ? (
  <p className="text-[#DC2626] text-xs mt-1.5 flex items-center gap-1.5"><FaExclamationTriangle className="shrink-0" /> {createErrors.customerPhone}</p>
  ) : (
  <p className="text-[#9CA1A6] text-[11px] mt-1.5 ps-0.5">يجب أن يتكون رقم الجوال من 10 أرقام ويبدأ بـ 05</p>
  )}
 </div>
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1.5 block">البريد الإلكتروني (اختياري)</label>
 <input type="email" value={createFormData.customerEmail} onChange={e => setCreateFormData(p => ({ ...p, customerEmail: e.target.value }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-red-500/10 transition-all" placeholder="email@example.com" dir="ltr"  autoComplete="off"/>
 </div>
 </div>
 </div>

<div className="rounded-2xl border border-[#E7E8EA] overflow-visible">
 <div className="px-4 py-2.5 bg-[#FBFBFA] border-b border-[#E7E8EA] flex items-center gap-2">
 <FaCalendarAlt className="text-[#DC2626] text-xs" />
 <h4 className="text-xs font-bold text-[#111214]">الخدمات</h4>
 </div>
 <div className="px-4 py-4 space-y-3">
<div>
  <label className="text-xs font-bold text-[#62666D] mb-1.5 block">الخدمات * (اختر خدمة واحدة على الأقل)</label>
  <div className="relative" data-service-menu>
  <button
  type="button"
  onClick={() => { setServiceSearch(''); setServiceMenuOpen(v => !v) }}
  className={`w-full flex items-center gap-2 bg-white border ${createErrors.serviceId ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3.5 py-2.5 text-sm transition-all ${createFormData.serviceIds.length ? 'text-[#111214]' : 'text-[#9CA1A6]'}`}
  >
  <FaWrench className={`text-xs ${createFormData.serviceIds.length ? 'text-[#DC2626]' : 'text-[#9CA1A6]'}`} />
  {createFormData.serviceIds.length > 0
  ? <span className="font-bold">{createFormData.serviceIds.length} {createFormData.serviceIds.length === 1 ? 'خدمة محددة' : 'خدمات محددة'}</span>
  : <span className="font-semibold">اختر الخدمات</span>
  }
  <FaChevronDown className={`ms-auto text-[#9CA1A6] text-[10px] transition-transform duration-200 ${serviceMenuOpen ? 'rotate-180' : ''}`} />
  </button>
  {serviceMenuOpen && (
  <div className="absolute top-full left-0 right-0 z-30 mt-1.5 bg-white border border-[#E7E8EA] rounded-xl shadow-xl shadow-black/10 py-1.5 max-h-64 flex flex-col">
  <div className="px-2 pb-1.5 border-b border-[#F1F2F3] mb-1 shrink-0">
  <div className="flex items-center gap-2 bg-[#F7F7F5] border border-[#E7E8EA] rounded-lg px-2.5 py-1.5">
  <FaSearch className="text-[#9CA1A6] text-[11px]" />
  <input
  value={serviceSearch}
  onChange={e => setServiceSearch(e.target.value)}
  placeholder="ابحث عن خدمة..."
  className="w-full bg-transparent text-sm text-[#111214] focus:outline-none placeholder:text-[#9CA1A6]"
   autoComplete="off"/>
  </div>
  </div>
  <div className="overflow-y-auto">
  {services.filter(s => !serviceSearch.trim() || s.name.toLowerCase().includes(serviceSearch.trim().toLowerCase())).map(s => {
  const isChecked = createFormData.serviceIds.includes(s.id)
  return (
  <button
  key={s.id}
  type="button"
  onClick={() => {
  setCreateFormData(p => ({
  ...p,
  serviceIds: isChecked ? p.serviceIds.filter(id => id !== s.id) : [...p.serviceIds, s.id]
  }))
  setCreateErrors(err => ({ ...err, serviceId: '' }))
  }}
  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm transition-colors ${isChecked ? 'bg-[#FFF5F5]' : 'hover:bg-[#F7F7F5]'}`}
  >
  <div className={`w-5 h-5 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${isChecked ? 'bg-[#DC2626] border-[#DC2626]' : 'border-[#D1D5DB]'}`}>
  {isChecked && <FaCheck className="text-white text-[10px]" />}
  </div>
  <span className={`min-w-0 text-right flex-1 ${isChecked ? 'font-black text-[#111214]' : 'font-bold text-[#4B4F55]'}`}>{s.name}</span>
  {s.base_price ? <span className="text-[#DC2626] font-black shrink-0" dir="ltr">{s.base_price.toLocaleString('en-US')} ر.س</span> : null}
  </button>
  )
  })}
  {services.filter(s => !serviceSearch.trim() || s.name.toLowerCase().includes(serviceSearch.trim().toLowerCase())).length === 0 && (
  <p className="px-3 py-3 text-sm text-[#9CA1A6] font-semibold text-center">لا توجد خدمات مطابقة</p>
  )}
  </div>
  </div>
  )}
  </div>
{createErrors.serviceId && <p className="text-[#DC2626] text-xs mt-1.5">{createErrors.serviceId}</p>}
  </div>
 </div>
 </div>

 <div className="rounded-2xl border border-[#E7E8EA] overflow-hidden">
 <div className="px-4 py-2.5 bg-[#FBFBFA] border-b border-[#E7E8EA]">
 <label className="text-xs font-bold text-[#111214] block">ملاحظات</label>
 </div>
 <div className="px-4 py-4">
 <textarea rows={2} value={createFormData.notes} onChange={e => setCreateFormData(p => ({ ...p, notes: e.target.value }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] transition-all resize-none" placeholder="ملاحظات إضافية..." />
 </div>
 </div>

 <div className="flex gap-3 pt-2">
 <button type="submit" disabled={createSubmitting} className="flex-1 px-4 py-3 bg-gradient-to-br from-[#DC2626] to-[#9B1B30] hover:from-[#9B1B30] hover:to-[#7A1526] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-red-500/25 disabled:opacity-50 disabled:shadow-none flex items-center justify-center gap-2">
 {createSubmitting ? <><FaSpinner className="animate-spin" /> جاري الإنشاء...</> : 'إنشاء الحجز'}
 </button>
<button type="button" onClick={() => setShowCreateForm(false)} className="px-5 py-3 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200">
  إلغاء
  </button>
  </div>
  {createNotification?.type === 'error' && (
  <div className="mt-3 flex items-center justify-center gap-0 rounded-xl border border-[#FFD0D0] bg-gradient-to-l from-[#FFF5F5] to-[#FFF0F0] px-4 py-3">
  <span className="flex items-center gap-2 text-[#DC2626] text-sm font-black">
  <FaExclamationTriangle className="shrink-0" />
  {createNotification.message}
  </span>
  </div>
  )}
  </form>
 </div>
 </div>
 </div>
 )}

 {/* ===== Delete Modal ===== */}
 {(deleteTarget || bulkDeleteOpen) && (
 <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={() => { setDeleteTarget(null); setBulkDeleteOpen(false); setDeleteToken(''); setDeleteError('') }}>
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
 {deleteTarget ? (
   <>
     <p className="text-xs text-[#DC2626] font-bold">العميل: {deleteTarget.customer?.full_name || '---'}</p>
     <p className="text-[10px] text-[#DC2626]/70 mt-0.5">{deleteTarget.vehicle?.make} {deleteTarget.vehicle?.model}</p>
   </>
 ) : (
   <>
     <p className="text-xs text-[#DC2626] font-bold">سيتم حذف {selectedIds.size} حجز محدد</p>
     <p className="text-[10px] text-[#DC2626]/70 mt-0.5">هذا الإجراء يحذف الحجوزات المحددة نهائيًا</p>
   </>
 )}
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
 onKeyDown={e => { if (e.key === 'Enter' && deleteToken.trim()) handleDeleteBooking() }}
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
 onClick={handleDeleteBooking}
 disabled={!deleteToken.trim() || deleteLoading}
 className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#DC2626] to-[#9B1B30] hover:from-[#9B1B30] hover:to-[#7A1526] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-red-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2"
 >
 {deleteLoading ? <><FaSpinner className="animate-spin" /> جاري الحذف...</> : (bulkDeleteOpen && !deleteTarget ? `حذف ${selectedIds.size} حجز نهائياً` : 'حذف نهائياً')}
 </button>
 <button
 onClick={() => { setDeleteTarget(null); setBulkDeleteOpen(false); setDeleteToken(''); setDeleteError('') }}
 className="px-5 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200"
 >
 إلغاء
 </button>
 </div>
 </div>
</div>
  )}
  
  {(invoiceView.loading || invoiceView.data) && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={() => setInvoiceView({ loading: false, data: null })}>
  <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
  <div className="px-5 pt-5 pb-4 bg-gradient-to-l from-[#F9FAFB] to-white border-b border-[#F1F2F3] flex items-center justify-between gap-2">
  <h3 className="text-base font-bold text-[#111214] flex items-center gap-2">
  <div className="w-8 h-8 rounded-xl bg-[#2563EB]/10 flex items-center justify-center">
  <FaFileInvoiceDollar className="text-[#2563EB] text-sm" />
  </div>
  <div>
  <p className="text-sm font-bold text-[#111214]">فاتورة</p>
  {invoiceView.data?.invoice_number && <p className="text-[11px] text-[#62666D] font-semibold">{invoiceView.data.invoice_number}</p>}
  </div>
  </h3>
  <button onClick={() => setInvoiceView({ loading: false, data: null })} className="text-[#62666D] hover:text-[#111214] p-1.5 rounded-lg hover:bg-[#F1F2F3] transition-all">
  <FaTimes className="text-sm" />
  </button>
  </div>
  {invoiceView.loading ? (
  <div className="flex items-center justify-center py-12">
  <FaSpinner className="animate-spin text-[#DC2626]" />
  </div>
  ) : invoiceView.data ? (
  <div className="px-5 py-4 space-y-4 max-h-[65vh] overflow-y-auto">
  {invoiceView.data.status && (
  <div className="flex items-center justify-between">
  <span className="text-xs font-bold text-[#62666D]">حالة الفاتورة</span>
  <span className={`text-[11px] font-black px-2.5 py-1 rounded-full border ${INVOICE_STATUS_CONFIG[invoiceView.data.status]?.bg || 'bg-[#F1F2F3] border-[#E7E8EA]'} ${INVOICE_STATUS_CONFIG[invoiceView.data.status]?.color || 'text-[#62666D]'}`}>
  {INVOICE_STATUS_CONFIG[invoiceView.data.status]?.label || invoiceView.data.status}
  </span>
  </div>
  )}
  <div className="rounded-xl border border-[#F1F2F3] overflow-hidden">
  <div className="bg-[#F9FAFB] px-3 py-1.5 text-[11px] font-bold text-[#62666D]">البنود</div>
  <div className="divide-y divide-[#F1F2F3]">
  {(invoiceView.data.items || []).map(it => (
  <div key={it.id} className="px-3 py-2 flex items-center justify-between gap-2 text-sm">
  <span className="text-[#111214] font-semibold min-w-0 truncate">{it.service?.name || it.description}{it.quantity > 1 ? ` × ${it.quantity}` : ''}</span>
  <span className="text-[#111214] font-black shrink-0" dir="ltr">{it.total.toLocaleString('en-US')} ر.س</span>
  </div>
  ))}
  </div>
  </div>
  <div className="rounded-xl bg-gradient-to-b from-[#FBFBFA] to-white border border-[#F1F2F3] p-3 space-y-1.5">
  <div className="flex items-center justify-between text-sm">
  <span className="text-[#62666D] font-semibold">الإجمالي</span>
  <span className="text-[#111214] font-black" dir="ltr">{invoiceView.data.total.toLocaleString('en-US')} ر.س</span>
  </div>
  {typeof invoiceView.data.paid_amount === 'number' && invoiceView.data.paid_amount > 0 && (
  <div className="flex items-center justify-between text-sm">
  <span className="text-[#62666D] font-semibold">المدفوع</span>
  <span className="text-[#059669] font-black" dir="ltr">{invoiceView.data.paid_amount.toLocaleString('en-US')} ر.س</span>
  </div>
  )}
  {typeof invoiceView.data.paid_amount === 'number' && invoiceView.data.paid_amount > 0 && invoiceView.data.paid_amount < invoiceView.data.total && (
  <div className="flex items-center justify-between text-sm pt-1 border-t border-[#F1F2F3]">
  <span className="text-[#B45309] font-bold">المتبقي</span>
  <span className="text-[#B45309] font-black" dir="ltr">{(invoiceView.data.total - invoiceView.data.paid_amount).toLocaleString('en-US')} ر.س</span>
  </div>
  )}
  </div>
  {invoicePayments.length > 0 && (
  <div className="space-y-2">
  <div className="flex items-center justify-between">
  <span className="text-xs font-bold text-[#62666D]">سجل المدفوعات</span>
  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${invoiceIsPartial ? 'text-[#B45309] bg-[#FFFBEB]' : 'text-[#059669] bg-[#ECFDF5]'}`}>
  {invoiceIsPartial ? 'دفع جزئي' : 'مدفوع بالكامل'}
  </span>
  </div>
  {invoicePayments.length > 1 && invoiceIsPartial ? (
  <div className="rounded-xl border border-[#F1F2F3] overflow-hidden">
  <div className="divide-y divide-[#F1F2F3]">
  {invoicePayments.map((p, idx) => (
  <div key={p.id} className="px-3 py-2.5 text-xs flex items-center justify-between">
  <div>
  <p className="text-[#111214] font-bold">{idx === 0 ? 'الجزء الأول' : idx === invoicePayments.length - 1 ? 'الجزء النهائي' : `الجزء ${idx + 1}`}</p>
  <p className="text-[#62666D] mt-0.5">{PAYMENT_METHOD_LABELS[p.payment_method || ''] || p.payment_method || '—'}</p>
  </div>
  <span className="text-[#111214] font-black" dir="ltr">{Number(p.amount).toLocaleString('en-US')} ر.س</span>
  </div>
  ))}
  </div>
  </div>
  ) : invoicePayments[0]?.payment_method ? (
  <div className="flex items-center justify-between rounded-xl bg-[#F9FAFB] border border-[#F1F2F3] px-3 py-2 text-sm">
  <span className="text-[#62666D] font-semibold">طريقة الدفع</span>
  <span className="text-[#111214] font-black text-xs">{PAYMENT_METHOD_LABELS[invoicePayments[0].payment_method || ''] || invoicePayments[0].payment_method}</span>
  </div>
  ) : null}
  </div>
  )}
  </div>
  ) : null}
  </div>
  </div>
  )}

  {vehiclePrompt && (() => {
   const promptReferral = vehiclePrompt.referral
   const plateLetterMap: Record<string,string> = {A:'ا',B:'ب',J:'ح',D:'د',R:'ر',S:'س',X:'ص',T:'ط',E:'ع',G:'ق',K:'ك',L:'ل',M:'م',N:'ن',H:'هـ',U:'و',V:'ى'}
   const normalizeLetters = (raw: string) => Array.from((raw || '').replace(/[ً-ٰٟ]/g, '')).map(ch => {
     if (/[A-Za-z]/.test(ch)) return plateLetterMap[ch.toUpperCase()] || ''
     if (/[ء-ي]/.test(ch)) return ch
     return ''
   }).filter(Boolean).slice(0, 3).join(' ')
   const normalizeDigits = (raw: string) => (raw || '').replace(/[^0-9]/g, '').slice(0, 4)
   const platePreview = ((vehicleForm.plateLetters || '').trim() + ' ' + (vehicleForm.plateDigits || '').trim()).trim()
   return (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn" onClick={closeVehiclePrompt}>
    <div className="bg-white border border-[#E7E8EA] rounded-3xl w-full max-w-2xl shadow-2xl max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
      <div className="px-6 py-5 border-b border-[#F1F2F3] flex items-start justify-between gap-4 bg-gradient-to-l from-[#FCFCFB] to-white rounded-t-3xl">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#C4121A] flex items-center justify-center shrink-0">
            <FaCar className="text-base" />
          </span>
          <div>
            <h3 className="text-base font-black text-[#111214]">{vehiclePrompt.isReferral ? 'تأكيد بيانات سيارة الشريك' : 'أكمل بيانات السيارة'}</h3>

          </div>
        </div>
        <button onClick={closeVehiclePrompt} aria-label="إغلاق" className="text-[#62666D] hover:text-[#111214] p-2 rounded-xl hover:bg-[#F7F7F5] transition-all shrink-0">
          <FaTimes className="text-sm" />
        </button>
      </div>

      <div className="px-6 py-5 space-y-5">
        {promptReferral && (
          <div className="bg-[#FFFCF5] border border-[#FDE68A] rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-black text-[#B45309]">
                <span className="w-7 h-7 rounded-lg bg-[#FEF3C7] flex items-center justify-center"><FaHandshake className="text-[11px]" /></span>
                <span>بيانات مرسلة من الشريك</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <span className="bg-white border border-[#FDE68A] text-[#92400E] rounded-lg px-2.5 py-1" dir="ltr">{promptReferral.referral_code}</span>
                {promptReferral.dealer_name && <span className="bg-white border border-[#FDE68A] text-[#62666D] rounded-lg px-2.5 py-1">{promptReferral.dealer_name}</span>}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white border border-[#F3E8C7] rounded-xl p-3">
                <p className="text-[10px] font-bold text-[#9A9DA3] mb-1">السيارة</p>
                <p className="text-sm font-bold text-[#111214]">{[promptReferral.car_make, promptReferral.car_model, promptReferral.car_year, promptReferral.car_color].filter(Boolean).join(' ') || '—'}</p>
              </div>
              <div className="bg-white border border-[#F3E8C7] rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[10px] font-bold text-[#9A9DA3]">الرقم التسلسلي</p>
                  <p className="text-sm text-[#111214] tabular-nums" dir="ltr">{promptReferral.vin || '—'}</p>
                </div>
                <div className="border-t border-dashed border-[#F1E8D2]" />
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[10px] font-bold text-[#9A9DA3]">حجم السيارة</p>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#FAFAF8] border border-[#ECEAE6] text-[11px] font-bold text-[#4B4F55]">
                    {promptReferral.size === 'small' ? 'صغير' : promptReferral.size === 'large' ? 'كبير' : promptReferral.size === 'medium' ? 'متوسط' : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#F3E8C7] rounded-xl p-3 flex flex-col items-center gap-2">
              <p className="text-[10px] font-bold text-[#9A9DA3]">رقم اللوحة</p>
              {promptReferral.plate_number ? (
                <div className="w-full max-w-[260px]"><SaudiPlate plate={promptReferral.plate_number} /></div>
              ) : (
                <span className="text-xs font-bold text-[#9A9DA3]">غير مسجلة</span>
              )}
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-[#111214]">بيانات السيارة</span>
            <span className="flex-1 h-px bg-[#F1F2F3]" />
          </div>

          <div>
            <label className="text-xs font-bold text-[#62666D] mb-1.5 block">الرقم التسلسلي *</label>
            <input
              type="text"
              dir="ltr"
              maxLength={32}
              value={vehicleForm.vin}
              onChange={e => { setVehicleForm(p => ({ ...p, vin: e.target.value.replace(/[^0-9]/g, '') })); setVehicleFormErrors(err => ({ ...err, vin: '' })) }}
              inputMode="numeric"
              className={`w-full bg-white border ${vehicleFormErrors.vin ? 'border-[#DC2626] ring-2 ring-[#DC2626]/10' : 'border-[#E7E8EA]'} rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all`}
              placeholder="أرقام فقط"
             autoComplete="off"/>
            {vehicleFormErrors.vin && <p className="text-[#DC2626] text-xs mt-1.5 font-bold">{vehicleFormErrors.vin}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1.5 block">الشركة الصانعة *</label>
              <input
                type="text"
                value={vehicleForm.make}
                onChange={e => { setVehicleForm(p => ({ ...p, make: e.target.value })); setVehicleFormErrors(err => ({ ...err, make: '' })) }}
                className={`w-full bg-white border ${vehicleFormErrors.make ? 'border-[#DC2626] ring-2 ring-[#DC2626]/10' : 'border-[#E7E8EA]'} rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all`}
                placeholder="تويوتا"
               autoComplete="off"/>
              {vehicleFormErrors.make && <p className="text-[#DC2626] text-xs mt-1.5 font-bold">{vehicleFormErrors.make}</p>}
            </div>
            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1.5 block">نوع السيارة *</label>
              <input
                type="text"
                value={vehicleForm.model}
                onChange={e => { setVehicleForm(p => ({ ...p, model: e.target.value })); setVehicleFormErrors(err => ({ ...err, model: '' })) }}
                className={`w-full bg-white border ${vehicleFormErrors.model ? 'border-[#DC2626] ring-2 ring-[#DC2626]/10' : 'border-[#E7E8EA]'} rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all`}
                placeholder="كامري"
               autoComplete="off"/>
              {vehicleFormErrors.model && <p className="text-[#DC2626] text-xs mt-1.5 font-bold">{vehicleFormErrors.model}</p>}
            </div>
            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1.5 block">الحجم</label>
              <SelectList
                value={String(vehicleForm.size)}
                onChange={v => setVehicleForm(p => ({ ...p, size: v }))}
                options={[{ value: 'small', label: 'صغير' }, { value: 'medium', label: 'متوسط' }, { value: 'large', label: 'كبير' }]}
                ariaLabel="الحجم"
                portal
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1.5 block">سنة الصنع</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                dir="ltr"
                value={vehicleForm.year}
                onChange={e => { setVehicleForm(p => ({ ...p, year: e.target.value.replace(/[^0-9]/g, '') })); setVehicleFormErrors(err => ({ ...err, year: '' })) }}
                className={`w-full bg-white border ${vehicleFormErrors.year ? 'border-[#DC2626] ring-2 ring-[#DC2626]/10' : 'border-[#E7E8EA]'} rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all`}
                placeholder="2024"
               autoComplete="off"/>
              {vehicleFormErrors.year && <p className="text-[#DC2626] text-xs mt-1.5 font-bold">{vehicleFormErrors.year}</p>}
            </div>
            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1.5 block">اللون</label>
              <input
                type="text"
                value={vehicleForm.color}
                onChange={e => setVehicleForm(p => ({ ...p, color: e.target.value }))}
                className={`w-full bg-white border ${vehicleFormErrors.color ? 'border-[#DC2626] ring-2 ring-[#DC2626]/10' : 'border-[#E7E8EA]'} rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all`}
                placeholder="أبيض"
               autoComplete="off"/>
              {vehicleFormErrors.color && <p className="text-[#DC2626] text-xs mt-1.5 font-bold">{vehicleFormErrors.color}</p>}
            </div>
            <div className="sm:col-span-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#62666D] mb-1.5 block">حروف اللوحة</label>
                  <input
                    type="text"
                    value={vehicleForm.plateLetters}
                    onChange={e => setVehicleForm(p => ({ ...p, plateLetters: normalizeLetters(e.target.value) }))}
                    className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all"
                    placeholder="أ ب ج"
                    autoComplete="off"
                    maxLength={6}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#62666D] mb-1.5 block">رقم اللوحة</label>
                  <input
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={4}
                    value={vehicleForm.plateDigits}
                    onChange={e => setVehicleForm(p => ({ ...p, plateDigits: normalizeDigits(e.target.value) }))}
                    className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] text-left focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all"
                    placeholder="1234"
                    autoComplete="off"
                  />
                </div>
              </div>
              {platePreview && (
                <div className="mt-3 bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl p-3 flex flex-col items-center gap-2">
                  <p className="text-[10px] font-bold text-[#9A9DA3]">معاينة اللوحة</p>
                  <div className="w-full max-w-[260px]"><SaudiPlate plate={platePreview} /></div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="px-6 py-4 border-t border-[#F1F2F3] bg-[#FCFCFB] rounded-b-3xl flex items-center gap-3">
        <button onClick={submitVehiclePrompt} disabled={vehicleSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed">
          {vehicleSubmitting ? (
            <>
              <FaSpinner className="animate-spin text-xs" />
              جاري التحقق...
            </>
          ) : (
            vehiclePrompt.isReferral ? 'تأكيد ومتابعة' : 'متابعة'
          )}
        </button>
        <button onClick={closeVehiclePrompt} disabled={vehicleSubmitting} className="px-5 py-2.5 bg-white hover:bg-[#F7F7F5] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed">
          إلغاء
        </button>
      </div>
    </div>
  </div>
   )
  })()}

  {/* Workshop appointment picker */}
  {appointmentPrompt && (
    <AppointmentModal
      bookingId={appointmentPrompt.bookingId}
      customerName={appointmentPrompt.customerName}
      serviceName={appointmentPrompt.serviceName}
      initialDate={appointmentPrompt.initialDate}
      initialTime={appointmentPrompt.initialTime}
      initialDurationMinutes={appointmentPrompt.durationMinutes}
      confirmLabel={
        appointmentPrompt.mode === 'contacted' ? 'حفظ وتحديث الحالة'
        : appointmentPrompt.mode === 'in_progress' || appointmentPrompt.mode === 'completed' ? 'حفظ ومتابعة'
        : 'حفظ الموعد'
      }
      onSaved={async () => {
        const prompt = appointmentPrompt
        setAppointmentPrompt(null)
        if (prompt.mode === 'contacted') {
          await applyStatusUpdate(prompt.bookingId, 'contacted')
        } else if (prompt.mode === 'in_progress' || prompt.mode === 'completed') {
          appointmentConfirmedRef.current = { bookingId: prompt.bookingId, targetStatus: prompt.mode }
          await handleStatusUpdate(prompt.bookingId, prompt.mode)
          return
        } else {
          setNotification({ type: 'success', message: 'تم حفظ موعد الحضور' })
        }
        fetchBookings()
        fetchStats()
        if (viewingBooking?.id === prompt.bookingId) {
          handleViewBooking({ id: prompt.bookingId } as Booking)
        }
      }}
      secondaryLabel={appointmentPrompt.mode === 'contacted' ? 'تحديث الحالة بدون موعد' : undefined}
      onSecondary={appointmentPrompt.mode === 'contacted' ? async () => {
        const id = appointmentPrompt.bookingId
        setAppointmentPrompt(null)
        await applyStatusUpdate(id, 'contacted')
      } : undefined}
      onClose={() => {
        clearServiceFlow(appointmentPrompt.bookingId)
        setAppointmentPrompt(null)
      }}
    />
  )}

  {/* Center-full confirmation before a car enters service */}
  {capacityConfirm && (
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={closeCapacityPrompt}>
      <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="تأكيد إدخال سيارة والمركز ممتلئ">
        <div className="px-5 pt-5 pb-4 border-b border-[#F1F2F3] flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center text-[#DC2626] shrink-0">
            <FaExclamationTriangle />
          </span>
          <div>
            <h3 className="text-[#111214] font-black text-base leading-tight">المركز ممتلئ</h3>
            <p className="text-[#62666D] text-xs mt-0.5">{capacityConfirm.branchName}</p>
          </div>
        </div>
        <div className="px-5 py-4">
          <p className="text-[#111214] text-sm leading-relaxed">
            المركز ممتلئ حالياً <b className="text-[#DC2626]">({capacityConfirm.occupiedNow} / {capacityConfirm.capacity})</b> —
            هل أنت متأكد من إدخال سيارة إضافية؟
          </p>

        </div>
        <div className="px-5 py-4 bg-[#FBFBFA] border-t border-[#F1F2F3] flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={closeCapacityPrompt}
            className="px-4 py-2.5 rounded-xl border border-[#E7E8EA] bg-white text-[#62666D] hover:bg-[#F7F7F5] text-sm font-bold transition-colors"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => {
              const id = capacityConfirm.bookingId
              capacityConfirmedRef.current = id
              setCapacityConfirm(null)
              handleStatusUpdate(id, 'in_progress')
            }}
            className="px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-bold transition-colors"
          >
            موافق، أدخلها
          </button>
        </div>
      </div>
    </div>
  )}

{completePrompt && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={closeWarrantyPrompt}>
  <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
  <div className="px-5 pt-5 pb-4 border-b border-[#F1F2F3] flex items-center justify-between gap-2">
  <h3 className="text-base font-bold text-[#111214] flex items-center gap-2">
  <FaCheckCircle className="text-[#059669] text-sm" />
  {completePrompt.targetStatus === 'completed' ? 'إكمال الحجز' : 'بدء التنفيذ'}
  </h3>
  <button onClick={closeWarrantyPrompt} className="text-[#62666D] hover:text-[#111214] p-1.5 rounded-lg hover:bg-[#F7F7F5] transition-all">
  <FaTimes className="text-sm" />
  </button>
  </div>
  <div className="px-5 py-5 space-y-4">
  <p className="text-sm text-[#4B4F55] font-semibold">اختر الضمان</p>
  <div className="space-y-2.5">
  <label className="flex items-center gap-2.5 text-sm font-bold text-[#111214] cursor-pointer">
  <input type="radio" checked={!completeNoWarranty} onChange={() => setCompleteNoWarranty(false)} className="accent-[#059669] w-4 h-4"  autoComplete="off"/>
  يوجد ضمان
  </label>
  {!completeNoWarranty && (
  <div className="flex items-center gap-3 ps-7">
  <span className="text-xs font-bold text-[#62666D]">المدة:</span>
  <div className="flex-1 relative" data-complete-years-menu>
  <button
  type="button"
  onClick={() => setCompleteYearsOpen(v => !v)}
  className="w-full flex items-center justify-between gap-2 bg-[#F7F7F5] border border-[#E7E8EA] rounded-xl px-3 py-2 text-sm font-bold text-[#111214] hover:border-[#059669] transition-all"
  >
  <span>{completeWarrantyYears === 1 ? 'سنة واحدة' : completeWarrantyYears === 2 ? 'سنتان' : `${completeWarrantyYears} سنوات`}</span>
  <FaChevronDown className={`text-[#9CA1A6] text-[10px] transition-transform duration-200 ${completeYearsOpen ? 'rotate-180' : ''}`} />
  </button>
  {completeYearsOpen && (
  <div className="absolute top-full left-0 right-0 z-30 mt-1.5 bg-white border border-[#E7E8EA] rounded-xl shadow-xl shadow-black/10 py-1 max-h-48 overflow-y-auto">
  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(y => (
  <button
  key={y}
  type="button"
  onClick={() => { setCompleteWarrantyYears(y); setCompleteYearsOpen(false) }}
  className={`w-full text-right px-3 py-2 text-sm font-bold transition-colors ${completeWarrantyYears === y ? 'text-[#059669] bg-[#ECFDF5]' : 'text-[#111214] hover:bg-[#F7F7F5]'}`}
  >
  {y === 1 ? 'سنة واحدة' : y === 2 ? 'سنتان' : `${y} سنوات`}
  </button>
  ))}
  </div>
  )}
  </div>
  </div>
  )}
  <label className="flex items-center gap-2.5 text-sm font-bold text-[#111214] cursor-pointer">
  <input type="radio" checked={completeNoWarranty} onChange={() => setCompleteNoWarranty(true)} className="accent-[#059669] w-4 h-4"  autoComplete="off"/>
  بدون ضمان
  </label>
  </div>
  </div>
  <div className="px-6 pb-6 pt-2 flex gap-3">
  <button onClick={confirmComplete} disabled={completeSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-emerald-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
  {completeSubmitting
    ? <><FaSpinner className="animate-spin" /> جاري التأكيد...</>
    : 'تأكيد'}
  </button>
  <button onClick={closeWarrantyPrompt} className="px-5 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200">
  إلغاء
  </button>
  </div>
  </div>
  </div>
  )}

  {paymentPrompt && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={closePaymentPrompt}>
  <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
  <div className="px-5 pt-5 pb-4 border-b border-[#F1F2F3] flex items-center justify-between gap-2">
  <h3 className="text-base font-bold text-[#111214] flex items-center gap-2">
  <FaFileInvoiceDollar className="text-[#2563EB] text-sm" />
  تفاصيل الدفع
  </h3>
  <button onClick={closePaymentPrompt} className="text-[#62666D] hover:text-[#111214] p-1.5 rounded-lg hover:bg-[#F7F7F5] transition-all">
  <FaTimes className="text-sm" />
  </button>
  </div>
  <div className="px-5 py-5 space-y-4">
  <div className="bg-[#F7F7F5] rounded-xl p-3 text-center">
  <p className="text-xs text-[#62666D] font-bold mb-1">المبلغ المستحق</p>
  <p className="text-2xl font-black text-[#111214]">{paymentPrompt.basePrice > 0 ? `${paymentPrompt.basePrice.toLocaleString()} ر.س` : '—'}</p>
  <p className="text-xs text-[#9CA1A6] mt-1">{paymentPrompt.serviceName}</p>
  </div>
  <div className="space-y-2">
  <label className="text-xs font-bold text-[#62666D]">طريقة الدفع</label>
  <SelectList
    value={String(paymentMethod)}
    onChange={v => setPaymentMethod(v)}
    options={[
      { value: 'cash', label: 'نقدي' },
      { value: 'card', label: 'بطاقة ائتمانية' },
      { value: 'bank_transfer', label: 'تحويل بنكي' },
      { value: 'online', label: 'دفع إلكتروني' },
      { value: 'tabby', label: 'تابي' },
      { value: 'tamara', label: 'تمارا' },
    ]}
    ariaLabel="طريقة الدفع"
    portal
  />
   </div>
  <div className="space-y-2">
  <label className="text-xs font-bold text-[#62666D]">المبلغ</label>
 {paymentPrompt.targetStatus === 'completed' ? (
 <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-3 text-center">
 <p className="text-sm font-bold text-[#92400E]">هل أنت متأكد من استلام المبلغ؟</p>
 </div>
 ) : (
 <>
 <div className="flex gap-2">
 <button onClick={() => setPaymentType('full')} className={`flex-1 px-3 py-2.5 rounded-xl text-sm font-bold border transition-all ${paymentType === 'full' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-[#F7F7F5] text-[#111214] border-[#E7E8EA] hover:border-[#2563EB]'}`}>
 المبلغ كامل
 </button>
  <button onClick={() => setPaymentType('deposit')} className={`flex-1 px-3 py-2.5 rounded-xl text-sm font-bold border transition-all ${paymentType === 'deposit' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-[#F7F7F5] text-[#111214] border-[#E7E8EA] hover:border-[#2563EB]'}`}>
  جزئي
  </button>
 </div>
 {paymentType === 'deposit' && (
  <input type="number" value={depositAmount} onChange={e => setDepositAmount(e.target.value)} placeholder="أدخل مبلغ الجزء المدفوع" className="w-full bg-[#F7F7F5] border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm font-bold text-[#111214] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 outline-none transition-all mt-2"  autoComplete="off"/>
 )}
 </>
 )}
 </div>
 </div>
 <div className="px-6 pb-6 pt-2 flex gap-3">
 <button onClick={confirmPayment} disabled={paymentSubmitting || (paymentPrompt.targetStatus !== 'completed' && paymentType === 'deposit' && (!depositAmount || Number(depositAmount) <= 0))} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] text-white rounded-xl text-sm font-bold transition-all duration-200 delay-200 shadow-lg shadow-blue-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
 {paymentSubmitting
    ? <><FaSpinner className="animate-spin" /> جاري التأكيد...</>
    : paymentPrompt.askWarranty ? 'تأكيد ومتابعة' : 'تأكيد'}
 </button>
  <button onClick={closePaymentPrompt} className="px-5 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200">
  إلغاء
  </button>
  </div>
  </div>
  </div>
  )}

   {invoiceStatusPrompt && (
   <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={() => { if (invoiceStatusPrompt.step >= 2) return; setInvoiceStatusPrompt(null) }}>
   <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>

   {invoiceStatusPrompt.step === 1 && (
   <>
   <div className="px-5 pt-5 pb-4 border-b border-[#F1F2F3]">
   <h3 className="text-base font-bold text-[#111214]">حالة الفاتورة الحالية</h3>
   </div>
   <div className="px-5 py-5 space-y-3">
   <div className="bg-[#F7F7F5] rounded-xl p-4 space-y-2">
   <div className="flex justify-between text-sm">
   <span className="text-[#62666D] font-bold">الإجمالي:</span>
   <span className="font-black text-[#111214]">{invoiceStatusPrompt.total.toLocaleString()} ر.س</span>
   </div>
   <div className="flex justify-between text-sm">
   <span className="text-[#62666D] font-bold">المدفوع:</span>
   <span className="font-black text-[#059669]">{invoiceStatusPrompt.paid.toLocaleString()} ر.س</span>
   </div>
   <div className="border-t border-[#E7E8EA] pt-2 flex justify-between text-sm">
   <span className="text-[#D97706] font-bold">المتبقي:</span>
   <span className="font-black text-[#D97706]">{invoiceStatusPrompt.remaining.toLocaleString()} ر.س</span>
   </div>
   </div>
   </div>
   {invoiceStatusPrompt.mode === 'new_to_progress' ? (
   <div className="px-5 pb-5 pt-2 flex gap-2">
   <button onClick={handleNewToProgressSave} disabled={newProgressSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-blue-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
   {newProgressSubmitting ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : 'حفظ'}
   </button>
   <button onClick={handleNewToProgressEdit} disabled={newProgressSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#D97706] to-[#B45309] hover:from-[#B45309] hover:to-[#92400E] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-amber-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
   تعديل الفاتورة
   </button>
   <button onClick={handleInvoiceStatusEnd} disabled={newProgressSubmitting} className="px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200 disabled:opacity-40">
   إلغاء
   </button>
   </div>
   ) : invoiceStatusPrompt.mode === 'in_progress' ? (
   <div className="px-5 pb-5 pt-2 flex gap-3">
   <button onClick={handleInvoiceStatusComplete} disabled={invoiceSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-blue-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
   {invoiceSubmitting ? <><FaSpinner className="animate-spin" /> جاري...</> : (invoiceStatusPrompt.remaining > 0 ? 'دفع المتبقي والإكمال' : 'إكمال')}
   </button>
   <button onClick={handleInvoiceStatusChange} disabled={invoiceSubmitting} className="flex-1 px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200 disabled:opacity-40">
   تعديل الدفع
   </button>
   </div>
   ) : (
   <div className="px-5 pb-5 pt-2 flex gap-3">
   <button onClick={handleInvoiceStatusPayRemaining} disabled={invoiceSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-emerald-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
   {invoiceSubmitting ? <><FaSpinner className="animate-spin" /> جاري...</> : 'دفع المتبقي والإكمال'}
   </button>
   <button onClick={handleInvoiceStatusEnd} disabled={invoiceSubmitting} className="flex-1 px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200 disabled:opacity-40">
   إلغاء
   </button>
   </div>
   )}
   </>
   )}

   {invoiceStatusPrompt.step === 2 && invoiceStatusPrompt.mode === 'new_to_progress' && (
   <>
   <div className="px-5 pt-5 pb-4 border-b border-[#F1F2F3]">
   <h3 className="text-base font-bold text-[#111214]">تعديل الفاتورة</h3>
   </div>
   <div className="px-5 py-5 space-y-4">
   <div className="bg-[#F7F7F5] rounded-xl p-4 space-y-2">
   <div className="flex justify-between text-sm">
   <span className="text-[#62666D] font-bold">الإجمالي:</span>
   <span className="font-black text-[#111214]">{invoiceStatusPrompt.total.toLocaleString()} ر.س</span>
   </div>
   <div className="flex justify-between text-sm">
   <span className="text-[#62666D] font-bold">المدفوع:</span>
   <span className="font-black text-[#059669]">{invoiceStatusPrompt.paid.toLocaleString()} ر.س</span>
   </div>
   <div className="border-t border-[#E7E8EA] pt-2 flex justify-between text-sm">
   <span className="text-[#D97706] font-bold">المتبقي:</span>
   <span className="font-black text-[#D97706]">{invoiceStatusPrompt.remaining.toLocaleString()} ر.س</span>
   </div>
   </div>
   <div className="space-y-1.5">
   <label className="text-xs font-bold text-[#62666D]">المبلغ المدفوع</label>
   <input
   type="number"
   value={newProgressPaidAmount}
   onChange={e => setNewProgressPaidAmount(e.target.value)}
   placeholder="0"
   className="w-full bg-white border border-[#E7E8EA] rounded-xl px-4 py-3 text-sm font-bold text-[#111214] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-all"
    autoComplete="off"/>
   </div>
   <div className="space-y-1.5">
   <label className="text-xs font-bold text-[#62666D]">طريقة الدفع</label>
   <SelectList
     value={String(paymentMethod)}
     onChange={v => setPaymentMethod(v)}
     options={[
       { value: 'cash', label: 'نقدي' },
       { value: 'card', label: 'بطاقة ائتمانية' },
       { value: 'bank_transfer', label: 'تحويل بنكي' },
       { value: 'online', label: 'دفع إلكتروني' },
       { value: 'tabby', label: 'تابي' },
       { value: 'tamara', label: 'تمارا' },
     ]}
     ariaLabel="طريقة الدفع"
     portal
   />
   </div>
   </div>
   <div className="px-5 pb-5 pt-2 flex gap-3">
   <button onClick={handleNewToProgressConfirmEdit} disabled={newProgressSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-blue-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
   {newProgressSubmitting ? <><FaSpinner className="animate-spin" /> جاري التعديل...</> : 'تأكيد التعديل'}
   </button>
   <button onClick={() => setInvoiceStatusPrompt(prev => prev ? { ...prev, step: 1 } : null)} disabled={newProgressSubmitting} className="flex-1 px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200 disabled:opacity-40">
   رجوع
   </button>
   </div>
   </>
   )}

   {invoiceStatusPrompt.step === 2 && invoiceStatusPrompt.mode !== 'new_to_progress' && (
   <>
   <div className="px-5 pt-5 pb-4 border-b border-[#F1F2F3]">
   <h3 className="text-base font-bold text-[#B45309] flex items-center gap-2">
   <FaExclamationTriangle className="text-[#D97706] text-sm" />
   تأكيد استلام الدفع
   </h3>
   </div>
   <div className="px-5 py-5 space-y-4">
   <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 text-center">
   <p className="text-sm font-bold text-[#92400E]">هل أنت متأكد من استلام المبلغ المتبقي؟</p>
   <p className="text-lg font-black text-[#B45309] mt-2">{invoiceStatusPrompt.remaining.toLocaleString()} ر.س</p>
   </div>
   <div className="space-y-2">
   <label className="text-xs font-bold text-[#62666D]">طريقة استلام المبلغ المتبقي</label>
   <SelectList
     value={String(unpaidMethod)}
     onChange={v => setUnpaidMethod(v)}
     options={[
       { value: 'cash', label: 'نقدي' },
       { value: 'card', label: 'بطاقة ائتمانية' },
       { value: 'bank_transfer', label: 'تحويل بنكي' },
       { value: 'online', label: 'دفع إلكتروني' },
       { value: 'tabby', label: 'تابي' },
       { value: 'tamara', label: 'تمارا' },
     ]}
     ariaLabel="طريقة استلام المبلغ المتبقي"
     portal
   />
   </div>
   </div>
   <div className="px-5 pb-5 pt-2 flex gap-3">
   <button onClick={handleInvoiceStatusConfirmPayment} disabled={invoiceSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-emerald-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
   {invoiceSubmitting ? <><FaSpinner className="animate-spin" /> جاري...</> : 'تأكيد استلام الدفعة والإكمال'}
   </button>
   <button onClick={closeInvoiceRemainingPrompt} disabled={invoiceSubmitting} className="flex-1 px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200 disabled:opacity-40">
   إلغاء
   </button>
   </div>
   </>
   )}

   {invoiceStatusPrompt.step === 3 && (
   <>
   <div className="px-5 pt-5 pb-4 border-b border-[#F1F2F3] flex items-center justify-between gap-2">
   <h3 className="text-base font-bold text-[#111214] flex items-center gap-2">
   <FaCheckCircle className="text-[#059669] text-sm" />
   إكمال الحجز
   </h3>
   <button onClick={handleInvoiceStatusEnd} className="text-[#62666D] hover:text-[#111214] p-1.5 rounded-lg hover:bg-[#F7F7F5] transition-all">
   <FaTimes className="text-sm" />
   </button>
   </div>
   <div className="px-5 py-5 space-y-4">
   <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-3 text-center">
   <span className="text-[#059669] text-sm font-bold">تم استلام المبلغ المتبقي بنجاح</span>
   </div>
   <p className="text-sm text-[#4B4F55] font-semibold">اختر مدة الضمان (يبدأ من تاريخ الإكمال):</p>
   <div className="space-y-2.5">
   <label className="flex items-center gap-2.5 text-sm font-bold text-[#111214] cursor-pointer">
   <input type="radio" checked={!completeNoWarranty} onChange={() => setCompleteNoWarranty(false)} className="accent-[#059669] w-4 h-4" autoComplete="off"/>
   يوجد ضمان
   </label>
   {!completeNoWarranty && (
   <div className="flex items-center gap-3 ps-7">
   <span className="text-xs font-bold text-[#62666D]">المدة:</span>
   <div className="flex-1 relative" data-complete-years-menu>
   <button
   type="button"
   onClick={() => setCompleteYearsOpen(v => !v)}
   className="w-full flex items-center justify-between gap-2 bg-[#F7F7F5] border border-[#E7E8EA] rounded-xl px-3 py-2 text-sm font-bold text-[#111214] hover:border-[#059669] transition-all"
   >
   <span>{completeWarrantyYears === 1 ? 'سنة واحدة' : completeWarrantyYears === 2 ? 'سنتان' : `${completeWarrantyYears} سنوات`}</span>
   <FaChevronDown className={`text-[#9CA1A6] text-[10px] transition-transform duration-200 ${completeYearsOpen ? 'rotate-180' : ''}`} />
   </button>
   {completeYearsOpen && (
   <div className="absolute top-full left-0 right-0 z-30 mt-1.5 bg-white border border-[#E7E8EA] rounded-xl shadow-xl shadow-black/10 py-1 max-h-48 overflow-y-auto">
   {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(y => (
   <button
   key={y}
   type="button"
   onClick={() => { setCompleteWarrantyYears(y); setCompleteYearsOpen(false) }}
   className={`w-full text-right px-3 py-2 text-sm font-bold transition-colors ${completeWarrantyYears === y ? 'text-[#059669] bg-[#ECFDF5]' : 'text-[#111214] hover:bg-[#F7F7F5]'}`}
   >
   {y === 1 ? 'سنة واحدة' : y === 2 ? 'سنتان' : `${y} سنوات`}
   </button>
   ))}
   </div>
   )}
   </div>
   </div>
   )}
   <label className="flex items-center gap-2.5 text-sm font-bold text-[#111214] cursor-pointer">
   <input type="radio" checked={completeNoWarranty} onChange={() => setCompleteNoWarranty(true)} className="accent-[#059669] w-4 h-4" autoComplete="off"/>
   لا يوجد ضمان
   </label>
   </div>
   </div>
   <div className="px-6 pb-6 pt-2 flex gap-3">
   <button onClick={handleInvoiceStatusConfirmWarranty} disabled={invoiceSubmitting} className="flex-1 px-4 py-2.5 bg-gradient-to-br from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] text-white rounded-xl text-sm font-bold transition-all duration-200 shadow-lg shadow-emerald-500/25 disabled:opacity-40 disabled:shadow-none flex items-center justify-center gap-2">
   {invoiceSubmitting ? <><FaSpinner className="animate-spin" /> جاري الإكمال...</> : 'تأكيد الإكمال'}
   </button>
   <button onClick={handleInvoiceStatusEnd} disabled={invoiceSubmitting} className="px-5 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all duration-200 disabled:opacity-40">
   إلغاء
   </button>
   </div>
   </>
   )}

   </div>
   </div>
   )}
   </div>
   )
}
