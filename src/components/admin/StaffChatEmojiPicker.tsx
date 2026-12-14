import React from 'react';
import { Smile } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const EMOJI_GROUPS = [
  { label: 'Frequently used', values: ['👍','❤️','😂','🙏','👏','🎉','🔥','😍','😊','🤝','💯','🙌','😮','😢','🤔','✅','⭐','👀'] },
  { label: 'Smileys', values: ['😀','😃','😄','😁','😆','😅','🤣','🙂','🙃','😉','😊','😇','🥰','😍','😘','😋','😎','🤓','🧐','🤔','🤗','🤫','🤭','😐','😴','🥳','😭','😤'] },
  { label: 'Gestures', values: ['👋','🤚','✋','🖐️','👌','🤌','🤏','✌️','🤞','🤟','🤘','🤙','👈','👉','👆','👇','☝️','👍','👎','✊','👊','👏','🙌','👐','🤝','🙏'] },
  { label: 'Work and objects', values: ['💼','📌','📎','📁','📂','📄','📝','📊','📈','📉','📅','📆','📧','📨','📞','📱','💻','🖥️','🖨️','🔒','🔑','🛠️','⚙️','💡','🎯','🚀'] },
  { label: 'Symbols', values: ['✅','☑️','❌','⚠️','❗','❓','💬','💭','❤️','💚','💙','💜','🖤','🤍','⭐','🌟','✨','🔥','🎉','🎊','💯'] },
];

interface Props {
  onSelect: (emoji: string) => void;
  label?: string;
  compact?: boolean;
}

const StaffChatEmojiPicker: React.FC<Props> = ({ onSelect, label = 'Choose emoji', compact = false }) => (
  <Popover>
    <PopoverTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={compact ? 'h-7 w-7 shrink-0 text-slate-400 hover:bg-slate-800 hover:text-white' : 'h-10 w-10 shrink-0 border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'}
        aria-label={label}
        title={label}
      >
        <Smile className="h-4 w-4" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" side="top" className="w-[min(20rem,calc(100vw-2rem))] border-slate-700 bg-slate-900 p-3 text-white">
      <div className="max-h-72 space-y-3 overflow-y-auto">
        {EMOJI_GROUPS.map(group => (
          <section key={group.label}>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{group.label}</p>
            <div className="grid grid-cols-6 gap-1">
              {group.values.map((emoji, index) => (
                <button
                  key={group.label + '-' + emoji + '-' + index}
                  type="button"
                  onClick={() => onSelect(emoji)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-xl transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label={`Insert ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </PopoverContent>
  </Popover>
);

export default StaffChatEmojiPicker;
