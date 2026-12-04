import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, Network, RefreshCw, Users, ChevronDown, ChevronRight, UserRound } from 'lucide-react';

type NetworkMember = {
  bmc_user_id: string;
  referrer_user_id: string;
  network_level: number;
  first_name: string;
  last_name: string;
  joined_at: string;
  divisions: string[] | null;
  division_statuses: Array<{ division: string; status: string }> | null;
};

export default function BMCNetworkTree() {
  const [members, setMembers] = useState<NetworkMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: requestError } = await supabase.rpc('get_my_bmc_network' as never, {} as never) as unknown as {
      data: NetworkMember[] | null;
      error: { message: string } | null;
    };
    if (requestError) {
      console.warn('BMC network tree is unavailable:', requestError.message);
      setMembers([]);
      setError(true);
    } else {
      setMembers(Array.isArray(data) ? data : []);
      setError(false);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const childrenByParent = useMemo(() => {
    const grouped = new Map<string, NetworkMember[]>();
    members.forEach((member) => {
      const current = grouped.get(member.referrer_user_id) || [];
      current.push(member);
      grouped.set(member.referrer_user_id, current);
    });
    return grouped;
  }, [members]);

  const directCount = childrenByParent.get(members.find((member) => member.network_level === 1)?.referrer_user_id || '')?.length || 0;
  const renderBranch = (parentId: string, depth: number): React.ReactNode => {
    const children = childrenByParent.get(parentId) || [];
    return children.map((member) => {
      const name = [member.first_name, member.last_name].filter(Boolean).join(' ') || 'BMC Partner';
      const childCount = childrenByParent.get(member.bmc_user_id)?.length || 0;
      const isExpanded = expanded[member.bmc_user_id] ?? depth < 2;
      return (
        <li key={member.bmc_user_id} className="relative">
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-sm">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#3b064d]/10 text-[#8d6a16]"><UserRound className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{name}</p>
              <p className="text-xs text-muted-foreground">Level {member.network_level} · Joined {new Date(member.joined_at).toLocaleDateString()}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {(member.divisions || []).map((division) => <Badge key={division} variant="outline" className="text-[10px] capitalize">{division}</Badge>)}
                {childCount > 0 && <Badge variant="secondary" className="text-[10px]">{childCount} direct BMC{childCount === 1 ? '' : 's'}</Badge>}
              </div>
            </div>
            {childCount > 0 && <Button variant="ghost" size="icon" onClick={() => setExpanded(current => ({ ...current, [member.bmc_user_id]: !isExpanded }))} aria-label={isExpanded ? 'Collapse downline' : 'Expand downline'}>{isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</Button>}
          </div>
          {isExpanded && childCount > 0 && <ul className="ml-5 mt-3 space-y-3 border-l border-border pl-4">{renderBranch(member.bmc_user_id, depth + 1)}</ul>}
        </li>
      );
    });
  };

  const rootId = members[0]?.referrer_user_id;

  return (
    <Card id="bmc-network" className="scroll-mt-24 overflow-hidden">
      <CardHeader className="border-b border-border bg-muted/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><Network className="h-5 w-5 text-[#b98719]" /> My BMC Network</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">See the BMC partners who joined through your referral and the network they have built.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>{loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />} Refresh</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-muted/40 p-4"><p className="text-xs text-muted-foreground">Total BMC downline</p><p className="mt-1 text-2xl font-bold text-foreground">{members.length}</p></div>
          <div className="rounded-xl bg-muted/40 p-4"><p className="text-xs text-muted-foreground">Direct BMC partners</p><p className="mt-1 text-2xl font-bold text-foreground">{directCount}</p></div>
        </div>
        {loading ? <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading your BMC network…</div>
          : error ? <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">Your network service is not available in this environment yet. Your referral records have not been changed.</p>
          : members.length === 0 ? <div className="rounded-xl border border-dashed border-border p-6 text-center"><Users className="mx-auto h-8 w-8 text-muted-foreground" /><p className="mt-3 font-semibold text-foreground">Your network is just getting started</p><p className="mt-1 text-sm text-muted-foreground">When someone joins the BMC network using your referral link, their approved partner profile will appear here.</p></div>
          : <ul className="space-y-3">{rootId && renderBranch(rootId, 1)}</ul>}
      </CardContent>
    </Card>
  );
}
