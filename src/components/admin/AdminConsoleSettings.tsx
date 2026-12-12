import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/auth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Palette, Bell, LayoutDashboard, UserCircle, RotateCcw, Image as ImageIcon, Type, Play } from 'lucide-react';
import { applyAdminPreferences, playAdminNotificationSound, readAdminPreferences } from '@/lib/adminConsolePreferences';

type Preferences = { accent: string; density: 'comfortable' | 'compact'; sounds: boolean; sound: 'chime' | 'bell' | 'soft' | 'none'; fontSize: 'small' | 'medium' | 'large' | 'x-large'; notifications: boolean; reduceMotion: boolean };
const defaults: Preferences = { accent: 'violet', density: 'comfortable', sounds: true, sound: 'chime', fontSize: 'medium', notifications: true, reduceMotion: false };
const palettes = [{ id: 'violet', label: 'Bridgefort Violet', color: '#5b2a86' }, { id: 'gold', label: 'Heritage Gold', color: '#b88724' }, { id: 'blue', label: 'Executive Blue', color: '#2457a6' }, { id: 'teal', label: 'Modern Teal', color: '#087f8c' }, { id: 'rose', label: 'Rose', color: '#a83b65' }];

interface Props { theme: 'light' | 'dark'; onThemeChange: (theme: 'light' | 'dark') => void; sidebarCollapsed: boolean; onSidebarCollapsedChange: (collapsed: boolean) => void; }
const AdminConsoleSettings: React.FC<Props> = ({ theme, onThemeChange, sidebarCollapsed, onSidebarCollapsedChange }) => {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const storageKey = useMemo(() => 'bridgefort-admin-preferences:' + (user?.id || 'anonymous'), [user?.id]);
  const [prefs, setPrefs] = useState<Preferences>(defaults);
  const [preferencesLoadedFor, setPreferencesLoadedFor] = useState<string | null>(null);

  // Wait for the authenticated identity before reading or writing personal settings.
  // This prevents an initial anonymous render from overwriting a user's saved preferences.
  useEffect(() => {
    if (!user?.id) {
      setPreferencesLoadedFor(null);
      return;
    }
    const next = readAdminPreferences(user.id);
    setPrefs(next);
    applyAdminPreferences(next);
    setPreferencesLoadedFor(user.id);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || preferencesLoadedFor !== user.id) return;
    try { localStorage.setItem(storageKey, JSON.stringify(prefs)); } catch { /* Browser storage can be unavailable. */ }
    applyAdminPreferences(prefs);
  }, [prefs, storageKey, user?.id, preferencesLoadedFor]);
  const update = <K extends keyof Preferences>(key: K, value: Preferences[K]) => setPrefs(current => ({ ...current, [key]: value }));
  const photo = profile?.profile_picture_url || user?.user_metadata?.avatar_url || user?.user_metadata?.picture || '';
  return <div className="space-y-6">
    <div><h2 className="text-2xl font-bold">Console Settings</h2><p className="mt-1 text-sm text-muted-foreground">Personalise the Admin Console on this device. These preferences do not change other administrators' workspaces.</p></div>
    <div className="grid gap-5 xl:grid-cols-2">
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Palette className="h-5 w-5"/> Appearance</CardTitle><CardDescription>Choose the theme and accent colours used in your workspace.</CardDescription></CardHeader><CardContent className="space-y-5">
        <div className="flex items-center justify-between gap-4"><div><Label>Colour theme</Label><p className="text-xs text-muted-foreground">Light or dark workspace</p></div><Select value={theme} onValueChange={value => onThemeChange(value as 'light' | 'dark')}><SelectTrigger className="w-36"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="light">Light</SelectItem><SelectItem value="dark">Dark</SelectItem></SelectContent></Select></div>
        <div><Label>Accent colour</Label><div className="mt-3 flex flex-wrap gap-3">{palettes.map(p => <button key={p.id} type="button" title={p.label} aria-label={p.label} onClick={() => update('accent', p.id)} className="h-9 w-9 rounded-full border-2 ring-offset-2" style={{ backgroundColor: p.color, borderColor: prefs.accent === p.id ? 'var(--foreground)' : 'transparent', outline: prefs.accent === p.id ? '2px solid var(--admin-accent-color)' : 'none' }}/>)}</div><p className="mt-2 text-xs text-muted-foreground">{palettes.find(p => p.id === prefs.accent)?.label}</p></div>
        <div className="flex items-center justify-between gap-4"><div><Label>Workspace density</Label><p className="text-xs text-muted-foreground">Control spacing between panels</p></div><Select value={prefs.density} onValueChange={value => update('density', value as Preferences['density'])}><SelectTrigger className="w-40"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="comfortable">Comfortable</SelectItem><SelectItem value="compact">Compact</SelectItem></SelectContent></Select></div>
        <div className="flex items-center justify-between gap-4"><div className="flex items-center gap-2"><Type className="h-4 w-4"/><div><Label>Interface font size</Label><p className="text-xs text-muted-foreground">Adjust console text and controls</p></div></div><Select value={prefs.fontSize} onValueChange={value => update('fontSize', value as Preferences['fontSize'])}><SelectTrigger className="w-36"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="small">Small</SelectItem><SelectItem value="medium">Standard</SelectItem><SelectItem value="large">Large</SelectItem><SelectItem value="x-large">Extra large</SelectItem></SelectContent></Select></div>
        <PreferenceToggle title="Reduce motion" description="Limit interface animations and transitions" checked={prefs.reduceMotion} onChange={value => update('reduceMotion', value)}/>
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Bell className="h-5 w-5"/> Notifications & sounds</CardTitle><CardDescription>Control how this browser alerts you to console activity.</CardDescription></CardHeader><CardContent className="space-y-5">
        <PreferenceToggle title="In-console notifications" description="Show notification updates while using the console" checked={prefs.notifications} onChange={value => update('notifications', value)}/>
        <PreferenceToggle title="Notification sounds" description="Play an alert when a new console notification arrives" checked={prefs.sounds} onChange={value => update('sounds', value)}/>
        <div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><Label>Notification sound</Label><p className="text-xs text-muted-foreground">Choose the alert tone used by this account</p></div><Select value={prefs.sound} onValueChange={value => update('sound', value as Preferences['sound'])}><SelectTrigger className="w-36"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="chime">Chime</SelectItem><SelectItem value="bell">Bell</SelectItem><SelectItem value="soft">Soft tone</SelectItem><SelectItem value="none">Silent</SelectItem></SelectContent></Select><Button type="button" variant="outline" size="sm" onClick={() => playAdminNotificationSound(prefs.sound)} disabled={prefs.sound === 'none'}><Play className="mr-2 h-4 w-4"/> Preview</Button></div>
        <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">Browser and device notification permissions remain controlled by your browser. Sound is subject to device volume and browser autoplay rules.</p>
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><LayoutDashboard className="h-5 w-5"/> Workspace behaviour</CardTitle><CardDescription>Set your preferred navigation layout.</CardDescription></CardHeader><CardContent className="space-y-5">
        <PreferenceToggle title="Start with compact navigation" description="Keep the sidebar collapsed on desktop" checked={sidebarCollapsed} onChange={onSidebarCollapsedChange}/>
        <div className="flex items-center justify-between gap-3"><div><Label>Reset personal preferences</Label><p className="text-xs text-muted-foreground">Restore the default console experience</p></div><Button variant="outline" size="sm" onClick={() => { setPrefs(defaults); onSidebarCollapsedChange(false); }}><RotateCcw className="mr-2 h-4 w-4"/> Reset</Button></div>
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><UserCircle className="h-5 w-5"/> Profile picture</CardTitle><CardDescription>Your real account photo is displayed where available.</CardDescription></CardHeader><CardContent className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => navigate("/profile")} title="View, upload or change your profile picture" aria-label="Manage profile picture">{photo ? <img src={photo} alt="Your profile" className="h-16 w-16 rounded-full border object-cover"/> : <div className="flex h-16 w-16 items-center justify-center rounded-full border bg-muted"><ImageIcon className="h-7 w-7 text-muted-foreground"/></div>}</button>
        <div className="min-w-0 flex-1"><p className="font-medium">{photo ? 'Profile photo connected' : 'No profile photo found'}</p><p className="text-xs text-muted-foreground">When no photo is available, the console uses your initials/avatar. Manage your account photo in your profile.</p><Button variant="outline" size="sm" className="mt-3" onClick={() => navigate('/profile')}>Manage profile photo</Button></div>
      </CardContent></Card>
    </div>
  </div>;
};
const PreferenceToggle = ({ title, description, checked, onChange }: { title: string; description: string; checked: boolean; onChange: (value: boolean) => void }) => <div className="flex items-center justify-between gap-4"><div className="min-w-0"><Label>{title}</Label><p className="text-xs text-muted-foreground">{description}</p></div><Switch checked={checked} onCheckedChange={onChange}/></div>;
export default AdminConsoleSettings;
