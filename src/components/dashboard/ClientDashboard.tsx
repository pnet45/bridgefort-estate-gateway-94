
import React, { useEffect, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import OverviewTab from './tabs/OverviewTab';
import ServiceJourneyTab from './tabs/ServiceJourneyTab';
import PropertiesTab from './tabs/PropertiesTab';
import SavedSearchesList from './SavedSearchesList';
import OrdersTab from './tabs/OrdersTab';
import InspectionsTab from './tabs/InspectionsTab';
import DocumentationPricingTab from './DocumentationPricingTab';
import AgrovestProgressTab from './AgrovestProgressTab';
import MyPaymentsSection from './MyPaymentsSection';
import BlogPostsTab from './BlogPostsTab';
import TrainingEventsTab from './TrainingEventsTab';
import TrainingAnalyticsTab from './TrainingAnalyticsTab';
import AttendanceTab from './AttendanceTab';
import ProfilesManagementTab from './tabs/ProfilesManagementTab';
import { ProfileLeaderboardTab } from './tabs/ProfileLeaderboardTab';
import UserManagementTab from './tabs/UserManagementTab';
import EmailPreferencesTab from './EmailPreferencesTab';
import TestDocumentMode from '@/components/admin/TestDocumentMode';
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
  const [activeTab, setActiveTab] = useState('overview');

  const fetchUserData = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      // Fetch inspections
      const { data: inspectionsData } = await supabase
        .from('inspection_bookings')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      
      // Fetch orders
      const { data: ordersData } = await supabase
        .from('orders')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      
      // Fetch posts
      const { data: userPostsData } = await supabase
        .from('posts')
        .select('*')
        .eq('author_id', user.id)
        .order('created_at', { ascending: false });
      
      let allPostsData = [];
      if (isAdmin) {
        const { data } = await supabase
          .from('posts')
          .select('*')
          .order('created_at', { ascending: false });
        allPostsData = data || [];
      }
      
      setInspections(inspectionsData || []);
      setOrders(ordersData || []);
      setUserPosts(userPostsData || []);
      setAllPosts(allPostsData);
    } catch (error) {
      console.error('Error fetching user data:', error);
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
    <div className="container-custom w-full min-w-0 max-w-screen-2xl px-3 py-5 sm:px-5 md:py-8">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0">
        <TabsList className="flex h-auto w-full max-w-full gap-1.5 overflow-x-auto overscroll-x-contain rounded-2xl border border-border/70 bg-muted/70 p-1.5 mb-4 shadow-inner [scrollbar-width:thin]">
          <TabsTrigger value="overview" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Overview</TabsTrigger>
          <TabsTrigger value="service-journey" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Service Journey</TabsTrigger>
          <TabsTrigger value="properties" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Properties</TabsTrigger>
          <TabsTrigger value="documentation" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Documentation</TabsTrigger>
          <TabsTrigger value="test-documents" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground">Test Documents</TabsTrigger>
          <TabsTrigger value="agrovest" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Agrovest</TabsTrigger>
          <TabsTrigger value="orders" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Orders</TabsTrigger>
          <TabsTrigger value="inspections" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Inspections</TabsTrigger>
          <TabsTrigger value="payments" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Payments</TabsTrigger>
          <TabsTrigger value="email-preferences" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Email Preferences</TabsTrigger>
          {canCreatePosts && <TabsTrigger value="blog" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Blog Posts</TabsTrigger>}
          {isAdmin && (
            <>
              <TabsTrigger value="training" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Training</TabsTrigger>
              <TabsTrigger value="attendance" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Attendance</TabsTrigger>
              <TabsTrigger value="analytics" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Analytics</TabsTrigger>
              <TabsTrigger value="profiles" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Profiles</TabsTrigger>
              <TabsTrigger value="leaderboard" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Leaderboard</TabsTrigger>
              <TabsTrigger value="users" className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.08),inset_-2px_-2px_5px_rgba(255,255,255,0.65)] dark:data-[state=active]:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.45),inset_-1px_-1px_4px_rgba(255,255,255,0.04)]">Users</TabsTrigger>
            </>
          )}
        </TabsList>

        <TabsContent value="overview" className="min-w-0 space-y-4 sm:space-y-6">
          <OverviewTab inspections={inspections} fetchUserData={fetchUserData} />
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

        <TabsContent value="test-documents" className="space-y-6">
          <TestDocumentMode mode="customer" />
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
          <MyPaymentsSection />
        </TabsContent>

        <TabsContent value="email-preferences" className="space-y-6">
          <EmailPreferencesTab />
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
      </Tabs>
    </div>
  );
};

export default ClientDashboard;
