import AdminConsole from '@/app/ui/admin/admin-console';

export const metadata = {
  title: 'Website manager | Oluokun Law',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminConsole />;
}
