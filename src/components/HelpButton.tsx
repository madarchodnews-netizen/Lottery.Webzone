import React, { useState } from 'react';
import { ExternalLink, MessageCircle, X } from 'lucide-react';

interface HelpButtonProps {
  telegramUrl: string;
}

export const HelpButton: React.FC<HelpButtonProps> = ({ telegramUrl }) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="w-72 bg-[#1A1536]/95 backdrop-blur-md border border-indigo-300/[0.15] rounded-2xl p-4 shadow-[0_20px_48px_-12px_rgba(7,4,22,0.85)]">
          <div className="flex items-center justify-between mb-2">
            <span className="font-display text-sm font-semibold text-white">
              Lottery.Webzone
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close support panel"
              className="p-1 text-indigo-200/60 hover:text-white rounded-md transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-indigo-200/75 leading-relaxed mb-3">
            Join our official Telegram channel Lottery.Webzone for live round updates, announcements, and wallet or withdrawal support.
          </p>
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-10 px-4 rounded-xl bg-gradient-to-b from-sky-400 to-indigo-600 hover:from-sky-300 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_6px_16px_-4px_rgba(56,189,248,0.4)] whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Join Lottery.Webzone</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="h-11 px-4 rounded-full bg-gradient-to-b from-[#2A2254] to-[#1A1536] hover:from-[#332966] hover:to-[#221B46] border border-indigo-300/[0.2] text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_10px_24px_-6px_rgba(7,4,22,0.85)] flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap"
      >
        <MessageCircle className="w-4 h-4 text-sky-400" />
        <span>Help</span>
      </button>
    </div>
  );
};
