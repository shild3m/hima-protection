'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { validatePassword, passwordChecks as passwordChecksShared } from '@/lib/password-rules'
import { formatSaudiPhoneInput, isValidSaudiPhone } from '@/lib/phone'
import SelectList from '@/components/ui/SelectList'
import PageHeader from '@/components/admin/PageHeader'
import PageToolbar from '@/components/admin/PageToolbar'
import CredentialsModal from '@/components/admin/CredentialsModal'
import DateDisplay from '@/components/ui/DateDisplay'
import {
  FaSearch,
  FaEye,
  FaEyeSlash,
  FaTimes,
  FaSpinner,
  FaBoxOpen,
  FaPlus,
  FaPen,
  FaKey,
  FaTrash,
  FaCheckCircle,
  FaExclamationTriangle,
  FaToggleOn,
  FaToggleOff,
  FaUser,
  FaPhone,
  FaEnvelope,
  FaBuilding,
  FaCalendarAlt,
  FaShareAlt,
  FaHandshake,
} from 'react-icons/fa'

interface Dealer {
  id: string
  business_name: string
  phone: string
  email: string | null
  branch_id?: string | null
  status: string
  is_active: boolean
  referral_count?: number
  created_at: string
}

interface Referral {
  id: string
  referral_code: string
  customer_name: string
  customer_phone: string
  status: string
  dealer_id: string
  created_at: string
}

export default function DealersManager({ initialDealers }: {
  initialDealers?: Dealer[]
} = {}) {
  const { hasPermission, staffInfo } = useAuth()
  const isSuperAdmin = staffInfo?.role === 'super_admin'
  const skipInitialFetch = useRef(initialDealers !== undefined)
  const [dealers, setDealers] = useState<Dealer[]>(initialDealers ?? [])
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([])
  const [loading, setLoading] = useState(initialDealers === undefined)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [selectedDealer, setSelectedDealer] = useState<Dealer | null>(null)
  const [dealerReferrals, setDealerReferrals] = useState<Referral[]>([])
  const [loadingReferrals, setLoadingReferrals] = useState(false)
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingDealer, setEditingDealer] = useState<Dealer | null>(null)
  const [formData, setFormData] = useState({ business_name: '', phone: '', email: '', password: '', address: '', notes: '', branch_id: '' })
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [formSubmitting, setFormSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [createdCredentials, setCreatedCredentials] = useState<{ email: string; password: string } | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [resetDealer, setResetDealer] = useState<Dealer | null>(null)
  const [resetForm, setResetForm] = useState({ newPassword: '', confirmPassword: '' })
  const [resetError, setResetError] = useState('')
  const [resetSaving, setResetSaving] = useState(false)

  const canCreate = hasPermission('dealers', 'create')
  const canUpdate = hasPermission('dealers', 'update')
  const canDelete = hasPermission('dealers', 'delete')

  useEffect(() => {
    if (!notification) return
    const t = setTimeout(() => setNotification(null), 4000)
    return () => clearTimeout(t)
  }, [notification])

  const loadDealers = useCallback(async () => {
    setLoading(true)
    try {
      const { getDealers } = await import('@/app/actions/dealer')
      const result = await getDealers({ search: debouncedSearch || undefined })
      if ('data' in result) setDealers(result.data || [])
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false
      return
    }
    loadDealers()
  }, [loadDealers])

  const loadDealerReferrals = async (dealerId: string) => {
    setLoadingReferrals(true)
    try {
      const { getReferrals } = await import('@/app/actions/referral')
      const result = await getReferrals({ dealer_id: dealerId })
      if ('data' in result) setDealerReferrals(result.data || [])
    } finally {
      setLoadingReferrals(false)
    }
  }

  const handleOpenForm = (dealer?: Dealer) => {
    if (dealer) {
      setEditingDealer(dealer)
      setFormData({ business_name: dealer.business_name, phone: dealer.phone, email: dealer.email || '', password: '', address: (dealer as Dealer & { address?: string }).address || '', notes: (dealer as Dealer & { notes?: string }).notes || '', branch_id: dealer.branch_id || '' })
    } else {
      setEditingDealer(null)
      setFormData({ business_name: '', phone: '', email: '', password: '', address: '', notes: '', branch_id: '' })
    }
    setFormErrors({})
    setShowPassword(false)
    setShowForm(true)
    if (isSuperAdmin && branches.length === 0) {
      import('@/app/actions/branches').then(({ getBranches }) => getBranches()).then(res => {
        if (res.success) setBranches(res.data || [])
      }).catch(() => {})
    }
  }

  const handleOpenReset = (dealer: Dealer) => {
    setResetDealer(dealer)
    setResetForm({ newPassword: '', confirmPassword: '' })
    setResetError('')
    setShowPassword(false)
  }

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setResetError('')
    if (!resetDealer) return
    const pw = resetForm.newPassword.trim()
    const confirm = resetForm.confirmPassword.trim()
    const policyError = validatePassword(pw)
    if (policyError) { setResetError(policyError); return }
    if (pw !== confirm) { setResetError('كلمتا المرور غير متطابقتين'); return }
    setResetSaving(true)
    try {
      const { updateDealer } = await import('@/app/actions/dealer')
      // updateDealer validates name/phone/email, so pass the row's current
      // values and let only the password change.
      const result = await updateDealer(resetDealer.id, {
        business_name: resetDealer.business_name,
        phone: resetDealer.phone,
        email: resetDealer.email || '',
        password: pw,
      })
      if (result.success) {
        setNotification({ type: 'success', message: 'تم إعادة تعيين كلمة المرور بنجاح' })
        setResetDealer(null)
      } else {
        setResetError(result.error || 'حدث خطأ')
      }
    } catch {
      setResetError('حدث خطأ غير متوقع')
    } finally {
      setResetSaving(false)
    }
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormErrors({})
    const errs: Record<string, string> = {}
    const name = formData.business_name.trim().replace(/\s+/g, ' ')
    const phone = formatSaudiPhoneInput(formData.phone)
    const email = formData.email.trim().replace(/\s+/g, '').toLowerCase()

    if (!name || name.length < 2) errs.business_name = 'اسم النشاط مطلوب (حرفين على الأقل)'
    else if (name.length > 200) errs.business_name = 'اسم النشاط طويل جداً (200 حرف كحد أقصى)'
    else if (!/[A-Za-zء-ي]/.test(name)) errs.business_name = 'اسم النشاط يجب أن يحتوي على حروف'

    if (!phone) errs.phone = 'رقم الهاتف مطلوب'
    else if (!isValidSaudiPhone(phone)) errs.phone = 'رقم هاتف سعودي غير صحيح (10 أرقام تبدأ بـ 05)'

    if (!email) errs.email = 'البريد الإلكتروني مطلوب للدخول'
    else if (/[\u0621-\u064A]/.test(email)) errs.email = 'لا يُسمح بأحرف عربية في البريد الإلكتروني'
    else if (email.length > 254) errs.email = 'البريد الإلكتروني طويل جداً (254 حرف كحد أقصى)'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.email = 'البريد الإلكتروني غير صحيح'

    const pw = formData.password.trim()
    // Password is optional: when left empty on create, the server auto-generates one.
    if (pw) {
      const policyError = validatePassword(pw)
      if (policyError) errs.password = policyError
    }

    // Branch: super_admin must pick one when creating; branch managers are
    // assigned automatically on the server (hidden field).
    if (isSuperAdmin && !editingDealer && !formData.branch_id) {
      errs.branch_id = 'حدد فرع الوكيل'
    }
    if (Object.keys(errs).length > 0) { setFormErrors(errs); return }
    setFormSubmitting(true)
    try {
      if (editingDealer) {
        const { updateDealer } = await import('@/app/actions/dealer')
        const branchPatch = isSuperAdmin && formData.branch_id !== (editingDealer.branch_id || '')
          ? { branch_id: formData.branch_id }
          : {}
        const result = await updateDealer(editingDealer.id, { business_name: name, phone, email, address: formData.address.trim() || undefined, notes: formData.notes.trim() || undefined, ...branchPatch })
        if (result.success) {
          if (result.initialPassword) setCreatedCredentials({ email: formData.email.trim(), password: result.initialPassword })
          else setNotification({ type: 'success', message: pw ? 'تم تحديث الوكيل وكلمة المرور بنجاح' : 'تم تحديث الوكيل بنجاح' })
          setShowForm(false)
          loadDealers()
        } else {
          setFormErrors({ general: result.error || 'حدث خطأ' })
        }
      } else {
        const { createDealer } = await import('@/app/actions/dealer')
        const result = await createDealer({ business_name: name, phone, email, password: pw, address: formData.address.trim() || undefined, notes: formData.notes.trim() || undefined, branch_id: formData.branch_id || undefined })
        if (result.success) {
          if (result.initialPassword) setCreatedCredentials({ email, password: result.initialPassword })
          else setNotification({ type: 'success', message: 'تم إنشاء الوكيل بنجاح' })
          setShowForm(false)
          loadDealers()
        } else {
          setFormErrors({ general: result.error || 'حدث خطأ' })
        }
      }
    } catch {
      setFormErrors({ general: 'حدث خطأ غير متوقع' })
    } finally {
      setFormSubmitting(false)
    }
  }

  const handleToggleDealer = async (dealer: Dealer) => {
    setActionLoading(dealer.id)
    try {
      if (dealer.is_active) {
        const { softDeleteDealer } = await import('@/app/actions/dealer')
        const result = await softDeleteDealer(dealer.id)
        if (result.success) {
          setNotification({ type: 'success', message: 'تم تعطيل الوكيل' })
          loadDealers()
        } else {
          setNotification({ type: 'error', message: result.error || 'حدث خطأ' })
        }
      } else {
        const { activateDealer } = await import('@/app/actions/dealer')
        const result = await activateDealer(dealer.id)
        if (result.success) {
          setNotification({ type: 'success', message: 'تم تفعيل الوكيل' })
          loadDealers()
        } else {
          setNotification({ type: 'error', message: result.error || 'حدث خطأ' })
        }
      }
    } catch {
      setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
    } finally {
      setActionLoading(null)
    }
  }

  const handleViewDealer = (dealer: Dealer) => {
    setSelectedDealer(dealer)
    loadDealerReferrals(dealer.id)
  }

  const statusBadge = (status: string) => {
    const map: Record<string, { bg: string; label: string }> = {
      active: { bg: 'bg-[#ECFDF5] text-[#059669]', label: 'نشط' },
      inactive: { bg: 'bg-[#F1F2F3] text-[#62666D]', label: 'غير نشط' },
      suspended: { bg: 'bg-[#FEF2F2] text-[#DC2626]', label: 'معلق' },
    }
    const s = map[status] || map.active
    return (
      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${s.bg}`}>{s.label}</span>
    )
  }

  const referralStatusBadge = (status: string) => {
    const map: Record<string, string> = {
      created: 'bg-[#EFF6FF] text-[#2563EB]',
      contacted: 'bg-[#FFFBEB] text-[#D97706]',
      redeemed: 'bg-[#ECFDF5] text-[#059669]',
      completed: 'bg-[#ECFDF5] text-[#059669]',
      cancelled: 'bg-[#FEF2F2] text-[#DC2626]',
      expired: 'bg-[#F1F2F3] text-[#62666D]',
    }
    return <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${map[status] || map.created}`}>{status}</span>
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {notification && (
        <div className={`p-3 rounded-xl border text-sm font-bold mb-4 ${
          notification.type === 'success' ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]' : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
        }`}>
          {notification.type === 'success' ? <FaCheckCircle className="inline ml-2" /> : <FaExclamationTriangle className="inline ml-2" />}
          {notification.message}
        </div>
      )}
      
        <PageHeader
          breadcrumb="الرئيسية › الوكلاء"
          title="الوكلاء"
          description="إدارة الوكلاء والإحالات"
          icon={<FaHandshake className="text-white text-lg" />}
          action={
            canCreate && (
              <button onClick={() => handleOpenForm()} className="h-11 px-5 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] hover:shadow-lg hover:shadow-red-500/25 text-white text-sm font-bold transition-all inline-flex items-center gap-2">
                <FaPlus className="text-xs" />
                وكيل جديد
              </button>
            )
          } />
      

      <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl overflow-hidden">
  <PageToolbar
 flush
 count={dealers.length}
 countLabel="وكيل"
 onClear={() => setSearch('')}
>
<div className="mb-4">
        <div className="relative">
          <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#62666D] text-sm" />
          <input
            type="text"
            placeholder="بحث بالاسم أو الهاتف..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white border border-[#E7E8EA] shadow-sm rounded-xl py-2.5 pr-10 pl-4 text-[#111214] text-sm placeholder-slate-500 focus:outline-none focus:border-[#DC2626]"
           autoComplete="off"/>
        </div>
      </div>
</PageToolbar>

      
        {loading ? (
          <div className="p-12 text-center">
            <FaSpinner className="animate-spin text-[#DC2626] text-2xl mx-auto mb-2" />
            <p className="text-[#62666D] text-sm">جاري التحميل...</p>
          </div>
        ) : dealers.length === 0 ? (
          <div className="p-12 text-center">
            <FaBoxOpen className="text-[#62666D] text-3xl mx-auto mb-2" />
            <p className="text-[#62666D] text-sm">لا يوجد وكلاء</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#991B1B] border-b border-[#991B1B]">
                  <th className="text-right px-4 py-3 text-white font-bold text-xs">الاسم</th>
                  <th className="text-right px-4 py-3 text-white font-bold text-xs">الهاتف</th>
                  <th className="text-right px-4 py-3 text-white font-bold text-xs">الحالة</th>
                  <th className="text-right px-4 py-3 text-white font-bold text-xs">الإحالات</th>
                  <th className="text-right px-4 py-3 text-white font-bold text-xs">تاريخ الإنشاء</th>
                  <th className="text-right px-4 py-3 text-white font-bold text-xs">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {dealers.map(dealer => (
                  <tr key={dealer.id} className="border-b border-[#E7E8EA] hover:bg-[#F1F2F3]">
                    <td className="px-4 py-3 text-[#111214] font-bold">{dealer.business_name}</td>
                    <td className="px-4 py-3 text-[#111214]">{dealer.phone}</td>
                    <td className="px-4 py-3">{statusBadge(dealer.status)}</td>
                    <td className="px-4 py-3 text-[#111214]">{dealer.referral_count || 0}</td>
                    <td className="px-4 py-3 text-[#62666D] text-xs">
                      <DateDisplay date={dealer.created_at} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button onClick={() => handleViewDealer(dealer)} title="عرض" aria-label="عرض الوكيل" className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D] hover:text-[#111214]"><FaEye className="text-xs" /></button>
                        {canUpdate && <button onClick={() => handleOpenForm(dealer)} className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D] hover:text-[#111214]"><FaPen className="text-xs" /></button>}
                        {canUpdate && <button onClick={() => handleOpenReset(dealer)} title="إعادة تعيين كلمة المرور" aria-label="إعادة تعيين كلمة المرور" className="p-1.5 rounded-lg hover:bg-[#EEF2FF] text-[#4F46E5]"><FaKey className="text-xs" /></button>}
                        {canDelete && (
                          <button
                            onClick={() => handleToggleDealer(dealer)}
                            disabled={actionLoading === dealer.id}
                            title={dealer.is_active ? 'تعطيل الوكيل' : 'تفعيل الوكيل'}
                            aria-label={dealer.is_active ? 'تعطيل الوكيل' : 'تفعيل الوكيل'}
                            className="p-2 rounded-lg hover:bg-[#F1F2F3] disabled:opacity-50"
                          >
                            {actionLoading === dealer.id ? (
                              <FaSpinner className="animate-spin text-base" />
                            ) : dealer.is_active ? (
                              <FaToggleOn className="text-[#059669] text-lg" />
                            ) : (
                              <FaToggleOff className="text-[#DC2626] text-lg" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedDealer && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
          onClick={() => setSelectedDealer(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="تفاصيل الوكيل"
            className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-2xl shadow-2xl max-h-[88vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[#E7E8EA] bg-white/95 backdrop-blur">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center shrink-0">
                  <FaBuilding className="text-[#DC2626] text-sm" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#111214] leading-tight">تفاصيل الوكيل</h3>
                  <p className="text-[10px] text-[#9A9DA3] font-medium mt-0.5">بيانات الوكيل وسجل الإحالات</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedDealer(null)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-lg text-[#62666D] hover:text-[#111214] hover:bg-[#F1F2F3] flex items-center justify-center transition shrink-0"
              >
                <FaTimes className="text-sm" />
              </button>
            </div>

            <div className="px-5 sm:px-6 py-5 space-y-6">
              {/* Profile */}
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#FEF2F2] to-[#FEE2E2] border border-[#FECACA] flex items-center justify-center shrink-0">
                  <span className="text-lg font-black text-[#DC2626]">
                    {selectedDealer.business_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('')}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-x-2.5 gap-y-2 flex-wrap">
                    <h4 className="text-lg font-black text-[#111214] truncate">{selectedDealer.business_name}</h4>
                    {statusBadge(selectedDealer.status)}
                  </div>
                  <p className="text-[11px] text-[#62666D] font-medium mt-1">
                    وكيل منذ <DateDisplay date={selectedDealer.created_at} />
                  </p>
                </div>
              </div>

              {/* Details */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-1 h-3.5 rounded-full bg-[#DC2626]" />
                  <h5 className="text-xs font-bold text-[#111214]">بيانات الوكيل</h5>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex items-center gap-3 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-3.5 py-3">
                    <span className="w-8 h-8 rounded-lg bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0">
                      <FaPhone className="text-[#059669] text-[11px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-[#9A9DA3]">رقم الهاتف</p>
                      <p className="text-xs font-bold text-[#111214] truncate mt-0.5" dir="ltr">{selectedDealer.phone || '—'}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-3.5 py-3">
                    <span className="w-8 h-8 rounded-lg bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0">
                      <FaEnvelope className="text-[#2563EB] text-[11px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-[#9A9DA3]">البريد الإلكتروني</p>
                      <p className="text-xs font-bold text-[#111214] truncate mt-0.5" dir="ltr">{selectedDealer.email || '—'}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-3.5 py-3">
                    <span className="w-8 h-8 rounded-lg bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0">
                      <FaShareAlt className="text-[#7C3AED] text-[11px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-[#9A9DA3]">عدد الإحالات</p>
                      <p className="text-xs font-bold text-[#111214] mt-0.5">{selectedDealer.referral_count || 0}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-3.5 py-3">
                    <span className="w-8 h-8 rounded-lg bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0">
                      <FaCalendarAlt className="text-[#D97706] text-[11px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-[#9A9DA3]">تاريخ الانضمام</p>
                      <p className="text-xs font-bold text-[#111214] mt-0.5"><DateDisplay date={selectedDealer.created_at} /></p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Referrals */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-1 h-3.5 rounded-full bg-[#DC2626]" />
                    <h5 className="text-xs font-bold text-[#111214]">الإحالات الأخيرة</h5>
                  </div>
                  {!loadingReferrals && dealerReferrals.length > 0 && (
                    <span className="inline-flex items-center rounded-full bg-[#F7F7F5] border border-[#E7E8EA] px-2.5 py-1 text-[10px] font-bold text-[#62666D]">
                      {dealerReferrals.length} {dealerReferrals.length === 1 ? 'إحالة' : 'إحالات'}
                    </span>
                  )}
                </div>

                {loadingReferrals ? (
                  <div className="flex flex-col items-center justify-center py-10 gap-3 bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl">
                    <FaSpinner className="animate-spin text-[#DC2626] text-lg" />
                    <p className="text-[11px] font-bold text-[#9A9DA3]">جاري تحميل الإحالات...</p>
                  </div>
                ) : dealerReferrals.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 bg-[#FBFBFA] border border-dashed border-[#E7E8EA] rounded-xl">
                    <div className="w-10 h-10 rounded-full bg-white border border-[#E7E8EA] flex items-center justify-center mb-2">
                      <FaShareAlt className="text-[#D4D6DA] text-sm" />
                    </div>
                    <p className="text-xs font-bold text-[#62666D]">لا توجد إحالات</p>
                    <p className="text-[10px] text-[#9A9DA3] mt-0.5">ستظهر هنا إحالات الوكيل بعد تسجيلها</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {dealerReferrals.map(r => (
                      <div key={r.id} className="flex items-center justify-between gap-3 bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl px-3.5 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0">
                            <FaUser className="text-[#DC2626] text-[10px]" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#111214] truncate">{r.customer_name}</p>
                            <p className="text-[10px] text-[#9A9DA3] font-medium mt-0.5" dir="ltr">{r.customer_phone}</p>
                          </div>
                        </div>
                        {referralStatusBadge(r.status)}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="border-t border-[#E7E8EA] pt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[10px] font-medium text-[#9A9DA3]">
                <span className="flex items-center gap-1.5">
                  <FaCalendarAlt className="text-[9px]" />
                  تاريخ الإضافة: <span className="font-bold text-[#62666D]"><DateDisplay date={selectedDealer.created_at} /></span>
                </span>
                <span>
                  الحالة: <span className="font-bold text-[#62666D]">{selectedDealer.status === 'active' ? 'نشط' : selectedDealer.status === 'suspended' ? 'معلق' : 'غير نشط'}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-lg max-h-[80vh] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E8EA]">
              <h3 className="text-[#111214] font-black">{editingDealer ? 'تعديل الوكيل' : 'وكيل جديد'}</h3>
              <button onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]"><FaTimes className="text-sm" /></button>
            </div>
            <form onSubmit={handleFormSubmit} className="p-6 space-y-4 overflow-y-auto max-h-[60vh]" autoComplete="off">
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1 block">اسم النشاط *</label>
                <input type="text" value={formData.business_name} maxLength={200} onChange={e => { setFormData(p => ({ ...p, business_name: e.target.value.replace(/\s+/g, ' ') })); setFormErrors(p => ({ ...p, business_name: '' })) }} className={`w-full bg-white border ${formErrors.business_name ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]`} placeholder="اسم النشاط التجاري"  autoComplete="off"/>
                {formErrors.business_name && <p className="text-[#DC2626] text-xs mt-1">{formErrors.business_name}</p>}
              </div>
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1 block">رقم الهاتف *</label>
                <input type="tel" value={formData.phone} maxLength={15} onChange={e => { setFormData(p => ({ ...p, phone: formatSaudiPhoneInput(e.target.value) })); setFormErrors(p => ({ ...p, phone: '' })) }} className={`w-full bg-white border ${formErrors.phone ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]`} placeholder="05XXXXXXXX" dir="ltr"  autoComplete="off"/>
                {formErrors.phone && <p className="text-[#DC2626] text-xs mt-1">{formErrors.phone}</p>}
              </div>
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1 block">البريد الإلكتروني للدخول *</label>
                <input type="email" value={formData.email} maxLength={254} onChange={e => { setFormData(p => ({ ...p, email: e.target.value.replace(/[\u0621-\u064A\s]/g, '').toLowerCase() })); setFormErrors(p => ({ ...p, email: '' })) }} className={`w-full bg-white border ${formErrors.email ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]`} placeholder="email@example.com" dir="ltr" autoComplete="off" required />
                {formErrors.email && <p className="text-[#DC2626] text-xs mt-1">{formErrors.email}</p>}
              </div>
              {!editingDealer && (
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1 block">
                  كلمة المرور <span className="text-[#9A9DA3] font-medium">(اختيارية)</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={formData.password}
                    onChange={e => { setFormData(p => ({ ...p, password: e.target.value })); setFormErrors(p => ({ ...p, password: '' })) }}
                    className={`w-full bg-white border ${formErrors.password ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]`}
                    placeholder="اتركها فارغة ليتم توليدها تلقائياً"
                    dir="ltr"
                    autoComplete="new-password"
                  />
                  <button type="button" onClick={() => setShowPassword(p => !p)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] hover:text-[#62666D]" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
                    {showPassword ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
                  </button>
                </div>
                {formData.password && (
                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {passwordChecksShared(formData.password).map(c => (
                      <div key={c.label} className="flex items-center gap-1.5 text-[10px] font-bold">
                        <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 text-[8px] ${c.ok ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]' : 'bg-[#F7F7F5] text-[#B7B9BE] border border-[#E7E8EA]'}`}>{c.ok ? '✓' : '•'}</span>
                        <span className={c.ok ? 'text-[#047857]' : 'text-[#8A8D92]'}>{c.label}</span>
                      </div>
                    ))}
                  </div>
                )}
                {formErrors.password && <p className="text-[#DC2626] text-xs mt-1">{formErrors.password}</p>}
              </div>
              )}
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1 block">العنوان</label>
                <input type="text" value={formData.address} maxLength={500} onChange={e => setFormData(p => ({ ...p, address: e.target.value }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]" placeholder="العنوان"  autoComplete="off"/>
              </div>
              {isSuperAdmin && (
                <div>
                  <label className="text-xs font-bold text-[#62666D] mb-1 block">الفرع {editingDealer ? '' : '*'}</label>
                  <SelectList
                    value={formData.branch_id}
                    onChange={v => { setFormData(p => ({ ...p, branch_id: String(v || '') })); setFormErrors(p => ({ ...p, branch_id: '' })) }}
                    options={branches.map(b => ({ value: b.id, label: b.name }))}
                    placeholder="اختر الفرع"
                    ariaLabel="الفرع"
                    portal
                  />
                  {formErrors.branch_id && <p className="text-[#DC2626] text-xs mt-1">{formErrors.branch_id}</p>}
                </div>
              )}
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1 block">ملاحظات</label>
                <textarea rows={2} value={formData.notes} maxLength={2000} onChange={e => setFormData(p => ({ ...p, notes: e.target.value }))} className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] resize-none" placeholder="ملاحظات..." />
              </div>
              {formErrors.general && (
                <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-bold rounded-xl px-3 py-2.5 text-center">
                  {formErrors.general}
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={formSubmitting} className="flex-1 px-4 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {formSubmitting ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : editingDealer ? 'تحديث' : 'إضافة'}
                </button>
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all">إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetDealer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-md max-h-[80vh] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E8EA]">
              <div>
                <h3 className="text-[#111214] font-black">إعادة تعيين كلمة المرور</h3>
                <p className="text-[#62666D] text-xs mt-0.5" dir="ltr">{resetDealer.email || resetDealer.business_name}</p>
              </div>
              <button onClick={() => setResetDealer(null)} className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]"><FaTimes className="text-sm" /></button>
            </div>
            <form onSubmit={handleResetSubmit} className="p-6 space-y-4" autoComplete="off">
              <p className="text-xs text-[#62666D] leading-relaxed">سيُجبر الوكيل على تغيير كلمة المرور عند أول تسجيل دخول.</p>
              {resetError && (
                <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-bold rounded-xl px-3 py-2.5 text-center">{resetError}</div>
              )}
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1 block">كلمة المرور الجديدة *</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={resetForm.newPassword}
                    maxLength={72}
                    onChange={e => { setResetForm(p => ({ ...p, newPassword: e.target.value })); setResetError('') }}
                    className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]"
                    placeholder="كلمة مرور قوية"
                    dir="ltr"
                    autoComplete="new-password"
                  />
                  <button type="button" onClick={() => setShowPassword(p => !p)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] hover:text-[#62666D]" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
                    {showPassword ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
                  </button>
                </div>
                {resetForm.newPassword && (
                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {passwordChecksShared(resetForm.newPassword).map(c => (
                      <div key={c.label} className="flex items-center gap-1.5 text-[10px] font-bold">
                        <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 text-[8px] ${c.ok ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]' : 'bg-[#F7F7F5] text-[#B7B9BE] border border-[#E7E8EA]'}`}>{c.ok ? '✓' : '•'}</span>
                        <span className={c.ok ? 'text-[#047857]' : 'text-[#8A8D92]'}>{c.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1 block">تأكيد كلمة المرور *</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={resetForm.confirmPassword}
                  maxLength={72}
                  onChange={e => { setResetForm(p => ({ ...p, confirmPassword: e.target.value })); setResetError('') }}
                  className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]"
                  placeholder="أعد كتابة كلمة المرور"
                  dir="ltr"
                  autoComplete="new-password"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={resetSaving} className="flex-1 px-4 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50">
                  {resetSaving ? 'جاري الحفظ...' : 'إعادة التعيين'}
                </button>
                <button type="button" onClick={() => setResetDealer(null)} className="px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all">إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {createdCredentials && (
        <CredentialsModal
          email={createdCredentials.email}
          password={createdCredentials.password}
          title="تم إنشاء الوكيل بنجاح"
          who="الشريك"
          loginPath="/partner"
          goLabel="الذهاب إلى صفحة الشركاء"
          onClose={() => setCreatedCredentials(null)}
        />
      )}

    </div>
  )
}
