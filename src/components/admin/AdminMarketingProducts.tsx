import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/auth';
import { useIsGlobalAdmin } from '@/hooks/useIsGlobalAdmin';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/hooks/use-toast';
import { Loader2, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';

type Division = 'travels' | 'agrovest';
type Product = {
  id: string; division: Division; product_type: string; title: string; description: string | null;
  image_url: string | null; destination_url: string | null; price_amount: number | null;
  price_currency: string; is_published: boolean; is_available: boolean; display_order: number;
};
const emptyForm = (division: Division): Omit<Product, 'id'> => ({
  division, product_type: division === 'travels' ? 'destination' : 'agrovest_offer',
  title: '', description: '', image_url: '', destination_url: '', price_amount: null,
  price_currency: 'NGN', is_published: false, is_available: true, display_order: 0,
});

const AdminMarketingProducts: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { isGlobalAdmin } = useIsGlobalAdmin();
  const canTravels = isGlobalAdmin || hasPermission('admin:view_travels') || hasPermission('admin:manage_marketing_products');
  const canManage = isGlobalAdmin || hasPermission('admin:manage_marketing_products');
  const canAgrovest = isGlobalAdmin || hasPermission('admin:view_content') || hasPermission('admin:manage_marketing_products');
  const [division, setDivision] = useState<Division>(canTravels ? 'travels' : 'agrovest');
  const [rows, setRows] = useState<Product[]>([]);
  const [form, setForm] = useState<Omit<Product, 'id'>>(emptyForm(division));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const query = (supabase.from('division_marketing_products' as any) as any).select('*').eq('division', division).order('display_order').order('created_at', { ascending: false });
    const { data, error } = await query;
    if (error) toast({ title: 'Could not load marketing products', description: error.message, variant: 'destructive' });
    setRows((data || []) as Product[]);
    setLoading(false);
  }, [division]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setForm(emptyForm(division)); setEditingId(null); }, [division]);

  const startEdit = (item: Product) => {
    setEditingId(item.id);
    setForm({ division: item.division, product_type: item.product_type, title: item.title, description: item.description || '', image_url: item.image_url || '', destination_url: item.destination_url || '', price_amount: item.price_amount, price_currency: item.price_currency, is_published: item.is_published, is_available: item.is_available, display_order: item.display_order });
  };

  const save = async () => {
    if (!user || form.title.trim().length < 2 || form.product_type.trim().length < 2) {
      toast({ title: 'Title and product type are required', variant: 'destructive' }); return;
    }
    setSaving(true);
    const payload = { ...form, title: form.title.trim(), product_type: form.product_type.trim(), updated_by: user.id, ...(editingId ? {} : { created_by: user.id }) };
    const result = editingId
      ? await (supabase.from('division_marketing_products' as any) as any).update(payload).eq('id', editingId)
      : await (supabase.from('division_marketing_products' as any) as any).insert(payload);
    setSaving(false);
    if (result.error) { toast({ title: 'Save failed', description: result.error.message, variant: 'destructive' }); return; }
    toast({ title: editingId ? 'Marketing product updated' : 'Marketing product created', description: form.is_published && form.is_available ? 'It is eligible for the marketing catalogue.' : 'It will not be used in campaigns until published and available.' });
    setEditingId(null); setForm(emptyForm(division)); await load();
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this marketing product? Its catalogue entry will also be removed.')) return;
    const { error } = await (supabase.from('division_marketing_products' as any) as any).delete().eq('id', id);
    if (error) toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    else { toast({ title: 'Product deleted' }); await load(); }
  };

  return <section className="space-y-5">
    <div className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4 sm:p-5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold text-white">Marketing Products</h2><p className="text-sm text-slate-300">Manage campaign-ready destinations, packages and Agrovest opportunities.</p></div>
        <Button type="button" variant="outline" onClick={() => void load()} className="border-slate-500 text-white"><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {canTravels && <Button type="button" onClick={() => setDivision('travels')} variant={division === 'travels' ? 'default' : 'outline'} className={division === 'travels' ? 'bg-violet-700 text-white hover:bg-violet-800' : 'border-slate-500 text-white'}>Travels & Tours</Button>}
        {canAgrovest && <Button type="button" onClick={() => setDivision('agrovest')} variant={division === 'agrovest' ? 'default' : 'outline'} className={division === 'agrovest' ? 'bg-green-700 text-white hover:bg-green-800' : 'border-slate-500 text-white'}>Agrovest</Button>}
      </div>
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,0.85fr)]">
      <div className="space-y-3">
        {loading ? <div className="flex justify-center rounded-xl border border-slate-700 p-10"><Loader2 className="animate-spin text-white"/></div> :
          rows.length === 0 ? <div className="rounded-xl border border-dashed border-slate-600 p-8 text-center text-slate-300">No {division} products yet. Add an approved offer to begin building the campaign catalogue.</div> :
          rows.map(item => <article key={item.id} className="rounded-xl border border-slate-700 bg-slate-800 p-4 text-white">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{item.title}</h3><span className={item.is_published && item.is_available ? 'rounded-full bg-emerald-900 px-2 py-0.5 text-xs text-emerald-200' : 'rounded-full bg-amber-900 px-2 py-0.5 text-xs text-amber-100'}>{item.is_published && item.is_available ? 'Campaign eligible' : 'Not eligible'}</span></div><p className="mt-1 text-sm text-slate-300">{item.product_type} · {item.price_amount == null ? 'Price on enquiry' : new Intl.NumberFormat('en-NG',{style:'currency',currency:item.price_currency}).format(Number(item.price_amount))}</p><p className="mt-2 line-clamp-2 text-sm text-slate-400">{item.description}</p></div>
              {canManage && <div className="flex shrink-0 gap-2"><Button size="sm" variant="outline" onClick={() => startEdit(item)} className="border-slate-500 text-white">Edit</Button><Button size="sm" variant="destructive" onClick={() => void remove(item.id)} aria-label={'Delete '+item.title}><Trash2 className="h-4 w-4"/></Button></div>}
            </div>
          </article>)
        }
      </div>

      {canManage ? <div className="h-fit space-y-4 rounded-2xl border border-slate-700 bg-slate-900/70 p-4 text-white shadow-lg">
        <div className="flex items-center justify-between gap-2"><h3 className="font-bold">{editingId ? 'Edit product' : 'Add product'}</h3>{editingId && <Button size="sm" variant="ghost" className="text-slate-200" onClick={() => {setEditingId(null);setForm(emptyForm(division));}}>Cancel</Button>}</div>
        <div className="space-y-2"><Label className="text-slate-200">Product type</Label><Input value={form.product_type} onChange={e => setForm(v=>({...v,product_type:e.target.value}))} className="border-slate-600 bg-slate-800 text-white"/></div>
        <div className="space-y-2"><Label className="text-slate-200">Title</Label><Input value={form.title} onChange={e => setForm(v=>({...v,title:e.target.value}))} placeholder="Destination or offering name" className="border-slate-600 bg-slate-800 text-white"/></div>
        <div className="space-y-2"><Label className="text-slate-200">Description</Label><Textarea value={form.description || ''} onChange={e => setForm(v=>({...v,description:e.target.value}))} rows={4} className="border-slate-600 bg-slate-800 text-white"/></div>
        <div className="space-y-2"><Label className="text-slate-200">Image URL</Label><Input value={form.image_url || ''} onChange={e => setForm(v=>({...v,image_url:e.target.value}))} placeholder="https://…" className="border-slate-600 bg-slate-800 text-white"/></div>
        <div className="space-y-2"><Label className="text-slate-200">Enquiry / destination URL</Label><Input value={form.destination_url || ''} onChange={e => setForm(v=>({...v,destination_url:e.target.value}))} placeholder="/travels or https://…" className="border-slate-600 bg-slate-800 text-white"/></div>
        <div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label className="text-slate-200">Price</Label><Input type="number" min="0" value={form.price_amount ?? ''} onChange={e => setForm(v=>({...v,price_amount:e.target.value === '' ? null : Number(e.target.value)}))} className="border-slate-600 bg-slate-800 text-white"/></div><div className="space-y-2"><Label className="text-slate-200">Currency</Label><Select value={form.price_currency} onValueChange={value=>setForm(v=>({...v,price_currency:value}))}><SelectTrigger className="border-slate-600 bg-slate-800 text-white"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="NGN">NGN</SelectItem><SelectItem value="USD">USD</SelectItem><SelectItem value="GBP">GBP</SelectItem><SelectItem value="EUR">EUR</SelectItem></SelectContent></Select></div></div>
        <div className="space-y-2"><Label className="text-slate-200">Display order</Label><Input type="number" value={form.display_order} onChange={e=>setForm(v=>({...v,display_order:Number(e.target.value)||0}))} className="border-slate-600 bg-slate-800 text-white"/></div>
        <div className="flex items-center justify-between rounded-lg border border-slate-700 p-3"><Label className="text-slate-200">Published</Label><Switch checked={form.is_published} onCheckedChange={value=>setForm(v=>({...v,is_published:value}))}/></div>
        <div className="flex items-center justify-between rounded-lg border border-slate-700 p-3"><Label className="text-slate-200">Available</Label><Switch checked={form.is_available} onCheckedChange={value=>setForm(v=>({...v,is_available:value}))}/></div>
        <Button type="button" onClick={() => void save()} disabled={saving} className="w-full bg-violet-700 text-white hover:bg-violet-800"><Save className="mr-2 h-4 w-4"/>{saving ? 'Saving…' : editingId ? 'Save changes' : <><Plus className="mr-1 h-4 w-4"/>Add product</>}</Button>
      </div> : <div className="h-fit rounded-xl border border-slate-700 bg-slate-900/70 p-5 text-sm text-slate-300">Read-only catalogue access. A Global Admin can grant the dedicated <strong>admin:manage_marketing_products</strong> permission to enable product creation and editing.</div>}
    </div>
  </section>;
};
export default AdminMarketingProducts;
