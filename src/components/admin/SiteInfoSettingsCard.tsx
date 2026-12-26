'use client'

import { useEffect, useState } from 'react'
import {
  FaClock,
  FaMapMarkerAlt,
  FaPlus,
  FaTrash,
  FaSpinner,
  FaSave,
  FaInstagram,
  FaSnapchatGhost,
  FaTiktok,
  FaGlobe,
} from 'react-icons/fa'
import { FaXTwitter } from 'react-icons/fa6'
import { DEFAULT_SITE_INFO, SOCIAL_KEYS, SOCIAL_LABELS, type SiteInfo, type SocialKey, type Branch } from '@/lib/site-info'

const SOCIAL_ICONS: Record<SocialKey, typeof FaInstagram> = {
  x: FaXTwitter,
  instagram: FaInstagram,
  snapchat: FaSnapchatGhost,
  tiktok: FaTiktok,
}

function emptyBranch(): Branch {
  return { name: '', mapsUrl: '' }
}

export default function SiteInfoSettingsCard() {
  const [info, setInfo] = useState<SiteInfo>(DEFAULT_SITE_INFO)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { getSiteInfoSetting } = await import('@/app/actions/settings')
        const res = await getSiteInfoSetting()
        if (cancelled) return
        if (res.success) setInfo(res.data)
        else setError(res.error || 'تعذر جلب معلومات الموقع')
      } catch {
        if (!cancelled) setError('تعذر جلب معلومات الموقع')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  const setBranch = (index: number, patch: Partial<Branch>) => {
    setInfo((prev) => ({
      ...prev,
      branches: prev.branches.map((b, i) => (i === index ? { ...b, ...patch } : b)),
    }))
    setError('')
    setSuccess('')
  }

  const addBranch = () => {
    setInfo((prev) => ({ ...prev, branches: [...prev.branches, emptyBranch()].slice(0, 10) }))
    setError('')
    setSuccess('')
  }

  const removeBranch = (index: number) => {
    setInfo((prev) => {
      const next = prev.branches.filter((_, i) => i !== index)
      return { ...prev, branches: next.length > 0 ? next : [emptyBranch()] }
    })
    setError('')
    setSuccess('')
  }

  const setSocial = (key: SocialKey, patch: Partial<{ enabled: boolean; url: string }>) => {
    setInfo((prev) => ({
      ...prev,
      socials: { ...prev.socials, [key]: { ...prev.socials[key], ...patch } },
    }))
    setError('')
    setSuccess('')
  }

  const save = async () => {
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const { setSiteInfoSetting } = await import('@/app/actions/settings')
      const res = await setSiteInfoSetting(info)
      if (res.success) {
        setInfo(res.data)
        setSuccess('تم حفظ معلومات الموقع')
      } else {
        setError(res.error || 'تعذر حفظ معلومات الموقع')
      }
    } catch {
      setError('تعذر حفظ معلومات الموقع')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-4 bg-white border border-[#E7E8EA] shadow-sm rounded-2xl p-6">
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center text-[#2563EB]">
          <FaGlobe className="text-sm" />
        </div>
        <div>
          <h3 className="text-[#111214] font-black">معلومات الموقع والتواصل الاجتماعي</h3>
          <p className="text-[#62666D] text-xs mt-0.5">ساعات العمل، الفروع، وروابط التواصل الظاهرة في الموقع.</p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[#62666D] py-4">
          <FaSpinner className="animate-spin" />
          <span>جاري التحميل...</span>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Working hours */}
          <div>
            <label className="text-xs font-bold text-[#62666D] mb-1.5 flex items-center gap-2">
              <FaClock className="text-[#9A9DA3]" />
              ساعات العمل
            </label>
            <input
              type="text"
              value={info.workingHours}
              onChange={(e) => { setInfo((p) => ({ ...p, workingHours: e.target.value })); setError(''); setSuccess('') }}
              placeholder="مثال: 9 صباحاً إلى 11 مساءً"
              className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#2563EB] shadow-sm"
              maxLength={120}
             autoComplete="off"/>
          </div>

          {/* Branches */}
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <label className="text-xs font-bold text-[#62666D] flex items-center gap-2">
                <FaMapMarkerAlt className="text-[#9A9DA3]" />
                الفروع / المواقع
              </label>
              <button
                type="button"
                onClick={addBranch}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] text-xs font-bold transition-colors"
              >
                <FaPlus className="text-[10px]" />
                إضافة فرع
              </button>
            </div>

            <div className="space-y-3">
              {info.branches.map((branch, index) => (
                <div key={index} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-start p-3 rounded-xl bg-[#FAFAFA] border border-[#EFEFF1]">
                  <div>
                    <label className="text-[11px] font-bold text-[#7A7D82] mb-1 block">اسم الفرع</label>
                    <input
                      type="text"
                      value={branch.name}
                      onChange={(e) => setBranch(index, { name: e.target.value })}
                      placeholder="مثال: فرع الرياض"
                      className="w-full bg-white border border-[#E7E8EA] rounded-lg px-3 py-2 text-sm text-[#111214] focus:outline-none focus:border-[#2563EB]"
                      maxLength={80}
                     autoComplete="off"/>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#7A7D82] mb-1 block">رابط Google Maps</label>
                    <input
                      type="url"
                      dir="ltr"
                      value={branch.mapsUrl}
                      onChange={(e) => setBranch(index, { mapsUrl: e.target.value })}
                      placeholder="https://maps.google.com/..."
                      className="w-full bg-white border border-[#E7E8EA] rounded-lg px-3 py-2 text-sm text-[#111214] focus:outline-none focus:border-[#2563EB]"
                     autoComplete="off"/>
                  </div>
                  <div className="sm:pt-5">
                    <button
                      type="button"
                      onClick={() => removeBranch(index)}
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-[#9A9DA3] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                      title="حذف الفرع"
                      aria-label="حذف الفرع"
                    >
                      <FaTrash className="text-xs" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#9A9DA3] mt-2">الضغط على اسم الفرع في الموقع سيفتح رابط Google Maps.</p>
          </div>

          {/* Socials */}
          <div>
            <label className="text-xs font-bold text-[#62666D] mb-3 block">حسابات التواصل الاجتماعي</label>
            <div className="space-y-3">
              {SOCIAL_KEYS.map((key) => {
                const Icon = SOCIAL_ICONS[key]
                const item = info.socials[key]
                return (
                  <div key={key} className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-3 items-center p-3 rounded-xl bg-[#FAFAFA] border border-[#EFEFF1]">
                    <label className="flex items-center gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={(e) => setSocial(key, { enabled: e.target.checked })}
                        className="peer sr-only"
                       autoComplete="off"/>
                      <span className="relative block w-11 h-6 rounded-full bg-[#E7E8EA] peer-checked:bg-[#111214] transition-colors after:content-[''] after:absolute after:top-1 after:right-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:-translate-x-5" />
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-[#111214]">
                        <Icon className="text-[#62666D]" />
                        {SOCIAL_LABELS[key]}
                      </span>
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={item.url}
                      onChange={(e) => setSocial(key, { url: e.target.value })}
                      placeholder={`رابط ${SOCIAL_LABELS[key]}`}
                      className={`w-full bg-white border rounded-lg px-3 py-2 text-sm text-[#111214] focus:outline-none focus:border-[#2563EB] ${item.enabled && !item.url.trim() ? 'border-[#FECACA]' : 'border-[#E7E8EA]'}`}
                     autoComplete="off"/>
                  </div>
                )
              })}
            </div>
            <p className="text-[11px] text-[#9A9DA3] mt-2">فعّل الحساب وأدخل رابطه ليظهر في الموقع. الحساب غير المفعّل لن يظهر.</p>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="px-5 py-2.5 bg-[#111214] hover:bg-[#1A1C22] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center gap-2"
            >
              {saving ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : <><FaSave /> حفظ التعديلات</>}
            </button>
          </div>

          {success && (
            <div className="p-3 bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl text-xs text-[#059669] font-bold">{success}</div>
          )}
          {error && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#DC2626] font-bold">{error}</div>
          )}
        </div>
      )}
    </div>
  )
}
