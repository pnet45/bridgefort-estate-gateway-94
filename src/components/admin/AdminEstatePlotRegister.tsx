import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, Plus, RefreshCw, ShieldCheck, MapPinned, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { hasPermission } from '@/lib/rbac';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';

type Estate = { id: string; name: string; location: string | null };
type Block = { id: string; estate_id: string; block_code: string; block_name: string | null; survey_reference: string | null; verification_status: Verification; notes: string | null };
type Plot = { id: string; estate_id: string; block_id: string; plot_number: string; plot_status: PlotStatus; verification_status: Verification; survey_reference: string | null; source_reference: string | null; area: number | null; area_unit: string | null; notes: string | null };
type Verification = 'unverified' | 'pending_review' | 'verified' | 'rejected';
type PlotStatus = 'available' | 'reserved' | 'sold' | 'allocated' | 'possession_ready' | 'possessed';

const parseBlockCodes = (input: string): { codes: string[]; error: string | null } => {
  const source = input.trim();
  if (!source) return { codes: [], error: 'Enter at least one actual block code.' };
  const expanded: string[] = [];
  const seen = new Set<string>();
  const tokens = source.split(',');
  const add = (code: string): string | null => {
    const value = code.trim();
    const key = value.toLocaleLowerCase();
    if (!value) return 'Block codes cannot be empty.';
    if (seen.has(key)) return `Block code ${value} appears more than once.`;
    seen.add(key);
    expanded.push(value);
    return null;
  };

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) return { codes: [], error: 'Remove empty entries between commas.' };
    const letterRange = token.match(/^([A-Za-z])\s*-\s*([A-Za-z])$/);
    const numberRange = token.match(/^(\\d+)\s*-\s*(\\d+)$/);
    if (letterRange) {
      const start = letterRange[1].toUpperCase().charCodeAt(0);
      const end = letterRange[2].toUpperCase().charCodeAt(0);
      if (end < start) return { codes: [], error: `Invalid block range: ${token}. Use an ascending range.` };
      if (end - start + 1 > 100 || expanded.length + end - start + 1 > 100) return { codes: [], error: 'Register a maximum of 100 blocks per submission.' };
      for (let value = start; value <= end; value++) { const error = add(String.fromCharCode(value)); if (error) return { codes: [], error }; }
    } else if (numberRange) {
      const start = Number(numberRange[1]);
      const end = Number(numberRange[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start) return { codes: [], error: `Invalid block range: ${token}. Use an ascending range of positive whole numbers.` };
      if (end - start + 1 > 100 || expanded.length + end - start + 1 > 100) return { codes: [], error: 'Register a maximum of 100 blocks per submission.' };
      const width = numberRange[1].length === numberRange[2].length ? numberRange[1].length : 0;
      for (let value = start; value <= end; value++) { const error = add(width ? String(value).padStart(width, '0') : String(value)); if (error) return { codes: [], error }; }
    } else {
      if (expanded.length >= 100) return { codes: [], error: 'Register a maximum of 100 blocks per submission.' };
      const error = add(token);
      if (error) return { codes: [], error };
    }
  }
  return { codes: expanded, error: null };
};

const parsePlotNumbers = (input: string): { numbers: string[]; error: string | null } => {
  const source = input.trim();
  if (!source) return { numbers: [], error: 'Enter at least one plot number.' };
  const expanded: string[] = [];
  const seen = new Set<string>();
  const tokens = source.split(',');
  if (tokens.length > 500) return { numbers: [], error: 'Register a maximum of 500 plots per submission.' };

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) return { numbers: [], error: 'Remove empty entries between commas.' };
    const range = token.match(/^(\d+)\s*-\s*(\d+)$/);
    const single = token.match(/^\d+$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start) {
        return { numbers: [], error: `Invalid plot range: ${token}. Use an ascending range of positive whole numbers.` };
      }
      if (end - start + 1 > 500 || expanded.length + end - start + 1 > 500) {
        return { numbers: [], error: 'Register a maximum of 500 plots per submission.' };
      }
      const width = range[1].length === range[2].length ? range[1].length : 0;
      for (let value = start; value <= end; value++) {
        const number = width ? String(value).padStart(width, '0') : String(value);
        if (seen.has(number)) return { numbers: [], error: `Plot number ${number} appears more than once.` };
        seen.add(number);
        expanded.push(number);
      }
    } else if (single) {
      const number = token;
      if (Number(number) < 1 || !Number.isSafeInteger(Number(number))) {
        return { numbers: [], error: `Invalid plot number: ${token}.` };
      }
      if (seen.has(number)) return { numbers: [], error: `Plot number ${number} appears more than once.` };
      seen.add(number);
      expanded.push(number);
    } else {
      return { numbers: [], error: `Invalid entry: ${token}. Use numbers, comma-separated values, or ranges such as 1-13.` };
    }
  }
  return { numbers: expanded, error: null };
};

const verificationLabels: Record<Verification, string> = { unverified: 'Unverified', pending_review: 'Pending review', verified: 'Verified', rejected: 'Rejected' };
const plotStatusLabels: Record<PlotStatus, string> = { available: 'Available', reserved: 'Reserved', sold: 'Sold', allocated: 'Allocated', possession_ready: 'Possession ready', possessed: 'Possessed' };

const AdminEstatePlotRegister: React.FC = () => {
  const { user, permissions } = useAuth();
  const canView = hasPermission(permissions, ['admin:view_allocations', 'admin:manage_allocations']);
  const canManage = hasPermission(permissions, 'admin:manage_allocations');
  const [estates, setEstates] = useState<Estate[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [estateId, setEstateId] = useState('all');
  const [blockId, setBlockId] = useState('all');
  const [loading, setLoading] = useState(true);
  const [registerAvailable, setRegisterAvailable] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [blockDialog, setBlockDialog] = useState(false);
  const [plotDialog, setPlotDialog] = useState(false);
  const [blockForm, setBlockForm] = useState({ estate_id: '', block_codes: '', block_name: '', survey_reference: '', notes: '' });
  const [plotForm, setPlotForm] = useState({ estate_id: '', block_id: '', plot_numbers: '', plot_status: 'available' as PlotStatus, verification_status: 'unverified' as Verification, survey_reference: '', source_reference: '', area: '', area_unit: 'sqm', notes: '' });

  const load = useCallback(async () => {
    if (!canView) { setLoading(false); return; }
    setLoading(true);
    try {
      const db = supabase as any;
      const [e, b, p] = await Promise.all([
        db.from('estate').select('id,name,location').order('name'),
        db.from('estate_blocks').select('*').order('block_code'),
        db.from('estate_plots').select('*').order('plot_number'),
      ]);
      if (e.error) throw e.error;
      if (b.error) throw b.error;
      if (p.error) throw p.error;
      setRegisterAvailable(true);
      setEstates((e.data || []) as Estate[]);
      setBlocks((b.data || []) as Block[]);
      setPlots((p.data || []) as Plot[]);
    } catch (error: any) {
      const missingRegister = error?.code === '42P01' || error?.code === 'PGRST205' ||
        /estate_blocks|estate_plots|schema cache|does not exist/i.test(error?.message || '');
      if (missingRegister) {
        setRegisterAvailable(false);
      } else {
        toast({ title: 'Could not load verified plot register', description: error?.message || 'Check your access and try again.', variant: 'destructive' });
      }
    } finally { setLoading(false); }
  }, [canView]);

  useEffect(() => { void load(); }, [load]);

  const visibleBlocks = useMemo(() => blocks.filter(b => (estateId === 'all' || b.estate_id === estateId) && (blockId === 'all' || b.id === blockId)), [blocks, estateId, blockId]);
  const visiblePlots = useMemo(() => plots.filter(p => visibleBlocks.some(b => b.id === p.block_id)), [plots, visibleBlocks]);

  const saveBlock = async () => {
    if (!canManage || !blockForm.estate_id) return;
    const parsed = parseBlockCodes(blockForm.block_codes);
    if (parsed.error) {
      toast({ title: 'Check block codes', description: parsed.error, variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const db = supabase as any;
      const { data: existing, error: existingError } = await db.from('estate_blocks')
        .select('block_code').eq('estate_id', blockForm.estate_id);
      if (existingError) throw existingError;
      const existingCodes = new Set((existing || []).map((row: { block_code: string }) => String(row.block_code).trim().toLocaleLowerCase()));
      const conflicts = parsed.codes.filter(code => existingCodes.has(code.toLocaleLowerCase()));
      if (conflicts.length) throw new Error(`Already registered in this estate: ${conflicts.join(', ')}. No blocks were added.`);
      const rows = parsed.codes.map(block_code => ({
        estate_id: blockForm.estate_id, block_code, block_name: blockForm.block_name.trim() || null,
        survey_reference: blockForm.survey_reference.trim() || null, notes: blockForm.notes.trim() || null,
        created_by: user?.id || null, updated_by: user?.id || null,
      }));
      const { error } = await db.from('estate_blocks').insert(rows);
      if (error) throw error;
      toast({ title: `${rows.length} block${rows.length === 1 ? '' : 's'} added`, description: 'Each block is saved as an individual unverified record. Verify each layout before verifying its plots.' });
      setBlockDialog(false); setBlockForm({ estate_id: '', block_codes: '', block_name: '', survey_reference: '', notes: '' }); await load();
    } catch (error: any) { toast({ title: 'Could not add blocks', description: error?.message || 'Please check the block codes.', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const savePlot = async () => {
    if (!canManage || !plotForm.estate_id || !plotForm.block_id) return;
    const parsed = parsePlotNumbers(plotForm.plot_numbers);
    if (parsed.error) {
      toast({ title: 'Check plot numbers', description: parsed.error, variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const db = supabase as any;
      const { data: existing, error: existingError } = await db.from('estate_plots')
        .select('plot_number').eq('block_id', plotForm.block_id).in('plot_number', parsed.numbers);
      if (existingError) throw existingError;
      const existingNumbers = new Set((existing || []).map((row: { plot_number: string }) => String(row.plot_number)));
      const conflicts = parsed.numbers.filter(number => existingNumbers.has(number));
      if (conflicts.length) {
        throw new Error(`Already registered in this block: ${conflicts.join(', ')}. No plots were added.`);
      }
      const verifiedAt = plotForm.verification_status === 'verified' ? new Date().toISOString() : null;
      const rows = parsed.numbers.map(plot_number => ({
        estate_id: plotForm.estate_id, block_id: plotForm.block_id, plot_number,
        plot_status: plotForm.plot_status, verification_status: plotForm.verification_status,
        survey_reference: plotForm.survey_reference.trim() || null, source_reference: plotForm.source_reference.trim() || null,
        area: plotForm.area ? Number(plotForm.area) : null, area_unit: plotForm.area_unit || null, notes: plotForm.notes.trim() || null,
        verified_by: verifiedAt ? user?.id || null : null, verified_at: verifiedAt,
        created_by: user?.id || null, updated_by: user?.id || null,
      }));
      const { error } = await db.from('estate_plots').insert(rows);
      if (error) throw error;
      toast({ title: `${rows.length} plot${rows.length === 1 ? '' : 's'} added`, description: 'Each plot has been saved as an individual register record.' });
      setPlotDialog(false); setPlotForm({ estate_id: '', block_id: '', plot_numbers: '', plot_status: 'available', verification_status: 'unverified', survey_reference: '', source_reference: '', area: '', area_unit: 'sqm', notes: '' }); await load();
    } catch (error: any) { toast({ title: 'Could not add plots', description: error?.message || 'Check the estate, block and plot numbers.', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const updateBlock = async (block: Block, verification_status: Verification) => {
    if (!canManage) return;
    const verified = verification_status === 'verified';
    const { error } = await (supabase as any).from('estate_blocks').update({
      verification_status, verified_by: verified ? user?.id || null : null,
      verified_at: verified ? new Date().toISOString() : null, updated_by: user?.id || null,
    }).eq('id', block.id);
    if (error) toast({ title: 'Could not update block verification', description: error.message, variant: 'destructive' });
    else { toast({ title: 'Block verification updated' }); await load(); }
  };

  const updatePlot = async (plot: Plot, changes: Partial<Plot>) => {
    if (!canManage) return;
    const verified = changes.verification_status === 'verified';
    if (verified && !blocks.some(b => b.id === plot.block_id && b.verification_status === 'verified')) {
      toast({ title: 'Verify the parent block first', description: 'A plot can only be verified after its estate block has been verified.', variant: 'destructive' });
      return;
    }
    const { error } = await (supabase as any).from('estate_plots').update({
      ...changes, updated_by: user?.id || null,
      ...(changes.verification_status ? { verified_by: verified ? user?.id || null : null, verified_at: verified ? new Date().toISOString() : null } : {}),
    }).eq('id', plot.id);
    if (error) toast({ title: 'Could not update plot', description: error.message, variant: 'destructive' });
    else { toast({ title: 'Plot updated' }); await load(); }
  };

  if (!canView) return <Card><CardContent className="p-4 text-sm text-muted-foreground">You do not have permission to view the estate plot register.</CardContent></Card>;
  if (registerAvailable === false) return <Card className="estate-register-shell admin-skeuo-panel"><CardContent className="p-4 text-sm text-muted-foreground">The verified plot register is not installed in this environment yet. Existing client allocation records and workflows remain available.</CardContent></Card>;

  return <section className="estate-plot-register admin-estate-plot-register space-y-3" aria-label="Verified estate block and plot register">
    <Card className="estate-register-shell">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><CardTitle className="flex items-center gap-2"><MapPinned className="h-5 w-5 text-primary" /> Verified Estate Block & Plot Register</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">Manage actual survey-backed records by estate, block and plot number. No blocks or plot numbers are inferred from estate totals.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>
          {canManage && <><Button size="sm" variant="outline" onClick={() => setBlockDialog(true)}><Plus className="mr-1 h-4 w-4" />Bulk add blocks</Button><Button size="sm" onClick={() => { const selectedBlock = blocks.find(b => b.id === blockId); setPlotForm(f => ({ ...f, estate_id: selectedBlock?.estate_id || (estateId === 'all' ? '' : estateId), block_id: selectedBlock?.id || '' })); setPlotDialog(true); }}><Plus className="mr-1 h-4 w-4" />Add plot</Button></>}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Select value={estateId} onValueChange={v => { setEstateId(v); setBlockId('all'); }}><SelectTrigger aria-label="Filter by estate"><SelectValue placeholder="All estates" /></SelectTrigger><SelectContent><SelectItem value="all">All estates</SelectItem>{estates.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select>
          <Select value={blockId} onValueChange={setBlockId}><SelectTrigger aria-label="Filter by block"><SelectValue placeholder="All blocks" /></SelectTrigger><SelectContent><SelectItem value="all">All blocks</SelectItem>{blocks.filter(b => estateId === 'all' || b.estate_id === estateId).map(b => <SelectItem key={b.id} value={b.id}>{b.block_code}{b.block_name ? ` — ${b.block_name}` : ''}</SelectItem>)}</SelectContent></Select>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[['Blocks', visibleBlocks.length], ['Registered plots', visiblePlots.length], ['Verified plots', visiblePlots.filter(p => p.verification_status === 'verified' && visibleBlocks.some(b => b.id === p.block_id && b.verification_status === 'verified')).length], ['Available', visiblePlots.filter(p => p.plot_status === 'available' && p.verification_status === 'verified' && visibleBlocks.some(b => b.id === p.block_id && b.verification_status === 'verified')).length]].map(([label, value]) => <div key={String(label)} className="estate-register-metric rounded-lg border px-3 py-2"><p className="text-xs text-muted-foreground">{label}</p><p className="text-lg font-semibold tabular-nums">{value}</p></div>)}
        </div>
        {loading ? <div className="py-8 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading register…</div> : visibleBlocks.length === 0 ? <div className="rounded-lg border border-dashed p-6 text-center"><ShieldCheck className="mx-auto mb-2 h-6 w-6 text-muted-foreground" /><p className="font-medium">No block records for this selection</p><p className="mt-1 text-sm text-muted-foreground">Add a block only after checking the estate survey/layout records.</p></div> : <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[620px] text-sm"><thead><tr className="estate-register-table-head text-left"><th className="px-3 py-2">Estate / Block</th><th className="px-3 py-2">Registered plots</th><th className="px-3 py-2">Verification</th><th className="px-3 py-2">Plot status summary</th><th className="px-3 py-2">Details</th></tr></thead><tbody>
          {visibleBlocks.map(block => {
            const estate = estates.find(e => e.id === block.estate_id);
            const rows = plots.filter(p => p.block_id === block.id);
            return <tr key={block.id} className="estate-register-row border-t align-top">
              <td className="px-3 py-2"><div className="font-semibold">{estate?.name || 'Unknown estate'}</div><div className="text-xs text-muted-foreground">Block {block.block_code}{block.block_name ? ` · ${block.block_name}` : ''}</div></td>
              <td className="px-3 py-2 tabular-nums">{rows.length}</td>
              <td className="px-3 py-2">{canManage ? <Select value={block.verification_status} onValueChange={v => void updateBlock(block, v as Verification)}><SelectTrigger className="h-8 min-w-32"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(verificationLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select> : <Badge variant={block.verification_status === 'verified' ? 'default' : block.verification_status === 'rejected' ? 'destructive' : 'secondary'}>{verificationLabels[block.verification_status]}</Badge>}</td>
              <td className="px-3 py-2"><div className="flex max-w-48 flex-wrap gap-1">{(Object.keys(plotStatusLabels) as PlotStatus[]).filter(s => rows.some(p => p.plot_status === s)).map(s => <Badge key={s} variant="outline">{rows.filter(p => p.plot_status === s).length} {plotStatusLabels[s]}</Badge>)}</div></td>
              <td className="px-3 py-2"><details className="estate-register-details"><summary className="flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1 font-medium"><ChevronRight className="h-4 w-4 transition-transform" />Expand</summary>
                <div className="min-w-[520px] pt-2"><div className="mb-2 flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">Plot-level records · {rows.length}</span>{canManage && <Button size="sm" variant="outline" onClick={() => { setPlotForm(f => ({ ...f, estate_id: block.estate_id, block_id: block.id })); setPlotDialog(true); }}><Plus className="mr-1 h-3 w-3" />Add plot</Button>}</div>
                  {rows.length === 0 ? <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">No plot numbers registered. Enter only numbers confirmed by the approved survey/layout.</p> : <table className="w-full text-xs"><thead><tr className="estate-register-table-head text-left"><th className="p-2">Plot</th><th className="p-2">Status</th><th className="p-2">Verification</th><th className="p-2">Record details</th></tr></thead><tbody>{rows.map(plot => <tr key={plot.id} className="estate-register-row border-t"><td className="p-2 font-semibold">{plot.plot_number}</td><td className="p-2">{canManage ? <Select value={plot.plot_status} onValueChange={v => void updatePlot(plot, { plot_status: v as PlotStatus })}><SelectTrigger className="h-8 min-w-32"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(plotStatusLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select> : plotStatusLabels[plot.plot_status]}</td><td className="p-2">{canManage ? <Select value={plot.verification_status} onValueChange={v => void updatePlot(plot, { verification_status: v as Verification })}><SelectTrigger className="h-8 min-w-32"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(verificationLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select> : verificationLabels[plot.verification_status]}</td><td className="p-2"><details><summary className="cursor-pointer font-medium">More</summary><div className="mt-1 space-y-1 text-muted-foreground"><p>Survey: {plot.survey_reference || 'Not supplied'}</p><p>Source: {plot.source_reference || 'Not supplied'}</p><p>Area: {plot.area ? `${plot.area} ${plot.area_unit || ''}` : 'Not supplied'}</p><p>Notes: {plot.notes || 'None'}</p><p>Plot ID: {plot.id}</p></div></details></td></tr>)}</tbody></table>}
                </div></details></td>
            </tr>;
          })}
        </tbody></table></div>}
        {!loading && <p className="text-xs text-muted-foreground">A plot marked Available is counted as allocation-ready only after its verification status is Verified. Cancelled client allocations do not automatically release a plot; an authorised administrator must review and explicitly set the inventory status to Available.</p>}
      </CardContent>
    </Card>

    <Dialog open={blockDialog} onOpenChange={setBlockDialog}><DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto admin-estate-plot-dialog"><DialogHeader><DialogTitle>Bulk add estate blocks</DialogTitle></DialogHeader><div className="space-y-3"><label className="block text-sm font-medium">Estate *<Select value={blockForm.estate_id} onValueChange={v => setBlockForm(f => ({ ...f, estate_id: v }))}><SelectTrigger className="mt-1"><SelectValue placeholder="Select estate" /></SelectTrigger><SelectContent>{estates.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></label><label className="block text-sm font-medium">Actual block codes *<Textarea className="mt-1 min-h-20" value={blockForm.block_codes} onChange={e => setBlockForm(f => ({ ...f, block_codes: e.target.value }))} placeholder="e.g. A,B,C or A-Z or 1-13" /><span className="mt-1 block text-xs text-muted-foreground">Enter comma-separated codes, ascending letter or number ranges, or a mix. Existing codes and duplicates are rejected as one batch. Maximum 100 blocks.</span></label><label className="block text-sm font-medium">Block name (optional)<Input className="mt-1" value={blockForm.block_name} onChange={e => setBlockForm(f => ({ ...f, block_name: e.target.value }))} /></label><label className="block text-sm font-medium">Survey reference<Input className="mt-1" value={blockForm.survey_reference} onChange={e => setBlockForm(f => ({ ...f, survey_reference: e.target.value }))} /></label><label className="block text-sm font-medium">Notes<Textarea className="mt-1" value={blockForm.notes} onChange={e => setBlockForm(f => ({ ...f, notes: e.target.value }))} /></label><p className="text-xs text-muted-foreground">New blocks start Unverified. Verification is recorded only after the layout has been checked.</p></div><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBlockDialog(false)}>Cancel</Button><Button onClick={() => void saveBlock()} disabled={saving || !blockForm.estate_id || !blockForm.block_codes.trim()}>{saving ? 'Saving…' : 'Add blocks'}</Button></div></DialogContent></Dialog>

    <Dialog open={plotDialog} onOpenChange={setPlotDialog}><DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto admin-estate-plot-dialog"><DialogHeader><DialogTitle>Register actual plot</DialogTitle></DialogHeader><div className="space-y-3"><label className="block text-sm font-medium">Estate *<Select value={plotForm.estate_id} onValueChange={v => setPlotForm(f => ({ ...f, estate_id: v, block_id: '' }))}><SelectTrigger className="mt-1"><SelectValue placeholder="Select estate" /></SelectTrigger><SelectContent>{estates.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></label><label className="block text-sm font-medium">Block *<Select value={plotForm.block_id} onValueChange={v => setPlotForm(f => ({ ...f, block_id: v }))}><SelectTrigger className="mt-1"><SelectValue placeholder="Select block" /></SelectTrigger><SelectContent>{blocks.filter(b => b.estate_id === plotForm.estate_id).map(b => <SelectItem key={b.id} value={b.id}>{b.block_code}</SelectItem>)}</SelectContent></Select></label><label className="block text-sm font-medium">Actual plot numbers *<Textarea className="mt-1 min-h-20" value={plotForm.plot_numbers} onChange={e => setPlotForm(f => ({ ...f, plot_numbers: e.target.value }))} placeholder="e.g. 1,2,3,4,5 or 1 - 13 or 1,2,5-8" /><span className="mt-1 block text-xs text-muted-foreground">Use commas, ascending ranges, or a mix. Maximum 500 plots per submission. Numbers must match the approved survey/layout.</span></label><div className="grid grid-cols-2 gap-2"><label className="block text-sm font-medium">Inventory status<Select value={plotForm.plot_status} onValueChange={v => setPlotForm(f => ({ ...f, plot_status: v as PlotStatus }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(plotStatusLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></label><label className="block text-sm font-medium">Verification<Select value={plotForm.verification_status} onValueChange={v => setPlotForm(f => ({ ...f, verification_status: v as Verification }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(verificationLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></label></div><div className="grid grid-cols-2 gap-2"><label className="block text-sm font-medium">Area (optional)<Input type="number" min="0.01" step="0.01" className="mt-1" value={plotForm.area} onChange={e => setPlotForm(f => ({ ...f, area: e.target.value }))} /></label><label className="block text-sm font-medium">Unit<Input className="mt-1" value={plotForm.area_unit} onChange={e => setPlotForm(f => ({ ...f, area_unit: e.target.value }))} /></label></div><label className="block text-sm font-medium">Survey reference<Input className="mt-1" value={plotForm.survey_reference} onChange={e => setPlotForm(f => ({ ...f, survey_reference: e.target.value }))} /></label><label className="block text-sm font-medium">Source reference<Input className="mt-1" value={plotForm.source_reference} onChange={e => setPlotForm(f => ({ ...f, source_reference: e.target.value }))} /></label><label className="block text-sm font-medium">Notes<Textarea className="mt-1" value={plotForm.notes} onChange={e => setPlotForm(f => ({ ...f, notes: e.target.value }))} /></label></div><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setPlotDialog(false)}>Cancel</Button><Button onClick={() => void savePlot()} disabled={saving || !plotForm.estate_id || !plotForm.block_id || !plotForm.plot_numbers.trim()}>{saving ? 'Saving…' : 'Register plot'}</Button></div></DialogContent></Dialog>
  </section>;
};

export default AdminEstatePlotRegister;
