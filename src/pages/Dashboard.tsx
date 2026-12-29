
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/auth';
import { supabase } from '@/integrations/supabase/client';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ClientDashboard from '@/components/dashboard/ClientDashboard';
import { Camera, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { notifyProfileUpdated } from '@/lib/profileEvents';
import { isAdminRole } from '@/lib/rbac';
import { Skeleton } from '@/components/ui/skeleton';

const Dashboard = () => {
  const { user, userRole, profile, loading, refreshProfile } = useAuth();
  const [uploadingPic, setUploadingPic] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleProfilePicChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    setUploadingPic(true);
    try {
      const fileExt = file.name.split('.').pop();
      const filePath = `${user.id}/avatar.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('profile-pictures')
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('profile-pictures')
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ profile_picture_url: urlData.publicUrl + '?t=' + Date.now() })
        .eq('id', user.id);

      if (updateError) throw updateError;

      toast.success('Profile picture updated!');
      await refreshProfile();
      notifyProfileUpdated();
    } catch (err: any) {
      toast.error('Failed to update profile picture');
      console.error(err);
    } finally {
      setUploadingPic(false);
    }
  };

  if (!loading && !user) {
    return (
      <div className="min-h-screen overflow-x-hidden bg-gradient-to-br from-slate-100 via-white to-violet-50/70 dark:from-slate-950 dark:via-slate-900 dark:to-violet-950/30">
        <Navbar />
        <div className="pt-[88px] lg:pt-[104px] container-custom py-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-900 mb-4">Access Denied</h1>
            <p className="text-gray-600">Please log in to access your dashboard.</p>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  const accountType = isAdminRole(userRole)
    ? (userRole === 'staff' ? 'Staff' : userRole === 'super_admin' ? 'Super Admin' : 'Admin')
    : profile?.is_pbo
      ? 'Realtor / PBO'
      : 'Client';

  return (
    <div className="min-h-screen overflow-x-hidden bg-gradient-to-br from-slate-100 via-white to-violet-50/70 dark:from-slate-950 dark:via-slate-900 dark:to-violet-950/30">
      <Navbar />
      <div className="min-w-0 pt-[88px] lg:pt-[104px]">
        {/* User Info Header */}
        <div className="border-b border-white/70 bg-white/90 shadow-[0_5px_22px_rgba(34,24,52,0.08)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/90">
          <div className="container-custom w-full max-w-screen-2xl px-3 py-4 sm:px-5 md:py-6">
            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                {/* Clickable profile picture */}
                {loading ? (
                  <Skeleton className="h-16 w-16 md:h-20 md:w-20 rounded-full" />
                ) : (
                  <div className="relative">
                    <button
                      type="button"
                      aria-label="Change profile picture"
                      title="Change profile picture"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingPic}
                      className="group relative block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:rounded-3xl"
                    >
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white bg-gradient-to-br from-white to-violet-100 shadow-[5px_5px_12px_rgba(55,40,80,0.14),-4px_-4px_10px_rgba(255,255,255,0.9)] dark:border-white/10 dark:from-slate-800 dark:to-violet-950 sm:h-20 sm:w-20 sm:rounded-3xl">
                        {profile?.profile_picture_url ? (
                          <img src={profile.profile_picture_url} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />
                        ) : (
                          <span className="text-2xl font-bold text-primary">
                            {(profile?.first_name || user?.email || 'U')[0].toUpperCase()}
                          </span>
                        )}
                      </span>
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:rounded-3xl">
                        <Camera className="h-5 w-5 text-white" aria-hidden="true" />
                      </span>
                      {uploadingPic && (
                        <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/50 sm:rounded-3xl">
                          <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        </span>
                      )}
                    </button>
                    <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleProfilePicChange} />
                  </div>
                )}

                <div>
                  {loading ? (
                    <div className="space-y-2">
                      <Skeleton className="h-7 w-56" />
                      <Skeleton className="h-4 w-40" />
                    </div>
                  ) : (
                    <>
                      <h1 className="break-words text-xl font-extrabold tracking-tight text-estate-blue sm:text-2xl">
                        Welcome, {profile?.first_name || user?.email?.split('@')[0] || 'User'}!
                      </h1>
                      <p className="mt-1 break-all text-xs text-muted-foreground sm:text-sm">{user?.email}</p>
                      {profile?.first_name && profile?.last_name && (
                        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{profile.first_name} {profile.last_name}</p>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/75 px-3 py-2 shadow-[inset_2px_2px_5px_rgba(40,30,60,0.06),4px_4px_12px_rgba(40,30,60,0.06)] dark:border-white/10 dark:bg-slate-800/70 sm:block sm:text-right">
                <p className="text-sm text-gray-500">Account Type</p>
                {loading ? (
                  <Skeleton className="h-5 w-24 ml-auto mt-1" />
                ) : (
                  <p className="text-sm font-bold text-estate-blue capitalize sm:text-base">
                    {accountType}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {(userRole === 'staff' || isAdminRole(userRole)) && (
          <div className="container-custom pt-5">
            <Link to="/staff-workspace" className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-sm transition-colors hover:border-amber-400 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-amber-50 p-2.5 text-amber-800"><ClipboardList className="h-5 w-5" /></span>
                <div><p className="font-semibold text-slate-950">My tasks and daily report</p><p className="mt-1 text-sm text-slate-600">View assigned work, update progress, record blockers and submit your daily execution report.</p></div>
              </div>
              <span className="text-sm font-semibold text-amber-800">Open work hub →</span>
            </Link>
          </div>
        )}
        <ClientDashboard />
      </div>
      <Footer />
    </div>
  );
};

export default Dashboard;


