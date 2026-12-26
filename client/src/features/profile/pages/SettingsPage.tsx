import { AccountSection } from '../components/AccountSection';
import { PasswordSection } from '../components/PasswordSection';
import { ProfileSection } from '../components/ProfileSection';

export function SettingsPage() {
  return (
    <div className="space-y-4">
      <h1 className="mb-1 text-lg font-semibold">Settings</h1>

      <ProfileSection />
      <PasswordSection />
      <AccountSection />
    </div>
  );
}
