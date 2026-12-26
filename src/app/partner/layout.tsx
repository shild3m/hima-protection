import ForcePasswordChange from '@/components/ForcePasswordChange'

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ForcePasswordChange />
    </>
  )
}
