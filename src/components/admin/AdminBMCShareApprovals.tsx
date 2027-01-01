import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, Share2, XCircle } from 'lucide-react';

type Submission = {
  submission_id: string;
  bmc_user_id: string;
  bmc_name: string | null;
  division: 'homes' | 'travels' | 'agrovest';
  product_title: string;
  platform: string;
  post_url: string;
  status: 'pending_review' | 'approved' | 'rejected';
  review_note: string | null;
  created_at: string;
};

const money = (value: number) => Number(value || 0).toLocaleString('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 2 });

export default function AdminBMCShareApprovals({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Submission[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    const { data, error } = await supabase.rpc('admin_list_bmc_marketing_share_submissions' as never, {} as never) as unknown as {
      data: Submission[] | null;
      error: { message: string } | null;
    };
    if (error) {
      toast({ title: 'Unable to load BMC share submissions', description: error.message, variant: 'destructive' });
      setRows([]);
    } else setRows(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [canManage]);

  useEffect(() => { void load(); }, [load]);

  const review = async (row: Submission, decision: 'approved' | 'rejected') => {
    const note = (notes[row.submission_id] || '').trim();
    if (decision === 'rejected' && note.length < 5) {
      toast({ title: 'Review reason required', description: 'Enter a clear reason before rejecting this share.', variant: 'destructive' });
      return;
    }
    setSavingId(row.submission_id);
    const { data, error } = await supabase.rpc('admin_review_bmc_marketing_share_submission' as never, {
      _submission_id: row.submission_id,
      _decision: decision,
      _review_note: note || null,
    } as never);
    setSavingId(null);
    if (error) {
      toast({ title: 'Share review failed', description: error.message, variant: 'destructive' });
      return;
    }
    toast({
      title: decision === 'approved' ? 'Share verified' : 'Share rejected',
      description: decision === 'approved' ? '1 bonus point (' + money(0.25) + ') has been credited.' : 'No bonus points were credited.',
    });
    setNotes((current) => ({ ...current, [row.submission_id]: '' }));
    await load();
  };

  if (!canManage) return null;
  const pending = rows.filter((row) => row.status === 'pending_review').length;

  return (
    <Card className="border-border bg-card">
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-foreground"><Share2 className="h-5 w-5 text-primary" /> BMC Marketing Share Verification</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">Verify the public post before awarding one point worth ₦0.25. Each post URL can be credited only once.</p>
        </div>
        <div className="flex items-center gap-2"><Badge variant="outline">{pending} pending</Badge><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className="h-4 w-4" /></Button></div>
      </CardHeader>
      <CardContent>
        {loading ? <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin" /></div> : rows.length === 0 ? (
          <p className="rounded-lg bg-muted/40 p-4 text-sm text-muted-foreground">No BMC social-share submissions yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[850px] text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr>
                <th className="p-3 text-left">BMC</th><th className="p-3 text-left">Material</th><th className="p-3 text-left">Platform</th><th className="p-3 text-left">Public post</th><th className="p-3 text-left">Status</th><th className="p-3 text-left">Review</th>
              </tr></thead>
              <tbody>{rows.map((row) => <tr key={row.submission_id} className="border-t border-border">
                <td className="p-3"><p className="font-medium text-foreground">{row.bmc_name || 'BMC partner'}</p><p className="text-xs text-muted-foreground">{row.bmc_user_id.slice(0, 8)}…</p></td>
                <td className="p-3"><p className="font-medium text-foreground">{row.product_title}</p><p className="text-xs capitalize text-muted-foreground">{row.division}</p></td>
                <td className="p-3 capitalize text-foreground">{row.platform}</td>
                <td className="p-3"><a href={row.post_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline">Open post <ExternalLink className="h-3 w-3" /></a></td>
                <td className="p-3"><Badge variant="outline">{row.status.replace('_', ' ')}</Badge>{row.review_note && <p className="mt-1 max-w-[180px] text-xs text-muted-foreground">{row.review_note}</p>}</td>
                <td className="p-3">{row.status === 'pending_review' ? <div className="flex min-w-[230px] flex-col gap-2">
                  <Input value={notes[row.submission_id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [row.submission_id]: event.target.value }))} placeholder="Review note (required to reject)" maxLength={500} />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => void review(row, 'approved')} disabled={savingId === row.submission_id}>{savingId === row.submission_id ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <CheckCircle2 className="mr-1 h-3 w-3" />} Approve · 1 point</Button>
                    <Button size="sm" variant="destructive" onClick={() => void review(row, 'rejected')} disabled={savingId === row.submission_id}><XCircle className="mr-1 h-3 w-3" /> Reject</Button>
                  </div>
                </div> : '—'}</td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
