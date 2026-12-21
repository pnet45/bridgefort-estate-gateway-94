import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import StaffChatCallControls from '@/components/admin/StaffChatCallControls';
import StaffChatEmojiPicker from '@/components/admin/StaffChatEmojiPicker';
import StaffChatVoiceRecorder from '@/components/admin/StaffChatVoiceRecorder';
import {
  MessageSquare, Send, Users, Plus, Search, Paperclip, ShieldCheck,
  LockKeyhole, RefreshCw, Reply, Trash2, UserPlus, X, FileText,
  Image as ImageIcon, Pencil, Check, PanelLeftClose, PanelLeftOpen, ChevronLeft, Forward
} from 'lucide-react';
import { format } from 'date-fns';
import {
  StaffChatDeviceIdentity,
  cacheStaffChatConversationKey,
  createStaffChatConversationKey,
  decryptStaffChatFile,
  decryptStaffChatText,
  encryptStaffChatFile,
  encryptStaffChatText,
  getCachedStaffChatConversationKey,
  getOrCreateStaffChatDevice,
  unwrapStaffChatConversationKey,
  wrapStaffChatConversationKey,
  getStaffChatDeviceFingerprint,
  isStaffChatDeviceTrusted,
  trustStaffChatDevice,
  getStoredStaffChatDevice,
  restoreStaffChatDeviceIdentity,
} from '@/lib/staff-chat-crypto';

type StaffMember = {
  user_id: string;
  role_name: string;
  first_name: string | null;
  last_name: string | null;
  profile_picture_url: string | null;
};
type Conversation = {
  id: string;
  kind: 'direct' | 'group';
  title: string | null;
  created_by: string;
  created_at: string;
  last_message_at: string;
};
type ConversationMember = {
  conversation_id: string;
  user_id: string;
  role: string;
  removed_at?: string | null;
};
type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  ciphertext: string;
  iv: string;
  key_version: number;
  message_type: 'text' | 'image' | 'file' | 'audio' | 'system';
  reply_to_id: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  plaintext: string;
  attachments?: ChatAttachment[];
  reactions?: { emoji: string; count: number; mine: boolean }[];
  readByCount?: number;
};
type ChatAttachment = {
  id: string;
  message_id: string;
  conversation_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  iv: string;
  key_version?: number;
};
type DeviceRow = {
  id: string;
  user_id: string;
  device_key_id: string;
  device_label: string;
  public_key_jwk: JsonWebKey;
  revoked_at: string | null;
};
type DeviceTrustRow = DeviceRow & { fingerprint: string; trusted: boolean; memberName: string };
type TypingRow = { user_id: string; is_typing: boolean; updated_at: string };
type DeviceBackupRow = {
  user_id: string;
  device_key_id: string;
  public_key_jwk: JsonWebKey;
  encrypted_private_key: string;
  recovery_iv: string;
};

const db = supabase as any;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const COMMON_REACTIONS = ['👍', '❤️', '👏', '😂', '🙏'];

function displayName(member?: StaffMember | null) {
  if (!member) return 'Name unavailable';
  return `${member.first_name || ''} ${member.last_name || ''}`.trim() || 'Name unavailable';
}

function initials(member?: StaffMember | null) {
  if (!member) return 'S';
  return ((member.first_name?.[0] || '') + (member.last_name?.[0] || '')).toUpperCase() || 'S';
}

function bytesLabel(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function messageAadContext(message: Pick<ChatMessage, 'conversation_id' | 'id' | 'sender_id' | 'message_type' | 'key_version'>) {
  return JSON.stringify(['bridgefort-staff-message', 'v2', message.conversation_id, message.id, message.sender_id, message.message_type, message.key_version]);
}

function attachmentAadContext(attachment: Pick<ChatAttachment, 'conversation_id' | 'message_id' | 'file_name' | 'mime_type' | 'size_bytes'> & { key_version: number }) {
  return JSON.stringify(['bridgefort-staff-attachment', 'v2', attachment.conversation_id, attachment.message_id, attachment.file_name, attachment.mime_type, attachment.size_bytes, attachment.key_version]);
}

const StaffCommunicationsWorkspace: React.FC = () => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [showConversationList, setShowConversationList] = useState(true);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [directory, setDirectory] = useState<StaffMember[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [membersByConversation, setMembersByConversation] = useState<Record<string, ConversationMember[]>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [search, setSearch] = useState('');
  const [showNewConversation, setShowNewConversation] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [showForwardDialog, setShowForwardDialog] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [adminTheme, setAdminTheme] = useState<'light' | 'dark'>('dark');
  const [selectedPeople, setSelectedPeople] = useState<string[]>([]);
  const [conversationTitle, setConversationTitle] = useState('');
  const [identity, setIdentity] = useState<StaffChatDeviceIdentity | null>(null);
  const [deviceRow, setDeviceRow] = useState<DeviceRow | null>(null);
  const [deviceTrustRows, setDeviceTrustRows] = useState<DeviceTrustRow[]>([]);
  const [deviceTrustLoading, setDeviceTrustLoading] = useState(false);
  const [showDeviceVerification, setShowDeviceVerification] = useState(false);
  const [recoveryCodeOnce, setRecoveryCodeOnce] = useState<string | null>(null);
  const [showRecoveryCode, setShowRecoveryCode] = useState(false);
  const [availableRecoveryBackups, setAvailableRecoveryBackups] = useState<DeviceBackupRow[]>([]);
  const [showRecoveryDialog, setShowRecoveryDialog] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [recoveringDevice, setRecoveringDevice] = useState(false);
  const [conversationKey, setConversationKey] = useState<CryptoKey | null>(null);
  const [keyVersion, setKeyVersion] = useState(1);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [attachmentPreview, setAttachmentPreview] = useState<{ url: string; fileName: string; mimeType: string } | null>(null);
  const [presence, setPresence] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingActive = useRef(false);
  const messageEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.querySelector('.admin-theme');
    if (!root) return;
    const syncTheme = () => setAdminTheme(root.classList.contains('admin-theme-light') ? 'light' : 'dark');
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const selectedConversation = conversations.find(item => item.id === selectedId) || null;
  const currentMembers = selectedId ? (membersByConversation[selectedId] || []) : [];
  const memberDirectory = useMemo(() => new Map(directory.map(item => [item.user_id, item])), [directory]);
  const activeMemberIds = useMemo(() => currentMembers.filter(item => !item.removed_at).map(item => item.user_id), [currentMembers]);
  const unverifiedDevices = deviceTrustRows.filter(device => !device.trusted);
  const canManageMembers = !!selectedConversation && selectedConversation.created_by === user?.id;

  const restoreDeviceBackup = async (backup: DeviceBackupRow) => {
    if (!user || !recoveryCodeInput.trim()) return;
    setRecoveringDevice(true);
    try {
      const restored = await restoreStaffChatDeviceIdentity(
        user.id,
        backup.device_key_id,
        backup.public_key_jwk,
        backup.encrypted_private_key,
        backup.recovery_iv,
        recoveryCodeInput
      );
      await saveDeviceIdentity(restored);
      setShowRecoveryDialog(false);
      setAvailableRecoveryBackups([]);
      setRecoveryCodeInput('');
      await loadDirectory();
      await loadConversations();
      await loadPresence();
    } catch (error: any) {
      toast({ title: 'Device recovery failed', description: error?.message || 'The recovery code may be incorrect.', variant: 'destructive' });
    } finally {
      setRecoveringDevice(false);
    }
  };

  const createNewDeviceInstead = async () => {
    setRecoveringDevice(true);
    try {
      const registered = await registerDevice(true);
      if (registered) {
        setShowRecoveryDialog(false);
        await loadDirectory();
        await loadConversations();
        await loadPresence();
      }
    } catch (error: any) {
      toast({ title: 'Could not create device key', description: error?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      setRecoveringDevice(false);
    }
  };

  const loadDirectory = useCallback(async () => {
    const { data, error } = await db.rpc('staff_chat_directory');
    if (error) throw error;
    setDirectory((data || []) as StaffMember[]);
  }, []);

  const saveDeviceIdentity = useCallback(async (localIdentity: StaffChatDeviceIdentity) => {
    if (!user) return null;
    const { data, error } = await db
      .from('staff_chat_devices')
      .upsert({
        user_id: user.id,
        device_key_id: localIdentity.deviceKeyId,
        device_label: localIdentity.deviceLabel,
        public_key_jwk: localIdentity.publicKeyJwk,
        last_seen_at: new Date().toISOString(),
        revoked_at: null,
      }, { onConflict: 'user_id,device_key_id' })
      .select('id,user_id,device_key_id,device_label,public_key_jwk,revoked_at')
      .single();
    if (error) throw error;
    if (localIdentity.recoveryBackup) {
      const { error: backupError } = await db.from('staff_chat_device_backups').upsert({
        user_id: user.id,
        device_key_id: localIdentity.deviceKeyId,
        public_key_jwk: localIdentity.publicKeyJwk,
        encrypted_private_key: localIdentity.recoveryBackup.encryptedPrivateKey,
        recovery_iv: localIdentity.recoveryBackup.recoveryIv,
      }, { onConflict: 'user_id,device_key_id' });
      if (backupError) throw backupError;
    }
    setIdentity(localIdentity);
    setDeviceRow(data as DeviceRow);
    if (localIdentity.recoveryCodeOnce) {
      setRecoveryCodeOnce(localIdentity.recoveryCodeOnce);
      setShowRecoveryCode(true);
    }
    return { identity: localIdentity, row: data as DeviceRow };
  }, [user]);

  const registerDevice = useCallback(async (forceNew = false) => {
    if (!user) return null;
    const existing = await getStoredStaffChatDevice(user.id);
    if (!existing && !forceNew) {
      const { data: backups, error: backupError } = await db.from('staff_chat_device_backups')
        .select('user_id,device_key_id,public_key_jwk,encrypted_private_key,recovery_iv')
        .eq('user_id', user.id);
      if (backupError) throw backupError;
      if (backups?.length) {
        setAvailableRecoveryBackups(backups as DeviceBackupRow[]);
        setShowRecoveryDialog(true);
        return null;
      }
    }
    const localIdentity = existing || await getOrCreateStaffChatDevice(user.id);
    return saveDeviceIdentity(localIdentity);
  }, [user, saveDeviceIdentity]);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    const { data: memberships, error: membershipError } = await db
      .from('staff_chat_members')
      .select('conversation_id,user_id,role,removed_at')
      .eq('user_id', user.id)
      .is('removed_at', null);
    if (membershipError) throw membershipError;
    const ids = (memberships || []).map((row: ConversationMember) => row.conversation_id);
    if (!ids.length) {
      setConversations([]);
      setMembersByConversation({});
      setSelectedId(null);
      return;
    }
    const [{ data: convs, error: convError }, { data: members, error: membersError }] = await Promise.all([
      db.from('staff_chat_conversations').select('*').in('id', ids).order('last_message_at', { ascending: false }),
      db.from('staff_chat_members').select('conversation_id,user_id,role,removed_at').in('conversation_id', ids).is('removed_at', null),
    ]);
    if (convError) throw convError;
    if (membersError) throw membersError;
    setConversations((convs || []) as Conversation[]);
    const grouped: Record<string, ConversationMember[]> = {};
    (members || []).forEach((member: ConversationMember) => {
      grouped[member.conversation_id] = [...(grouped[member.conversation_id] || []), member];
    });
    setMembersByConversation(grouped);
    setSelectedId(current => current && ids.includes(current) ? current : (convs?.[0]?.id || null));
  }, [user]);

  const loadPresence = useCallback(async () => {
    const { data } = await db.from('admin_presence').select('user_id,is_online,last_seen');
    const next: Record<string, boolean> = {};
    (data || []).forEach((row: any) => {
      next[row.user_id] = !!row.is_online && Date.now() - new Date(row.last_seen).getTime() < 75000;
    });
    setPresence(next);
  }, []);

  const refreshDeviceTrust = useCallback(async (memberIds: string[]) => {
    if (!user || !memberIds.length) {
      setDeviceTrustRows([]);
      return [];
    }
    setDeviceTrustLoading(true);
    try {
      const { data, error } = await db.from('staff_chat_devices')
        .select('id,user_id,device_key_id,device_label,public_key_jwk,revoked_at')
        .in('user_id', memberIds).is('revoked_at', null);
      if (error) throw error;
      const rows = await Promise.all(((data || []) as DeviceRow[]).map(async device => {
        const fingerprint = await getStaffChatDeviceFingerprint(device.public_key_jwk);
        let trusted = device.user_id === user.id
          ? true
          : await isStaffChatDeviceTrusted(device.user_id, device.device_key_id, fingerprint);
        if (device.user_id === user.id && !trusted) {
          await trustStaffChatDevice(device.user_id, device.device_key_id, fingerprint);
          trusted = true;
        }
        return {
          ...device,
          fingerprint,
          trusted,
          memberName: displayName(memberDirectory.get(device.user_id)),
        };
      }));
      setDeviceTrustRows(rows);
      return rows.filter(row => !row.trusted);
    } finally {
      setDeviceTrustLoading(false);
    }
  }, [user, memberDirectory]);

  const getKeyForVersion = useCallback(async (
    conversationId: string,
    version: number,
    localIdentity = identity,
    localDevice = deviceRow
  ) => {
    if (!localIdentity || !localDevice) throw new Error('This device has not registered its encryption key yet.');
    const { data, error } = await db
      .from('staff_chat_key_envelopes')
      .select('wrapped_key,iv,salt,sender_public_key_jwk,sender_device_id,created_by')
      .eq('conversation_id', conversationId)
      .eq('device_id', localDevice.id)
      .eq('key_version', version)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('This device does not have the encryption key for this conversation. Ask the conversation owner to rotate the keys.');

    const { data: senderDevice, error: senderDeviceError } = await db
      .from('staff_chat_devices')
      .select('id,user_id,device_key_id,device_label,public_key_jwk,revoked_at')
      .eq('id', data.sender_device_id)
      .maybeSingle();
    if (senderDeviceError) throw senderDeviceError;
    const envelopeKey = data.sender_public_key_jwk as JsonWebKey;
    const registeredKey = senderDevice?.public_key_jwk as JsonWebKey | undefined;
    const keyMatches = !!senderDevice
      && senderDevice.user_id === data.created_by
      && registeredKey?.kty === envelopeKey?.kty
      && registeredKey?.crv === envelopeKey?.crv
      && registeredKey?.x === envelopeKey?.x
      && registeredKey?.y === envelopeKey?.y;
    if (!keyMatches || !senderDevice || !registeredKey) {
      throw new Error('The conversation key envelope does not match a registered sender device. Do not trust or send messages in this conversation until an administrator investigates.');
    }

    const senderFingerprint = await getStaffChatDeviceFingerprint(registeredKey);
    let senderTrusted = await isStaffChatDeviceTrusted(senderDevice.user_id, senderDevice.device_key_id, senderFingerprint);
    if (senderDevice.user_id === user?.id && !senderTrusted) {
      await trustStaffChatDevice(senderDevice.user_id, senderDevice.device_key_id, senderFingerprint);
      senderTrusted = true;
    }
    if (!senderTrusted) {
      setDeviceTrustRows(current => {
        const existing = current.find(row => row.id === senderDevice.id);
        const verifiedRow: DeviceTrustRow = {
          ...(senderDevice as DeviceRow),
          fingerprint: senderFingerprint,
          trusted: false,
          memberName: displayName(memberDirectory.get(senderDevice.user_id)),
        };
        return existing
          ? current.map(row => row.id === senderDevice.id ? verifiedRow : row)
          : [...current, verifiedRow];
      });
      setShowDeviceVerification(true);
      throw new Error('Verify the key-envelope sender device fingerprint through a separate trusted channel before reading or sending in this conversation.');
    }

    const cached = await getCachedStaffChatConversationKey(conversationId, version);
    if (cached) return cached;
    const key = await unwrapStaffChatConversationKey(data, localIdentity, conversationId, version);
    await cacheStaffChatConversationKey(conversationId, version, key);
    return key;
  }, [identity, deviceRow, user, memberDirectory]);

  const rotateConversationKey = useCallback(async (
    conversationId: string,
    memberIds: string[],
    version: number
  ) => {
    if (!identity || !user || !deviceRow || deviceRow.user_id !== user.id || deviceRow.revoked_at) {
      throw new Error('A valid, active encryption device must be registered before creating or rotating conversation keys.');
    }
    const localPublicKey = deviceRow.public_key_jwk;
    if (
      localPublicKey?.kty !== identity.publicKeyJwk?.kty ||
      localPublicKey?.crv !== identity.publicKeyJwk?.crv ||
      localPublicKey?.x !== identity.publicKeyJwk?.x ||
      localPublicKey?.y !== identity.publicKeyJwk?.y
    ) {
      throw new Error('This device public key does not match its registered encryption identity. Re-register the device before rotating keys.');
    }
    const untrusted = await refreshDeviceTrust(memberIds);
    if (untrusted.length) {
      setShowDeviceVerification(true);
      throw new Error('Verify the selected staff device fingerprints through a separate trusted channel before creating or rotating this conversation key.');
    }
    const { data: devices, error: devicesError } = await db
      .from('staff_chat_devices')
      .select('id,user_id,device_key_id,device_label,public_key_jwk,revoked_at')
      .in('user_id', memberIds)
      .is('revoked_at', null);
    if (devicesError) throw devicesError;
    const available = new Set((devices || []).map((device: DeviceRow) => device.user_id));
    const missing = memberIds.filter(id => !available.has(id));
    if (missing.length) {
      const names = missing.map(id => displayName(memberDirectory.get(id))).join(', ');
      throw new Error(`These staff members must open Staff Communications once to register this device: ${names}`);
    }
    const { raw, key } = await createStaffChatConversationKey();
    const envelopes = await Promise.all((devices as DeviceRow[]).map(async device => {
      const envelope = await wrapStaffChatConversationKey(
        raw, identity, device.public_key_jwk, conversationId, version, device.device_key_id
      );
      return {
        conversation_id: conversationId,
        device_id: device.id,
        key_version: version,
        wrapped_key: envelope.wrapped_key,
        iv: envelope.iv,
        salt: envelope.salt,
        sender_public_key_jwk: envelope.sender_public_key_jwk,
        sender_device_id: deviceRow.id,
        created_by: user.id,
      };
    }));
    const { error: insertError } = await db.from('staff_chat_key_envelopes').insert(envelopes);
    if (insertError) throw insertError;
    await cacheStaffChatConversationKey(conversationId, version, key);
    if (conversationId === selectedId) {
      setConversationKey(key);
      setKeyVersion(version);
    }
    return key;
  }, [identity, user, deviceRow, memberDirectory, selectedId, refreshDeviceTrust]);

  const loadMessages = useCallback(async (conversationId: string) => {
    if (!identity || !deviceRow) return;
    const { data, error } = await db
      .from('staff_chat_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(250);
    if (error) throw error;
    const rows = (data || []) as Omit<ChatMessage, 'plaintext'>[];
    const versions = [...new Set(rows.map(row => row.key_version))];
    const keys = new Map<number, CryptoKey>();
    for (const version of versions) {
      keys.set(version, await getKeyForVersion(conversationId, version, identity, deviceRow));
    }
    const ids = rows.map(row => row.id);
    const [attachmentsResult, reactionsResult, receiptsResult] = ids.length ? await Promise.all([
      db.from('staff_chat_attachments').select('*').in('message_id', ids),
      db.from('staff_chat_reactions').select('message_id,user_id,emoji').in('message_id', ids),
      db.from('staff_chat_read_receipts').select('message_id,user_id').in('message_id', ids),
    ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
    if (attachmentsResult.error) throw attachmentsResult.error;
    if (reactionsResult.error) throw reactionsResult.error;
    if (receiptsResult.error) throw receiptsResult.error;
    const attachmentMap: Record<string, ChatAttachment[]> = {};
    const versionByMessage = new Map(rows.map(row => [row.id, row.key_version]));
    (attachmentsResult.data || []).forEach((item: ChatAttachment) => {
      const versionedAttachment = { ...item, key_version: versionByMessage.get(item.message_id) || 1 };
      attachmentMap[item.message_id] = [...(attachmentMap[item.message_id] || []), versionedAttachment];
    });
    const reactionMap: Record<string, ChatMessage['reactions']> = {};
    (reactionsResult.data || []).forEach((item: any) => {
      const existing = reactionMap[item.message_id] || [];
      const match = existing.find(row => row.emoji === item.emoji);
      if (match) {
        match.count += 1;
        match.mine = match.mine || item.user_id === user?.id;
      } else {
        existing.push({ emoji: item.emoji, count: 1, mine: item.user_id === user?.id });
      }
      reactionMap[item.message_id] = existing;
    });
    const senderByMessage = new Map(rows.map(row => [row.id, row.sender_id]));
    const readCountMap: Record<string, number> = {};
    (receiptsResult.data || []).forEach((receipt: { message_id: string; user_id: string }) => {
      if (receipt.user_id !== senderByMessage.get(receipt.message_id)) {
        readCountMap[receipt.message_id] = (readCountMap[receipt.message_id] || 0) + 1;
      }
    });
    const decrypted: ChatMessage[] = await Promise.all(rows.map(async row => ({
      ...row,
      plaintext: row.deleted_at
        ? 'This message was deleted'
        : await decryptStaffChatText(keys.get(row.key_version)!, row.ciphertext, row.iv, messageAadContext(row)),
      attachments: attachmentMap[row.id] || [],
      reactions: reactionMap[row.id] || [],
      readByCount: readCountMap[row.id] || 0,
    })));
    setMessages(decrypted);
    const unread = rows.filter(row => row.sender_id !== user?.id);
    if (unread.length && user) {
      await db.from('staff_chat_read_receipts').upsert(
        unread.map(row => ({ message_id: row.id, user_id: user.id, read_at: new Date().toISOString() })),
        { onConflict: 'message_id,user_id', ignoreDuplicates: true }
      );
    }
  }, [identity, deviceRow, getKeyForVersion, user]);

  const loadTyping = useCallback(async (conversationId: string) => {
    const cutoff = new Date(Date.now() - 10000).toISOString();
    const { data } = await db.from('staff_chat_typing').select('user_id,is_typing,updated_at')
      .eq('conversation_id', conversationId).eq('is_typing', true).gt('updated_at', cutoff);
    setTypingUsers((data || []).map((row: TypingRow) => row.user_id).filter((id: string) => id !== user?.id));
  }, [user]);

  const initialize = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const registered = await registerDevice();
      if (!registered) return;
      await loadDirectory();
      await loadConversations();
      await loadPresence();
    } catch (error: any) {
      toast({ title: 'Staff Communications unavailable', description: error?.message || 'Could not initialize secure chat.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [user, registerDevice, loadDirectory, loadConversations, loadPresence]);

  useEffect(() => {
    if (open && user) void initialize();
  }, [open, user, initialize]);

  // Keep the inbox directory and conversation membership warm while the Admin
  // Console is loaded; this allows notification subscriptions before chat opens.
  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([loadDirectory(), loadConversations()]).catch(error => {
      if (active) console.warn('Staff Communications inbox could not be preloaded:', error);
    });
    return () => { active = false; };
  }, [user?.id, loadDirectory, loadConversations]);

  useEffect(() => {
    if (!selectedId || !identity || !deviceRow) {
      setMessages([]);
      setConversationKey(null);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        await refreshDeviceTrust(activeMemberIds);
        const { data: envelope } = await db.from('staff_chat_key_envelopes')
          .select('key_version').eq('conversation_id', selectedId).eq('device_id', deviceRow.id)
          .order('key_version', { ascending: false }).limit(1).maybeSingle();
        if (!envelope) {
          setConversationKey(null);
          setMessages([]);
          return;
        }
        const key = await getKeyForVersion(selectedId, envelope.key_version, identity, deviceRow);
        if (!active) return;
        setConversationKey(key);
        setKeyVersion(envelope.key_version);
        await loadMessages(selectedId);
        await loadTyping(selectedId);
      } catch (error: any) {
        toast({ title: 'Unable to unlock conversation', description: error?.message || 'The encryption key is not available on this device.', variant: 'destructive' });
        setConversationKey(null);
      }
    };
    void load();
    const channel = supabase.channel(`staff-chat-${selectedId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_chat_messages', filter: `conversation_id=eq.${selectedId}` }, payload => {
        if (active) {
          const incoming = payload.new as { sender_id?: string };
          if (!open && incoming.sender_id && incoming.sender_id !== user?.id) {
            const senderName = displayName(memberDirectory.get(incoming.sender_id));
            toast({ title: 'New secure staff message', description: `${senderName} sent a message. Open Staff Communications to read it.` });
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification('Bridgefort Staff Communications', { body: `${senderName} sent you a secure message.` });
            }
          }
          void loadMessages(selectedId);
          void loadConversations();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_chat_attachments', filter: `conversation_id=eq.${selectedId}` }, () => { if (active) void loadMessages(selectedId); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_chat_read_receipts', filter: user?.id ? `user_id=neq.${user.id}` : undefined }, () => { if (active) void loadMessages(selectedId); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_chat_typing', filter: `conversation_id=eq.${selectedId}` }, () => { if (active) void loadTyping(selectedId); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_chat_reactions' }, () => { if (active) void loadMessages(selectedId); })
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [selectedId, identity, deviceRow, getKeyForVersion, loadMessages, loadTyping, refreshDeviceTrust, activeMemberIds, user?.id, open, memberDirectory]);

  useEffect(() => {
    if (!user || !conversations.length) return;
    const backgroundConversations = conversations.filter(conversation =>
      !identity || !deviceRow || conversation.id !== selectedId
    );
    const channels = backgroundConversations.map(conversation => supabase.channel(`staff-chat-inbox-${user.id}-${conversation.id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'staff_chat_messages',
        filter: `conversation_id=eq.${conversation.id}`,
      }, payload => {
        const incoming = payload.new as { sender_id?: string };
        if (incoming.sender_id && incoming.sender_id !== user.id) {
          const senderName = displayName(memberDirectory.get(incoming.sender_id));
          const otherMemberId = (membersByConversation[conversation.id] || [])
            .find(member => member.user_id !== user.id)?.user_id;
          const conversationName = conversation.kind === 'group'
            ? conversation.title || 'Staff group'
            : displayName(memberDirectory.get(otherMemberId || ''));
          toast({ title: `New message · ${conversationName}`, description: `${senderName} sent you a secure staff message.` });
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('Bridgefort Staff Communications', { body: `${senderName} sent a message in ${conversationName}.` });
          }
        }
        void loadConversations();
      })
      .subscribe());
    return () => { channels.forEach(channel => { void supabase.removeChannel(channel); }); };
  }, [user?.id, conversations, selectedId, memberDirectory, membersByConversation, loadConversations, identity, deviceRow]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedId]);

  const sendTyping = async (typing: boolean) => {
    if (!selectedId || !user) return;
    await db.from('staff_chat_typing').upsert({
      conversation_id: selectedId, user_id: user.id, is_typing: typing, updated_at: new Date().toISOString()
    }, { onConflict: 'conversation_id,user_id' });
  };

  const handleMessageChange = (value: string) => {
    setNewMessage(value);
    if (!selectedId) return;
    if (!typingActive.current) {
      typingActive.current = true;
      void sendTyping(true);
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => { typingActive.current = false; void sendTyping(false); }, 1800);
  };

  const sendTextMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newMessage.trim() || !selectedId || !conversationKey || !user) return;
    if (deviceTrustLoading || unverifiedDevices.length) {
      toast({ title: 'Verify staff devices first', description: 'Compare and verify every participant device fingerprint before sending encrypted content.', variant: 'destructive' });
      return;
    }
    const content = newMessage.trim();
    setSending(true);
    typingActive.current = false;
    void sendTyping(false);
    try {
      if (editingMessageId) {
        const target = messages.find(item => item.id === editingMessageId);
        if (!target || target.sender_id !== user.id || target.deleted_at) {
          throw new Error('This message can no longer be edited.');
        }
        const messageKey = await getKeyForVersion(selectedId, target.key_version);
        const encryptedEdit = await encryptStaffChatText(
          messageKey,
          content,
          messageAadContext(target)
        );
        const { error: editError } = await db.from('staff_chat_messages')
          .update({ ciphertext: encryptedEdit.ciphertext, iv: encryptedEdit.iv, edited_at: new Date().toISOString() })
          .eq('id', target.id).eq('sender_id', user.id);
        if (editError) throw editError;
        setNewMessage('');
        setEditingMessageId(null);
        await loadMessages(selectedId);
        return;
      }
      setNewMessage('');
      setReplyTo(null);
      const messageId = crypto.randomUUID();
      const messageContext = {
        conversation_id: selectedId,
        id: messageId,
        sender_id: user.id,
        message_type: 'text' as const,
        key_version: keyVersion,
      };
      const encrypted = await encryptStaffChatText(conversationKey, content, messageAadContext(messageContext));
      const { error } = await db.from('staff_chat_messages').insert({
        ...messageContext,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        reply_to_id: replyTo?.id || null,
      });
      if (error) throw error;
      await loadMessages(selectedId);
      await loadConversations();
    } catch (error: any) {
      setNewMessage(content);
      toast({ title: 'Message not sent', description: error?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };


  const forwardMessageToConversation = async (targetConversationId: string) => {
    if (!user || !forwardingMessage || !deviceRow) return;
    if (forwardingMessage.attachments?.length) {
      toast({ title: 'Attachment forwarding not available yet', description: 'Text forwarding is supported now. Download and re-attach files to share them securely.' });
      return;
    }
    const targetMembers = membersByConversation[targetConversationId] || [];
    try {
      const untrusted = await refreshDeviceTrust(targetMembers.map(member => member.user_id));
      if (untrusted.length) {
        setShowForwardDialog(false);
        setShowDeviceVerification(true);
        toast({ title: 'Verify recipient devices first', description: 'Compare and verify the recipient device safety codes before forwarding encrypted content.' });
        return;
      }
      const { data: envelope, error: envelopeError } = await db.from('staff_chat_key_envelopes')
        .select('key_version').eq('conversation_id', targetConversationId).eq('device_id', deviceRow.id)
        .order('key_version', { ascending: false }).limit(1).maybeSingle();
      if (envelopeError) throw envelopeError;
      if (!envelope) throw new Error('This device does not have the recipient conversation key. Open or refresh that conversation first.');
      const targetKey = await getKeyForVersion(targetConversationId, envelope.key_version);
      const messageId = crypto.randomUUID();
      const forwardedText = `Forwarded message from ${displayName(memberDirectory.get(forwardingMessage.sender_id))}:\n${forwardingMessage.plaintext}`;
      const messageContext = { conversation_id: targetConversationId, id: messageId, sender_id: user.id, message_type: 'text' as const, key_version: envelope.key_version };
      const encrypted = await encryptStaffChatText(targetKey, forwardedText, messageAadContext(messageContext));
      const { error } = await db.from('staff_chat_messages').insert({ ...messageContext, ciphertext: encrypted.ciphertext, iv: encrypted.iv, reply_to_id: null });
      if (error) throw error;
      setShowForwardDialog(false);
      setForwardingMessage(null);
      await loadConversations();
      toast({ title: 'Message forwarded securely' });
    } catch (error: any) {
      toast({ title: 'Could not forward message', description: error?.message || 'Please try again.', variant: 'destructive' });
    }
  };

  const sendAttachment = async (file?: File) => {
    if (!file || !selectedId || !conversationKey || !user) return;
    if (deviceTrustLoading || unverifiedDevices.length) {
      toast({ title: 'Verify staff devices first', description: 'Compare and verify every participant device fingerprint before sending encrypted files.', variant: 'destructive' });
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast({ title: 'File too large', description: 'Encrypted attachments are limited to 20 MB.', variant: 'destructive' });
      return;
    }
    const allowedMimeTypes = new Set([
      'application/pdf', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain', 'text/csv',
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/ogg',
      'video/mp4', 'video/webm',
    ]);
    const normalizedMimeType = file.type.toLowerCase().split(';')[0].trim();
    if (!allowedMimeTypes.has(normalizedMimeType)) {
      toast({ title: 'File type not supported', description: 'Share PDF, Office documents, text/CSV, common images, or supported audio/video files.', variant: 'destructive' });
      return;
    }
    setSending(true);
    try {
      const messageId = crypto.randomUUID();
      const messageType = file.type.startsWith('image/') ? 'image' : file.type.startsWith('audio/') ? 'audio' : 'file';
      const attachmentContext = {
        conversation_id: selectedId,
        message_id: messageId,
        file_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        key_version: keyVersion,
      };
      const messageContext = {
        conversation_id: selectedId,
        id: messageId,
        sender_id: user.id,
        message_type: messageType as ChatMessage['message_type'],
        key_version: keyVersion,
      };
      const encryptedFile = await encryptStaffChatFile(conversationKey, file, attachmentAadContext(attachmentContext));
      const messageText = await encryptStaffChatText(conversationKey, file.name, messageAadContext(messageContext));
      const { error: messageError } = await db.from('staff_chat_messages').insert({
        ...messageContext,
        ciphertext: messageText.ciphertext,
        iv: messageText.iv,
      });
      if (messageError) throw messageError;
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'attachment';
      const storagePath = `${selectedId}/${messageId}/${safeName}.enc`;
      const { error: uploadError } = await supabase.storage.from('staff-chat-attachments').upload(storagePath, encryptedFile.encryptedBlob, {
        contentType: 'application/octet-stream', upsert: false,
      });
      if (uploadError) throw uploadError;
      const { error: metadataError } = await db.from('staff_chat_attachments').insert({
        message_id: messageId, conversation_id: selectedId, storage_path: storagePath,
        file_name: file.name, mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size, iv: encryptedFile.iv,
      });
      if (metadataError) throw metadataError;
      await loadMessages(selectedId);
      await loadConversations();
    } catch (error: any) {
      toast({ title: 'Attachment not sent', description: error?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      setSending(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const downloadAttachment = async (attachment: ChatAttachment) => {
    if (!conversationKey) return;
    try {
      const { data, error } = await supabase.storage.from('staff-chat-attachments').download(attachment.storage_path);
      if (error || !data) throw error || new Error('Attachment could not be downloaded.');
      const attachmentKey = await getKeyForVersion(attachment.conversation_id, attachment.key_version || keyVersion);
      const decrypted = await decryptStaffChatFile(attachmentKey, data, attachment.iv, attachment.mime_type, attachmentAadContext({ ...attachment, key_version: attachment.key_version || keyVersion }));
      const url = URL.createObjectURL(decrypted);
      if (attachment.mime_type.startsWith('image/') || attachment.mime_type === 'application/pdf' || attachment.mime_type.startsWith('audio/') || attachment.mime_type.startsWith('video/')) {
        if (attachmentPreview?.url) URL.revokeObjectURL(attachmentPreview.url);
        setAttachmentPreview({ url, fileName: attachment.file_name, mimeType: attachment.mime_type });
        return;
      }
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = attachment.file_name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error: any) {
      toast({ title: 'Could not open attachment', description: error?.message || 'The file may belong to an older encryption key.', variant: 'destructive' });
    }
  };

  const closeAttachmentPreview = () => {
    if (attachmentPreview?.url) URL.revokeObjectURL(attachmentPreview.url);
    setAttachmentPreview(null);
  };

  useEffect(() => () => {
    if (attachmentPreview?.url) URL.revokeObjectURL(attachmentPreview.url);
  }, [attachmentPreview?.url]);

  const beginEditMessage = (message: ChatMessage) => {
    if (!user || message.sender_id !== user.id || message.deleted_at) return;
    setEditingMessageId(message.id);
    setReplyTo(null);
    setNewMessage(message.plaintext);
  };

  const createConversation = async () => {
    if (!user || !selectedPeople.length) return;
    const participantIds = [...new Set([user.id, ...selectedPeople])];
    try {
      const untrusted = await refreshDeviceTrust(participantIds);
      if (untrusted.length) {
        setShowDeviceVerification(true);
        toast({ title: 'Verify device fingerprints', description: 'Compare each safety code with the staff member through a separate channel, mark it verified, then create the conversation.' });
        return;
      }
    } catch (error: any) {
      toast({ title: 'Could not verify staff devices', description: error?.message || 'Try again.', variant: 'destructive' });
      return;
    }
    const { data: devices, error: deviceError } = await db.from('staff_chat_devices')
      .select('id,user_id,device_key_id,public_key_jwk,revoked_at')
      .in('user_id', participantIds).is('revoked_at', null);
    if (deviceError) {
      toast({ title: 'Could not verify staff devices', description: deviceError.message, variant: 'destructive' });
      return;
    }
    const registered = new Set((devices || []).map((device: DeviceRow) => device.user_id));
    const missing = participantIds.filter(id => !registered.has(id));
    if (missing.length) {
      toast({ title: 'Device registration required', description: missing.map(id => displayName(memberDirectory.get(id))).join(', ') + ' must open Staff Communications once before joining an encrypted conversation.', variant: 'destructive' });
      return;
    }
    try {
      const kind = participantIds.length > 2 ? 'group' : 'direct';
      const title = kind === 'group' ? conversationTitle.trim() || 'Staff group' : null;
      const { data: conversation, error } = await db.rpc('staff_chat_create_conversation', {
        _kind: kind,
        _title: title,
      });
      if (error) throw error;
      if (!conversation?.id) throw new Error('The secure conversation could not be created. Please refresh and try again.');
      for (const targetId of selectedPeople) {
        const { error: inviteError } = await db.from('staff_chat_members').insert({
          conversation_id: conversation.id, user_id: targetId, role: 'member', added_by: user.id,
        });
        if (inviteError) throw inviteError;
      }
      await rotateConversationKey(conversation.id, participantIds, 1);
      setShowNewConversation(false);
      setSelectedPeople([]);
      setConversationTitle('');
      setDeviceTrustRows([]);
      await loadConversations();
      setSelectedId(conversation.id);
      toast({ title: 'Secure conversation created', description: 'Messages and files are encrypted on this device before upload.' });
    } catch (error: any) {
      toast({ title: 'Could not create conversation', description: error?.message || 'Please try again.', variant: 'destructive' });
    }
  };

  const addPeople = async () => {
    if (!selectedId || !user || !selectedPeople.length || !canManageMembers) return;
    try {
      for (const targetId of selectedPeople) {
        const { error } = await db.from('staff_chat_members').insert({
          conversation_id: selectedId, user_id: targetId, role: 'member', added_by: user.id,
        });
        if (error && !String(error.message).includes('duplicate')) throw error;
      }
      const nextIds = [...new Set([...activeMemberIds, ...selectedPeople])];
      if (selectedConversation?.kind === 'direct' && nextIds.length > 2) {
        const { error: kindError } = await db.from('staff_chat_conversations')
          .update({ kind: 'group', title: selectedConversation.title || 'Staff group' })
          .eq('id', selectedId);
        if (kindError) throw kindError;
      }
      const nextVersion = keyVersion + 1;
      await rotateConversationKey(selectedId, nextIds, nextVersion);
      await loadConversations();
      setSelectedPeople([]);
      setShowAddMembers(false);
      setShowMembers(true);
      toast({ title: 'Members added', description: 'The conversation key was rotated. New members cannot decrypt earlier messages.' });
    } catch (error: any) {
      toast({ title: 'Could not add members', description: error?.message || 'Please try again.', variant: 'destructive' });
    }
  };

  const removeMember = async (memberId: string) => {
    if (!selectedId || !user || !canManageMembers || memberId === user.id) return;
    try {
      const { error } = await db.from('staff_chat_members')
        .update({ removed_at: new Date().toISOString() })
        .eq('conversation_id', selectedId).eq('user_id', memberId);
      if (error) throw error;
      const nextIds = activeMemberIds.filter(id => id !== memberId);
      const nextVersion = keyVersion + 1;
      await rotateConversationKey(selectedId, nextIds, nextVersion);
      await loadConversations();
      toast({ title: 'Staff member removed', description: 'The conversation key was rotated to protect future messages.' });
    } catch (error: any) {
      toast({ title: 'Could not remove member', description: error?.message || 'Please try again.', variant: 'destructive' });
    }
  };

  const reactToMessage = async (messageId: string, emoji: string) => {
    if (!user) return;
    const current = messages.find(item => item.id === messageId)?.reactions?.find(item => item.emoji === emoji && item.mine);
    const result = current
      ? await db.from('staff_chat_reactions').delete().eq('message_id', messageId).eq('user_id', user.id).eq('emoji', emoji)
      : await db.from('staff_chat_reactions').insert({ message_id: messageId, user_id: user.id, emoji });
    if (result.error) toast({ title: 'Reaction not saved', description: result.error.message, variant: 'destructive' });
    else if (selectedId) await loadMessages(selectedId);
  };

  const deleteMessage = async (message: ChatMessage) => {
    if (!user || message.sender_id !== user.id) return;
    const { error } = await db.from('staff_chat_messages')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', message.id);
    if (error) toast({ title: 'Could not delete message', description: error.message, variant: 'destructive' });
    else if (selectedId) await loadMessages(selectedId);
  };

  const rekeyConversation = async () => {
    if (!selectedId || !user || !canManageMembers) return;
    try {
      const { data: members, error } = await db.from('staff_chat_members').select('user_id')
        .eq('conversation_id', selectedId).is('removed_at', null);
      if (error) throw error;
      await rotateConversationKey(selectedId, (members || []).map((row: any) => row.user_id), keyVersion + 1);
      toast({ title: 'Encryption keys rotated', description: 'All active devices received a fresh conversation key.' });
    } catch (error: any) {
      toast({ title: 'Could not rotate keys', description: error?.message || 'Please try again.', variant: 'destructive' });
    }
  };

  const verifyDevice = async (device: DeviceTrustRow) => {
    await trustStaffChatDevice(device.user_id, device.device_key_id, device.fingerprint);
    setDeviceTrustRows(current => current.map(row =>
      row.id === device.id ? { ...row, trusted: true } : row
    ));
  };

  const filteredMessages = messages.filter(message => !search.trim() || message.plaintext.toLowerCase().includes(search.toLowerCase()));
  const conversationLabel = (conversation: Conversation) => {
    if (conversation.kind === 'group') return conversation.title || 'Staff group';
    const otherId = (membersByConversation[conversation.id] || []).find(member => member.user_id !== user?.id)?.user_id;
    return displayName(memberDirectory.get(otherId || ''));
  };

  return (
    <>
      <Card className={`staff-chat-theme admin-theme admin-skeuo-panel admin-theme-${adminTheme}`}>
        <CardHeader className="border-b border-current/10 py-3">
          <CardTitle className="flex items-center justify-between gap-3 text-white text-base">
            <span className="flex items-center gap-2"><MessageSquare className="h-5 w-5" /> Staff Communications</span>
            <Badge className="bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/15">Private workspace</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex -space-x-2">
              {directory.slice(0, 4).map(person => (
                <Avatar key={person.user_id} className="h-8 w-8 border-2 border-slate-900">
                  <AvatarImage src={person.profile_picture_url || ''} />
                  <AvatarFallback className="bg-slate-700 text-xs">{initials(person)}</AvatarFallback>
                </Avatar>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Team messaging and files</p>
              <p className="text-xs text-slate-400">{Object.values(presence).filter(Boolean).length} staff online · encrypted messages</p>
            </div>
          </div>
          <Button className="mt-4 w-full bg-primary text-white" onClick={() => setOpen(true)}>
            Open communications <MessageSquare className="ml-2 h-4 w-4" />
          </Button>
          {open && <section className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel mt-3 flex h-[min(82dvh,760px)] min-h-[min(560px,calc(100dvh-8rem))] w-full max-w-full flex-col gap-0 overflow-hidden rounded-2xl border border-current/10 p-0 shadow-[0_12px_34px_rgba(0,0,0,.18)]`}>
        <div className="flex shrink-0 items-center justify-end border-b border-current/10 px-3 py-2"><Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="border-border bg-background text-foreground">Close workspace</Button></div>
          <DialogHeader className="flex shrink-0 flex-col gap-2 border-b border-current/10 px-3 py-3 pr-12 sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <div>
              <h2 className="flex items-center gap-2 text-base text-white">
                <MessageSquare className="h-5 w-5 text-primary" /> Bridgefort Staff Communications
                <Badge className="bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/15"><LockKeyhole className="mr-1 h-3 w-3" /> Client-side encrypted</Badge>
              </h2>
              <p className="mt-1 text-xs text-slate-400">Private direct and group conversations · encrypted files · staff-only access</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void initialize()} disabled={loading} className="border-border bg-background text-foreground"><RefreshCw className={`mr-2 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh</Button>
            </div>
          </DialogHeader>


          {loading ? (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-400"><RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Preparing secure device keys…</div>
          ) : (
            <div className="flex min-h-0 flex-1">
              <aside className={`${showConversationList ? 'flex' : 'hidden'} w-[38%] min-w-[104px] max-w-[148px] shrink-0 flex-col border-r border-slate-800 bg-slate-900/70 sm:w-[260px] sm:max-w-[260px]`}>
                <div className="flex items-center justify-between border-b border-slate-800 p-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Conversations</span>
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-slate-300 hover:bg-slate-800" onClick={() => setShowNewConversation(true)} title="New conversation"><Plus className="h-4 w-4" /></Button>
                </div>
                <ScrollArea className="min-h-0 flex-1">
                  {conversations.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">No conversations yet. Start a direct message or create a group.</div>
                  ) : conversations.map(conversation => (
                    <button key={conversation.id} onClick={() => { setSelectedId(conversation.id); setSearch(''); setShowConversationList(false); }}
                      className={`flex w-full items-center gap-3 border-b border-slate-800/70 px-3 py-3 text-left transition-colors ${selectedId === conversation.id ? 'bg-primary/15' : 'hover:bg-slate-800/70'}`}>
                      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-slate-200">
                        {conversation.kind === 'group' ? <Users className="h-4 w-4" /> : <Avatar className="h-10 w-10"><AvatarImage src={memberDirectory.get((membersByConversation[conversation.id] || []).find(m => m.user_id !== user?.id)?.user_id || '')?.profile_picture_url || ''} /><AvatarFallback className="bg-slate-700 text-xs">{initials(memberDirectory.get((membersByConversation[conversation.id] || []).find(m => m.user_id !== user?.id)?.user_id || ''))}</AvatarFallback></Avatar>}
                      </div>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-100">{conversationLabel(conversation)}</span>
                        <span className="block truncate text-[11px] text-slate-500">{conversation.kind === 'group' ? `${(membersByConversation[conversation.id] || []).length} members` : 'Direct message'}</span>
                      </span>
                      {presence[(membersByConversation[conversation.id] || []).find(m => m.user_id !== user?.id)?.user_id || ''] && <span className="h-2 w-2 rounded-full bg-emerald-400" />}
                    </button>
                  ))}
                </ScrollArea>
                <div className="border-t border-slate-800 p-3">
                  <div className="mb-2 flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Staff online</span><span className="text-[10px] text-emerald-400">{Object.values(presence).filter(Boolean).length} online</span></div>
                  <div className="flex flex-wrap gap-1.5">
                    {directory.filter(person => presence[person.user_id]).slice(0, 8).map(person => (
                      <Avatar key={person.user_id} className="h-7 w-7 border border-slate-700" title={displayName(person)}>
                        <AvatarImage src={person.profile_picture_url || ''} /><AvatarFallback className="bg-slate-700 text-[9px]">{initials(person)}</AvatarFallback>
                      </Avatar>
                    ))}
                  </div>
                </div>
              </aside>

              <main className="flex min-w-0 flex-1 flex-col bg-slate-950">
                {selectedConversation ? (
                  <>
                    <div className="shrink-0 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800 sm:px-4 sm:py-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-foreground" onClick={() => setShowConversationList(value => !value)} title={showConversationList ? 'Hide conversations' : 'Show conversations'} aria-label={showConversationList ? 'Hide conversations' : 'Show conversations'}>{showConversationList ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}</Button>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-base font-semibold leading-6 text-foreground">{conversationLabel(selectedConversation)}</h3>
                          <p className="truncate text-[11px] text-muted-foreground">{activeMemberIds.length} participant{activeMemberIds.length === 1 ? '' : 's'} · {conversationKey ? 'Encryption key ready' : 'Waiting for encryption key'}</p>
                        </div>
                      </div>
                      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-foreground" onClick={() => setShowMembers(true)} title="View members"><Users className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" className={`h-9 w-9 shrink-0 ${unverifiedDevices.length ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-300'}`} onClick={() => setShowDeviceVerification(true)} title="Verify device safety codes"><ShieldCheck className="h-4 w-4" /></Button>
                        {canManageMembers && <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-foreground" onClick={() => void rekeyConversation()} title="Rotate encryption keys"><RefreshCw className="h-4 w-4" /></Button>}
                        {user && <StaffChatCallControls conversationId={selectedId || ''} userId={user.id} participantIds={activeMemberIds} participantNames={Object.fromEntries(directory.map(person => [person.user_id, displayName(person)]))} showControls={open} />}
                        <div className="relative min-w-[130px] flex-1 sm:max-w-[220px]"><Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search messages" className="h-9 border-border bg-background pl-8 text-xs text-foreground placeholder:text-muted-foreground" /></div>
                      </div>
                    </div>

                    {unverifiedDevices.length > 0 && <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/5 px-4 py-2"><p className="text-[11px] text-amber-200">{unverifiedDevices.length} device key(s) are not verified. Sending is paused until safety codes are checked.</p><Button size="sm" variant="outline" className="h-7 border-amber-500/30 text-amber-100" onClick={() => setShowDeviceVerification(true)}>Verify</Button></div>}
                    <ScrollArea className="min-h-0 flex-1 px-3 py-4 sm:px-5">
                      {!conversationKey ? (
                        <div className="mx-auto mt-10 max-w-md rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 text-center">
                          <LockKeyhole className="mx-auto mb-3 h-7 w-7 text-amber-300" />
                          <p className="text-sm font-semibold text-amber-100">Conversation key unavailable</p>
                          <p className="mt-2 text-xs leading-5 text-slate-400">This device has not received a key for this conversation. Ask the owner to rotate the conversation keys from a device that already has access.</p>
                        </div>
                      ) : filteredMessages.length === 0 ? (
                        <div className="flex h-full min-h-[220px] items-center justify-center text-center">
                          <div><ShieldCheck className="mx-auto mb-3 h-9 w-9 text-emerald-400" /><p className="text-sm font-medium text-slate-200">Your conversation is private</p><p className="mt-1 text-xs text-slate-500">Messages are encrypted on your device before being stored. Device fingerprints must still be verified independently before treating this as fully trusted end-to-end encryption.</p></div>
                        </div>
                      ) : (
                        <div className="mx-auto flex max-w-4xl flex-col gap-4">
                          {filteredMessages.map(message => {
                            const own = message.sender_id === user?.id;
                            const sender = memberDirectory.get(message.sender_id);
                            return (
                              <div key={message.id} className={`group flex gap-2.5 ${own ? 'flex-row-reverse' : ''}`}>
                                {!own && <Avatar className="mt-1 h-8 w-8 shrink-0"><AvatarImage src={sender?.profile_picture_url || ''} /><AvatarFallback className="bg-slate-800 text-[10px]">{initials(sender)}</AvatarFallback></Avatar>}
                                <div className={`flex max-w-[82%] flex-col ${own ? 'items-end' : 'items-start'}`}>
                                  <div className={`mb-1 flex items-center gap-2 text-[10px] text-slate-500 ${own ? 'flex-row-reverse' : ''}`}>
                                    <span className="font-medium text-slate-300">{own ? 'You' : displayName(sender)}</span>
                                    <span>{format(new Date(message.created_at), 'MMM d, h:mm a')}</span>
                                    {own && (message.readByCount || 0) > 0 && <span className="text-emerald-400">Seen by {message.readByCount}</span>}
                                    {message.edited_at && <span>edited</span>}
                                  </div>
                                  <div className={`rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${own ? 'rounded-tr-sm bg-primary text-primary-foreground' : 'rounded-tl-sm border border-slate-700 bg-slate-800 text-slate-100'}`}>
                                    <p className="whitespace-pre-wrap break-words">{message.plaintext}</p>
                                    {(message.attachments || []).map(attachment => (
                                      <button key={attachment.id} onClick={() => void downloadAttachment(attachment)} className="mt-2 flex max-w-full items-center gap-2 rounded-lg border border-white/15 bg-black/10 px-3 py-2 text-left">
                                        {attachment.mime_type.startsWith('image/') ? <ImageIcon className="h-4 w-4 shrink-0" /> : <FileText className="h-4 w-4 shrink-0" />}
                                        <span className="min-w-0"><span className="block truncate text-xs font-medium">{attachment.file_name}</span><span className="block text-[10px] opacity-70">{bytesLabel(attachment.size_bytes)} · encrypted</span></span>
                                      </button>
                                    ))}
                                  </div>
                                  <div className="mt-1 flex items-center gap-1 opacity-70 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                                    {(message.reactions || []).map(reaction => <button key={reaction.emoji} onClick={() => void reactToMessage(message.id, reaction.emoji)} className={`rounded-full border px-2 py-0.5 text-[10px] ${reaction.mine ? 'border-primary/50 bg-primary/20' : 'border-slate-700 bg-slate-900'}`}>{reaction.emoji} {reaction.count}</button>)}
                                    {COMMON_REACTIONS.slice(0, 2).map(emoji => <button key={emoji} onClick={() => void reactToMessage(message.id, emoji)} className="rounded-full border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px]">{emoji}</button>)}
                                    <StaffChatEmojiPicker onSelect={emoji => void reactToMessage(message.id, emoji)} compact label="More reactions" />
                                    <button onClick={() => setReplyTo(message)} className="rounded-full p-1 text-slate-500 hover:text-white" title="Reply"><Reply className="h-3 w-3" /></button>
                                    <button onClick={() => { setForwardingMessage(message); setShowForwardDialog(true); }} className="rounded-full p-1 text-slate-500 hover:text-primary" title="Forward message"><Forward className="h-3 w-3" /></button>
                                    {own && !message.deleted_at && <button onClick={() => beginEditMessage(message)} className="rounded-full p-1 text-slate-500 hover:text-white" title="Edit message"><Pencil className="h-3 w-3" /></button>}
                                    {own && !message.deleted_at && <button onClick={() => void deleteMessage(message)} className="rounded-full p-1 text-slate-500 hover:text-red-300" title="Delete message"><Trash2 className="h-3 w-3" /></button>}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                          <div ref={messageEndRef} />
                        </div>
                      )}
                    </ScrollArea>

                    <div className="staff-chat-message-composer shrink-0 border-t border-slate-800 bg-slate-900/70 p-3 sm:p-4">
                      {typingUsers.length > 0 && <p className="mb-2 text-[11px] text-emerald-300">{typingUsers.map(id => displayName(memberDirectory.get(id))).join(', ')} typing…</p>}
                      {replyTo && <div className="mb-2 flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2"><Reply className="h-3.5 w-3.5 text-primary" /><span className="min-w-0 flex-1 truncate text-xs text-slate-300">Replying to {displayName(memberDirectory.get(replyTo.sender_id))}: {replyTo.plaintext}</span><button type="button" onClick={() => setReplyTo(null)}><X className="h-3.5 w-3.5 text-slate-500" /></button></div>}
                      {editingMessageId && <div className="mb-2 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2"><Pencil className="h-3.5 w-3.5 text-amber-300" /><span className="flex-1 text-xs text-amber-100">Editing your message</span><button type="button" onClick={() => { setEditingMessageId(null); setNewMessage(''); }}><X className="h-3.5 w-3.5 text-slate-400" /></button></div>}
                      <form onSubmit={sendTextMessage} className="flex items-end gap-2">
                        <input ref={fileInputRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.webp,.gif,.mp3,.m4a,.wav,.ogg,.webm,.mp4" className="hidden" onChange={e => void sendAttachment(e.target.files?.[0])} />
                        <Button type="button" variant="outline" size="icon" disabled={!conversationKey || sending} onClick={() => fileInputRef.current?.click()} className="h-10 w-10 shrink-0 border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800" title="Attach encrypted file"><Paperclip className="h-4 w-4" /></Button>
                        <StaffChatEmojiPicker onSelect={emoji => handleMessageChange(newMessage + emoji)} label="Insert emoji" />
                        <StaffChatVoiceRecorder disabled={!conversationKey || sending} onRecorded={file => void sendAttachment(file)} />
                        <Input value={newMessage} onChange={e => handleMessageChange(e.target.value)} placeholder={conversationKey ? 'Write a secure message…' : 'Encryption key unavailable'} disabled={!conversationKey || sending} className="h-10 min-w-0 flex-1 border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500" />
                        <Button type="submit" size="icon" disabled={!newMessage.trim() || !conversationKey || sending} className="h-10 w-10 shrink-0">{editingMessageId ? <Check className="h-4 w-4" /> : <Send className="h-4 w-4" />}</Button>
                      </form>
                      <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500"><LockKeyhole className="h-3 w-3 text-emerald-400" /> Client-side encryption · device fingerprints must be verified on this device before sending</p>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                    {!showConversationList && <Button variant="outline" className="mb-4 border-slate-700 text-slate-200" onClick={() => setShowConversationList(true)}><ChevronLeft className="mr-2 h-4 w-4" /> Back to conversations</Button>}
                    <MessageSquare className="mb-4 h-12 w-12 text-slate-700" /><h3 className="text-base font-semibold">Your workforce workspace</h3><p className="mt-2 max-w-sm text-xs leading-5 text-slate-500">Message any active administrator, create a group, or start a Bridgefort Workforce group for the admin team.</p>
                    <Button className="mt-4" onClick={() => setShowNewConversation(true)}><Plus className="mr-2 h-4 w-4" /> New conversation</Button>
                  </div>
                )}
              </main>
            </div>
          )}
        </section>}
        </CardContent>
      </Card>

      <Dialog open={showNewConversation} onOpenChange={setShowNewConversation}>
        <DialogContent className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel max-w-lg`}>
          <DialogHeader><DialogTitle className="text-white">Start a workforce conversation</DialogTitle></DialogHeader>
          <p className="text-xs text-slate-400">Message any active admin directly or select multiple administrators for a group. Each recipient must open Staff Communications once to register a secure device.</p>
          <Input value={conversationTitle} onChange={e => setConversationTitle(e.target.value)} placeholder="Group name (optional)" className="border-slate-700 bg-slate-950 text-white" />
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3"><div className="min-w-0"><p className="text-sm font-semibold">Bridgefort workforce</p><p className="text-xs text-muted-foreground">Start a group with every active administrator who has registered a secure device.</p></div><Button type="button" size="sm" variant="outline" onClick={() => { setSelectedPeople(directory.filter(person => person.user_id !== user?.id).map(person => person.user_id)); setConversationTitle('Bridgefort Workforce'); }}>Select all admins</Button></div>
          <ScrollArea className="h-64 rounded-lg border border-slate-800">
            <div className="divide-y divide-slate-800">
              {directory.filter(person => person.user_id !== user?.id).map(person => (
                <label key={person.user_id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-800">
                  <input type="checkbox" checked={selectedPeople.includes(person.user_id)} onChange={e => setSelectedPeople(current => e.target.checked ? [...current, person.user_id] : current.filter(id => id !== person.user_id))} />
                  <Avatar className="h-8 w-8"><AvatarImage src={person.profile_picture_url || ''} /><AvatarFallback className="bg-slate-700 text-[10px]">{initials(person)}</AvatarFallback></Avatar>
                  <span className="min-w-0 flex-1"><span className="block text-sm">{displayName(person)}</span><span className="block text-[10px] text-slate-500">{person.role_name.replaceAll('_', ' ')}</span></span>
                  {presence[person.user_id] && <Badge className="bg-emerald-500/15 text-emerald-300">Online</Badge>}
                </label>
              ))}
            </div>
          </ScrollArea>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setShowNewConversation(false)}>Cancel</Button><Button onClick={() => void createConversation()} disabled={!selectedPeople.length}>Create encrypted chat</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={showMembers} onOpenChange={setShowMembers}>
        <DialogContent className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel max-w-md`}>
          <DialogHeader><DialogTitle className="text-white">Conversation members</DialogTitle></DialogHeader>
          <div className="space-y-2">
            {currentMembers.map(member => {
              const person = memberDirectory.get(member.user_id);
              return <div key={member.user_id} className="flex items-center gap-3 rounded-lg border border-slate-800 p-2.5">
                <Avatar className="h-8 w-8"><AvatarImage src={person?.profile_picture_url || ''} /><AvatarFallback className="bg-slate-700 text-[10px]">{initials(person)}</AvatarFallback></Avatar>
                <span className="min-w-0 flex-1"><span className="block text-sm">{member.user_id === user?.id ? 'You' : displayName(person)}</span><span className="text-[10px] capitalize text-slate-500">{member.role}</span></span>
                {canManageMembers && member.user_id !== user?.id && <Button variant="ghost" size="icon" className="h-8 w-8 text-red-300" onClick={() => void removeMember(member.user_id)} title="Remove member"><X className="h-4 w-4" /></Button>}
              </div>;
            })}
          </div>
          {canManageMembers && <Button className="w-full" onClick={() => { setSelectedPeople([]); setShowAddMembers(true); }}><UserPlus className="mr-2 h-4 w-4" />Add staff member</Button>}
          <p className="text-[10px] leading-4 text-slate-500">The conversation owner can rotate keys and remove members. Removed members cannot read new messages after key rotation.</p>
        </DialogContent>
      </Dialog>



      <Dialog open={showRecoveryCode} onOpenChange={next => { if (next) setShowRecoveryCode(true); }}>
        <DialogContent className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel max-w-lg`}>
          <DialogHeader><DialogTitle className="text-white">Save your staff-chat recovery code</DialogTitle></DialogHeader>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
            <p className="text-xs leading-5 text-amber-100">This is the only time this recovery code will be displayed. Save it in a secure password manager or offline location. It can restore this device's private key and unlock conversations. Bridgefort does not receive or store the recovery code.</p>
          </div>
          <p className="break-all rounded-lg border border-slate-700 bg-slate-950 p-4 font-mono text-sm leading-6 text-white">{recoveryCodeOnce}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" className="border-slate-700 text-slate-200" onClick={() => {
              if (recoveryCodeOnce && navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(recoveryCodeOnce).then(() => toast({ title: 'Recovery code copied' })).catch(() => toast({ title: 'Copy unavailable', description: 'Select and copy the code manually.' }));
              }
            }}>Copy recovery code</Button>
            <Button onClick={() => { setRecoveryCodeOnce(null); setShowRecoveryCode(false); }}>I have saved it</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showRecoveryDialog} onOpenChange={next => { if (next) setShowRecoveryDialog(true); }}>
        <DialogContent className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel max-w-xl`}>
          <DialogHeader><DialogTitle className="text-white">Restore your encrypted chat device</DialogTitle></DialogHeader>
          <p className="text-xs leading-5 text-slate-400">An encrypted backup for this account was found. Enter the recovery code you saved when the device key was created. The code is used only in this browser to decrypt the backup; it is never sent to the server.</p>
          <Input type="password" value={recoveryCodeInput} onChange={e => setRecoveryCodeInput(e.target.value)} placeholder="Enter your recovery code" className="border-slate-700 bg-slate-950 text-white" />
          <div className="space-y-2">
            {availableRecoveryBackups.map(backup => (
              <div key={backup.device_key_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 p-3">
                <div><p className="text-sm font-medium">Saved device key</p><p className="text-[10px] text-slate-500">{backup.device_key_id.slice(0, 12)} · encrypted private-key backup</p></div>
                <Button size="sm" onClick={() => void restoreDeviceBackup(backup)} disabled={!recoveryCodeInput.trim() || recoveringDevice}>Restore this key</Button>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-800 pt-3">
            <p className="mb-2 text-[10px] leading-4 text-slate-500">If you do not have the recovery code, create a new device key. An existing conversation owner will then need to rotate keys before this device can read new messages.</p>
            <Button variant="outline" className="w-full border-slate-700 text-slate-200" onClick={() => void createNewDeviceInstead()} disabled={recoveringDevice}>Create a new device key instead</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={showDeviceVerification} onOpenChange={setShowDeviceVerification}>
        <DialogContent className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel max-w-xl`}>
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-white"><ShieldCheck className="h-5 w-5 text-emerald-300" /> Verify device safety codes</DialogTitle></DialogHeader>
          <p className="text-xs leading-5 text-slate-400">Compare each code with the staff member using a separate trusted channel (for example, an in-person check or a phone call to a number you already know). Only mark a device verified after the codes match. Verification is stored on this device.</p>
          <ScrollArea className="max-h-72 rounded-lg border border-slate-800">
            <div className="divide-y divide-slate-800">
              {deviceTrustRows.map(device => (
                <div key={device.id} className="space-y-2 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{device.memberName}</span>
                    <Badge className={device.trusted ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-200'}>{device.trusted ? 'Verified on this device' : 'Not verified'}</Badge>
                  </div>
                  <p className="text-[10px] text-slate-500">{device.device_label || 'Staff device'} · {device.device_key_id.slice(0, 8)}{device.revoked_at ? ' · revoked historical key' : ''}</p>
                  <p className="break-all rounded-md bg-slate-950 p-2 font-mono text-[11px] leading-5 text-slate-200">{device.fingerprint}</p>
                  {!device.trusted && <Button size="sm" variant="outline" className="border-slate-700 text-slate-200" onClick={() => void verifyDevice(device)}>I compared this code and it matches</Button>}
                </div>
              ))}
              {!deviceTrustRows.length && <p className="p-4 text-xs text-slate-500">No active device keys found for these participants.</p>}
            </div>
          </ScrollArea>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] text-slate-500">{unverifiedDevices.length} device(s) still need verification.</p>
            <Button onClick={() => setShowDeviceVerification(false)} disabled={deviceTrustLoading || unverifiedDevices.length > 0}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showAddMembers} onOpenChange={setShowAddMembers}>
        <DialogContent className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel max-w-lg`}>
          <DialogHeader><DialogTitle className="text-white">Add staff to this conversation</DialogTitle></DialogHeader>
          <p className="text-xs text-slate-400">Adding members rotates the conversation key. New members can read messages sent after they join, not earlier history.</p>
          <ScrollArea className="h-64 rounded-lg border border-slate-800">
            <div className="divide-y divide-slate-800">
              {directory.filter(person => person.user_id !== user?.id && !activeMemberIds.includes(person.user_id)).map(person => (
                <label key={person.user_id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-800">
                  <input type="checkbox" checked={selectedPeople.includes(person.user_id)} onChange={e => setSelectedPeople(current => e.target.checked ? [...current, person.user_id] : current.filter(id => id !== person.user_id))} />
                  <Avatar className="h-8 w-8"><AvatarImage src={person.profile_picture_url || ''} /><AvatarFallback className="bg-slate-700 text-[10px]">{initials(person)}</AvatarFallback></Avatar>
                  <span className="min-w-0 flex-1"><span className="block text-sm">{displayName(person)}</span><span className="block text-[10px] text-slate-500">{person.role_name.replaceAll('_', ' ')}</span></span>
                  {presence[person.user_id] && <Badge className="bg-emerald-500/15 text-emerald-300">Online</Badge>}
                </label>
              ))}
            </div>
          </ScrollArea>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setShowAddMembers(false)}>Cancel</Button><Button onClick={() => void addPeople()} disabled={!selectedPeople.length}>Add and rotate key</Button></div>
        </DialogContent>
      </Dialog>


      <Dialog open={showForwardDialog} onOpenChange={setShowForwardDialog}>
        <DialogContent className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel max-w-lg`}>
          <DialogHeader><DialogTitle>Forward message</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Choose one of your existing secure conversations. The message is decrypted on this device and re-encrypted for the selected conversation.</p>
          <ScrollArea className="max-h-72 rounded-xl border border-border">
            <div className="divide-y divide-border">
              {conversations.filter(item => item.id !== selectedId).map(conversation => (
                <button key={conversation.id} type="button" onClick={() => void forwardMessageToConversation(conversation.id)} className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-accent/50">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted">{conversation.kind === 'group' ? <Users className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{conversationLabel(conversation)}</span><span className="block text-xs text-muted-foreground">{conversation.kind === 'group' ? 'Group conversation' : 'Direct message'}</span></span>
                  <Forward className="h-4 w-4 text-muted-foreground" />
                </button>
              ))}
              {conversations.filter(item => item.id !== selectedId).length === 0 && <p className="p-4 text-sm text-muted-foreground">Create another secure conversation before forwarding a message.</p>}
            </div>
          </ScrollArea>
          <div className="flex justify-end"><Button type="button" variant="outline" onClick={() => setShowForwardDialog(false)}>Cancel</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!attachmentPreview} onOpenChange={open => { if (!open) closeAttachmentPreview(); }}>
        <DialogContent className={`staff-chat-theme admin-theme admin-theme-${adminTheme} admin-skeuo-panel flex h-[90dvh] w-[96vw] max-w-5xl flex-col p-3`}>
          <DialogHeader className="shrink-0 border-b border-slate-800 pb-2">
            <DialogTitle className="truncate text-sm text-white">{attachmentPreview?.fileName || 'Attachment preview'}</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-lg bg-black/20">
            {attachmentPreview?.mimeType.startsWith('image/') && <img src={attachmentPreview.url} alt={attachmentPreview.fileName} className="max-h-full max-w-full object-contain" />}
            {attachmentPreview?.mimeType === 'application/pdf' && <iframe src={attachmentPreview.url} title={attachmentPreview.fileName} className="h-full min-h-[70vh] w-full rounded-lg bg-white" />}
            {attachmentPreview?.mimeType.startsWith('audio/') && <audio src={attachmentPreview.url} controls className="w-full max-w-xl" />}
            {attachmentPreview?.mimeType.startsWith('video/') && <video src={attachmentPreview.url} controls playsInline className="max-h-full max-w-full" />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default StaffCommunicationsWorkspace;
