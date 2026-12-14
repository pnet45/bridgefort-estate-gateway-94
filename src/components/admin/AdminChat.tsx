import React, { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import StaffCommunicationsWorkspace from '@/components/admin/StaffCommunicationsWorkspace';
import LegacyAdminChat from '@/components/admin/LegacyAdminChat';

const AdminChat: React.FC = () => {
  const [staffChatReleased, setStaffChatReleased] = useState(false);

  useEffect(() => {
    let active = true;

    // The database release control is authoritative. This keeps the client
    // feature flag aligned with the same server-side gate enforced by RLS.
    void supabase.rpc('staff_chat_release_status').then(({ data, error }) => {
      if (active) setStaffChatReleased(!error && data === true);
    });

    return () => {
      active = false;
    };
  }, []);

  return staffChatReleased ? <StaffCommunicationsWorkspace /> : <LegacyAdminChat />;
};

export default AdminChat;
