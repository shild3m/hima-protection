import SaudiPlate from '@/components/ui/SaudiPlate'

const SAMPLE_PLATE = 'س ط هـ 1234'

const FONTS: { name: string; label: string; family: string; url?: string; note?: string }[] = [
  {
    name: 'A',
    label: 'IBM Plex Sans Arabic (اقتراحي)',
    family: "'IBM Plex Sans Arabic', sans-serif",
    url: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;700&display=swap',
    note: 'رسمي (IBM) — واضح جدًا للحروف المفردة',
  },
  {
    name: 'B',
    label: 'Noto Sans Arabic',
    family: "'Noto Sans Arabic', sans-serif",
    url: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;700&display=swap',
    note: 'خط Google المعروف',
  },
  {
    name: 'C',
    label: 'Tajawal',
    family: 'Tajawal, sans-serif',
    url: 'https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700&display=swap',
    note: 'واضح وبسيط',
  },
  {
    name: 'D',
    label: 'Almarai',
    family: 'Almarai, sans-serif',
    url: 'https://fonts.googleapis.com/css2?family=Almarai:wght@400;700&display=swap',
    note: 'ثقيل وواضح',
  },
  {
    name: 'E',
    label: 'Cairo (المعتمد)',
    family: 'Cairo, sans-serif',
    url: 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap',
    note: 'خط الموقع الأساسي',
  },
  {
    name: 'F',
    label: 'Tahoma (نظام)',
    family: 'Tahoma, Arial, sans-serif',
    note: 'خط نظام — بدون تحميل، واضح للحروف المفردة',
  },
  {
    name: 'G',
    label: 'Arial (نظام)',
    family: 'Arial, Helvetica, sans-serif',
    note: 'خط نظام',
  },
]

export default function FontPreviewPage() {
  return (
    <div dir="rtl" className="min-h-screen bg-[#F7F7F5] py-10 px-6">
      <div className="max-w-5xl mx-auto">
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {FONTS.filter((f) => f.url).map((f) => (
          <link key={f.name} rel="stylesheet" href={f.url} />
        ))}

        <h1 className="text-center text-3xl font-black text-[#111214] mb-2">اختبار خط اللوحة</h1>
        <p className="text-center text-[#62666D] mb-10">
          قارن نفس اللوحة بكل خط — اختر الحرف (A/B/C...) وقل لي أي واحد تبيه أعتمده.
        </p>

        <div className="grid gap-5 sm:grid-cols-2">
          {FONTS.map((f) => (
            <div key={f.name} className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm p-5">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-[#C4121A] text-white text-sm font-black flex items-center justify-center shrink-0">
                    {f.name}
                  </span>
                  <div>
                    <p className="text-sm font-black text-[#111214]">{f.label}</p>
                    {f.note && <p className="text-[11px] text-[#62666D] mt-0.5">{f.note}</p>}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center py-3 bg-[#FBFBFA] rounded-xl border border-[#F1F2F3]">
                <SaudiPlate plate={SAMPLE_PLATE} fontFamily={f.family} />
              </div>

              <p className="mt-3 text-center text-[11px] text-[#9A9DA3]" style={{ fontFamily: f.family }} dir="ltr">
                س ط هـ &nbsp;|&nbsp; S T H &nbsp;|&nbsp; 1 2 3 4
              </p>
            </div>
          ))}
        </div>

        <p className="text-center text-xs text-[#9A9DA3] mt-8">
          عينة اللوحة: {SAMPLE_PLATE} — نفس المكوّن الحقيقي المستخدم في الموقع.
        </p>
      </div>
    </div>
  )
}
