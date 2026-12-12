import React from 'react';
import StaffCommunicationsWorkspace from '@/components/admin/StaffCommunicationsWorkspace';
import LegacyAdminChat from '@/components/admin/LegacyAdminChat';

const AdminChat: React.FC = () => {
  const staffChatEnv = import.meta.env as ImportMetaEnv & {
    VITE_STAFF_CHAT_ENABLED?: string;
    VITE_STAFF_CHAT_CRYPTO_AUDIT_APPROVED?: string;
  };
  // Fail closed: the workspace remains unavailable until an independent
  // cryptographic audit has been completed and explicitly approved.
  const staffChatEnabled =
    staffChatEnv.VITE_STAFF_CHAT_ENABLED === 'true' &&
    staffChatEnv.VITE_STAFF_CHAT_CRYPTO_AUDIT_APPROVED === 'true';

  return staffChatEnabled ? <StaffCommunicationsWorkspace /> : <LegacyAdminChat />;
};

export default AdminChat;
