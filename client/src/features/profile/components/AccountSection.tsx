import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { useAuth } from '../../auth/hooks';
import { DeleteAccountModal } from './DeleteAccountModal';
import { SettingsSection } from './SettingsSection';

export function AccountSection() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <>
      <SettingsSection
        title="Account"
        description="Sign out, or delete your account and everything you have posted."
        tone="danger"
      >
        <div className="flex flex-wrap gap-2">
          <Button
            icon={<Icon name="logOut" size={15} />}
            onClick={() => void signOut().then(() => navigate('/'))}
          >
            Log out
          </Button>
          <Button
            variant="danger"
            icon={<Icon name="trash" size={15} />}
            onClick={() => setDeleteOpen(true)}
          >
            Delete account
          </Button>
        </div>
      </SettingsSection>
      {deleteOpen && (
        <DeleteAccountModal onClose={() => setDeleteOpen(false)} />
      )}
    </>
  );
}
