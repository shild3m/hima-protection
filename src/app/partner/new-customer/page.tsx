import { getCurrentUser, getSupabaseAdmin } from '@/lib/auth'
import { redirect } from 'next/navigation'
import NewCustomerForm from '@/components/partner/NewCustomerForm'

export const metadata = {
  title: 'بوابة الشركاء | إضافة عميل جديد',
  robots: { index: false, follow: false },
}

export default async function PartnerNewCustomerPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/partner-login')
  if (user.role_name !== 'dealer') redirect('/staff-login')

  const admin = getSupabaseAdmin()
  const { data: dealer } = await admin
    .from('dealers')
    .select('business_name, is_active, status')
    .eq('user_id', user.auth_user_id)
    .maybeSingle()

  if (!dealer || !dealer.is_active || dealer.status !== 'active') {
    redirect('/partner-login')
  }

  return <NewCustomerForm businessName={dealer.business_name} />
}
