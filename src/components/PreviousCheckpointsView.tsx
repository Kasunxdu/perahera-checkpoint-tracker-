import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  LayoutGrid,
  Table2,
  AlertTriangle,
  TrendingUp,
  CheckCircle2,
  MapPin,
  Lock,
  Music2,
} from 'lucide-react';
import {
  CheckpointNumber,
  PROCESSION_SECTIONS,
  PeraheraState,
  ROUTE_AND_RETURN_CHECKPOINTS,
  compareCheckpointItem,
  formatTimeOnly,
  formatVariance,
  getNumberedProcessionItems,
  isInstrumentItem,
} from '../types';

interface PreviousCheckpointsViewProps {
  state: PeraheraState;
  activeCheckpoint: CheckpointNumber;
  onBackToCheckpoint: () => void;
}

export const PreviousCheckpointsView: React.FC<PreviousCheckpointsViewProps> = ({
  state,
  activeCheckpoint,
  onBackToCheckpoint,
}) => {
  const [fromCp, setFromCp] = useState<CheckpointNumber | 'all'>(
    activeCheckpoint > 0 ? activeCheckpoint : 'all'
  );
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [onlyMismatches, setOnlyMismatches] = useState(false);

  const numberedItems = useMemo(() => getNumberedProcessionItems(state.items), [state.items]);

  const visibleCheckpoints: CheckpointNumber[] = useMemo(() => {
    if (fromCp === 'all') return ROUTE_AND_RETURN_CHECKPOINTS;
    return ROUTE_AND_RETURN_CHECKPOINTS.filter((cp) => cp < fromCp);
  }, [fromCp]);

  if (!state.cp0Locked) {
    return (
      <div className="py-6 pb-18">
        <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-5 text-center space-y-2.5">
          <Lock className="w-7 h-7 mx-auto text-amber-500" />
          <h1 className="font-display font-extrabold text-sm text-slate-900 dark:text-slate-50">
            Waiting for Checkpoint 0 Baseline
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Previous checkpoints appear live once CP 0 is locked.
          </p>
          <button
            type="button"
            onClick={onBackToCheckpoint}
            className="min-h-[40px] px-4 rounded-xl bg-amber-500 text-slate-950 font-display font-bold text-xs cursor-pointer"
          >
            Back to CP 0–9
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 pb-18">
      {/* Compact Header & Controls */}
      <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <button
              type="button"
              onClick={onBackToCheckpoint}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back to CP {activeCheckpoint}</span>
            </button>
            <h1 className="font-display font-extrabold text-fluid-title text-slate-900 dark:text-slate-50">
              Previous Checkpoints (vs CP 0)
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="flex items-center p-0.5 rounded-lg bg-stone-100 dark:bg-[#0e1524]">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`min-h-[32px] px-2 rounded-md text-[10.5px] font-bold flex items-center gap-1 cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-white dark:bg-[#1c2840] text-slate-900 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`min-h-[32px] px-2 rounded-md text-[10.5px] font-bold flex items-center gap-1 cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-[#1c2840] text-slate-900 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                <Table2 className="w-3 h-3" />
                <span>Table</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setOnlyMismatches((v) => !v)}
              className={`min-h-[34px] px-2 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                onlyMismatches
                  ? 'bg-red-600 border-red-500 text-white'
                  : 'bg-stone-50 dark:bg-[#182235] border-stone-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              Diffs
            </button>
          </div>
        </div>

        {/* Look-back selector across CP 1–9 */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setFromCp('all')}
            className={`min-h-[32px] px-2.5 rounded-lg border text-[10.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              fromCp === 'all'
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-stone-50 dark:bg-[#182235] border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            All CP 0–9
          </button>
          {ROUTE_AND_RETURN_CHECKPOINTS.filter((cp) => cp >= 2).map((cp) => (
            <button
              key={cp}
              type="button"
              onClick={() => setFromCp(cp)}
              className={`min-h-[32px] px-2.5 rounded-lg border text-[10.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                fromCp === cp
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-stone-50 dark:bg-[#182235] border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              Before CP {cp} (1–{cp - 1})
            </button>
          ))}
        </div>
      </section>

      {/* Compact Accountability & Location Strip */}
      <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-2">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-1.5">
            <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
              CP 0 · Baseline
            </div>
            <div className="text-[10.5px] font-semibold text-slate-900 dark:text-slate-100 truncate">
              {state.cp0LockedBy || '—'}
            </div>
            <div className="font-mono-num text-[9.5px] text-slate-500 dark:text-slate-400">
              {formatTimeOnly(state.cp0LockedAt)}
            </div>
          </div>

          {visibleCheckpoints.map((cp) => {
            const cpData = state.checkpoints[String(cp)];
            return (
              <div
                key={cp}
                className="rounded-lg border border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-[#0e1524] p-1.5"
              >
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-800 dark:text-slate-200">
                  <span>{cp === 9 ? 'CP 9 · Return' : `CP ${cp}`}</span>
                  {cpData?.isFinalized && (
                    <Lock className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                  )}
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-400 truncate flex items-center gap-0.5">
                  <MapPin className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">{cpData?.location || 'No location'}</span>
                </div>
                <div className="text-[9.5px] text-slate-500 dark:text-slate-400 truncate">
                  {cpData?.lastUpdatedBy || 'Not updated'}{' '}
                  {cpData?.lastUpdatedAt ? `· ${formatTimeOnly(cpData.lastUpdatedAt)}` : ''}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* CARD MODE */}
      {viewMode === 'cards' ? (
        <div className="space-y-2">
          {PROCESSION_SECTIONS.map((section) => {
            const sectionItems = numberedItems.filter((item) => {
              if (item.sectionId !== section.id) return false;
              if (!onlyMismatches) return true;
              return visibleCheckpoints.some((cp) => {
                const cmp = compareCheckpointItem(state, cp, item);
                return cmp.status === 'missing' || cmp.status === 'extra';
              });
            });

            if (onlyMismatches && sectionItems.length === 0) return null;

            return (
              <section
                key={section.id}
                className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] overflow-hidden"
              >
                <div className={`px-2.5 py-1.5 border-b ${section.bannerClass}`}>
                  <h2 className="font-display font-extrabold text-xs">{section.name}</h2>
                </div>

                <div className="divide-y divide-stone-200 dark:divide-slate-800/80">
                  {sectionItems.map((item) => (
                    <div key={item.id} className="px-2 py-1.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-num font-bold text-[11px] min-w-[22px] h-[22px] rounded bg-stone-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                          {item.seqNumber}
                        </span>
                        <span className="font-semibold text-fluid-item text-slate-900 dark:text-slate-50 truncate">
                          {item.name}
                        </span>
                        {isInstrumentItem(item) && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                            <Music2 className="w-2.5 h-2.5 shrink-0" />
                            <span>Instrument</span>
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-5 gap-1">
                        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 py-1 px-1 text-center">
                          <div className="text-[8.5px] font-bold text-amber-800 dark:text-amber-300">
                            CP0
                          </div>
                          <div className="font-mono-num font-extrabold text-xs text-slate-900 dark:text-amber-100">
                            {item.startCount}
                          </div>
                        </div>

                        {visibleCheckpoints.map((cp) => {
                          const cmp = compareCheckpointItem(state, cp, item);
                          const tileClass =
                            cmp.status === 'missing'
                              ? 'border-red-500 bg-red-100 dark:bg-red-950/75 text-red-900 dark:text-red-100'
                              : cmp.status === 'extra'
                              ? 'border-yellow-500 bg-yellow-100 dark:bg-yellow-950/70 text-yellow-950 dark:text-yellow-100'
                              : cmp.status === 'matched'
                              ? 'border-emerald-500/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
                              : 'border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-[#0e1524] text-slate-400';

                          return (
                            <div
                              key={cp}
                              className={`rounded-lg border py-1 px-0.5 text-center ${tileClass}`}
                            >
                              <div className="text-[8.5px] font-bold opacity-80">CP{cp}</div>
                              <div className="font-mono-num font-extrabold text-xs leading-tight">
                                {cmp.currentCount === null ? '—' : cmp.currentCount}
                              </div>
                              {cmp.status === 'missing' && (
                                <div className="font-mono-num text-[8.5px] font-extrabold text-red-700 dark:text-red-300 flex items-center justify-center">
                                  <AlertTriangle className="w-2.5 h-2.5 mr-0.5 shrink-0" />
                                  {formatVariance(cmp.variance)}
                                </div>
                              )}
                              {cmp.status === 'extra' && (
                                <div className="font-mono-num text-[8.5px] font-extrabold text-yellow-800 dark:text-yellow-300 flex items-center justify-center">
                                  <TrendingUp className="w-2.5 h-2.5 mr-0.5 shrink-0" />
                                  {formatVariance(cmp.variance)}
                                </div>
                              )}
                              {cmp.status === 'matched' && (
                                <div className="text-[8.5px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                                  <CheckCircle2 className="w-2.5 h-2.5 mr-0.5 shrink-0" />
                                  OK
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* TABLE MATRIX MODE */
        <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-[#0e1524] text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                  <th className="sticky left-0 z-10 bg-stone-50 dark:bg-[#0e1524] px-2 py-2 min-w-[130px] border-r border-stone-200 dark:border-slate-800">
                    # · Unit
                  </th>
                  <th className="px-1.5 py-2 text-center whitespace-nowrap">CP0</th>
                  {visibleCheckpoints.map((cp) => (
                    <th key={cp} className="px-1.5 py-2 text-center whitespace-nowrap min-w-[46px]">
                      <div>CP{cp}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PROCESSION_SECTIONS.map((section) => {
                  const sectionItems = numberedItems.filter((item) => {
                    if (item.sectionId !== section.id) return false;
                    if (!onlyMismatches) return true;
                    return visibleCheckpoints.some((cp) => {
                      const cmp = compareCheckpointItem(state, cp, item);
                      return cmp.status === 'missing' || cmp.status === 'extra';
                    });
                  });

                  if (onlyMismatches && sectionItems.length === 0) return null;

                  return (
                    <React.Fragment key={section.id}>
                      <tr className={section.bannerClass}>
                        <td
                          colSpan={visibleCheckpoints.length + 2}
                          className="px-2 py-1 font-display font-extrabold text-[11px]"
                        >
                          {section.name}
                        </td>
                      </tr>
                      {sectionItems.map((item) => (
                        <tr
                          key={item.id}
                          className="border-b border-stone-200 dark:border-slate-800/80 text-[11px]"
                        >
                          <td className="sticky left-0 z-10 bg-white dark:bg-[#121a2b] px-2 py-1.5 border-r border-stone-200 dark:border-slate-800">
                            <span className="font-mono-num font-bold text-slate-400 mr-1">
                              {item.seqNumber}.
                            </span>
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {item.name}
                            </span>
                            {isInstrumentItem(item) && (
                              <span className="ml-1 text-[9.5px] font-bold text-indigo-700 dark:text-indigo-300">
                                · Instrument
                              </span>
                            )}
                          </td>
                          <td className="px-1.5 py-1.5 text-center font-mono-num font-bold text-amber-700 dark:text-amber-300">
                            {item.startCount}
                          </td>
                          {visibleCheckpoints.map((cp) => {
                            const cmp = compareCheckpointItem(state, cp, item);
                            const cellBg =
                              cmp.status === 'missing'
                                ? 'bg-red-100 dark:bg-red-950/75 text-red-900 dark:text-red-100'
                                : cmp.status === 'extra'
                                ? 'bg-yellow-100 dark:bg-yellow-950/70 text-yellow-950 dark:text-yellow-100'
                                : cmp.status === 'matched'
                                ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                                : 'text-slate-400';

                            return (
                              <td
                                key={cp}
                                className={`px-1 py-1.5 text-center font-mono-num whitespace-nowrap ${cellBg}`}
                              >
                                <div className="font-bold">
                                  {cmp.currentCount === null ? '—' : cmp.currentCount}
                                </div>
                                {(cmp.status === 'missing' || cmp.status === 'extra') && (
                                  <div className="text-[9.5px] font-extrabold">
                                    {formatVariance(cmp.variance)}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
