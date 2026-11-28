import { ensureVerifiedProfile } from './actions';
import { DashboardNavBar } from './nav-bar';


export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, fullName } = await ensureVerifiedProfile();

  return (
    <div className="min-h-screen bg-transparent">
      <DashboardNavBar fullName={fullName} email={user.email || ''}  userId={user.id} userEmail={user.email || ''} />
      {children}
    </div>
  );
}
