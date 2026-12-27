'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/components/AuthProvider'
import SelectList from '@/components/ui/SelectList'
import { passwordChecks as passwordChecksShared, validatePassword } from '@/lib/password-rules'
import PageHeader from '@/components/admin/PageHeader'
import ChangeOwnPasswordModal from '@/components/admin/ChangeOwnPasswordModal'
import PageToolbar from '@/components/admin/PageToolbar'
import DateDisplay from '@/components/ui/DateDisplay'
import {
 FaSearch,
 FaSpinner,
 FaBoxOpen,
 FaToggleOn,
 FaToggleOff,
 FaPlus,
 FaPen,
 FaCheckCircle,
 FaExclamationTriangle,
 FaTimes,
 FaUser,
 FaEnvelope,
 FaUserShield,
 FaTrash,
 FaKey,
 FaEye,
 FaEyeSlash,
  FaUsers,
} from 'react-icons/fa'

interface Staff {
 id: string
 email: string
 full_name: string
 phone: string | null
 role: string
 role_id: string
 branch_id: string | null
 is_active: boolean
 created_at: string
}

export default function UsersManager({ initialStaff, initialTotal, initialBranches, currentRole, currentBranchId, currentStaffId }: {
 initialStaff?: Staff[]
 initialTotal?: number
 initialBranches?: { id: string; name: string }[]
 currentRole?: string
 currentBranchId?: string | null
 currentStaffId?: string
} = {}) {
 const { hasPermission, staffInfo } = useAuth()
 const isSuperAdmin = (currentRole ?? staffInfo?.role) === 'super_admin'
 const skipInitialFetch = useRef(initialStaff !== undefined)
 const [staff, setStaff] = useState<Staff[]>(initialStaff ?? [])
 const [loading, setLoading] = useState(initialStaff === undefined)
 const [search, setSearch] = useState('')
 const [debouncedSearch, setDebouncedSearch] = useState('')
 const [page, setPage] = useState(1)
 const [total, setTotal] = useState(initialTotal ?? 0)
 const [pageSize] = useState(20)
 const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
 const [showForm, setShowForm] = useState(false)
 const [editingStaff, setEditingStaff] = useState<Staff | null>(null)
 const [roles, setRoles] = useState<{ id: string; name: string }[]>([])
 const [branches, setBranches] = useState<{ id: string; name: string }[]>(initialBranches ?? [])
 const [formData, setFormData] = useState({ email: '', full_name: '', role_id: '', role: '', branch_id: '', password: '' })
 const [formErrors, setFormErrors] = useState<Record<string, string>>({})
 const [formSubmitting, setFormSubmitting] = useState(false)
 const [actionLoading, setActionLoading] = useState<string | null>(null)
 const [passwordStaff, setPasswordStaff] = useState<Staff | null>(null)
 const [passwordForm, setPasswordForm] = useState({ newPassword: '', confirmPassword: '', secretCode: '' })
 const [passwordSaving, setPasswordSaving] = useState(false)
 const [showPassword, setShowPassword] = useState(false)
 const [showSecretCode, setShowSecretCode] = useState(false)
 const [passwordError, setPasswordError] = useState('')
 const [createdCredentials, setCreatedCredentials] = useState<{ email: string; password: string } | null>(null)
 const [ownPasswordOpen, setOwnPasswordOpen] = useState(false)
 const [formModalError, setFormModalError] = useState('')

 const canCreate = hasPermission('staff', 'create')
 const canUpdate = hasPermission('staff', 'update')
 const canDelete = hasPermission('staff', 'delete')

 const pw = passwordForm.newPassword
 const passwordChecks = passwordChecksShared(pw)

 useEffect(() => {
   if (!notification) return
   const t = setTimeout(() => setNotification(null), 4000)
   return () => clearTimeout(t)
 }, [notification])

 const loadStaff = useCallback(async (p: number) => {
 setLoading(true)
 try {
 const { getStaff } = await import('@/app/actions/staff')
 const result = await getStaff(debouncedSearch || undefined, p, pageSize)
 if (result.success) {
 setStaff(result.data || [])
 setTotal(result.pagination?.total || 0)
 }
 } finally {
 setLoading(false)
 }
 }, [debouncedSearch, pageSize])

 useEffect(() => {
   const t = setTimeout(() => setDebouncedSearch(search), 300)
   return () => clearTimeout(t)
 }, [search])

 useEffect(() => {
   if (skipInitialFetch.current) {
     skipInitialFetch.current = false
     return
   }
   loadStaff(page)
 }, [page, loadStaff])

 const totalPages = Math.ceil(total / pageSize)

 const loadRoles = async () => {
   if (roles.length === 0) {
     try {
       const { getRoles } = await import('@/app/actions/roles')
       const res = await getRoles()
       if (res.success) setRoles(res.data || [])
     } catch {}
   }
 }

 const loadBranches = async () => {
   if (branches.length === 0) {
     try {
       const { getBranches } = await import('@/app/actions/branches')
       const res = await getBranches()
       if (res.success) setBranches((res.data || []).map(b => ({ id: b.id, name: b.name })))
     } catch {}
   }
 }

 const handleOpenForm = async (s?: Staff) => {
   await Promise.all([isSuperAdmin ? loadRoles() : Promise.resolve(), loadBranches()])
   if (s) {
     setEditingStaff(s)
     setFormData({ email: s.email, full_name: s.full_name, role_id: s.role_id, role: s.role, branch_id: s.branch_id || '', password: '' })
   } else {
     setEditingStaff(null)
     setFormData({
       email: '',
       full_name: '',
       role_id: '',
       role: '',
       branch_id: isSuperAdmin ? (branches[0]?.id || '') : (currentBranchId || ''),
       password: '',
     })
   }
   setFormErrors({})
   setFormModalError('')
   setShowForm(true)
 }

 const handleFormSubmit = async (e: React.FormEvent) => {
   e.preventDefault()
   setFormErrors({})
   setFormModalError('')
   const errs: Record<string, string> = {}
   const email = formData.email.trim().toLowerCase()
   const fullName = formData.full_name.trim().replace(/\s+/g, ' ')

   if (!editingStaff) {
     if (!email) errs.email = 'البريد الإلكتروني مطلوب'
     else if (/[\u0621-\u064A]/.test(email)) errs.email = 'لا يُسمح بأحرف عربية في البريد الإلكتروني'
     else if (email.length > 254) errs.email = 'البريد الإلكتروني طويل جداً (254 حرف كحد أقصى)'
     else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.email = 'البريد الإلكتروني غير صحيح'
   }

   if (!fullName) errs.full_name = 'الاسم الكامل مطلوب'
   else if (fullName.length < 2) errs.full_name = 'الاسم يجب أن يكون حرفين على الأقل'
   else if (fullName.length > 200) errs.full_name = 'الاسم طويل جداً (200 حرف كحد أقصى)'

   if (isSuperAdmin && editingStaff?.role !== 'super_admin' && !formData.role_id) errs.role_id = 'يرجى اختيار الدور'
   const chosenPassword = formData.password.trim()
   if (!editingStaff && chosenPassword) {
     const policyError = validatePassword(chosenPassword)
     if (policyError) errs.password = policyError
   }
   if (Object.keys(errs).length > 0) { setFormErrors(errs); return }
   setFormSubmitting(true)
    try {
      if (editingStaff) {
       const { updateStaff } = await import('@/app/actions/staff')
        const roleChanged = formData.role_id !== editingStaff.role_id
        const branchChanged = formData.branch_id !== (editingStaff.branch_id || '')
        const result = await updateStaff(editingStaff.id, {
          full_name: fullName,
          ...(roleChanged ? { role_id: formData.role_id } : {}),
          ...(branchChanged ? { branch_id: formData.branch_id || null } : {}),
        })
       if (result.success) {
         setNotification({ type: 'success', message: 'تم تحديث الموظف بنجاح' })
         setShowForm(false)
         loadStaff(page)
       } else {
         setFormModalError(result.error || 'حدث خطأ')
       }
     } else {
       const { createStaff } = await import('@/app/actions/staff')
        const result = await createStaff({
          email,
          full_name: fullName,
          ...(isSuperAdmin ? { role_id: formData.role_id, branch_id: formData.branch_id || null } : {}),
          ...(chosenPassword ? { password: chosenPassword } : {}),
        })
       if (result.success) {
         setNotification({ type: 'success', message: 'تم إنشاء الموظف بنجاح' })
         setShowForm(false)
         loadStaff(page)
         if (result.initialPassword) {
           setCreatedCredentials({ email, password: result.initialPassword })
         }
       } else {
         setFormModalError(result.error || 'حدث خطأ')
       }
     }
   } catch {
     setFormModalError('حدث خطأ غير متوقع')
   } finally {
     setFormSubmitting(false)
   }
 }

 const handleToggleStatus = async (s: Staff) => {
   setActionLoading(s.id)
   try {
     const { toggleStaffStatus } = await import('@/app/actions/staff')
     const result = await toggleStaffStatus(s.id)
     if (result.success) {
       setNotification({ type: 'success', message: s.is_active ? 'تم تعطيل الموظف' : 'تفعيل الموظف بنجاح' })
       loadStaff(page)
     } else {
       setNotification({ type: 'error', message: result.error || 'حدث خطأ' })
     }
   } catch {
     setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
   } finally {
     setActionLoading(null)
   }
 }

 const handleDeleteStaff = async (s: Staff) => {
   if (!window.confirm(`حذف الموظف «${s.full_name || s.email}»؟ لا يمكن التراجع.`)) return
   setActionLoading(s.id)
   try {
     const { deleteStaff } = await import('@/app/actions/staff')
     const result = await deleteStaff(s.id)
     if (result.success) {
       setNotification({ type: 'success', message: 'تم حذف الموظف بنجاح' })
       loadStaff(page)
     } else {
       setNotification({ type: 'error', message: result.error || 'حدث خطأ' })
     }
   } catch {
     setNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
   } finally {
     setActionLoading(null)
   }
 }

 const handleResetPassword = async () => {
   if (!passwordStaff) return
   const newPw = passwordForm.newPassword.trim()
   const policyError = validatePassword(newPw)
   if (policyError) { setPasswordError(policyError); return }
   if (newPw !== passwordForm.confirmPassword.trim()) {
     setPasswordError('تأكيد كلمة المرور غير مطابق')
     return
   }
   setPasswordSaving(true)
   try {
     const { resetStaffPassword } = await import('@/app/actions/user-passwords')
     const result = await resetStaffPassword(
       passwordStaff.id,
       newPw,
       isSuperAdmin ? passwordForm.secretCode : ''
     )
     if (result.success) {
       setNotification({ type: 'success', message: 'تم تغيير كلمة المرور بنجاح' })
       setPasswordStaff(null)
       setPasswordForm({ newPassword: '', confirmPassword: '', secretCode: '' })
       setPasswordError('')
     } else {
       setPasswordError(result.error || 'حدث خطأ')
     }
   } catch {
     setPasswordError('حدث خطأ غير متوقع')
   } finally {
     setPasswordSaving(false)
   }
 }

 const roleBadge = (role: string) => {
 const map: Record<string, string> = {
 super_admin: 'bg-[#FEF2F2] text-[#DC2626]',
 branch_admin: 'bg-[#EEF2FF] text-[#4F46E5]',
 admin: 'bg-[#FFFBEB] text-[#D97706]',
 receptionist: 'bg-[#EFF6FF] text-[#2563EB]',
 inventory_manager: 'bg-[#FAF5FF] text-[#7C3AED]',
 technician: 'bg-[#ECFDF5] text-[#059669]',
 accountant: 'bg-[#ECFEFF] text-[#0891B2]',
 }
 const cls = map[role] || 'bg-[#F1F2F3] text-[#62666D]'
 return <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${cls}`}>{role}</span>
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
 breadcrumb="الرئيسية › المستخدمين"
 title="المستخدمين"
 description="إدارة الموظفين والصلاحيات"
 icon={<FaUsers className="text-white text-lg" />}
 action={
 canCreate && (
 <button onClick={() => handleOpenForm()} className="h-11 px-5 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] hover:shadow-lg hover:shadow-red-500/25 text-white text-sm font-bold transition-all inline-flex items-center gap-2">
 <FaPlus className="text-xs" />
 موظف جديد
 </button>
 )
 } />
 

 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl overflow-hidden">
  <PageToolbar
 flush
 count={staff.length}
 countLabel="موظف"
 onClear={() => { setSearch(''); setPage(1) }}
>
<div className="mb-4">
 <div className="relative">
 <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#62666D] text-sm" />
 <input
 type="text"
 autoComplete="off"
 placeholder="بحث بالاسم أو البريد أو الهاتف..."
 value={search}
 onChange={(e) => setSearch(e.target.value)}
 className="w-full bg-white border border-[#E7E8EA] shadow-sm rounded-xl py-2.5 pr-10 pl-4 text-[#111214] text-sm placeholder-slate-500 focus:outline-none focus:border-[#DC2626]"
 />
 </div>
 </div>
</PageToolbar>

 
 {loading ? (
 <div className="p-12 text-center">
 <FaSpinner className="animate-spin text-[#DC2626] text-2xl mx-auto mb-2" />
 <p className="text-[#62666D] text-sm">جاري التحميل...</p>
 </div>
 ) : staff.length === 0 ? (
 <div className="p-12 text-center">
 <FaBoxOpen className="text-[#62666D] text-3xl mx-auto mb-2" />
 <p className="text-[#62666D] text-sm">لا يوجد موظفين</p>
 </div>
 ) : (
 <div className="overflow-x-auto">
 <table className="w-full text-sm">
 <thead>
 <tr className="bg-[#991B1B] border-b border-[#991B1B]">
 <th className="text-right px-4 py-3 text-white font-bold text-xs">الاسم</th>
 <th className="text-right px-4 py-3 text-white font-bold text-xs">البريد</th>
 <th className="text-right px-4 py-3 text-white font-bold text-xs">الدور</th>
 <th className="text-right px-4 py-3 text-white font-bold text-xs">الفرع</th>
 <th className="text-right px-4 py-3 text-white font-bold text-xs">الحالة</th>
 <th className="text-right px-4 py-3 text-white font-bold text-xs">تاريخ الإنشاء</th>
 <th className="text-right px-4 py-3 text-white font-bold text-xs">إجراءات</th>
 </tr>
 </thead>
 <tbody>
 {staff.map(s => (
 <tr key={s.id} className="border-b border-[#E7E8EA] hover:bg-[#F1F2F3]">
 <td className="px-4 py-3 text-[#111214] font-bold">{s.full_name || s.email}</td>
 <td className="px-4 py-3 text-[#111214]">{s.email}</td>
 <td className="px-4 py-3">{roleBadge(s.role)}</td>
 <td className="px-4 py-3 text-[#62666D] text-xs">
 {s.branch_id ? (branches.find(b => b.id === s.branch_id)?.name || '—') : 'كل الفروع'}
 </td>
 <td className="px-4 py-3">
 {s.is_active ? (
 <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] px-2.5 py-1 text-[11px] font-bold">
 <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
 نشط
 </span>
 ) : (
 <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] px-2.5 py-1 text-[11px] font-bold">
 <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" />
 معطل
 </span>
 )}
 </td>
 <td className="px-4 py-3 text-[#62666D] text-xs">
 <DateDisplay date={s.created_at} />
 </td>
 <td className="px-4 py-3">
 <div className="flex items-center gap-1">
 {canUpdate && <button onClick={() => handleOpenForm(s)} className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D] hover:text-[#111214]"><FaPen className="text-xs" /></button>}
 {canUpdate && (
 <button onClick={() => handleToggleStatus(s)} disabled={actionLoading === s.id} className="p-1.5 rounded-lg hover:bg-[#F1F2F3] disabled:opacity-50">
 {actionLoading === s.id ? <FaSpinner className="animate-spin text-xs" /> : s.is_active ? <FaToggleOff className="text-[#DC2626] text-sm" /> : <FaToggleOn className="text-[#059669] text-sm" />}
 </button>
 )}
 {(isSuperAdmin || currentRole === 'branch_admin' || staffInfo?.role === 'branch_admin') && (
 <button
   onClick={() => {
     if (!isSuperAdmin && s.id === currentStaffId) {
       setOwnPasswordOpen(true)
       return
     }
     setPasswordStaff(s)
     setPasswordForm({ newPassword: '', confirmPassword: '', secretCode: '' })
     setShowPassword(false)
     setShowSecretCode(false)
     setPasswordError('')
   }}
   className="p-1.5 rounded-lg hover:bg-[#EEF2FF] text-[#4F46E5]"
   title="تغيير كلمة المرور"
 >
   <FaKey className="text-xs" />
 </button>
 )}
 {canDelete && s.role !== 'super_admin' && (
 <button onClick={() => handleDeleteStaff(s)} disabled={actionLoading === s.id} className="p-1.5 rounded-lg hover:bg-[#FEF2F2] text-[#DC2626] disabled:opacity-50" title="حذف الموظف">
 {actionLoading === s.id ? <FaSpinner className="animate-spin text-xs" /> : <FaTrash className="text-xs" />}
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

 {totalPages > 1 && (
 <div className="flex items-center justify-center gap-2 mt-4">
 <button
 onClick={() => setPage(p => Math.max(1, p - 1))}
 disabled={page === 1}
 className="px-3 py-1.5 rounded-lg bg-[#F7F7F5] text-[#62666D] text-xs font-bold disabled:opacity-30"
 >
 السابق
 </button>
 <span className="text-[#62666D] text-xs">{page} / {totalPages}</span>
 <button
 onClick={() => setPage(p => Math.min(totalPages, p + 1))}
 disabled={page === totalPages}
 className="px-3 py-1.5 rounded-lg bg-[#F7F7F5] text-[#62666D] text-xs font-bold disabled:opacity-30"
 >
 التالي
 </button>
 </div>
 )}

 {showForm && (
 <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
 <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-lg max-h-[80vh] overflow-hidden">
 <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E8EA]">
 <h3 className="text-[#111214] font-black">{editingStaff ? 'تعديل الموظف' : 'موظف جديد'}</h3>
 <button onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]"><FaTimes className="text-sm" /></button>
 </div>
 <form onSubmit={handleFormSubmit} className="p-6 space-y-4 overflow-y-auto max-h-[60vh]" autoComplete="off">
 {formModalError && (
 <div className="flex items-start gap-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs font-bold text-[#DC2626]">
 <FaExclamationTriangle className="text-sm shrink-0 mt-0.5" />
 <span>{formModalError}</span>
 </div>
 )}
 {!editingStaff && (
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">البريد الإلكتروني *</label>
 <input
   type="email"
   required
   maxLength={254}
   value={formData.email}
   onChange={e => { setFormData(p => ({ ...p, email: e.target.value.replace(/[\u0621-\u064A\s]/g, '').toLowerCase() })); setFormErrors(p => ({ ...p, email: '' })) }}
   className={`w-full bg-white border ${formErrors.email ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]`}
   placeholder="email@example.com"
   dir="ltr"
   autoComplete="off"
   inputMode="email"
 />
 <div className="mt-1 flex items-center justify-between gap-2">
   {formErrors.email ? <p className="text-[#DC2626] text-xs">{formErrors.email}</p> : <span />}
   <span className="text-[10px] text-[#9A9DA3]" dir="ltr">{formData.email.trim().length}/254</span>
 </div>
 </div>
 )}
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">الاسم الكامل *</label>
 <input
   type="text"
   required
   minLength={2}
   maxLength={200}
   value={formData.full_name}
   onChange={e => { setFormData(p => ({ ...p, full_name: e.target.value.replace(/\s+/g, ' ') })); setFormErrors(p => ({ ...p, full_name: '' })) }}
   className={`w-full bg-white border ${formErrors.full_name ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]`}
   placeholder="الاسم الكامل"
   autoComplete="off"
 />
 <div className="mt-1 flex items-center justify-between gap-2">
   {formErrors.full_name ? <p className="text-[#DC2626] text-xs">{formErrors.full_name}</p> : <span />}
   <span className="text-[10px] text-[#9A9DA3]">{formData.full_name.trim().length}/200</span>
 </div>
 </div>
 {isSuperAdmin && editingStaff?.role !== 'super_admin' && (
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">الدور *</label>
 <SelectList
   value={String(formData.role_id)}
   onChange={v => setFormData(p => ({ ...p, role_id: v }))}
   options={roles.filter(r => r.name !== 'super_admin').map(r => ({ value: String(r.id), label: r.name }))}
   placeholder="اختر الدور"
   ariaLabel="الدور"
   portal
 />
 {formErrors.role_id && <p className="text-[#DC2626] text-xs mt-1">{formErrors.role_id}</p>}
 </div>
 )}
 {isSuperAdmin && (!editingStaff || editingStaff.role !== 'super_admin') && (
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">الفرع</label>
 <SelectList
   value={String(formData.branch_id)}
   onChange={v => setFormData(p => ({ ...p, branch_id: v }))}
   options={branches.map(b => ({ value: b.id, label: b.name }))}
   placeholder="بدون فرع"
   ariaLabel="الفرع"
   portal
 />
 </div>
 )}
 {!editingStaff && (
 <div>
 <label className="text-xs font-bold text-[#62666D] mb-1 block">كلمة المرور <span className="text-[#9A9DA3] font-medium">(اختيارية)</span></label>
 <div className="relative">
   <input
     type={showPassword ? 'text' : 'password'}
     value={formData.password}
     maxLength={72}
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
 <div className="flex gap-3 pt-2">
 <button type="submit" disabled={formSubmitting} className="flex-1 px-4 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2">
 {formSubmitting ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : editingStaff ? 'تحديث' : 'إضافة'}
 </button>
 <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all">إلغاء</button>
 </div>
 </form>
 </div>
 </div>
 )}

 {passwordStaff && (
 <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
   <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-md">
     <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E8EA]">
       <div>
         <h3 className="text-[#111214] font-black">تغيير كلمة المرور</h3>
         <p className="text-[#62666D] text-xs mt-0.5" dir="ltr">{passwordStaff.email}</p>
       </div>
       <button onClick={() => setPasswordStaff(null)} className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]"><FaTimes className="text-sm" /></button>
     </div>
     <div className="p-6 space-y-4">
       {passwordError && (
         <div className="flex items-start gap-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs font-bold text-[#DC2626]">
           <FaExclamationTriangle className="text-sm shrink-0 mt-0.5" />
           <span>{passwordError}</span>
         </div>
       )}
       <div>
         <label className="text-xs font-bold text-[#62666D] mb-1 block">كلمة المرور الجديدة</label>
         <div className="relative">
           <input type={showPassword ? 'text' : 'password'} value={passwordForm.newPassword} onChange={e => { setPasswordForm(p => ({ ...p, newPassword: e.target.value })); setPasswordError('') }} dir="ltr" className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]"  autoComplete="new-password"/>
           <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#62666D] hover:text-[#111214]" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
             {showPassword ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
           </button>
         </div>
         <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1">
           {passwordChecks.map(check => (
             <div
               key={check.label}
               className={`flex items-center gap-1.5 text-[10px] font-bold transition-colors ${
                 check.ok ? 'text-[#059669]' : 'text-[#9CA3AF]'
               }`}
             >
               <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] shrink-0 ${
                 check.ok ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#F3F4F6] text-[#9CA3AF]'
               }`}>
                 {check.ok ? '✓' : '•'}
               </span>
               {check.label}
             </div>
           ))}
         </div>
       </div>
       <div>
         <label className="text-xs font-bold text-[#62666D] mb-1 block">تأكيد كلمة المرور</label>
         <div className="relative">
           <input type={showPassword ? 'text' : 'password'} value={passwordForm.confirmPassword} onChange={e => { setPasswordForm(p => ({ ...p, confirmPassword: e.target.value })); setPasswordError('') }} dir="ltr" className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]"  autoComplete="new-password"/>
           <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#62666D] hover:text-[#111214]" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
             {showPassword ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
           </button>
         </div>
         {passwordForm.confirmPassword && (
           <p className={`mt-1.5 text-[11px] font-bold flex items-center gap-1.5 ${
             passwordForm.confirmPassword === passwordForm.newPassword
               ? 'text-[#059669]'
               : 'text-[#DC2626]'
           }`}>
             {passwordForm.confirmPassword === passwordForm.newPassword ? '✓ متطابقتان' : '✗ غير متطابقتين'}
           </p>
         )}
       </div>
       {isSuperAdmin && (
       <div>
         <label className="text-xs font-bold text-[#62666D] mb-1 block">الرمز الخاص</label>
         <div className="relative">
           <input type={showSecretCode ? 'text' : 'password'} value={passwordForm.secretCode} onChange={e => { setPasswordForm(p => ({ ...p, secretCode: e.target.value })); setPasswordError('') }} dir="ltr" className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]" placeholder="أدخل الرمز الخاص"  autoComplete="new-password"/>
           <button type="button" onClick={() => setShowSecretCode(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#62666D] hover:text-[#111214]" aria-label={showSecretCode ? 'إخفاء الرمز' : 'إظهار الرمز'}>
             {showSecretCode ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
           </button>
         </div>
       </div>
       )}
       <div className="flex gap-3 pt-2">
         <button onClick={handleResetPassword} disabled={passwordSaving} className="flex-1 px-4 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] text-white rounded-xl text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2">
           {passwordSaving ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : <><FaKey /> حفظ كلمة المرور</>}
         </button>
         <button onClick={() => setPasswordStaff(null)} className="px-4 py-2.5 bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D] rounded-xl text-sm font-bold">إلغاء</button>
       </div>
     </div>
   </div>
 </div>
 )}

 {createdCredentials && (
 <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
   <div className="bg-white border border-[#E7E8EA] rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
     <div className="relative px-6 pt-8 pb-6 text-center bg-gradient-to-b from-[#ECFDF5] to-white border-b border-[#F1F2F3]">
       <div className="w-14 h-14 rounded-2xl bg-[#059669] flex items-center justify-center mx-auto shadow-lg shadow-[#059669]/25">
         <FaCheckCircle className="text-white text-xl" />
       </div>
       <h3 className="text-lg font-black text-[#111214] mt-4">تم إنشاء الموظف بنجاح</h3>
       <p className="text-xs text-[#62666D] mt-1.5 leading-relaxed">بيانات الدخول، تُعرض مرة واحدة فقط، احفظها الآن</p>
     </div>
     <div className="p-6 space-y-4">
       <div className="bg-[#FAFAF9] border border-[#ECEDEC] rounded-2xl p-4 space-y-3">
         <div>
           <div className="text-[11px] font-bold text-[#9A9DA3] mb-1">البريد الإلكتروني</div>
           <div className="font-bold text-[#111214] select-all text-sm" dir="ltr">{createdCredentials.email}</div>
         </div>
         <div className="h-px bg-[#ECEDEC]" />
         <div>
           <div className="text-[11px] font-bold text-[#9A9DA3] mb-1">كلمة المرور الأولية</div>
           <div className="font-black text-[#111214] select-all text-sm tracking-wide" dir="ltr">{createdCredentials.password}</div>
         </div>
       </div>
       <div className="flex items-start gap-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2.5">
         <FaExclamationTriangle className="text-[#D97706] text-xs shrink-0 mt-0.5" />
         <p className="text-[11px] text-[#92400E] leading-relaxed font-bold">سيُطلب من الموظف تغيير كلمة المرور تلقائياً عند أول تسجيل دخول.</p>
       </div>
       <div className="flex gap-3">
         <button
           type="button"
           onClick={() => navigator.clipboard?.writeText(`${createdCredentials.email}\n${createdCredentials.password}`)}
           className="flex-1 px-4 py-2.5 bg-[#111214] hover:bg-[#1A1C22] text-white rounded-xl text-sm font-bold transition-all"
         >
           نسخ البيانات
         </button>
         <button onClick={() => setCreatedCredentials(null)} className="flex-1 px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all">تم الحفظ</button>
       </div>
     </div>
   </div>
 </div>
 )}

 <ChangeOwnPasswordModal open={ownPasswordOpen} onClose={() => setOwnPasswordOpen(false)} />
 </div>
 )
}
