export type AdminNotificationSound = 'chime' | 'bell' | 'soft' | 'none';
export type AdminFontSize = 'small' | 'medium' | 'large' | 'x-large';
export type AdminConsolePreferences = {
  accent: string;
  density: 'comfortable' | 'compact';
  sounds: boolean;
  sound: AdminNotificationSound;
  fontSize: AdminFontSize;
  notifications: boolean;
  reduceMotion: boolean;
};
export const ADMIN_CONSOLE_DEFAULTS: AdminConsolePreferences = {
  accent: 'violet', density: 'comfortable', sounds: true, sound: 'chime',
  fontSize: 'medium', notifications: true, reduceMotion: false,
};
export const ADMIN_ACCENT_PALETTES = [
  { id: 'violet', label: 'Bridgefort Violet', color: '#5b2a86' },
  { id: 'gold', label: 'Heritage Gold', color: '#b88724' },
  { id: 'blue', label: 'Executive Blue', color: '#2457a6' },
  { id: 'teal', label: 'Modern Teal', color: '#087f8c' },
  { id: 'rose', label: 'Rose', color: '#a83b65' },
];
export function readAdminPreferences(userId?: string | null): AdminConsolePreferences {
  if (typeof window === 'undefined' || !userId) return { ...ADMIN_CONSOLE_DEFAULTS };
  try {
    const raw = window.localStorage.getItem('bridgefort-admin-preferences:' + userId);
    if (!raw) return { ...ADMIN_CONSOLE_DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<AdminConsolePreferences>;
    return { ...ADMIN_CONSOLE_DEFAULTS, ...parsed };
  } catch {
    return { ...ADMIN_CONSOLE_DEFAULTS };
  }
}
export function applyAdminPreferences(preferences: AdminConsolePreferences): void {
  if (typeof document === 'undefined') return;
  const palette = ADMIN_ACCENT_PALETTES.find(item => item.id === preferences.accent) || ADMIN_ACCENT_PALETTES[0];
  const root = document.documentElement;
  root.style.setProperty('--admin-accent-color', palette.color);
  root.dataset.adminDensity = preferences.density;
  root.dataset.adminReducedMotion = String(preferences.reduceMotion);
  root.dataset.adminFontSize = preferences.fontSize;
}
export function playAdminNotificationSound(sound: AdminNotificationSound = 'chime'): void {
  if (typeof window === 'undefined' || sound === 'none') return;
  try {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const tones: Record<Exclude<AdminNotificationSound, 'none'>, number[]> = {
      chime: [660, 880], bell: [880], soft: [520, 620],
    };
    const sequence = tones[sound] || tones.chime;
    sequence.forEach((frequency, index) => {
      const start = context.currentTime + index * 0.13;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = sound === 'bell' ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.21);
    });
    window.setTimeout(() => { void context.close(); }, sequence.length * 150 + 350);
  } catch {
    // Notification audio is optional and may be blocked by browser or device settings.
  }
}
