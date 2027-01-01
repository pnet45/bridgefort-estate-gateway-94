import { Activity, BookOpenCheck, BrainCircuit, CalendarDays, CheckCircle2, Flame, Medal, Share2, Sparkles, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const activities = [
  {
    title: 'Daily Brain Challenge',
    description: 'Short, timed quizzes covering property knowledge, travel destinations, agribusiness and Bridgefort products.',
    detail: 'Daily questions · score-based rewards',
    icon: BrainCircuit,
    tone: 'border-violet-300/60 bg-violet-500/[0.06] dark:border-violet-400/20',
    status: 'Coming soon',
  },
  {
    title: 'Weekly Knowledge Championship',
    description: 'Compete on a weekly leaderboard, improve your product knowledge and earn recognition for consistent performance.',
    detail: 'Weekly leaderboard · achievement badges',
    icon: Trophy,
    tone: 'border-amber-300/70 bg-amber-500/[0.07] dark:border-amber-400/20',
    status: 'Coming soon',
  },
  {
    title: 'Product Knowledge Missions',
    description: 'Explore an approved estate, tour destination or Agrovest opportunity, then complete a short knowledge check.',
    detail: 'Homes · Travels · Agrovest',
    icon: BookOpenCheck,
    tone: 'border-sky-300/70 bg-sky-500/[0.06] dark:border-sky-400/20',
    status: 'Coming soon',
  },
  {
    title: 'Learning Streaks & Achievements',
    description: 'Build a learning habit through completed activities. Earn visible milestones for consistency and verified progress.',
    detail: 'Milestones · badges · progress',
    icon: Flame,
    tone: 'border-rose-300/60 bg-rose-500/[0.06] dark:border-rose-400/20',
    status: 'Coming soon',
  },
];

export default function BMCEngagementCenter() {
  return (
    <section id="bmc-activities" className="scroll-mt-24 space-y-5">
      <div className="relative isolate overflow-hidden rounded-3xl border border-[#c9a23b]/45 bg-card p-5 shadow-[0_16px_45px_-28px_rgba(35,12,48,0.45)] transition-shadow duration-300 hover:shadow-[0_20px_55px_-28px_rgba(35,12,48,0.55)] sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full border-[22px] border-[#c9a23b]/[0.07]" />
        <div className="pointer-events-none absolute -bottom-16 right-28 h-40 w-40 rounded-full border border-estate-purple/10" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#c9a23b]/40 bg-[#c9a23b]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#987317] dark:text-[#f0d47f]">
              <Sparkles className="h-3.5 w-3.5" /> Learn · Compete · Grow
            </div>
            <h2 className="mt-3 text-2xl font-black tracking-tight text-foreground sm:text-3xl">Your BMC Activity Centre</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">A new space for product knowledge, friendly competition and verified rewards across Bridgefort Homes, Travels and Agrovest.</p>
          </div>
          <div className="flex min-w-44 items-center gap-3 rounded-2xl border border-border bg-background/75 px-4 py-3 shadow-sm backdrop-blur-xl">
            <div className="rounded-xl bg-[#c9a23b]/15 p-2.5 text-[#987317] dark:text-[#f0d47f]"><Medal className="h-5 w-5" /></div>
            <div><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Bonus point value</p><p className="text-lg font-extrabold tabular-nums text-foreground">₦0.25 <span className="text-xs font-medium text-muted-foreground">/ point</span></p></div>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {activities.map(({ title, description, detail, icon: Icon, tone, status }) => (
          <article key={title} className={`group relative overflow-hidden rounded-2xl border p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${tone}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="rounded-xl border border-border/70 bg-background/80 p-3 text-estate-purple shadow-sm transition-transform duration-300 group-hover:scale-105"><Icon className="h-5 w-5" /></div>
              <Badge variant="outline" className="shrink-0 border-border bg-background/75 text-muted-foreground">{status}</Badge>
            </div>
            <h3 className="mt-4 text-lg font-bold text-foreground">{title}</h3>
            <p className="mt-2 min-h-[4.5rem] text-sm leading-6 text-muted-foreground">{description}</p>
            <div className="mt-4 flex items-center gap-2 border-t border-border/70 pt-3 text-xs font-semibold text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" />{detail}</div>
          </article>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-[1.15fr_.85fr]">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm transition-all duration-300 hover:shadow-lg">
          <div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-700 dark:text-emerald-300"><Share2 className="h-5 w-5" /></div><div><h3 className="font-bold text-foreground">Verified marketing challenge</h3><p className="text-xs text-muted-foreground">Available now</p></div><Badge className="ml-auto bg-emerald-600 text-white hover:bg-emerald-600">Live</Badge></div>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Share an approved Bridgefort marketing product and submit its public post link. An authorised administrator verifies the post before the bonus point is credited.</p>
          <p className="mt-3 text-xs font-semibold text-foreground">1 verified share = 1 point (₦0.25)</p>
          <Button asChild variant="outline" size="sm" className="mt-4 border-estate-purple/30 text-estate-purple hover:bg-estate-purple/10"><a href="#bmc-bonus-points">Open share challenge <Activity className="ml-2 h-4 w-4" /></a></Button>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center gap-3"><div className="rounded-xl bg-sky-500/10 p-2.5 text-sky-700 dark:text-sky-300"><CheckCircle2 className="h-5 w-5" /></div><h3 className="font-bold text-foreground">Fair-play rewards</h3></div>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Future activities will use server-side scoring, daily attempt limits, unique reward records and auditable approvals. Points will never be awarded just for opening a page or clicking a button.</p>
        </div>
      </div>
    </section>
  );
}
