'use client'

import { useEffect, useState } from 'react'
import {
 FaCog,
 FaShieldAlt,
 FaDatabase,
 FaServer,
 FaTrash,
 FaSpinner,
 FaTimes,
 FaTools,
 FaPhone,
 FaEye,
 FaEyeSlash,
} from 'react-icons/fa'
import { useAuth } from '@/components/AuthProvider'
import { useContact } from '@/components/ContactProvider'
import SiteInfoSettingsCard from '@/components/admin/SiteInfoSettingsCard'
import PageHeader from '@/components/admin/PageHeader'

export default function SettingsManager() {
 const { staffInfo, hasPermission } = useAuth()
 const isSuperAdmin = staffInfo?.role === 'super_admin'

 const [showTokenSettings, setShowTokenSettings] = useState(false)
 const [currentToken, setCurrentToken] = useState('')
 const [newToken, setNewToken] = useState('')
 const [tokenSettingsLoading, setTokenSettingsLoading] = useState(false)
 const [tokenSettingsError, setTokenSettingsError] = useState('')
 const [tokenSettingsSuccess, setTokenSettingsSuccess] = useState('')
 const [showCurrentToken, setShowCurrentToken] = useState(false)
 const [showNewToken, setShowNewToken] = useState(false)

 const [maintenanceMode, setMaintenanceMode] = useState(false)
 const [maintenanceMessage, setMaintenanceMessage] = useState('')
 const [maintenanceLoading, setMaintenanceLoading] = useState(false)
 const [maintenanceError, setMaintenanceError] = useState('')
 const [confirmMaintOpen, setConfirmMaintOpen] = useState(false)
 const contact = useContact()
 const [contactPhone, setContactPhone] = useState(contact.phone)
 const [contactWaCustom, setContactWaCustom] = useState(contact.whatsappCustom)
 const [contactWa, setContactWa] = useState(contact.whatsappCustom ? contact.whatsapp : '')
 const [contactError, setContactError] = useState('')
 const [contactSaving, setContactSaving] = useState(false)
 const [contactSuccess, setContactSuccess] = useState('')
 const [graceMinutes, setGraceMinutes] = useState('20')
 const [capacity, setCapacity] = useState('5')
 const [graceLoading, setGraceLoading] = useState(false)
 const [graceSaving, setGraceSaving] = useState(false)
 const [graceError, setGraceError] = useState('')
 const [graceSuccess, setGraceSuccess] = useState('')
 const canUpdateSettings = hasPermission('settings', 'update')

 const tokenChecks = [
   {
     label: '8 أحرف على الأقل (وبحد أقصى 72)',
     message: 'الرمز يجب أن يكون 8 أحرف على الأقل',
     ok: newToken.length >= 8 && newToken.length <= 72,
   },
   {
     label: 'حرف كبير واحد (A-Z)',
     message: 'الرمز يجب أن يحتوي على حرف كبير',
     ok: /[A-Z]/.test(newToken),
   },
   {
     label: 'حرف صغير واحد (a-z)',
     message: 'الرمز يجب أن يحتوي على حرف صغير',
     ok: /[a-z]/.test(newToken),
   },
   {
     label: 'رقم واحد (0-9)',
     message: 'الرمز يجب أن يحتوي على رقم',
     ok: /[0-9]/.test(newToken),
   },
   {
     label: 'رمز خاص (@ $ ! % * ? & _)',
     message: 'الرمز يجب أن يحتوي على رمز خاص',
     ok: /[@$!%*?&_]/.test(newToken),
   },
   {
     label: 'إنجليزية وأرقام ورموز فقط',
     message: 'الرمز يقبل الإنجليزية والأرقام والرموز فقط',
     ok: /^[A-Za-z0-9@$!%*?&_]*$/.test(newToken),
   },
 ]

 useEffect(() => {
   let cancelled = false
   ;(async () => {
     try {
       const { getMaintenanceSetting } = await import('@/app/actions/settings')
       const res = await getMaintenanceSetting()
       if (cancelled) return
       if (res.success) {
         setMaintenanceMode(res.data.maintenanceMode)
         setMaintenanceMessage(res.data.maintenanceMessage)
       } else {
         setMaintenanceError(res.error || 'تعذر جلب إعداد الصيانة')
       }
     } catch {
       if (!cancelled) setMaintenanceError('تعذر جلب إعداد الصيانة')
     }
   })()
   return () => { cancelled = true }
 }, [])

 // Workshop settings: maximum operational capacity + late-arrival grace.
 useEffect(() => {
   if (!canUpdateSettings) return
   let cancelled = false
   ;(async () => {
     setGraceLoading(true)
     try {
       const { getWorkshopSettings } = await import('@/app/actions/workshop')
       const res = await getWorkshopSettings()
       if (!cancelled && res.success) {
         setGraceMinutes(String(res.graceMinutes))
         setCapacity(String(res.capacity))
       }
     } catch {
       // keep the defaults
     } finally {
       if (!cancelled) setGraceLoading(false)
     }
   })()
   return () => { cancelled = true }
 }, [canUpdateSettings])

 const saveGrace = async () => {
   const grace = Number(graceMinutes)
   const cap = Number(capacity)
   if (!Number.isFinite(cap) || cap < 1 || cap > 100) {
     setGraceError('القدرة التشغيلية يجب أن تكون بين 1 و 100 سيارة')
     return
   }
   if (!Number.isFinite(grace) || grace < 1 || grace > 240) {
     setGraceError('المهلة يجب أن تكون بين 1 و 240 دقيقة')
     return
   }
   setGraceSaving(true)
   setGraceError('')
   setGraceSuccess('')
   try {
     const { updateWorkshopSettings } = await import('@/app/actions/workshop')
     const res = await updateWorkshopSettings({ capacity: cap, graceMinutes: grace })
     if (res.success) setGraceSuccess('تم حفظ إعدادات المركز بنجاح')
     else setGraceError(res.error || 'تعذر حفظ إعدادات المركز')
   } catch {
     setGraceError('حدث خطأ غير متوقع')
   } finally {
     setGraceSaving(false)
   }
 }

 const applyMaintenance = async (enabled: boolean) => {
   setMaintenanceLoading(true)
   setMaintenanceError('')
   try {
     const { setMaintenanceSetting } = await import('@/app/actions/settings')
     const res = await setMaintenanceSetting({ enabled, message: maintenanceMessage })
     if (res.success) {
       setMaintenanceMode(enabled)
     } else {
       setMaintenanceError(res.error || 'تعذر حفظ الإعداد')
     }
   } catch {
     setMaintenanceError('حدث خطأ غير متوقع')
   } finally {
     setMaintenanceLoading(false)
     setConfirmMaintOpen(false)
   }
 }

 // The message has no save button: persist it when the field loses focus.
 const saveMessageOnly = async () => {
   if (maintenanceLoading || !maintenanceMessage.trim()) return
   try {
     const { setMaintenanceSetting } = await import('@/app/actions/settings')
     const res = await setMaintenanceSetting({ enabled: maintenanceMode, message: maintenanceMessage })
     if (!res.success) setMaintenanceError(res.error || 'تعذر حفظ الرسالة')
   } catch {
     setMaintenanceError('تعذر حفظ الرسالة')
   }
 }

  const saveContact = async () => {
    if (!contactPhone.trim()) {
      setContactError('رقم الاتصال مطلوب')
      return
    }
    setContactSaving(true)
    setContactError('')
    setContactSuccess('')
    try {
      const { setContactSetting } = await import('@/app/actions/settings')
      const res = await setContactSetting({
        phone: contactPhone,
        whatsappCustom: contactWaCustom,
        whatsapp: contactWa,
      })
      if (res.success) setContactSuccess('تم الحفظ بنجاح')
      else setContactError(res.error || 'تعذر حفظ أرقام التواصل')
    } catch {
      setContactError('تعذر حفظ أرقام التواصل')
    } finally {
      setContactSaving(false)
    }
  }

 const handleSaveToken = async () => {
   if (!currentToken.trim() || !newToken.trim()) return
   const failed = tokenChecks.find(c => !c.ok)
   if (failed) {
     setTokenSettingsError(failed.message)
     return
   }
   setTokenSettingsLoading(true)
   setTokenSettingsError('')
   setTokenSettingsSuccess('')
   try {
     const { sha256 } = await import('@/lib/crypto')
     const { setDeleteToken } = await import('@/app/actions/bookings')
     const result = await setDeleteToken(await sha256(currentToken.trim()), await sha256(newToken.trim()))
     if (result.success) {
       setTokenSettingsSuccess('تم تحديث رمز الحذف بنجاح')
       setCurrentToken('')
       setNewToken('')
     } else {
       setTokenSettingsError(result.error || 'حدث خطأ')
     }
   } catch {
     setTokenSettingsError('حدث خطأ غير متوقع')
   } finally {
     setTokenSettingsLoading(false)
   }
 }

 return (
 <div className="space-y-4 sm:space-y-6">
 <PageHeader
 breadcrumb="الرئيسية › الإعدادات"
 title="الإعدادات"
 description="إعدادات النظام"
 icon={<FaCog className="text-white text-lg" />}
 />

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
 <div className="flex items-center gap-3 mb-3">
 <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] flex items-center justify-center text-[#DC2626]">
 <FaShieldAlt className="text-sm" />
 </div>
 <h3 className="text-[#111214] font-black">الأمان</h3>
 </div>
 <p className="text-[#62666D] text-xs">إدارة كلمات المرور والصلاحيات</p>
 </div>

 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
 <div className="flex items-center gap-3 mb-3">
 <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500/20 to-blue-600/10 flex items-center justify-center text-[#2563EB]">
 <FaCog className="text-sm" />
 </div>
 <h3 className="text-[#111214] font-black">النظام</h3>
 </div>
 <p className="text-[#62666D] text-xs">إعدادات النظام العامة</p>
 </div>

 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
 <div className="flex items-center gap-3 mb-3">
 <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500/20 to-purple-600/10 flex items-center justify-center text-[#7C3AED]">
 <FaDatabase className="text-sm" />
 </div>
 <h3 className="text-[#111214] font-black">قاعدة البيانات</h3>
 </div>
 <p className="text-[#62666D] text-xs">معلومات قاعدة البيانات</p>
 </div>

 <div className="bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
 <div className="flex items-center gap-3 mb-3">
 <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-600/10 flex items-center justify-center text-[#D97706]">
 <FaServer className="text-sm" />
 </div>
 <h3 className="text-[#111214] font-black">الخادم</h3>
 </div>
 <p className="text-[#62666D] text-xs">معلومات الخادم والأداء</p>
 </div>
 </div>

 {canUpdateSettings && (
 <div className="mt-4 bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
   <div className="flex items-start justify-between gap-4 flex-wrap">
     <div className="flex items-center gap-3">
       <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${maintenanceMode ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#F7F7F5] text-[#62666D]'}`}>
         <FaTools className="text-sm" />
       </div>
       <div>
         <h3 className="text-[#111214] font-black flex items-center gap-2">
           وضع الصيانة
           <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${maintenanceMode ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]' : 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]'}`}>
             {maintenanceMode ? 'مفعّل' : 'معطّل'}
           </span>
         </h3>
       </div>
     </div>

     <label className="flex items-center gap-2.5 cursor-pointer select-none">
       <span className="text-xs font-bold text-[#62666D]">{maintenanceMode ? 'مفعّل' : 'معطّل'}</span>
       <input
         type="checkbox"
         checked={maintenanceMode}
         onChange={e => { setMaintenanceError(''); if (e.target.checked) setConfirmMaintOpen(true); else void applyMaintenance(false) }}
         className="peer sr-only"
        autoComplete="off"/>
       <span className="relative block w-12 h-7 rounded-full bg-[#E7E8EA] peer-checked:bg-[#DC2626] transition-colors after:content-[''] after:absolute after:top-1 after:right-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:-translate-x-5" />
     </label>
   </div>

   <div className="mt-4">
     <label className="text-xs font-bold text-[#62666D] mb-1.5 block">الرسالة المعروضة للزوار</label>
     <textarea
       value={maintenanceMessage}
       onChange={e => { setMaintenanceMessage(e.target.value); setMaintenanceError('') }} onBlur={saveMessageOnly}
       rows={3}
       maxLength={500}
       placeholder="نعمل حاليًا على تطوير الموقع، سنعود قريبًا جدًا."
       className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] shadow-sm resize-none"
     />
   </div>
   {maintenanceError && (
     <div className="mt-3 p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#DC2626] font-bold">{maintenanceError}</div>
   )}
 </div>
 )}

 {canUpdateSettings && (
  <div className="mt-4 bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
    <div className="flex items-center gap-3 mb-4">
      <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] flex items-center justify-center text-[#059669]">
        <FaPhone className="text-sm" />
      </div>
      <h3 className="text-[#111214] font-black">أرقام التواصل</h3>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label className="text-xs font-bold text-[#62666D] mb-1.5 block">الاتصال الشخصي *</label>
        <input
          type="tel"
          dir="ltr"
          value={contactPhone}
          onChange={e => { setContactPhone(e.target.value); setContactError(''); setContactSuccess('') }}
         
          placeholder="05XXXXXXXX"
          className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#059669] shadow-sm"
         autoComplete="off"/>
      </div>

      <div className="flex items-end pb-2">
        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={contactWaCustom}
            onChange={e => {
              const checked = e.target.checked
              setContactWaCustom(checked)

            }}
            className="peer sr-only"
           autoComplete="off"/>
          <span className="relative block w-11 h-6 rounded-full bg-[#E7E8EA] peer-checked:bg-[#059669] transition-colors after:content-[''] after:absolute after:top-1 after:right-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:-translate-x-5" />
          <span className="text-xs font-bold text-[#4B4F55]">استخدام واتس برقم آخر</span>
        </label>
      </div>
    </div>

    {contactWaCustom && (
      <div className="mt-4">
        <label className="text-xs font-bold text-[#62666D] mb-1.5 block">رقم الواتساب</label>
        <input
          type="tel"
          dir="ltr"
          value={contactWa}
          onChange={e => { setContactWa(e.target.value); setContactError(''); setContactSuccess('') }}
         
          placeholder="9665XXXXXXXX"
          className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#059669] shadow-sm"
         autoComplete="off"/>
      </div>
    )}

    <div className="mt-4">
      <button
        onClick={() => saveContact()}
        disabled={contactSaving}
        className="px-5 py-2.5 bg-[#111214] hover:bg-[#1A1C22] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center gap-2"
      >
        {contactSaving ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : 'حفظ التعديل'}
      </button>
    </div>

    {contactSuccess && (
  <div className="mt-3 p-3 bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl text-xs text-[#059669] font-bold">{contactSuccess}</div>
)}

{contactError && (
      <div className="mt-3 p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#DC2626] font-bold">{contactError}</div>
    )}
  </div>
)}

{canUpdateSettings && (
  <div className="mt-4 bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
    <div className="flex items-center gap-3 mb-4">
      <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] flex items-center justify-center text-[#DC2626]">
        <FaTools className="text-sm" />
      </div>
      <h3 className="text-[#111214] font-black">إعدادات المركز</h3>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label className="text-xs font-bold text-[#62666D] mb-1.5 block">أقصى قدرة تشغيلية لخدمة السيارات</label>
        <input
          type="number"
          min={1}
          max={100}
          value={capacity}
          onChange={e => { setCapacity(e.target.value); setGraceError(''); setGraceSuccess('') }}
          disabled={graceLoading}
          className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] shadow-sm disabled:opacity-60"
         autoComplete="off"/>
        <p className="text-[11px] text-[#9CA3AF] mt-1">عدد السيارات التي يمكن خدمتها في نفس الوقت (من 1 إلى 100)</p>
      </div>
      <div>
        <label className="text-xs font-bold text-[#62666D] mb-1.5 block">مهلة التأخر عن الموعد (بالدقائق)</label>
        <input
          type="number"
          min={1}
          max={240}
          value={graceMinutes}
          onChange={e => { setGraceMinutes(e.target.value); setGraceError(''); setGraceSuccess('') }}
          disabled={graceLoading}
          className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] shadow-sm disabled:opacity-60"
         autoComplete="off"/>
        <p className="text-[11px] text-[#9CA3AF] mt-1">إذا تأخر العميل أكثر منها ولم يحضر، يتحرر مكانه تلقائياً</p>
      </div>
    </div>

    <div className="mt-4">
      <button
        onClick={saveGrace}
        disabled={graceSaving || graceLoading}
        className="px-5 py-2.5 bg-[#111214] hover:bg-[#1A1C22] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center gap-2"
      >
        {graceSaving ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : 'حفظ إعدادات المركز'}
      </button>
    </div>

    {graceSuccess && (
      <div className="mt-3 p-3 bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl text-xs text-[#059669] font-bold">{graceSuccess}</div>
    )}
    {graceError && (
      <div className="mt-3 p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#DC2626] font-bold">{graceError}</div>
    )}
  </div>
)}

{canUpdateSettings && <SiteInfoSettingsCard />}

{confirmMaintOpen && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={() => { if (!maintenanceLoading) setConfirmMaintOpen(false) }}>
    <div className="bg-white border border-[#E7E8EA] rounded-2xl p-6 w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] flex items-center justify-center text-[#DC2626]">
          <FaTools className="text-sm" />
        </div>
        <div>
          <h3 className="text-[#111214] font-black">تفعيل وضع الصيانة</h3>
          <p className="text-[#62666D] text-xs mt-0.5">هل أنت متأكد؟</p>
        </div>
      </div>

      {maintenanceError && (
        <div className="mb-4 p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#DC2626] font-bold">{maintenanceError}</div>
      )}

      <div className="flex gap-3">
        <button
          onClick={() => applyMaintenance(true)}
          disabled={maintenanceLoading}
          className="flex-1 px-4 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {maintenanceLoading ? <><FaSpinner className="animate-spin" /> جاري التفعيل...</> : 'تفعيل'}
        </button>
        <button
          onClick={() => setConfirmMaintOpen(false)}
          disabled={maintenanceLoading}
          className="px-5 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all"
        >
          إلغاء
        </button>
      </div>
    </div>
  </div>
)}

{isSuperAdmin && (
 <div className="mt-4 bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
 <div className="flex items-center justify-between gap-3">
 <div className="flex items-center gap-3">
 <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] flex items-center justify-center text-[#DC2626]">
 <FaTrash className="text-sm" />
 </div>
 <div>
 <h3 className="text-[#111214] font-black">رمز الحذف</h3>
 <p className="text-[#62666D] text-xs mt-0.5">يُطلب عند الحذف النهائي للحجوزات أو العملاء</p>
 </div>
 </div>
 <button
 onClick={() => { setShowTokenSettings(true); setShowCurrentToken(false); setShowNewToken(false); setTokenSettingsError(''); setTokenSettingsSuccess('') }}
 className="px-4 py-2 bg-[#111214] hover:bg-[#1A1C22] text-white rounded-xl text-sm font-bold transition-all"
 >
 تغيير الرمز
 </button>
 </div>
 </div>
 )}

 {showTokenSettings && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn" onClick={() => setShowTokenSettings(false)}>
 <div className="bg-white border border-[#E7E8EA] rounded-2xl p-6 w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
 <div className="flex items-center justify-between mb-4">
 <h3 className="text-base font-bold text-[#111214] flex items-center gap-2">
 <FaTrash className="text-[#DC2626] text-sm" />
 الرمز الخاص
 </h3>
 <button onClick={() => setShowTokenSettings(false)} className="text-[#62666D] hover:text-[#111214] transition">
 <FaTimes />
 </button>
 </div>

 {tokenSettingsSuccess && (
 <div className="mb-4 p-3 bg-[#ECFDF5] rounded-xl border border-[#A7F3D0] text-xs text-[#059669] font-bold">
 {tokenSettingsSuccess}
 </div>
 )}
 {tokenSettingsError && (
 <div className="mb-4 p-3 bg-[#FEF2F2] rounded-xl border border-[#FECACA] text-xs text-[#DC2626] font-bold">
 {tokenSettingsError}
 </div>
 )}

 <div className="mb-4">
 <label className="text-xs font-bold text-[#62666D] mb-1 block">الرمز الحالي *</label>
 <div className="relative">
 <input
 type={showCurrentToken ? 'text' : 'password'}
 value={currentToken}
 onChange={e => {
 const raw = e.target.value
 const englishOnly = raw.replace(/[^\x20-\x7E]/g, '')
 setCurrentToken(englishOnly)
 setTokenSettingsError(raw !== englishOnly ? 'الرمز الخاص بالإنجليزية فقط' : '')
 setTokenSettingsSuccess('')
 }}
 className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]"
 placeholder="الرمز الحالي..."
 dir="ltr"
 autoFocus
  autoComplete="new-password"/>
 <button type="button" onClick={() => setShowCurrentToken(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#62666D] hover:text-[#111214]" aria-label={showCurrentToken ? 'إخفاء الرمز' : 'إظهار الرمز'}>
 {showCurrentToken ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
 </button>
 </div>
 </div>

 <div className="mb-4">
 <label className="text-xs font-bold text-[#62666D] mb-1 block">الرمز الجديد *</label>
 <div className="relative">
 <input
 type={showNewToken ? 'text' : 'password'}
 value={newToken}
 onChange={e => {
 const raw = e.target.value
 const englishOnly = raw.replace(/[^\x20-\x7E]/g, '')
 setNewToken(englishOnly)
 setTokenSettingsError(raw !== englishOnly ? 'الرمز الخاص بالإنجليزية فقط' : '')
 setTokenSettingsSuccess('')
 }}
 className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]"
 placeholder="رمز سري جديد..."
 dir="ltr"
  autoComplete="new-password"/>
 <button type="button" onClick={() => setShowNewToken(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#62666D] hover:text-[#111214]" aria-label={showNewToken ? 'إخفاء الرمز' : 'إظهار الرمز'}>
 {showNewToken ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
 </button>
 </div>
 <div className="mt-2 grid grid-cols-1 gap-y-1">
 {tokenChecks.map(check => (
 <div key={check.label} className={`flex items-center gap-1.5 text-[10px] font-bold transition-colors ${check.ok ? 'text-[#059669]' : 'text-[#9CA3AF]'}`}>
 <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] shrink-0 ${check.ok ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#F3F4F6] text-[#9CA3AF]'}`}>
 {check.ok ? '✓' : '•'}
 </span>
 {check.label}
 </div>
 ))}
 </div>
 </div>

 <div className="flex gap-3">
 <button
 onClick={handleSaveToken}
 disabled={!currentToken.trim() || !newToken.trim() || tokenSettingsLoading}
 className="flex-1 px-4 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2"
 >
 {tokenSettingsLoading ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : 'حفظ الرمز'}
 </button>
 <button
 onClick={() => setShowTokenSettings(false)}
 className="px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all"
 >
 إغلاق
 </button>
 </div>
 </div>
 </div>
 )}
 </div>
 )
}