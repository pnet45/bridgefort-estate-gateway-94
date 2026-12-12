import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/auth';
import { createPortal } from 'react-dom';
import { supabase } from '@/integrations/supabase/client';
import { Bell, Mail, UserCheck, X, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { format } from 'date-fns';
import { toast } from '@/hooks/use-toast';

interface Notification {
  id: string;
  type: 'contact_message' | 'admin_request' | 'property_inquiry';
  title: string;
  message: string;
  created_at: string;
  read: boolean;
  entityId: string;
}

interface AdminNotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: string) => void;
  theme: 'light' | 'dark';
}

const AdminNotificationCenter: React.FC<AdminNotificationCenterProps> = ({
  isOpen,
  onClose,
  onNavigate,
  theme
}) => {
  const { user } = useAuth();
  const notifyNewEvent = useCallback((title: string, description: string) => {
    let preferences: { notifications?: boolean; sounds?: boolean } = {};
    try { preferences = JSON.parse(localStorage.getItem('bridgefort-admin-preferences:' + (user?.id || 'anonymous')) || '{}'); } catch { /* Defaults remain enabled. */ }
    if (preferences.notifications !== false) toast({ title, description });
    if (preferences.sounds !== false) {
      try {
        const AudioContextClass = window.AudioContext;
        if (AudioContextClass) {
          const context = new AudioContextClass();
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = 'sine'; oscillator.frequency.value = 740;
          gain.gain.setValueAtTime(0.08, context.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.16);
          oscillator.connect(gain); gain.connect(context.destination);
          oscillator.start(); oscillator.stop(context.currentTime + 0.16);
          oscillator.onended = () => { void context.close(); };
        }
      } catch { /* Sound is optional and browser/device policies may block it. */ }
    }
  }, [user?.id]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isOpen) {
      fetchNotifications();
    }
  }, [isOpen]);

  useEffect(() => {
    // Real-time subscription for new contact messages
    const contactChannel = supabase
      .channel('notification-contacts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'contact_messages' }, (payload) => {
        const newMessage = payload.new as any;
        const newNotification: Notification = {
          id: `contact-${newMessage.id}`,
          type: 'contact_message',
          title: 'New Contact Message',
          message: `${newMessage.name}: ${newMessage.subject}`,
          created_at: newMessage.created_at,
          read: false,
          entityId: newMessage.id
        };
        setNotifications(prev => [newNotification, ...prev]);
        
        notifyNewEvent('New contact message', `From ${newMessage.name}: ${newMessage.subject}`);
      })
      .subscribe();

    // Real-time subscription for new admin requests
    const adminChannel = supabase
      .channel('notification-admin-requests')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pending_admin_requests' }, (payload) => {
        const newRequest = payload.new as any;
        const newNotification: Notification = {
          id: `admin-${newRequest.id}`,
          type: 'admin_request',
          title: 'New Admin Request',
          message: `${newRequest.first_name || ''} ${newRequest.last_name || ''} (${newRequest.email}) requested admin access`,
          created_at: newRequest.created_at,
          read: false,
          entityId: newRequest.id
        };
        setNotifications(prev => [newNotification, ...prev]);
        
        notifyNewEvent('New admin request', `${newRequest.email} is requesting admin access`);
      })
      .subscribe();

    const inquiryChannel = supabase
      .channel('notification-property-inquiries')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'crm_leads' }, (payload) => {
        const lead = payload.new as { id: string; name: string; estate_interest: string | null; created_at: string };
        setNotifications(prev => [{
          id: `inquiry-${lead.id}`,
          type: 'property_inquiry',
          title: 'New Property Inquiry',
          message: `${lead.name}${lead.estate_interest ? ` · ${lead.estate_interest}` : ''}`,
          created_at: lead.created_at,
          read: false,
          entityId: lead.id,
        }, ...prev]);
        notifyNewEvent('New property inquiry', `${lead.name} entered the inquiry pipeline`);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(contactChannel);
      supabase.removeChannel(adminChannel);
      supabase.removeChannel(inquiryChannel);
    };
  }, [notifyNewEvent]);

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      // Fetch recent contact messages
      const { data: contacts } = await supabase
        .from('contact_messages')
        .select('*')
        .eq('responded', false)
        .order('created_at', { ascending: false })
        .limit(10);

      // Fetch pending admin requests
      const { data: adminRequests } = await supabase
        .from('pending_admin_requests')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(10);

      const { data: propertyInquiries } = await supabase
        .from('crm_leads')
        .select('id, name, estate_interest, created_at')
        .order('created_at', { ascending: false })
        .limit(10);

      const contactNotifications: Notification[] = (contacts || []).map(c => ({
        id: `contact-${c.id}`,
        type: 'contact_message',
        title: 'Contact Message',
        message: `${c.name}: ${c.subject}`,
        created_at: c.created_at || new Date().toISOString(),
        read: c.responded || false,
        entityId: c.id
      }));

      const adminNotifications: Notification[] = (adminRequests || []).map(r => ({
        id: `admin-${r.id}`,
        type: 'admin_request',
        title: 'Admin Request',
        message: `${r.first_name || ''} ${r.last_name || ''} (${r.email})`,
        created_at: r.created_at,
        read: false,
        entityId: r.id
      }));

      const inquiryNotifications: Notification[] = (propertyInquiries || []).map(lead => ({
        id: `inquiry-${lead.id}`,
        type: 'property_inquiry',
        title: 'Property Inquiry',
        message: `${lead.name}${lead.estate_interest ? ` · ${lead.estate_interest}` : ''}`,
        created_at: lead.created_at,
        read: false,
        entityId: lead.id,
      }));

      const allNotifications = [...contactNotifications, ...adminNotifications, ...inquiryNotifications]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      setNotifications(allNotifications);
    } catch (error) {
      console.error('Error fetching notifications:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleNotificationClick = (notification: Notification) => {
    if (notification.type === 'contact_message') {
      onNavigate('overview');
    } else if (notification.type === 'admin_request') {
      onNavigate('approvals');
    } else if (notification.type === 'property_inquiry') {
      onNavigate('crm');
    }
    onClose();
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  if (!isOpen) return null;

  return createPortal(
    <div className="admin-notification-portal pointer-events-none fixed inset-0 z-[100000]">
      <div className={`admin-notification-popover pointer-events-auto absolute right-2 top-16 mt-2 w-[min(92vw,24rem)] sm:right-4 sm:w-96 max-w-sm max-h-[min(78dvh,40rem)] overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-2xl ${theme === "dark" ? "bg-slate-900/75 border-white/15 text-white shadow-black/40" : "bg-white/75 border-white/70 text-slate-900 shadow-slate-900/15"}`}>
      <div className={`p-4 border-b flex items-center justify-between ${theme === "dark" ? "border-white/10" : "border-slate-200/70"}`}>
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-primary" />
          <h3 className={`font-semibold ${theme === "dark" ? "text-white" : "text-slate-900"}`}>Notifications</h3>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 bg-red-500 text-white text-xs rounded-full">
              {unreadCount}
            </span>
          )}
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      <ScrollArea className="h-80">
        {loading ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
          </div>
        ) : notifications.length === 0 ? (
          <div className={`p-8 text-center ${theme === "dark" ? "text-slate-300" : "text-slate-600"}`}>
            <Bell className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p>No notifications</p>
          </div>
        ) : (
          <div className="p-2">
            {notifications.map((notification) => (
              <button
                key={notification.id}
                onClick={() => handleNotificationClick(notification)}
                className={`w-full p-3 rounded-lg text-left transition-colors flex items-start gap-3 ${theme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-slate-900/5'} ${!notification.read ? (theme === 'dark' ? 'bg-white/5' : 'bg-slate-900/5') : ''}`}
              >
                <div className={`p-2 rounded-lg ${
                  notification.type === 'contact_message' 
                    ? 'bg-blue-900/30 text-blue-400' 
                    : 'bg-purple-900/30 text-purple-400'
                }`}>
                  {notification.type === 'contact_message' ? (
                    <Mail className="h-4 w-4" />
                  ) : notification.type === 'property_inquiry' ? (
                    <Target className="h-4 w-4" />
                  ) : (
                    <UserCheck className="h-4 w-4" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium truncate ${theme === "dark" ? "text-white" : "text-slate-900"}`}>
                    {notification.title}
                  </p>
                  <p className={`text-xs truncate mt-0.5 ${theme === "dark" ? "text-slate-300" : "text-slate-600"}`}>
                    {notification.message}
                  </p>
                  <p className={`text-xs mt-1 ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}>
                    {format(new Date(notification.created_at), 'MMM d, h:mm a')}
                  </p>
                </div>
                {!notification.read && (
                  <div className="w-2 h-2 bg-primary rounded-full mt-2" />
                )}
              </button>
            ))}
          </div>
        )}
      </ScrollArea>
      </div>
    </div>,
    document.body
  );
};

export default AdminNotificationCenter;
