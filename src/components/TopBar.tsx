import React from 'react';
import {
  Flame,
  Sun,
  Moon,
  LogOut,
  Wifi,
  WifiOff,
  Radio,
  CloudUpload,
} from 'lucide-react';
import { AuthSession, SyncStatus } from '../types';

export type ActiveView = 'checkpoint' | 'previous' | 'reports';

interface TopBarProps {
  session: Extract<AuthSession, { role: 'team' }>;
  syncStatus: SyncStatus;
  pendingQueueCount: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onLogout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  session,
  syncStatus,
  pendingQueueCount,
  theme,
  onToggleTheme,
  onLogout,
}) => {
  const syncText =
    syncStatus === 'firebase-connected'
      ? 'Firebase Live'
      : syncStatus === 'firebase-connecting'
      ? 'Connecting...'
      : syncStatus === 'firebase-offline'
      ? 'Weak Signal / Offline'
      : 'Preview Mode';

  const syncColorClass =
    syncStatus === 'firebase-connected'
      ? 'text-emerald-700 dark:text-emerald-400'
      : syncStatus === 'firebase-offline'
      ? 'text-red-600 dark:text-red-400'
      : 'text-amber-700 dark:text-amber-400';

  return (
    <header className="no-print sticky top-0 z-30 w-full border-b border-stone-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0f1625]/95 backdrop-blur-md pt-safe">
      <div className="max-w-lg mx-auto px-2.5 h-11 flex items-center justify-between gap-2">
        {/* Left: Team Name + Live Sync & Offline Queue */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-xs text-slate-900 dark:text-slate-100 truncate leading-tight">
              {session.teamName}
            </div>
            <div className={`flex items-center gap-1 text-[10px] font-medium leading-none mt-0.5 ${syncColorClass}`}>
              {syncStatus === 'firebase-connected' ? (
                <Wifi className="w-2.5 h-2.5 shrink-0" />
              ) : syncStatus === 'firebase-offline' ? (
                <WifiOff className="w-2.5 h-2.5 shrink-0" />
              ) : (
                <Radio className="w-2.5 h-2.5 shrink-0" />
              )}
              <span className="truncate">{syncText}</span>
              {pendingQueueCount > 0 && (
                <span className="inline-flex items-center gap-0.5 font-mono-num font-bold text-amber-600 dark:text-amber-400 shrink-0">
                  · <CloudUpload className="w-2.5 h-2.5" /> {pendingQueueCount} queued
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Day/Night + Exit */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[34px] min-w-[34px] rounded-lg border border-stone-200 dark:border-slate-700/90 bg-stone-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            aria-label={theme === 'dark' ? 'Switch to Day theme' : 'Switch to Night theme'}
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-slate-700" />
            )}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[34px] px-2 rounded-lg border border-stone-200 dark:border-slate-700/90 bg-stone-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 flex items-center justify-center gap-1 text-[11px] font-semibold active:scale-95 transition-transform cursor-pointer"
            aria-label="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    </header>
  );
};
