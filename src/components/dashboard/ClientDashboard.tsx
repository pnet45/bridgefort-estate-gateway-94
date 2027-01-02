
import React, { useEffect, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, Headset } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import OverviewTab from './tabs/OverviewTab';
import ServiceJourneyTab from './tabs/ServiceJourneyTab';
import PropertiesTab from './tabs/PropertiesTab';
import SavedSearchesList from './SavedSearchesList';
import OrdersTab from './tabs/OrdersTab';
import InspectionsTab from './tabs/InspectionsTab';
import DocumentationPricingTab from './DocumentationPricingTab';
import AgrovestProgressTab from './AgrovestProgressTab';
import DevelopmentPaymentsTab from './DevelopmentPaymentsTab';
import BlogPostsTab from './BlogPostsTab';
import TrainingEventsTab from './TrainingEventsTab';
import TrainingAnalyticsTab from './TrainingAnalyticsTab';
import AttendanceTab from './AttendanceTab';
import ProfilesManagementTab from './tabs/ProfilesManagementTab';
import { ProfileLeaderboardTab } from './tabs/ProfileLeaderboardTab';
import UserManagementTab from './tabs/UserManagementTab';
import EmailPreferencesTab from './EmailPreferencesTab';\nimport CustomerSupportTab from './CustomerSupportTab';
import { useAuth } from '@/contexts/auth';
import { isAdminRole } from '@/lib/rbac';
import { supabase } from '@/integrations/supabase/client';

const ClientDashboard = () => {
  const { userRole, user } = useAuth();
  const canCreatePosts = ['admin', 'manager', 'team_leader'].includes(userRole || '');
  const isAdmin = isAdminRole(userRole);
  
  const [inspections, setInspections] = useState([]);
  const [orders, setOrders] = useState([]);
  const [allPosts, setAllPosts] = useState([]);
  const [userPosts, setUserPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const fetchUserData = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setFetchError('');
    const queryErrors: string[] = [];
    try {
      const allPostsRequest = isAdmin
        ? supabase.from('posts').select('*').order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null });
      const [inspectionsResult, ordersResult, userPostsResult, allPostsResult] = await Promise.all([
        supabase.from('inspection_bookings').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('orders').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('posts').select('*').eq('author_id', user.id).order('created_at', { ascending: false }),
        allPostsRequest,
      ]);

      if (inspectionsResult.error) queryErrors.push('inspections');
      if (ordersResult.error) queryErrors.push('orders');
      if (userPostsResult.error) queryErrors.push('your posts');
      if (allPostsResult.error) queryErrors.push('announcements');

      setInspections(inspectionsResult.data || []);
      setOrders(ordersResult.data || []);
      setUserPosts(userPostsResult.data || []);
      setAllPosts(allPostsResult.data || []);
      setFetchError(queryErrors.length ? `Some information could not be loaded (${queryErrors.join(', ')}). Please refresh or try again shortly.` : '');
    } catch (error) {
      console.error('Error fetching user data:', error);
      setFetchError('We could not load your dashboard information. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUserData();
  }, [user, userRole]);

  const handleEditPost = (id: string) => {
    // Navigate to edit post page
    window.location.href = `/edit-post/${id}`;
  };

  const handleDeleteClick = (post: any) => {
    // Handle post deletion
    console.log('Delete post:', post);
  };

  return (
    <div className="container-custom w-full min-w-0 max-w-screen-2xl px-2 pb-6 pt-4 sm:px-5 lg:pl-0 lg:pr-5 lg:pt-5">
      <Tabs value={activeTab} onValueChange={setActiveTab} className={"grid w-full min-w-0 grid-cols-1 gap-3 sm:gap-4 " + (sidebarCollapsed ? "lg:grid-cols-[5.5rem_minmax(0,1fr)]" : "lg:grid-cols-[15rem_minmax(0,1fr)]")}>
        <aside className="relative z-10 min-w-0 lg:sticky lg:top-20 lg:h-[calc(100dvh-6rem)] lg:self-start">
          <button type="button" onClick={() => setSidebarCollapsed(value => !value)} aria-label={sidebarCollapsed ? "Expand dashboard menu" : "Collapse dashboard menu"} title={sidebarCollapsed ? "Expand menu" : "Collapse menu"} className="mb-2 hidden w-full items-center justify-center gap-2 rounded-xl border border-border/70 bg-card/80 p-2 text-xs font-semibold text-foreground shadow-sm backdrop-blur-xl hover:bg-muted lg:flex">
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4"/> : <><PanelLeftClose className="h-4 w-4"/><span>Collapse menu</span></>}
          </button>
          <div className="mb-2 hidden rounded-2xl border border-white/60 bg-white/75 px-4 py-3 shadow-inner backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/70 lg:block">
            <p className="text-sm font-bold text-slate-900 dark:text-white">Client Workspace</p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">Your Bridgefort account</p>
          </div>
        <TabsList aria-label="Client dashboard navigation" className="relative z-10 grid w-full h-auto grid-cols-3 gap-1.5 rounded-2xl border border-white/60 bg-white/90 p-2 shadow-[inset_2px_2px_6px_rgba(35,25,55,0.08),0_5px_16px_rgba(15,10,25,0.12)] backdrop-blur-2xl dark:border-white/10 dark:bg-slate-950/90 sm:grid-cols-4 lg:static lg:col-span-1 lg:flex lg:h-[calc(100dvh-6rem)] lg:w-full lg:flex-col lg:items-stretch lg:overflow-y-auto lg:rounded-3xl lg:bg-white/75 lg:p-3 lg:shadow-[8px_8px_24px_rgba(35,25,55,0.12)] lg:dark:bg-slate-950/75">
          <TabsTrigger value="overview" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Overview</TabsTrigger>
          <TabsTrigger value="service-journey" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Service Journey</TabsTrigger>
          <TabsTrigger value="properties" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Properties</TabsTrigger>
          <TabsTrigger value="documentation" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Documentation</TabsTrigger>
                    <TabsTrigger value="agrovest" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Agrovest</TabsTrigger>
          <TabsTrigger value="orders" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Orders</TabsTrigger>
          <TabsTrigger value="inspections" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Inspections</TabsTrigger>
          <TabsTrigger value="payments" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Development &amp; Payments</TabsTrigger>
          <TabsTrigger value="email-preferences" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Email Preferences</TabsTrigger>
          <TabsTrigger value="support" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]"><Headset className="mr-1 h-3.5 w-3.5" />Support</TabsTrigger>
          {canCreatePosts && <TabsTrigger value="blog" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Blog Posts</TabsTrigger>}
          {isAdmin && (
            <>
              <TabsTrigger value="training" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Training</TabsTrigger>
              <TabsTrigger value="attendance" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Attendance</TabsTrigger>
              <TabsTrigger value="analytics" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Analytics</TabsTrigger>
              <TabsTrigger value="profiles" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Profiles</TabsTrigger>
              <TabsTrigger value="leaderboard" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Leaderboard</TabsTrigger>
              <TabsTrigger value="users" className="min-w-0 whitespace-normal rounded-xl px-2 py-2 text-[11px] leading-tight text-center font-semibold lg:text-xs lg:text-left data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Users</TabsTrigger>
            </>
          )}
        </TabsList>
        </aside>
        <main className="min-w-0 pt-0 lg:h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
        {fetchError && <div role="alert" className="mb-3 flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"><span>{fetchError}</span><button type="button" onClick={() => void fetchUserData()} className="min-h-10 rounded-lg border border-current/20 px-3 font-semibold hover:bg-black/5 dark:hover:bg-white/5">Refresh dashboard</button></div>}
        <TabsContent value="overview" className="min-w-0 space-y-4 sm:space-y-6">
          <OverviewTab inspections={inspections} orders={orders} loading={loading} onNavigate={setActiveTab} />
        </TabsContent>

        <TabsContent value="service-journey" className="min-w-0 space-y-6">
          <ServiceJourneyTab onNavigate={setActiveTab} />
        </TabsContent>

        <TabsContent value="properties" className="space-y-6">
          <PropertiesTab />
          <SavedSearchesList />
        </TabsContent>

        <TabsContent value="documentation" className="space-y-6">
          <DocumentationPricingTab />
        </TabsContent>

        <TabsContent value="agrovest" className="space-y-6">
          <AgrovestProgressTab orders={orders} />
        </TabsContent>

        <TabsContent value="orders" className="space-y-6">
          <OrdersTab orders={orders} />
        </TabsContent>

        <TabsContent value="inspections" className="space-y-6">
          <InspectionsTab inspections={inspections} fetchUserData={fetchUserData} />
        </TabsContent>

        <TabsContent value="payments" className="space-y-6">
          <DevelopmentPaymentsTab />
        </TabsContent>

        <TabsContent value="email-preferences" className="space-y-6">
          <EmailPreferencesTab />
        </TabsContent>

        <TabsContent value="support" className="min-w-0 space-y-6">
          <CustomerSupportTab />
        </TabsContent>

        {canCreatePosts && (
          <TabsContent value="blog" className="space-y-6">
            <BlogPostsTab 
              isAdmin={isAdmin}
              allPosts={allPosts}
              userPosts={userPosts}
              loading={loading}
              onEditPost={handleEditPost}
              onDeleteClick={handleDeleteClick}
            />
          </TabsContent>
        )}

        {isAdmin && (
          <>
            <TabsContent value="training" className="space-y-6">
              <TrainingEventsTab />
            </TabsContent>
            <TabsContent value="attendance" className="space-y-6">
              <AttendanceTab />
            </TabsContent>
            <TabsContent value="analytics" className="space-y-6">
              <TrainingAnalyticsTab />
            </TabsContent>
            <TabsContent value="profiles" className="space-y-6">
              <ProfilesManagementTab />
            </TabsContent>
            <TabsContent value="leaderboard" className="space-y-6">
              <ProfileLeaderboardTab />
            </TabsContent>
            <TabsContent value="users" className="space-y-6">
              <UserManagementTab />
            </TabsContent>
          </>
        )}
        </main>
      </Tabs>
    </div>
  );
};

export default ClientDashboard;
