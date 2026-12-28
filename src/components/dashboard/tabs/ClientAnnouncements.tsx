import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, BookOpen, CalendarDays, Megaphone, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useBlogPosts } from '@/hooks/useBlogPosts';

type Announcement = {
  id: string;
  title: string;
  excerpt: string | null;
  image_url: string | null;
  category: string | null;
  created_at: string;
  link_url: string | null;
  is_featured: boolean;
};

const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
};

const ClientAnnouncements: React.FC = () => {
  const { posts, loading: postsLoading } = useBlogPosts(6);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(true);
  const [announcementError, setAnnouncementError] = useState(false);

  const loadAnnouncements = async () => {
    setLoadingAnnouncements(true);
    const { data, error } = await (supabase as any)
      .from('content_items')
      .select('id,title,excerpt,image_url,category,created_at,link_url,is_featured')
      .eq('page', 'home')
      .eq('content_type', 'announcement')
      .eq('is_published', true)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(6);
    if (error) {
      console.warn('Published CMS announcements could not be loaded:', error.message);
      setAnnouncementError(true);
    } else {
      setAnnouncements((data || []) as Announcement[]);
      setAnnouncementError(false);
    }
    setLoadingAnnouncements(false);
  };

  useEffect(() => {
    void loadAnnouncements();
    const channel = supabase.channel('client-dashboard-published-announcements')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'content_items', filter: 'page=eq.home' }, () => { void loadAnnouncements(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const hasContent = announcements.length > 0 || posts.length > 0;
  const loading = loadingAnnouncements || postsLoading;

  return (
    <Card className="overflow-hidden rounded-3xl border border-border/70 bg-card/90 shadow-[8px_8px_22px_rgba(35,25,55,.09),inset_0_1px_0_rgba(255,255,255,.7)] backdrop-blur-xl dark:shadow-[8px_8px_22px_rgba(0,0,0,.25)]">
      <CardHeader className="border-b border-border/70 bg-gradient-to-r from-violet-100/80 via-white/70 to-amber-50/70 dark:from-violet-950/35 dark:via-slate-900/70 dark:to-amber-950/15">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg"><BellRing className="h-5 w-5 text-primary" /> Bridgefort Updates</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Company announcements, property news and helpful updates from Bridgefort.</p>
          </div>
          <Link to="/blog" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Visit the Journal <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 p-3 sm:p-5">
        <section>
          <div className="mb-3 flex items-center gap-2"><Megaphone className="h-4 w-4 text-amber-600" /><h3 className="text-sm font-semibold">Latest announcements</h3></div>
          {loadingAnnouncements ? <div className="grid gap-3 sm:grid-cols-2">{[1,2].map(item => <div key={item} className="h-28 animate-pulse rounded-2xl bg-muted" />)}</div>
          : announcements.length ? <div className="grid gap-3 sm:grid-cols-2">{announcements.map(item => <article key={item.id} className="overflow-hidden rounded-2xl border border-border/70 bg-background/70 shadow-sm">{item.image_url && <img src={item.image_url} alt="" loading="lazy" className="h-32 w-full object-cover" />}<div className="p-3"><div className="flex flex-wrap items-center gap-2">{item.is_featured && <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">Featured</Badge>}<span className="text-[11px] text-muted-foreground">{dateLabel(item.created_at)}</span></div><h4 className="mt-2 text-sm font-semibold leading-snug">{item.title}</h4>{item.excerpt && <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{item.excerpt}</p>}<div className="mt-3">{item.link_url ? <a href={item.link_url} target={item.link_url.startsWith('/') ? undefined : '_blank'} rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Learn more <ArrowRight className="h-3 w-3" /></a> : <Link to={`/announcements/${item.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Read announcement <ArrowRight className="h-3 w-3" /></Link>}</div></div></article>)}</div>
          : <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">{announcementError ? 'Announcements are temporarily unavailable.' : 'New company announcements will appear here when published.'}</p>}
        </section>
        <section>
          <div className="mb-3 flex items-center gap-2"><BookOpen className="h-4 w-4 text-primary" /><h3 className="text-sm font-semibold">From the Bridgefort Journal</h3></div>
          {postsLoading ? <div className="space-y-2">{[1,2,3].map(item => <div key={item} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div>
          : posts.length ? <div className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-background/50">{posts.slice(0,5).map(post => <Link key={post.id} to={`/blog/${post.id}`} className="flex min-w-0 items-center gap-3 p-3 transition-colors hover:bg-muted/50"><div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary/10 text-primary">{post.image_path ? <img src={post.image_path} alt="" loading="lazy" className="h-full w-full object-cover" /> : <BookOpen className="h-5 w-5" />}</div><div className="min-w-0 flex-1"><p className="line-clamp-1 text-sm font-semibold">{post.title}</p><p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{post.category} · {dateLabel(post.created_at)}</p></div><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" /></Link>)}</div>
          : <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No published journal articles yet.</p>}
          <div className="mt-3 flex justify-end"><Button asChild size="sm" variant="outline" className="rounded-full"><Link to="/blog"><CalendarDays className="mr-2 h-3.5 w-3.5" />Browse all updates</Link></Button></div>
        </section>
      </CardContent>
    </Card>
  );
};

export default ClientAnnouncements;
