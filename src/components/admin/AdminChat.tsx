import React from 'react';
import StaffCommunicationsWorkspace from '@/components/admin/StaffCommunicationsWorkspace';
import LegacyAdminChat from '@/components/admin/LegacyAdminChat';

const AdminChat: React.FC = () => {
  const staffChatEnabled = (import.meta.env as ImportMetaEnv & {
    VITE_STAFF_CHAT_ENABLED?: string;
  }).VITE_STAFF_CHAT_ENABLED === 'true';

  return staffChatEnabled ? <StaffCommunicationsWorkspace /> : <LegacyAdminChat />;
};

export default AdminChat;
