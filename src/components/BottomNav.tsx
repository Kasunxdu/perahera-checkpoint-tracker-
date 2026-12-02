import React from 'react';
import {
  ClipboardCheck,
  History,
  FileBarChart2,
} from 'lucide-react';
import { ActiveView } from './TopBar';

interface BottomNavProps {
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  mismatchCount: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeView,
  onChangeView,
  mismatchCount,
}) => {
  const tabs: {
    id: ActiveView;
    label: string;
    icon: React.FC<{ className?: string }>;
    alertCount?: number;
  }[] = [
    {
      id: 'checkpoint',
      label: 'CP 0–9',
      icon: ClipboardCheck,
      alertCount: mismatchCount > 0 ? mismatchCount : undefined,
    },
    {
      id: 'previous',
      label: 'Prev CPs',
      icon: History,
    },
    {
      id: 'reports',
      label: 'Final Report',
      icon: FileBarChart2,
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="no-print fixed bottom-0 left-0 right-0 z-40 border-t border-stone-200 dark:border-slate-800 bg-white/95 dark:bg-[#0f1625]/95 backdrop-blur-md pb-safe"
    >
      <div className="grid grid-cols-3 h-12 max-w-lg mx-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeView(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors active:scale-95 cursor-pointer ${
                isActive
                  ? 'text-amber-600 dark:text-amber-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <div className="relative">
                <Icon className="w-4 h-4" />
                {tab.alertCount !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9px] font-mono-num font-bold flex items-center justify-center">
                    {tab.alertCount > 99 ? '99+' : tab.alertCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-tight whitespace-nowrap truncate max-w-[95%]">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
