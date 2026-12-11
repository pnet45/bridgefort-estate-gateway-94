import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { User, Session, AuthChangeEvent } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { getPrimaryRole, hasPermission } from '@/lib/rbac';
import { identifyUser, resetPostHog } from '@/lib/posthog';
import { AuthContextType, UserProfile } from './authTypes';

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const accessRequestRef = useRef(0);
  const hydratedUserIdRef = useRef<string | null>(null);

  const clearAccess = useCallback(() => {
    hydratedUserIdRef.current = null;
    setUserRole(null); setRoles([]); setPermissions([]); setProfile(null);
  }, []);

  const fetchProfile = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
      if (error) { if (error.code !== 'PGRST116') console.error('Error fetching profile:', error); return; }
      setProfile(data);
    } catch (error) { console.error('Error fetching profile:', error); }
  }, []);

  const fetchUserAccess = useCallback(async (userId: string) => {
    const requestId = ++accessRequestRef.current;
    try {
      const [{ data: legacyRolesData, error: legacyRolesError }, { data: adminRoleData, error: adminRoleError }, { data: adminPermissionData, error: adminPermissionError }] = await Promise.all([
        supabase.from('user_roles').select('role').eq('user_id', userId),
        supabase.from('admin_roles').select('role_name').eq('user_id', userId),
        supabase.from('admin_permissions').select('permission_key').eq('user_id', userId),
      ]);
      if (requestId !== accessRequestRef.current) return;
      if (legacyRolesError) console.error('fetchUserAccess: user_roles query failed:', legacyRolesError);
      if (adminRoleError) console.error('fetchUserAccess: admin_roles query failed:', adminRoleError);
      if (adminPermissionError) console.error('fetchUserAccess: admin_permissions query failed:', adminPermissionError);
      const legacyRoles = (legacyRolesData ?? []).map((entry: { role: string }) => entry.role);
      const dbRoles = (adminRoleData ?? []).map((entry: { role_name: string }) => entry.role_name);
      const explicitPermissions = (adminPermissionData ?? []).map((entry: { permission_key: string }) => entry.permission_key);

      // Canonical admin authorization comes only from admin_roles + admin_permissions.
      // Legacy user_roles remain readable for compatibility/display, but can no longer
      // grant blanket admin access.
      const nonAdminLegacyRoles = legacyRoles.filter((role) => ![
        'admin', 'super_admin', 'manager', 'team_leader', 'associate', 'staff',
        'admin_dir', 'admin_adm', 'admin_acct', 'admin_sales', 'admin_cs', 'admin_legal', 'admin_it',
      ].includes(role));
      const roleSet = Array.from(new Set([...dbRoles, ...nonAdminLegacyRoles]));
      const permissionSet = new Set<string>(explicitPermissions);

      if (roleSet.length > 0) {
        const { data: linkedPermissionsData, error: linkedPermissionsError } = await supabase
          .from('role_permissions')
          .select('permission_key')
          .in('role', roleSet)
          .eq('is_enabled', true);
        if (requestId !== accessRequestRef.current) return;
        if (linkedPermissionsError) console.error('fetchUserAccess: role_permissions query failed:', linkedPermissionsError);
        (linkedPermissionsData ?? []).forEach((entry: { permission_key: string }) => permissionSet.add(entry.permission_key));
      }

      if (requestId !== accessRequestRef.current) return;
      const normalizedRoles = roleSet.length ? roleSet : ['user'];
      setRoles(normalizedRoles);
      setPermissions(Array.from(permissionSet));
      setUserRole(getPrimaryRole(normalizedRoles));
    } catch (error) {
      if (requestId !== accessRequestRef.current) return;
      console.error('Error fetching user role and permissions:', error);
      setRoles([]); setPermissions([]); setUserRole(null);
    }
  }, []);

  const hydrateSession = useCallback(async (nextSession: Session | null) => {
    setSession(nextSession); setUser(nextSession?.user ?? null);
    hydratedUserIdRef.current = nextSession?.user?.id ?? null;
    if (!nextSession?.user) { accessRequestRef.current += 1; clearAccess(); return; }
    identifyUser(nextSession.user.id, { email: nextSession.user.email });
    await Promise.all([fetchUserAccess(nextSession.user.id), fetchProfile(nextSession.user.id)]);
  }, [clearAccess, fetchProfile, fetchUserAccess]);

  useEffect(() => {
    let mounted = true;
    const initialize = async () => {
      try {
        const { data: { session: initialSession }, error } = await supabase.auth.getSession();
        if (error) console.error('Initial session lookup failed:', error);
        if (mounted) await hydrateSession(initialSession);
      } catch (error) { console.error('Auth initialization failed:', error); if (mounted) clearAccess(); }
      finally { if (mounted) setLoading(false); }
    };
    initialize();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, nextSession) => {
      if (!mounted) return;
      setSession(nextSession); setUser(nextSession?.user ?? null);
      // A token refresh only rotates credentials. The signed-in identity and
      // authorization have not changed, so do not re-fetch profile/roles or
      // toggle the app-wide loading gate while a mobile picker/upload is active.
      if (event === 'TOKEN_REFRESHED') return;
      if (!nextSession?.user) { accessRequestRef.current += 1; clearAccess(); setLoading(false); return; }
      // Keep the authenticated console mounted when the same account resumes
      // from a browser tab, native file picker, or backgrounded mobile app.
      // Only a real identity change needs to block the protected route.
      const identityChanged = hydratedUserIdRef.current !== nextSession.user.id;
      hydratedUserIdRef.current = nextSession.user.id;
      if (identityChanged) setLoading(true);
      setTimeout(() => {
        if (!mounted) return;
        Promise.all([fetchUserAccess(nextSession.user.id), fetchProfile(nextSession.user.id)]).finally(() => { if (mounted && identityChanged) setLoading(false); });
      }, 0);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, [clearAccess, fetchProfile, fetchUserAccess, hydrateSession]);

  const refreshProfile = async () => { if (!user) return; await fetchProfile(user.id); await fetchUserAccess(user.id); };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return { error };
  };

  const signUp = async (email: string, password: string, firstName?: string, lastName?: string, referralCode?: string, referralLink = false, additionalMetadata?: Record<string, unknown>) => {
    const redirectUrl = `${window.location.origin}/`;
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirectUrl, data: { first_name: firstName || '', last_name: lastName || '', ...(referralCode ? { referred_by_code: referralCode.trim().toUpperCase() } : {}), ...(referralLink ? { referral_link: true } : {}), ...(additionalMetadata || {}) } } });
    return { error, data };
  };

  const signOut = async () => {
    accessRequestRef.current += 1; clearAccess(); setSession(null); setUser(null);
    resetPostHog();
    const { error } = await supabase.auth.signOut();
    if (error) toast({ title: 'Error signing out', description: error.message, variant: 'destructive' });
    return { error };
  };

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    return { error };
  };

  const updatePassword = async (password: string) => { const { error } = await supabase.auth.updateUser({ password }); return { error }; };

  const signInWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { access_type: 'offline', prompt: 'consent' } } });
    return { error };
  };

  const hasMailboxAccess = async (mailboxEmail: string | null | undefined, provider: 'gmail' | 'resend' | string = 'gmail') => {
    if (!user || !mailboxEmail) return false;
    const normalizedEmail = mailboxEmail.trim().toLowerCase();
    if (!normalizedEmail) return false;
    if (!hasPermission(permissions, 'mailbox:read') && !hasPermission(permissions, 'mailbox:write') && !hasPermission(permissions, 'admin:all')) return false;
    const { data: assignment, error: assignmentError } = await supabase
      .from('admin_mailboxes')
      .select('id')
      .eq('user_id', user.id)
      .eq('mailbox_provider', provider)
      .eq('status', 'active')
      .ilike('mailbox_email', normalizedEmail)
      .maybeSingle();
    if (assignmentError || !assignment) return false;
    const { data, error } = await supabase.rpc('user_mailbox_access', {
      _user_id: user.id,
      _mailbox_email: normalizedEmail,
      _provider: provider,
    });
    if (error) { console.error('Mailbox access check failed:', error); return false; }
    return data === true;
  };

  const checkPermission = useCallback((permission: string) => hasPermission(permissions, permission), [permissions]);

  const value: AuthContextType = {
    user, session, profile, userRole, roles, permissions, loading, isLoading: loading,
    hasPermission: checkPermission,
    hasMailboxAccess, signIn, signUp, signOut, resetPassword, updatePassword, refreshProfile, signInWithGoogle,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
