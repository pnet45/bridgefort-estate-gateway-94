import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/auth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Shield, Users, FileText, BookOpen, Mail, LayoutDashboard, LogOut, Bell, Home, UserCheck, CheckSquare, Building, Activity, TrendingUp, DollarSign, Settings, Plane, Network, Building2, Sprout, MapPinned, PanelLeftClose, PanelLeftOpen, Menu, X, Sun, Moon, ChevronDown, UserCircle, CircleHelp } from 'lucide-react';
import { useIsGlobalAdmin } from '@/hooks/useIsGlobalAdmin';
import { getAllowedAdminTabs, isAdminRole } from '@/lib/rbac';
import UserManagementTab from '@/components/dashboard/tabs/UserManagementTab';
import AdminApprovalsHub from '@/components/admin/AdminApprovalsHub';
import AdminBMCApplications from '@/components/admin/AdminBMCApplications';
import AdminBMCKYC from '@/components/admin/AdminBMCKYC';
import AdminBMCCommissions from '@/components/admin/AdminBMCCommissions';
import AdminEmailCenter from '@/components/admin/AdminEmailCenter';
import AdminDashboardStats from '@/components/admin/AdminDashboardStats';
import AdminInbox from '@/components/admin/AdminInbox';
import AdminTaskManager from '@/components/admin/AdminTaskManager';
import AdminCalendar from '@/components/admin/AdminCalendar';
import AdminNotes from '@/components/admin/AdminNotes';
import AdminNotices from '@/components/admin/AdminNotices';
import AdminFileSharing from '@/components/admin/AdminFileSharing';
import AdminChat from '@/components/admin/AdminChat';
import AdminOnlineUsers from '@/components/admin/AdminOnlineUsers';
import AdminPropertyManagement from '@/components/admin/AdminPropertyManagement';
import AdminClientAllocations from '@/components/admin/AdminClientAllocations';
import DocumentationWorkflow from '@/components/admin/DocumentationWorkflow';
import AdminActivityLogs from '@/components/admin/AdminActivityLogs';
import AdminDailyReports from '@/components/admin/AdminDailyReports';
import AdminHRWorkspace from '@/components/admin/AdminHRWorkspace';
import AdminStaffApplications from '@/components/admin/AdminStaffApplications';
import AdminNotificationCenter from '@/components/admin/AdminNotificationCenter';
import AdminPropertyAnalytics from '@/components/admin/AdminPropertyAnalytics';
import AdminMlmFunnelDashboard from '@/components/admin/AdminMlmFunnelDashboard';
import AdminUnifiedCMSHub from '@/components/admin/AdminUnifiedCMSHub';
import AdminOtherPayments from '@/components/admin/AdminOtherPayments';
import AdminRolePermissions from '@/components/admin/AdminRolePermissions';
import AdminCRMWorkspace from '@/components/admin/AdminCRMWorkspace';
import AdminBirthdayWidget from '@/components/admin/AdminBirthdayWidget';
import AdminEstateViewsLeaderboard from '@/components/admin/AdminEstateViewsLeaderboard';
import AdminTravelDashboard from '@/components/admin/AdminTravelDashboard';
import AdminMarketingProducts from '@/components/admin/AdminMarketingProducts';
import AdminDepartmentManagement from '@/components/admin/AdminDepartmentManagement';
import AdminTrainingRegistrations from '@/components/admin/AdminTrainingRegistrations';
import AdminEstateSubscribers from '@/components/admin/AdminEstateSubscribers';
import AdminLeoKnowledgeManagement from '@/components/admin/AdminLeoKnowledgeManagement';
import AdminConsoleSettings from '@/components/admin/AdminConsoleSettings';
import AdminITSupport from '@/components/admin/AdminITSupport';
import { applyAdminPreferences, readAdminPreferences } from '@/lib/adminConsolePreferences';
import { toast } from '@/hooks/use-toast';
import '@/styles/admin-skeuomorphic.css';

type TawkWindow = Window & { Tawk_API?: { hideWidget?: () => void; showWidget?: () => void; onLoad?: () => void } };
const ADMIN_TAB_CLASS = 'w-full justify-start text-left text-slate-800 hover:bg-slate-100 data-[state=active]:bg-[#241047] data-[state=active]:text-white gap-2 text-sm font-medium whitespace-normal focus-visible:outline-none [&>span]:min-w-0 [&>span]:whitespace-normal [&>span]:leading-tight focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2';
const getAdminDisplayLabel = (role: string | null | undefined) => { if (!role) return 'Administrator'; if (role === 'admin_acct') return 'Manager Admin'; return isAdminRole(role) ? 'Administrator' : 'Administrator'; };

type PersistentTabsContentProps = React.ComponentProps<typeof TabsContent> & {
  visitedTabs: string[];
  activeTab: string;
};
const RadixTabsContent = TabsContent;
const PersistentTabsContent = ({ value, visitedTabs, activeTab, children, ...props }: PersistentTabsContentProps) => {
  const isActive = value === activeTab;
  return (
    <RadixTabsContent
      value={value}
      forceMount
      {...props}
      hidden={!isActive}
      aria-hidden={!isActive}
      style={{ ...props.style, display: isActive ? props.style?.display : 'none' }}
    >
      {visitedTabs.includes(value) ? children : null}
    </RadixTabsContent>
  );
};

const AdminConsole = () => {
  const { user, userRole, roles, signOut, permissions, hasPermission, profile, loading: authLoading } = useAuth();
  useLayoutEffect(() => {
    const key = `bridgefort-admin-scroll:${user?.id || 'anonymous'}`;
    const savePosition = () => {
      try { window.sessionStorage.setItem(key, String(window.scrollY)); } catch { /* Storage may be unavailable in private browsing. */ }
    };
    const restorePosition = () => {
      try {
        const saved = Number(window.sessionStorage.getItem(key));
        if (Number.isFinite(saved) && saved >= 0) window.scrollTo(0, saved);
      } catch { /* Keep the browser's current scroll position when storage is unavailable. */ }
    };
    const onVisibilityChange = () => { if (document.visibilityState === 'hidden') savePosition(); };
    const frame = window.requestAnimationFrame(restorePosition);
    window.addEventListener('pagehide', savePosition);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.cancelAnimationFrame(frame);
      savePosition();
      window.removeEventListener('pagehide', savePosition);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user?.id]);
  const { isGlobalAdmin, loading: globalAdminLoading } = useIsGlobalAdmin();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canReviewReports = isGlobalAdmin || userRole === 'admin_acct';
  const canManageHR = isGlobalAdmin || userRole === 'admin_acct';
  const allowedTabs = useMemo(() => {
    // Keep this allow-list in lockstep with the actual menu visibility rules below.
    // A menu item must never render unless its tab is also allowed to activate.
    const tabs = new Set<string>();
    const add = (tab: string, visible: boolean) => { if (visible) tabs.add(tab); };
    add('overview', hasPermission('admin:view_dashboard') || isGlobalAdmin);
    add('properties', hasPermission('admin:view_properties'));
    add('allocations', hasPermission('admin:view_allocations'));
    add('documentation', hasPermission('admin:view_documentation') || isGlobalAdmin || hasPermission('admin:all'));
    add('crm', hasPermission('admin:view_crm'));
    add('reports', canReviewReports);
    add('hr-workspace', canManageHR);
    add('staff-applications', isGlobalAdmin);
    add('users', hasPermission('admin:view_users'));
    add('approvals', hasPermission('admin:view_approvals'));
    add('bmc-applications', hasPermission('admin:view_approvals') || hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin);
    add('bmc-kyc', hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin);
    add('bmc-commissions', hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin);
    add('subscribers', hasPermission('admin:view_subscribers'));
    add('emails', hasPermission('admin:view_email_center'));
    add('analytics', hasPermission('admin:view_analytics'));
    add('mlm-funnel', hasPermission('admin:view_mlm_funnel'));
    add('activity', hasPermission('admin:view_activity'));
    add('leo-knowledge', hasPermission('admin:view_content'));
    add('training', hasPermission('admin:view_dashboard'));
    add('cms', hasPermission('admin:view_cms') || hasPermission('admin:view_content'));
    add('other-payments', hasPermission('admin:view_other_payments') || hasPermission('admin:approve_payments') || hasPermission('payment.approve') || hasPermission('admin:all') || isGlobalAdmin);
    add('permissions', hasPermission('admin:manage_permissions') || isGlobalAdmin);
    add('departments', hasPermission('admin:manage_departments'));
    add('travels', hasPermission('admin:view_travels'));
    add('marketing-products', hasPermission('admin:view_travels') || hasPermission('admin:view_content') || hasPermission('admin:view_properties') || hasPermission('admin:manage_marketing_products'));
    add('settings', true);
    add('it-support', true);
    return Array.from(tabs);
  }, [isGlobalAdmin, canReviewReports, canManageHR, hasPermission]);
  const [loading, setLoading] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [adminDepartment, setAdminDepartment] = useState('Not assigned');
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [adminTheme, setAdminTheme] = useState<'light' | 'dark'>('dark');
  const [adminPreferencesLoadedFor, setAdminPreferencesLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    applyAdminPreferences(readAdminPreferences(user.id));
    try {
      setSidebarCollapsed(window.localStorage.getItem('bridgefort-admin-sidebar-collapsed:' + user.id) === 'true');
      setAdminTheme(window.localStorage.getItem('bridgefort-admin-theme:' + user.id) === 'light' ? 'light' : 'dark');
    } catch {
      setSidebarCollapsed(false);
      setAdminTheme('dark');
    }
    setAdminPreferencesLoadedFor(user.id);
    return () => {
      const root = document.documentElement;
      root.style.removeProperty('--admin-accent-color');
      delete root.dataset.adminDensity;
      delete root.dataset.adminReducedMotion;
      delete root.dataset.adminFontSize;
    };
  }, [user?.id]);
  useEffect(() => {
    if (!user?.id || adminPreferencesLoadedFor !== user.id) return;
    try { window.localStorage.setItem('bridgefort-admin-sidebar-collapsed:' + user.id, String(sidebarCollapsed)); } catch { /* Keep the current layout for this session. */ }
  }, [sidebarCollapsed, user?.id, adminPreferencesLoadedFor]);
  useEffect(() => {
    if (!user?.id || adminPreferencesLoadedFor !== user.id) return;
    try { window.localStorage.setItem('bridgefort-admin-theme:' + user.id, adminTheme); } catch { /* Keep the selected theme active for this session. */ }
  }, [adminTheme, user?.id, adminPreferencesLoadedFor]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(() => { const requested = searchParams.get('tab'); return requested === 'content' || requested === 'gallery' ? 'cms' : requested || 'overview'; });
  const [visitedTabs, setVisitedTabs] = useState<string[]>([activeTab]);
  const handleTabChange = (tab: string) => {
    if (!allowedTabs.includes(tab)) return;
    setVisitedTabs(current => current.includes(tab) ? current : [...current, tab]);
    setMobileMenuOpen(false);
    setActiveTab(tab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', tab);
    setSearchParams(nextParams, { replace: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  };
  useEffect(() => { const requested = searchParams.get('tab'); const tab = requested === 'content' || requested === 'gallery' ? 'cms' : requested; if (tab && tab !== activeTab && allowedTabs.includes(tab)) { setVisitedTabs(current => current.includes(tab) ? current : [...current, tab]); setActiveTab(tab); } }, [searchParams, activeTab, allowedTabs]);
  useEffect(() => { if (authLoading || globalAdminLoading) return; if (!allowedTabs.length) { navigate('/dashboard'); return; } if (!allowedTabs.includes(activeTab)) { const fallbackTab = allowedTabs[0]; setActiveTab(fallbackTab); const nextParams = new URLSearchParams(searchParams); nextParams.set('tab', fallbackTab); setSearchParams(nextParams, { replace: true }); } }, [allowedTabs, activeTab, navigate, searchParams, setSearchParams, authLoading, globalAdminLoading]);
  useEffect(() => { const checkAdminAccess = async () => { if (authLoading || globalAdminLoading) return; if (!user) { navigate('/admin-login'); return; } const isAllowed = isGlobalAdmin || hasPermission('admin:view_dashboard') || hasPermission('admin:all') || isAdminRole(userRole); if (!isAllowed) { toast({ title: 'Access Denied', description: "You don't have permission to access the admin console", variant: 'destructive' }); navigate('/dashboard'); return; } const { count } = await supabase.from('pending_admin_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending'); setPendingCount(count || 0); setLoading(false); }; checkAdminAccess(); }, [user, navigate, userRole, hasPermission, permissions, authLoading, globalAdminLoading, isGlobalAdmin]);
  useEffect(() => { const w = window as TawkWindow; const hideTawk = () => w.Tawk_API?.hideWidget?.(); hideTawk(); const previousOnLoad = w.Tawk_API?.onLoad; w.Tawk_API = w.Tawk_API || {}; w.Tawk_API.onLoad = () => { previousOnLoad?.(); hideTawk(); }; return () => w.Tawk_API?.showWidget?.(); }, []);
  const adminName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Administrator';
  useEffect(() => {
    let active = true;
    const departmentRoles = roles.filter(role => role.startsWith('admin_') && !['admin_dir'].includes(role));
    if (!user || departmentRoles.length === 0) { setAdminDepartment('Not assigned'); return () => { active = false; }; }
    void supabase.from('admin_departments').select('name,role_name').in('role_name', departmentRoles)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) { console.warn('Unable to load administrator department:', error.message); setAdminDepartment('Not assigned'); return; }
        const names = Array.from(new Set((data || []).map(row => row.name).filter(Boolean)));
        setAdminDepartment(names.length ? names.join(', ') : 'Not assigned');
      });
    return () => { active = false; };
  }, [user?.id, roles]);
  const handleSignOut = async () => {
    if (user) await supabase.from('admin_presence').update({ is_online: false, status: 'offline', last_seen: new Date().toISOString() }).eq('user_id', user.id);
    try {
      window.localStorage.removeItem('admin_email_active_mailbox');
    } catch {
      // Sign-out must still complete when browser storage is blocked.
    }
    await signOut();
    navigate('/admin-login');
  };
  if (authLoading || loading) return <div className="admin-theme min-h-screen flex items-center justify-center"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" /></div>;
  return <div className={`admin-theme admin-theme-${adminTheme} min-h-screen overflow-x-hidden`}>
    <header className="bg-slate-800 border-b border-slate-700 sticky top-0 z-[10000]">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between min-h-16 py-2 gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <Button type="button" variant="ghost" size="icon" onClick={() => setMobileMenuOpen(value => !value)} className="lg:hidden shrink-0 text-white hover:bg-slate-700" aria-label={mobileMenuOpen ? 'Close admin menu' : 'Open admin menu'}>{mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</Button>
            <div className="p-2 bg-primary/10 rounded-lg shrink-0"><Shield className="h-6 w-6 text-primary" /></div>
            <div className="min-w-0"><h1 className="text-base sm:text-lg font-bold text-white truncate">Admin Console</h1><p className="text-[11px] sm:text-xs text-slate-400 truncate">Bridgefort Homes Development Ltd</p></div>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button type="button" variant="ghost" size="icon" onClick={() => setAdminTheme(value => value === 'dark' ? 'light' : 'dark')} className="admin-theme-toggle shrink-0" aria-label={adminTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={adminTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>{adminTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}<span className="sr-only">{adminTheme === 'dark' ? 'Light theme' : 'Dark theme'}</span></Button>
            <Button variant="ghost" size="icon" onClick={() => { setProfileMenuOpen(false); setNotificationOpen(open => !open); }} className="text-slate-400 hover:text-white relative" aria-label="Open admin notifications" aria-expanded={notificationOpen}>
              <Bell className="h-5 w-5" />{pendingCount > 0 && <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 bg-red-500 rounded-full text-[10px] flex items-center justify-center text-white">{pendingCount > 99 ? '99+' : pendingCount}</span>}
            </Button>
            <DropdownMenu open={profileMenuOpen} onOpenChange={open => { setProfileMenuOpen(open); if (open) setNotificationOpen(false); }}>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" className="h-auto min-w-0 max-w-[min(52vw,19rem)] gap-2 rounded-xl px-2 py-1.5 text-white hover:bg-slate-700/80 focus-visible:ring-2 focus-visible:ring-amber-400" aria-label="Open administrator profile menu">
                  <Avatar className="h-9 w-9 shrink-0 border border-white/30">
                    <AvatarImage src={profile?.profile_picture_url || user?.user_metadata?.avatar_url || user?.user_metadata?.picture || undefined} alt={adminName + ' profile picture'} />
                    <AvatarFallback className="bg-violet-500/25 text-white"><UserCircle className="h-6 w-6" /></AvatarFallback>
                  </Avatar>
                  <span className="hidden sm:block min-w-0 text-left"><span className="block truncate text-sm font-semibold text-white">{adminName}</span><span className="block truncate text-xs text-slate-300">{user?.email || 'Administrator account'}</span></span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-white" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className={adminTheme === 'dark' ? 'z-[10001] w-72 rounded-2xl border border-white/15 bg-slate-900/75 p-2 text-white shadow-2xl shadow-black/40 backdrop-blur-2xl' : 'z-[10001] w-72 rounded-2xl border border-white/70 bg-white/75 p-2 text-slate-900 shadow-2xl shadow-slate-900/15 backdrop-blur-2xl'}>
                <DropdownMenuLabel className="px-3 py-2">
                  <div className="mb-2 flex items-center gap-3">
                    <Avatar className="h-10 w-10 shrink-0 border border-white/25"><AvatarImage src={profile?.profile_picture_url || user?.user_metadata?.avatar_url || user?.user_metadata?.picture || undefined} alt={adminName + ' profile picture'} /><AvatarFallback className="bg-violet-500/25"><UserCircle className="h-6 w-6" /></AvatarFallback></Avatar>
                    <div className="min-w-0"><span className={adminTheme === 'dark' ? 'block truncate text-sm font-semibold text-white' : 'block truncate text-sm font-semibold text-slate-900'}>{adminName}</span><span className={adminTheme === 'dark' ? 'mt-0.5 block break-all text-xs font-normal text-slate-300' : 'mt-0.5 block break-all text-xs font-normal text-slate-600'}>{user?.email || 'Email unavailable'}</span></div>
                  </div>
                  <span className={adminTheme === 'dark' ? 'block text-xs font-normal text-slate-300' : 'block text-xs font-normal text-slate-600'}>Department: {adminDepartment}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className={adminTheme === 'dark' ? 'bg-white/15' : 'bg-slate-200/80'} />
                <DropdownMenuItem onSelect={() => navigate('/profile')} className={adminTheme === 'dark' ? 'cursor-pointer gap-2 py-2.5 text-white focus:bg-white/10 focus:text-white' : 'cursor-pointer gap-2 py-2.5 text-slate-900 focus:bg-slate-900/5 focus:text-slate-900'}><UserCircle className="h-4 w-4" /> Profile</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleTabChange('settings')} className={adminTheme === 'dark' ? 'cursor-pointer gap-2 py-2.5 text-white focus:bg-white/10 focus:text-white' : 'cursor-pointer gap-2 py-2.5 text-slate-900 focus:bg-slate-900/5 focus:text-slate-900'}><Settings className="h-4 w-4" /> Settings</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleTabChange('it-support')} className={adminTheme === 'dark' ? 'cursor-pointer gap-2 py-2.5 text-white focus:bg-white/10 focus:text-white' : 'cursor-pointer gap-2 py-2.5 text-slate-900 focus:bg-slate-900/5 focus:text-slate-900'}><CircleHelp className="h-4 w-4" /> Help & IT Support</DropdownMenuItem>
                <p className={adminTheme === 'dark' ? 'px-3 pb-1 pt-1 text-[11px] leading-relaxed text-slate-400' : 'px-3 pb-1 pt-1 text-[11px] leading-relaxed text-slate-500'}>Contact IT Support or the System Administrator for assistance.</p>
                <DropdownMenuSeparator className={adminTheme === 'dark' ? 'bg-white/15' : 'bg-slate-200/80'} />
                <div className="flex items-center justify-between gap-2 px-1">
                  <DropdownMenuItem onSelect={() => void handleSignOut()} className={adminTheme === 'dark' ? 'cursor-pointer gap-2 text-red-300 focus:bg-red-950/40 focus:text-red-200' : 'cursor-pointer gap-2 text-red-600 focus:bg-red-50 focus:text-red-700'}><LogOut className="h-4 w-4" /> Log Out</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => navigate('/')} className={adminTheme === 'dark' ? 'ml-auto cursor-pointer gap-2 text-white focus:bg-white/10 focus:text-white' : 'ml-auto cursor-pointer gap-2 text-slate-900 focus:bg-slate-900/5 focus:text-slate-900'}><Home className="h-4 w-4" /><span className="sr-only">Main site</span></DropdownMenuItem>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
      <AdminNotificationCenter isOpen={notificationOpen} onClose={() => setNotificationOpen(false)} onNavigate={handleTabChange} theme={adminTheme} />
    </header>
    <main className="max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-6 lg:py-8 [&_*]:min-w-0"><Tabs value={activeTab} onValueChange={handleTabChange} orientation="vertical" className={`space-y-5 lg:grid lg:items-start lg:gap-6 lg:space-y-0 ${sidebarCollapsed ? "lg:grid-cols-[4.5rem_minmax(0,1fr)]" : "lg:grid-cols-[11.25rem_minmax(0,1fr)]"}`}>
      {mobileMenuOpen && <button type="button" aria-label="Close admin navigation" onClick={() => setMobileMenuOpen(false)} className="lg:hidden fixed inset-0 top-16 z-[55] bg-slate-950/55 backdrop-blur-md" />}
      <div className="min-w-0">
      <button type="button" onClick={() => setSidebarCollapsed(value => !value)} aria-label={sidebarCollapsed ? "Expand admin navigation" : "Collapse admin navigation"} className="hidden lg:flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white shadow-sm hover:bg-slate-50 text-slate-700 p-2.5 mb-2 transition-colors">{sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4 shrink-0" /><span className="text-sm font-semibold">Collapse menu</span></>}</button>
      <TabsList aria-label="Admin workspace navigation" className={`admin-console-nav bg-white border border-slate-200 shadow-xl lg:shadow-sm p-2.5 flex h-auto gap-1.5 justify-start rounded-none lg:rounded-xl w-[min(64.5vw,14.25rem)] lg:w-full max-w-full overflow-x-hidden overflow-y-auto flex-col items-stretch fixed left-0 top-16 bottom-0 z-[60] transition-transform duration-200 ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full"} lg:static lg:translate-x-0 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-8rem)]`}>
        {(hasPermission('admin:view_dashboard') || isGlobalAdmin) && <TabsTrigger data-value="overview" value="overview" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><LayoutDashboard className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Dashboard</span></TabsTrigger>}
        {hasPermission('admin:view_properties') && <TabsTrigger data-value="properties" value="properties" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Building className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Properties</span></TabsTrigger>}
        {hasPermission('admin:view_allocations') && <TabsTrigger data-value="allocations" value="allocations" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><MapPinned className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Allocations</span></TabsTrigger>}
        {(hasPermission('admin:view_documentation') || isGlobalAdmin || hasPermission('admin:all')) && <TabsTrigger data-value="documentation" value="documentation" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><FileText className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Documentation</span></TabsTrigger>}
        {hasPermission('admin:view_crm') && <TabsTrigger data-value="crm" value="crm" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><CheckSquare className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>CRM</span></TabsTrigger>}
        {canReviewReports && <TabsTrigger data-value="reports" value="reports" className={`${ADMIN_TAB_CLASS} mt-3 border-t border-slate-200 pt-3 lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><FileText className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Reports</span></TabsTrigger>}
        {canManageHR && <TabsTrigger data-value="hr-workspace" value="hr-workspace" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Users className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Staff & Tasks</span></TabsTrigger>}
        {isGlobalAdmin && <TabsTrigger data-value="staff-applications" value="staff-applications" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><FileText className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Staff Applications</span></TabsTrigger>}
        {hasPermission('admin:view_users') && <TabsTrigger data-value="users" value="users" className={`${ADMIN_TAB_CLASS} mt-3 border-t border-slate-200 pt-3 lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Users className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Users</span></TabsTrigger>}
        {hasPermission('admin:view_approvals') && <TabsTrigger data-value="approvals" value="approvals" className={`${ADMIN_TAB_CLASS} relative lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><UserCheck className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Approvals</span>{pendingCount > 0 && <span className="ml-1 h-5 min-w-5 px-1 bg-red-500 rounded-full text-[10px] flex items-center justify-center text-white">{pendingCount > 99 ? '99+' : pendingCount}</span>}</TabsTrigger>}
        {(hasPermission('admin:view_approvals') || hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin) && <TabsTrigger data-value="bmc-applications" value="bmc-applications" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Building2 className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>BMC Applications</span></TabsTrigger>}
        {(hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin) && <TabsTrigger data-value="bmc-kyc" value="bmc-kyc" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Shield className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>BMC KYC Review</span></TabsTrigger>}
        {(hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin) && <TabsTrigger data-value="bmc-commissions" value="bmc-commissions" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><DollarSign className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>BMC Commissions</span></TabsTrigger>}
        {hasPermission('admin:view_subscribers') && <TabsTrigger data-value="subscribers" value="subscribers" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Users className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Subscribers</span></TabsTrigger>}
        {hasPermission('admin:view_email_center') && <TabsTrigger data-value="emails" value="emails" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Mail className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Emails</span></TabsTrigger>}
        {hasPermission('admin:view_analytics') && <TabsTrigger data-value="analytics" value="analytics" className={`${ADMIN_TAB_CLASS} mt-3 border-t border-slate-200 pt-3 lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><TrendingUp className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Analytics</span></TabsTrigger>}
        {hasPermission('admin:view_mlm_funnel') && <TabsTrigger data-value="mlm-funnel" value="mlm-funnel" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Network className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>BHRealtors Funnel</span></TabsTrigger>}
        {hasPermission('admin:view_activity') && <TabsTrigger data-value="activity" value="activity" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Activity className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Activity</span></TabsTrigger>}
        {hasPermission('admin:view_content') && <TabsTrigger data-value="leo-knowledge" value="leo-knowledge" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><BookOpen className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Leo Knowledge</span></TabsTrigger>}
        {hasPermission('admin:view_dashboard') && <TabsTrigger data-value="training" value="training" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Sprout className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Training</span></TabsTrigger>}
        {(hasPermission('admin:view_cms') || hasPermission('admin:view_content')) && <TabsTrigger data-value="cms" value="cms" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><FileText className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>CMS Hub</span></TabsTrigger>}
        {(hasPermission('admin:view_other_payments') || hasPermission('admin:approve_payments') || hasPermission('payment.approve') || hasPermission('admin:all') || isGlobalAdmin) && <TabsTrigger data-value="other-payments" value="other-payments" className={`${ADMIN_TAB_CLASS} mt-3 border-t border-slate-200 pt-3 lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><DollarSign className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Other Payments</span></TabsTrigger>}
        {(hasPermission('admin:manage_permissions') || isGlobalAdmin) && <TabsTrigger data-value="permissions" value="permissions" className={`${ADMIN_TAB_CLASS} mt-3 border-t border-slate-200 pt-3 lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Settings className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Permissions</span></TabsTrigger>}
        {hasPermission('admin:manage_departments') && <TabsTrigger data-value="departments" value="departments" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Building2 className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Departments</span></TabsTrigger>}
        {(hasPermission('admin:view_travels') || hasPermission('admin:view_content') || hasPermission('admin:view_properties')) && <TabsTrigger data-value="marketing-products" value="marketing-products" className={ADMIN_TAB_CLASS}><Building2 className="h-4 w-4 shrink-0"/><span>Marketing Products</span></TabsTrigger>}
        {hasPermission('admin:view_travels') && <TabsTrigger data-value="travels" value="travels" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Plane className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Travels</span>{isGlobalAdmin&&<span className="ml-1 text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">Restricted</span>}</TabsTrigger>}
        <TabsTrigger data-value="settings" value="settings" className={`${ADMIN_TAB_CLASS} mt-3 border-t border-slate-200 pt-3 lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><Settings className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Settings</span></TabsTrigger>
        <TabsTrigger data-value="it-support" value="it-support" className={`${ADMIN_TAB_CLASS} lg:w-full lg:justify-start lg:min-h-10 ${sidebarCollapsed ? "lg:justify-center lg:px-2" : ""}`}><CircleHelp className="h-4 w-4 shrink-0"/><span className={sidebarCollapsed ? "lg:hidden" : ""}>Support Centre</span></TabsTrigger>
      </TabsList>
      </div>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="overview" className="min-w-0 space-y-6"><AdminDashboardStats/><div className="grid grid-cols-1 lg:grid-cols-3 gap-6"><div className="lg:col-span-2 space-y-6"><AdminInbox/><AdminEstateViewsLeaderboard/></div><div className="space-y-6"><AdminOnlineUsers/><AdminChat/></div></div></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="properties" className="min-w-0"><AdminPropertyManagement/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="allocations" className="min-w-0"><AdminClientAllocations/></PersistentTabsContent>
      {(hasPermission('admin:view_documentation') || isGlobalAdmin || hasPermission('admin:all')) && <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="documentation" className="min-w-0"><DocumentationWorkflow/></PersistentTabsContent>}
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="crm" className="min-w-0 space-y-6"><AdminBirthdayWidget/><AdminCRMWorkspace/><div className="grid grid-cols-1 lg:grid-cols-2 gap-6"><AdminTaskManager/><AdminCalendar/></div><div className="grid grid-cols-1 lg:grid-cols-3 gap-6"><AdminNotices/><AdminNotes/><AdminFileSharing/></div></PersistentTabsContent>
      {canReviewReports && <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="reports" className="min-w-0"><AdminDailyReports/></PersistentTabsContent>}
      {canManageHR && <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="hr-workspace" className="min-w-0"><AdminHRWorkspace/></PersistentTabsContent>}
      {isGlobalAdmin && <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="staff-applications" className="min-w-0"><AdminStaffApplications/></PersistentTabsContent>}
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="users" className="min-w-0"><UserManagementTab/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="approvals" className="min-w-0"><AdminApprovalsHub onCountChange={setPendingCount}/></PersistentTabsContent>
      {(hasPermission('admin:view_approvals') || hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin) && <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="bmc-applications" className="min-w-0"><AdminBMCApplications canManage={hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin} /></PersistentTabsContent>}
      {(hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin) && <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="bmc-kyc" className="min-w-0"><AdminBMCKYC /></PersistentTabsContent>}
      {(hasPermission('admin:manage_bmc_partners') || hasPermission('admin:all') || isGlobalAdmin) && <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="bmc-commissions" className="min-w-0"><AdminBMCCommissions /></PersistentTabsContent>}
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="subscribers" className="min-w-0"><AdminEstateSubscribers/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="emails" className="min-w-0"><AdminEmailCenter/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="analytics" className="min-w-0"><AdminPropertyAnalytics/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="mlm-funnel" className="min-w-0"><AdminMlmFunnelDashboard/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="activity" className="min-w-0"><AdminActivityLogs/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="leo-knowledge" className="min-w-0"><AdminLeoKnowledgeManagement/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="training" className="min-w-0"><AdminTrainingRegistrations/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="cms" className="min-w-0"><AdminUnifiedCMSHub canManageContent={hasPermission('admin:view_cms')} canManageSections={hasPermission('admin:view_content')} canManageTraining={hasPermission('admin:view_content')} canManageGallery={hasPermission('admin:view_cms')} /></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="other-payments" className="min-w-0"><AdminOtherPayments/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="permissions" className="min-w-0"><AdminRolePermissions/></PersistentTabsContent>
      {hasPermission('admin:manage_departments')&&<PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="departments" className="min-w-0"><AdminDepartmentManagement/></PersistentTabsContent>}
      {(hasPermission('admin:view_travels') || hasPermission('admin:view_content') || hasPermission('admin:view_properties'))&&<PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="marketing-products" className="min-w-0"><AdminMarketingProducts/></PersistentTabsContent>}
      {hasPermission('admin:view_travels')&&<PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="travels" className="min-w-0"><AdminTravelDashboard/></PersistentTabsContent>}
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="settings" className="min-w-0"><AdminConsoleSettings theme={adminTheme} onThemeChange={setAdminTheme} sidebarCollapsed={sidebarCollapsed} onSidebarCollapsedChange={setSidebarCollapsed}/></PersistentTabsContent>
      <PersistentTabsContent visitedTabs={visitedTabs} activeTab={activeTab} value="it-support" className="min-w-0"><AdminITSupport/></PersistentTabsContent>
    </Tabs></main>
  </div>;
};
export default AdminConsole;
