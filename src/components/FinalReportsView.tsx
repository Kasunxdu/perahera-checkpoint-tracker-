import React, { useMemo, useState } from 'react';
import {
  Printer,
  Download,
  Copy,
  Check,
  AlertTriangle,
  TrendingUp,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  ScrollText,
  RotateCcw,
  MapPin,
  Lock,
  ShieldAlert,
  Flag,
  Music2,
} from 'lucide-react';
import {
  ALL_CHECKPOINTS,
  AuthSession,
  CheckpointNumber,
  PROCESSION_SECTIONS,
  PeraheraState,
  compareCheckpointItem,
  describeVariance,
  formatDateTime,
  formatTimeOnly,
  formatVariance,
  getAssignedTeamsForCheckpoint,
  getCheckpointTimeRange,
  getNumberedProcessionItems,
  isInstrumentItem,
} from '../types';

type ReportTab = 'summary' | 'activity';
type PrintMode = 'final' | 'logs';

interface FinalReportsViewProps {
  state: PeraheraState;
  session: AuthSession;
  onResetEvent?: () => Promise<void>;
  allowReset?: boolean;
}

interface DiscrepancyEvent {
  checkpoint: CheckpointNumber;
  location: string;
  seqNumber: number;
  itemName: string;
  lockedCount: number;
  enteredCount: number;
  variance: number;
  submittedBy: string;
  submittedAt: string;
  overriddenByAdmin?: boolean;
}

interface CheckpointSummaryRow {
  checkpoint: CheckpointNumber;
  assignedLabel: string;
  location: string;
  isFinalized: boolean;
  status:
    | 'Locked Baseline'
    | 'Finalized (Matched)'
    | 'Finalized (Changes)'
    | 'Matched'
    | 'Mismatched'
    | 'In Progress'
    | 'Not Started';
  countedUnits: number;
  totalUnits: number;
  totalCount: number;
  netDiffVsCp0: number;
  discrepancies: DiscrepancyEvent[];
  startTime: string;
  endTime: string;
  lastUpdatedBy: string;
  lastUpdatedAt: string;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const FinalReportsView: React.FC<FinalReportsViewProps> = ({
  state,
  onResetEvent,
  allowReset = false,
}) => {
  const [reportTab, setReportTab] = useState<ReportTab>('summary');
  const [printMode, setPrintMode] = useState<PrintMode>('final');
  const [logCpFilter, setLogCpFilter] = useState<string>('all');
  const [logOnlySpecial, setLogOnlySpecial] = useState<'all' | 'mismatches' | 'admin'>('all');
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const numberedItems = useMemo(() => getNumberedProcessionItems(state.items), [state.items]);

  const cp0Total = useMemo(
    () => numberedItems.reduce((sum, item) => sum + item.startCount, 0),
    [numberedItems]
  );

  /** CP 9 Completion Gate: PDF Export is unlocked ONLY after CP 9 is submitted & finally confirmed */
  const cp9Data = state.checkpoints['9'];
  const isCp9Confirmed = Boolean(state.cp0Locked && cp9Data?.isFinalized);

  // Summary across ALL 10 checkpoints (CP 0–9) + chronological Mismatch Timeline
  const { summaryRows, allDiscrepancies, adminAuditCount } = useMemo(() => {
    const discList: DiscrepancyEvent[] = [];

    const rows: CheckpointSummaryRow[] = ALL_CHECKPOINTS.map((cp) => {
      const cpData = state.checkpoints[String(cp)];
      const assignedTeams = getAssignedTeamsForCheckpoint(state.teams, cp);
      const assignedLabel =
        assignedTeams.length > 0 ? assignedTeams.map((t) => t.teamName).join(', ') : 'Admin';
      const location = cpData?.location || (cp === 0 ? 'Temple Departure (CP 0)' : 'Not set');

      const timeRange = getCheckpointTimeRange(state, cp);

      if (cp === 0) {
        return {
          checkpoint: 0,
          assignedLabel,
          location,
          isFinalized: state.cp0Locked,
          status: state.cp0Locked ? 'Locked Baseline' : 'Not Started',
          countedUnits: state.cp0Locked ? numberedItems.length : 0,
          totalUnits: numberedItems.length,
          totalCount: state.cp0Locked ? cp0Total : 0,
          netDiffVsCp0: 0,
          discrepancies: [],
          startTime: formatTimeOnly(timeRange.startTime),
          endTime: formatTimeOnly(timeRange.endTime),
          lastUpdatedBy: state.cp0LockedBy || '—',
          lastUpdatedAt: state.cp0LockedAt ? formatTimeOnly(state.cp0LockedAt) : '—',
        };
      }

      const isFinalized = Boolean(cpData?.isFinalized);
      let countedUnits = 0;
      let totalCount = 0;
      const cpDiscs: DiscrepancyEvent[] = [];

      for (const item of numberedItems) {
        const cmp = compareCheckpointItem(state, cp, item);
        if (cmp.currentCount !== null) {
          countedUnits += 1;
          totalCount += cmp.currentCount;
        }
        if (cmp.status === 'missing' || cmp.status === 'extra') {
          const rec = cpData?.submittedItems?.[item.id];
          const ev: DiscrepancyEvent = {
            checkpoint: cp,
            location: rec?.location || location,
            seqNumber: item.seqNumber,
            itemName: item.name,
            lockedCount: item.startCount,
            enteredCount: cmp.currentCount ?? 0,
            variance: cmp.variance,
            submittedBy: rec?.submittedBy || cpData?.lastUpdatedBy || assignedLabel,
            submittedAt: rec?.submittedAt || cpData?.lastUpdatedAt || '',
            overriddenByAdmin: rec?.overriddenByAdmin,
          };
          cpDiscs.push(ev);
          discList.push(ev);
        }
      }

      let status: CheckpointSummaryRow['status'] = 'Not Started';
      if (isFinalized) {
        status = cpDiscs.length > 0 ? 'Finalized (Changes)' : 'Finalized (Matched)';
      } else if (countedUnits > 0) {
        if (cpDiscs.length > 0) status = 'Mismatched';
        else if (countedUnits === numberedItems.length && numberedItems.length > 0)
          status = 'Matched';
        else status = 'In Progress';
      }

      return {
        checkpoint: cp,
        assignedLabel,
        location,
        isFinalized,
        status,
        countedUnits,
        totalUnits: numberedItems.length,
        totalCount,
        netDiffVsCp0: countedUnits > 0 ? totalCount - cp0Total : 0,
        discrepancies: cpDiscs,
        startTime: formatTimeOnly(timeRange.startTime),
        endTime: formatTimeOnly(timeRange.endTime),
        lastUpdatedBy: cpData?.lastUpdatedBy || '—',
        lastUpdatedAt: cpData?.lastUpdatedAt ? formatTimeOnly(cpData.lastUpdatedAt) : '—',
      };
    });

    discList.sort((a, b) =>
      a.submittedAt < b.submittedAt ? -1 : a.submittedAt > b.submittedAt ? 1 : 0
    );

    const adminCount = state.activityLog.filter((l) => l.actorRole === 'admin').length;

    return { summaryRows: rows, allDiscrepancies: discList, adminAuditCount: adminCount };
  }, [state, numberedItems, cp0Total]);

  const filteredLogs = useMemo(() => {
    return state.activityLog.filter((entry) => {
      if (logCpFilter !== 'all') {
        if (logCpFilter === 'system' && entry.checkpoint !== null) return false;
        if (logCpFilter !== 'system' && String(entry.checkpoint) !== logCpFilter) return false;
      }
      if (logOnlySpecial === 'mismatches' && (!entry.variance || entry.variance === 0)) return false;
      if (logOnlySpecial === 'admin' && entry.actorRole !== 'admin') return false;
      return true;
    });
  }, [state.activityLog, logCpFilter, logOnlySpecial]);

  const handleExportFinalReportPdf = () => {
    if (!isCp9Confirmed) return;
    setPrintMode('final');
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleExportLogReportPdf = () => {
    setPrintMode('logs');
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleDownloadCsv = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    let csvContent = '';
    let filename = '';

    if (reportTab === 'summary') {
      filename = `perahera-final-summary-${dateStamp}.csv`;
      const headers = [
        'Check Point',
        'Team Name',
        'Location / Place',
        'Start Time',
        'End Time',
        'Status',
        'Units Submitted',
        'Total Count',
        'CP 0 Baseline',
        'Net Diff vs CP 0',
        'Detailed Changes (Time · Unit · Change)',
      ];
      const rows = summaryRows.map((r) => [
        `Check Point ${r.checkpoint}`,
        r.assignedLabel,
        r.location,
        r.startTime,
        r.endTime,
        r.status,
        `${r.countedUnits}/${r.totalUnits}`,
        r.countedUnits > 0 ? r.totalCount : '',
        cp0Total,
        r.countedUnits > 0 ? formatVariance(r.netDiffVsCp0) : '',
        r.discrepancies.length > 0
          ? r.discrepancies
              .map(
                (d) =>
                  `[${formatTimeOnly(d.submittedAt)}] #${d.seqNumber} ${d.itemName}: CP0 ${
                    d.lockedCount
                  } -> ${d.enteredCount} (${describeVariance(d.variance)})`
              )
              .join(' | ')
          : 'None',
      ]);
      csvContent = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    } else {
      filename = `perahera-activity-audit-log-${dateStamp}.csv`;
      const headers = [
        'Timestamp',
        'Checkpoint',
        'Location',
        'Actor Role',
        'Actor Name',
        'Action Type',
        'Unit #',
        'Unit Name',
        'CP 0 Baseline',
        'Previous Value',
        'New Value',
        'Change vs CP 0',
        'Note',
        'Summary',
      ];
      const rows = filteredLogs.map((log) => [
        formatDateTime(log.timestamp),
        log.checkpoint === null ? 'System' : `CP ${log.checkpoint}`,
        log.location || '',
        log.actorRole,
        log.actorName,
        log.actionType,
        log.itemSeqNumber ?? '',
        log.itemName ?? '',
        log.referenceValue ?? '',
        log.previousValue ?? '',
        log.newValue ?? '',
        log.variance !== undefined ? describeVariance(log.variance) : '',
        log.note || '',
        log.summary,
      ]);
      csvContent = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    }

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyToClipboard = async () => {
    const lines = [
      `PERAHERA CHECKPOINT TRACKER — FINAL REPORT`,
      `Event: ${state.eventTitle}`,
      `CP 0 Baseline: ${numberedItems.length} units | Locked Total: ${cp0Total}`,
      `CP 9 Final Return: ${
        isCp9Confirmed
          ? `CONFIRMED by ${cp9Data?.finalizedBy} at ${formatDateTime(cp9Data?.finalizedAt)}`
          : 'Not confirmed yet'
      }`,
      `--------------------------------------------------`,
      `CHECKPOINTS 0–9 SUMMARY:`,
      ...summaryRows.map(
        (r) =>
          `CP ${r.checkpoint} (${r.location}) | ${r.status} | Total: ${
            r.countedUnits > 0 ? r.totalCount : '—'
          } (${r.countedUnits}/${r.totalUnits}) | By: ${r.lastUpdatedBy} @ ${r.lastUpdatedAt}`
      ),
      `--------------------------------------------------`,
      `MISMATCH TIMELINE (${allDiscrepancies.length}):`,
      ...(allDiscrepancies.length === 0
        ? ['No mismatches recorded.']
        : allDiscrepancies.map(
            (d) =>
              `[${formatDateTime(d.submittedAt)}] CP ${d.checkpoint} (${d.location}) · #${
                d.seqNumber
              } ${d.itemName}: CP0 ${d.lockedCount} -> ${d.enteredCount} | ${describeVariance(
                d.variance
              )} | By ${d.submittedBy}`
          )),
    ];

    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    setCopiedNotice(true);
    window.setTimeout(() => setCopiedNotice(false), 2400);
  };

  const handleConfirmReset = async () => {
    if (!onResetEvent) return;
    setIsResetting(true);
    try {
      await onResetEvent();
      setShowResetModal(false);
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="space-y-3 pb-18">
      {/* SCREEN UI (hidden during Print-to-PDF so the dedicated colourful PDF layout prints cleanly) */}
      <div className="no-print space-y-3">
        {/* Header & CP 9-Gated PDF Export Card */}
        <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-3 space-y-2.5">
          <div>
            <h1 className="font-display font-extrabold text-fluid-title text-slate-900 dark:text-slate-50">
              Final Reports · {state.eventTitle}
            </h1>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              CP 0 Baseline: <strong className="font-mono-num">{numberedItems.length}</strong>{' '}
              units (<strong className="font-mono-num">{cp0Total}</strong>) ·{' '}
              <span
                className={
                  isCp9Confirmed
                    ? 'font-bold text-emerald-700 dark:text-emerald-400'
                    : 'font-bold text-purple-700 dark:text-purple-300'
                }
              >
                {isCp9Confirmed ? 'CP 9 Confirmed · PDF Ready' : 'Waiting for CP 9 Confirmation'}
              </span>
            </p>
          </div>

          {/* CP 9 Completion Gate Notice */}
          {!isCp9Confirmed ? (
            <div className="p-2 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-300 dark:border-purple-700/70 text-[11px] text-purple-900 dark:text-purple-200 flex items-start gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                <strong>PDF Export Locked:</strong> Checkpoint 9 (Final Temple Return) must be
                entered, submitted, and finally confirmed before exporting the colourful PDF Final
                Report.
              </span>
            </div>
          ) : (
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-400/70 dark:border-emerald-800 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <Flag className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                <strong>CP 9 Confirmed</strong> by {cp9Data?.finalizedBy} at{' '}
                {formatTimeOnly(cp9Data?.finalizedAt)}. Colourful PDF export is unlocked!
              </span>
            </div>
          )}

          {/* Dual PDF Export + CSV & Copy Buttons */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!isCp9Confirmed}
              onClick={handleExportFinalReportPdf}
              className={`min-h-[44px] px-2.5 rounded-xl font-display font-extrabold text-xs flex items-center justify-center gap-1.5 transition-transform ${
                isCp9Confirmed
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer active:scale-95'
                  : 'bg-stone-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-stone-300 dark:border-slate-700 cursor-not-allowed'
              }`}
            >
              {isCp9Confirmed ? (
                <Printer className="w-4 h-4 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isCp9Confirmed ? 'Final Report PDF' : 'Final PDF Locked'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportLogReportPdf}
              className="min-h-[44px] px-2.5 rounded-xl border border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 font-display font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
            >
              <ScrollText className="w-4 h-4 shrink-0" />
              <span>Log Report PDF</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[40px] px-2 rounded-lg border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-[#1a253a] text-slate-900 dark:text-slate-100 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Download CSV</span>
            </button>

            <button
              type="button"
              onClick={handleCopyToClipboard}
              className="min-h-[40px] px-2 rounded-lg border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-[#1a253a] text-slate-900 dark:text-slate-100 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
            >
              {copiedNotice ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Copy Summary</span>
                </>
              )}
            </button>
          </div>

          {/* Report Tabs */}
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-stone-100 dark:bg-[#0e1524]">
            <button
              type="button"
              onClick={() => setReportTab('summary')}
              className={`min-h-[36px] px-2 rounded-md font-display font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer ${
                reportTab === 'summary'
                  ? 'bg-white dark:bg-[#1c2840] text-slate-900 dark:text-amber-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Summary &amp; Timeline</span>
            </button>
            <button
              type="button"
              onClick={() => setReportTab('activity')}
              className={`min-h-[36px] px-2 rounded-md font-display font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer ${
                reportTab === 'activity'
                  ? 'bg-white dark:bg-[#1c2840] text-slate-900 dark:text-amber-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5 shrink-0" />
              <span>Audit Log ({state.activityLog.length})</span>
            </button>
          </div>
        </section>

        {/* REPORT TAB 1: Mismatch Timeline + CP 0–9 Summary */}
        {reportTab === 'summary' ? (
          <div className="space-y-3">
            {/* Detailed Mismatch Timeline */}
            <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] overflow-hidden">
              <div className="px-3 py-2 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                  Mismatch Timeline (Decreases &amp; Increases vs CP 0)
                </h2>
                <span className="font-mono-num text-[11px] font-bold text-red-600 dark:text-red-400">
                  {allDiscrepancies.length}
                </span>
              </div>

              {allDiscrepancies.length === 0 ? (
                <div className="p-3 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>No decreases or increases recorded across Checkpoints 1–9.</span>
                </div>
              ) : (
                <div className="divide-y divide-stone-200 dark:divide-slate-800/80">
                  {allDiscrepancies.map((d, i) => {
                    const isDecrease = d.variance < 0;
                    return (
                      <div
                        key={`${d.checkpoint}-${d.seqNumber}-${i}`}
                        className={`p-2.5 space-y-1 ${
                          isDecrease
                            ? 'bg-red-50/85 dark:bg-red-950/35'
                            : 'bg-yellow-50/85 dark:bg-yellow-950/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10.5px]">
                          <span className="font-mono-num font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-amber-500 shrink-0" />
                            <span>{formatDateTime(d.submittedAt)}</span>
                          </span>
                          <span
                            className={`inline-flex items-center gap-0.5 font-mono-num font-extrabold ${
                              isDecrease
                                ? 'text-red-700 dark:text-red-300'
                                : 'text-yellow-800 dark:text-yellow-300'
                            }`}
                          >
                            {isDecrease ? (
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                            ) : (
                              <TrendingUp className="w-3 h-3 shrink-0" />
                            )}
                            <span>{describeVariance(d.variance)}</span>
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-50">
                          #{d.seqNumber} {d.itemName}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-slate-600 dark:text-slate-300">
                          <span className="font-bold text-amber-700 dark:text-amber-400">
                            CP {d.checkpoint} ({d.location})
                          </span>
                          <span>·</span>
                          <span className="font-mono-num">
                            CP0 <strong>{d.lockedCount}</strong> →{' '}
                            <strong>{d.enteredCount}</strong>
                          </span>
                          <span>·</span>
                          <span>By {d.submittedBy}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Short Summary Across CP 0–9 */}
            <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] overflow-hidden">
              <div className="px-3 py-2 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                  Short Summary (Checkpoints 0–9)
                </h2>
                <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                  CP0: {cp0Total}
                </span>
              </div>

              <div className="divide-y divide-stone-200 dark:divide-slate-800/80">
                {summaryRows.map((row) => {
                  const hasChanges = row.discrepancies.length > 0;
                  const statusColor = hasChanges
                    ? 'text-red-700 dark:text-red-300'
                    : row.status.includes('Matched') || row.status === 'Locked Baseline'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : row.status === 'In Progress'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-500 dark:text-slate-400';

                  return (
                    <div
                      key={row.checkpoint}
                      className={`p-2.5 space-y-1 ${
                        hasChanges
                          ? 'bg-red-50/50 dark:bg-red-950/20'
                          : row.status.includes('Matched')
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono-num font-extrabold text-xs text-slate-900 dark:text-slate-50 shrink-0">
                            Check Point {row.checkpoint}
                          </span>
                          <span className="text-[10.5px] text-amber-700 dark:text-amber-400 truncate flex items-center gap-0.5">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{row.location}</span>
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold shrink-0 ${statusColor}`}
                        >
                          {row.isFinalized && <Lock className="w-2.5 h-2.5" />}
                          <span>{row.status}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10.5px] text-slate-600 dark:text-slate-300">
                        <span className="font-mono-num">
                          {row.assignedLabel} · {row.countedUnits}/{row.totalUnits}u · Total:{' '}
                          <strong className="text-slate-900 dark:text-white">
                            {row.countedUnits > 0 ? row.totalCount : '—'}
                          </strong>
                          {row.countedUnits > 0 && row.netDiffVsCp0 !== 0 && (
                            <strong
                              className={`ml-1 ${
                                row.netDiffVsCp0 < 0
                                  ? 'text-red-700 dark:text-red-300'
                                  : 'text-yellow-700 dark:text-yellow-300'
                              }`}
                            >
                              ({formatVariance(row.netDiffVsCp0)})
                            </strong>
                          )}
                        </span>
                        <span className="font-mono-num text-[10px] text-slate-500 dark:text-slate-400">
                          Start: {row.startTime} · End: {row.endTime}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        ) : (
          /* REPORT TAB 2: FULL ACTIVITY LOG & ADMIN OVERRIDE AUDIT TRAIL */
          <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] overflow-hidden">
            <div className="px-3 py-2 border-b border-stone-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                Full Activity Log ({filteredLogs.length})
              </h2>

              <div className="flex items-center gap-1">
                <select
                  aria-label="Filter log by checkpoint"
                  value={logCpFilter}
                  onChange={(e) => setLogCpFilter(e.target.value)}
                  className="min-h-[32px] px-2 rounded-lg border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-[10.5px] font-semibold"
                >
                  <option value="all">All CPs</option>
                  <option value="system">System</option>
                  {ALL_CHECKPOINTS.map((cp) => (
                    <option key={cp} value={String(cp)}>
                      CP {cp}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() =>
                    setLogOnlySpecial((v) =>
                      v === 'all' ? 'mismatches' : v === 'mismatches' ? 'admin' : 'all'
                    )
                  }
                  className={`min-h-[32px] px-2 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                    logOnlySpecial === 'mismatches'
                      ? 'bg-red-600 border-red-500 text-white'
                      : logOnlySpecial === 'admin'
                      ? 'bg-amber-500 border-amber-400 text-slate-950'
                      : 'bg-stone-50 dark:bg-[#0e1524] border-stone-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {logOnlySpecial === 'all'
                    ? 'All Events'
                    : logOnlySpecial === 'mismatches'
                    ? 'Mismatches'
                    : `Admin (${adminAuditCount})`}
                </button>
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No audit log entries match this filter.
              </div>
            ) : (
              <div className="divide-y divide-stone-200 dark:divide-slate-800/80">
                {filteredLogs.map((log, idx) => {
                  const isDecrease = typeof log.variance === 'number' && log.variance < 0;
                  const isIncrease = typeof log.variance === 'number' && log.variance > 0;
                  const isAdminAction =
                    log.actionType === 'ADMIN_OVERRIDE_ITEM' ||
                    log.actionType === 'ADMIN_UNLOCK_CHECKPOINT' ||
                    log.actionType === 'ADMIN_EVENT_RESET';

                  return (
                    <div
                      key={log.id}
                      className={`px-3 py-2 space-y-0.5 ${
                        isAdminAction
                          ? 'bg-amber-50/80 dark:bg-amber-950/30'
                          : isDecrease
                          ? 'bg-red-50/80 dark:bg-red-950/30'
                          : isIncrease
                          ? 'bg-yellow-50/80 dark:bg-yellow-950/25'
                          : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono-num font-bold text-slate-700 dark:text-slate-300">
                          #{idx + 1}
                        </span>
                        <span>·</span>
                        <span className="font-mono-num">{formatDateTime(log.timestamp)}</span>
                        <span>·</span>
                        <span className="font-bold text-amber-700 dark:text-amber-400">
                          {log.checkpoint === null ? 'System' : `CP ${log.checkpoint}`}
                          {log.location ? ` (${log.location})` : ''}
                        </span>
                        {isAdminAction && (
                          <span className="inline-flex items-center gap-0.5 font-extrabold text-amber-700 dark:text-amber-300">
                            · <ShieldAlert className="w-3 h-3" /> ADMIN AUDIT
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        {log.summary}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* SECRET ADMIN ONLY: Clear / Reset Entire Event */}
        {allowReset && onResetEvent && (
          <section className="rounded-xl border border-red-300/60 dark:border-red-900/60 bg-white dark:bg-[#121a2b] p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                Clear / Reset Entire Event (Admin Only)
              </h3>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Clears CP 0–9 counts, items, locations &amp; logs. Team Names, PINs &amp;
                assignments remain saved.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              className="min-h-[38px] px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white font-display font-bold text-xs flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </section>
        )}
      </div>

      {/* ===================================================================== */}
      {/* DEDICATED A4 LANDSCAPE PRINT-TO-PDF OUTPUT                            */}
      {/* Mode 1 ('final'): Official Final Report (Check Point 0–9 Details +    */}
      {/*                   Large Elder-Friendly Colour Matrix, ZERO logs)      */}
      {/* Mode 2 ('logs'):  Separate Log Report (Mismatch Timeline + Audit Log) */}
      {/* ===================================================================== */}
      {printMode === 'final' ? (
        <div className="hidden print-only space-y-5 text-slate-950">
          {/* High-Contrast Ceremonial Header */}
          <div
            className="rounded-lg px-4 py-3 border"
            style={{ backgroundColor: '#0f172a', color: '#ffffff', borderColor: '#0f172a' }}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <div
                  className="font-bold uppercase tracking-wider"
                  style={{ color: '#fbbf24', fontSize: '10.5pt' }}
                >
                  හැඳල මහ පෙරහැර - 2026 · Official Final Report
                </div>
                <h1 className="font-display font-extrabold" style={{ fontSize: '18pt', lineHeight: 1.2 }}>
                  {state.eventTitle}
                </h1>
              </div>
              <div className="text-right font-mono-num" style={{ fontSize: '11pt', lineHeight: 1.4 }}>
                <div>
                  <strong>Check Point 0 Baseline:</strong> {numberedItems.length} items ({cp0Total})
                </div>
                <div>
                  <strong>Check Point 9 Confirmed:</strong> {formatDateTime(cp9Data?.finalizedAt)}
                </div>
                <div>
                  <strong>Confirmed By:</strong> {cp9Data?.finalizedBy || '—'}
                </div>
              </div>
            </div>
          </div>

          {/* 1. Check Point Details Summary (Check Point 0 through Check Point 9) */}
          <div className="print-break-inside-avoid">
            <h2 className="font-display font-extrabold mb-2" style={{ fontSize: '13.5pt' }}>
              1. Check Point Details (Check Point 0 – Check Point 9)
            </h2>
            <table className="w-full border-collapse" style={{ fontSize: '11pt' }}>
              <thead>
                <tr style={{ backgroundColor: '#e2e8f0', color: '#0f172a' }}>
                  <th className="text-left font-extrabold">Check Point</th>
                  <th className="text-left font-extrabold">Team Name</th>
                  <th className="text-left font-extrabold">Location / Place</th>
                  <th className="text-center font-extrabold">Start Time</th>
                  <th className="text-center font-extrabold">End Time</th>
                  <th className="text-right font-extrabold">Total Count</th>
                </tr>
              </thead>
              <tbody>
                {summaryRows.map((row) => (
                  <tr key={row.checkpoint}>
                    <td className="font-display font-extrabold whitespace-nowrap">
                      Check Point {row.checkpoint}
                    </td>
                    <td className="font-semibold">{row.assignedLabel}</td>
                    <td className="font-semibold">{row.location}</td>
                    <td className="text-center font-mono-num font-bold whitespace-nowrap">
                      {row.startTime}
                    </td>
                    <td className="text-center font-mono-num font-bold whitespace-nowrap">
                      {row.endTime}
                    </td>
                    <td className="text-right font-mono-num font-extrabold whitespace-nowrap">
                      {row.countedUnits > 0 ? row.totalCount : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 2. Large-Font A4 Landscape Colour-Coded Procession Matrix */}
          <div className="print-page-break">
            <div className="flex items-center justify-between gap-4 mb-2">
              <h2 className="font-display font-extrabold" style={{ fontSize: '13.5pt' }}>
                2. Procession Count Matrix (Check Point 0 – Check Point 9)
              </h2>
              <div className="flex items-center gap-3 font-bold" style={{ fontSize: '10pt' }}>
                <span style={{ backgroundColor: '#bbf7d0', color: '#14532d', padding: '2px 7px' }}>
                  Green = Match
                </span>
                <span style={{ backgroundColor: '#fecaca', color: '#7f1d1d', padding: '2px 7px' }}>
                  Red = Less
                </span>
                <span style={{ backgroundColor: '#fef08a', color: '#713f12', padding: '2px 7px' }}>
                  Yellow = More
                </span>
              </div>
            </div>

            <table className="w-full border-collapse" style={{ fontSize: '11.5pt' }}>
              <thead>
                <tr style={{ backgroundColor: '#e2e8f0', color: '#0f172a' }}>
                  <th className="text-center font-extrabold" style={{ width: '34px' }}>
                    #
                  </th>
                  <th className="text-left font-extrabold" style={{ minWidth: '210px' }}>
                    Procession Unit / Instrument
                  </th>
                  {ALL_CHECKPOINTS.map((cp) => (
                    <th
                      key={cp}
                      className="text-center font-display font-extrabold"
                      style={{ fontSize: '10pt', lineHeight: 1.15, width: '64px' }}
                    >
                      Check Point {cp}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PROCESSION_SECTIONS.map((section) => {
                  const secItems = numberedItems.filter((i) => i.sectionId === section.id);
                  if (secItems.length === 0) return null;
                  return (
                    <React.Fragment key={section.id}>
                      <tr>
                        <td
                          colSpan={12}
                          className="font-display font-extrabold"
                          style={{
                            ...section.printBannerStyle,
                            fontSize: '13pt',
                            padding: '6px 10px',
                          }}
                        >
                          {section.name}
                        </td>
                      </tr>
                      {secItems.map((item) => (
                        <tr key={item.id}>
                          <td
                            className="text-center font-mono-num font-extrabold"
                            style={{ fontSize: '11.5pt' }}
                          >
                            {item.seqNumber}
                          </td>
                          <td className="font-bold" style={{ fontSize: '11.5pt' }}>
                            <span>{item.name}</span>
                            {isInstrumentItem(item) && (
                              <span
                                className="inline-flex items-center gap-0.5 ml-2 font-bold"
                                style={{ color: '#3730a3', fontSize: '9.5pt' }}
                              >
                                <Music2 className="w-3 h-3 inline" /> Instrument
                              </span>
                            )}
                          </td>
                          {ALL_CHECKPOINTS.map((cp) => {
                            if (cp === 0) {
                              return (
                                <td
                                  key={cp}
                                  className="text-center font-mono-num font-extrabold"
                                  style={{ backgroundColor: '#fef3c7', fontSize: '12.5pt' }}
                                >
                                  {item.startCount}
                                </td>
                              );
                            }
                            const cmp = compareCheckpointItem(state, cp, item);
                            const cellStyle =
                              cmp.status === 'missing'
                                ? { backgroundColor: '#fecaca', color: '#7f1d1d', fontSize: '12.5pt' }
                                : cmp.status === 'extra'
                                ? { backgroundColor: '#fef08a', color: '#713f12', fontSize: '12.5pt' }
                                : cmp.status === 'matched'
                                ? { backgroundColor: '#bbf7d0', color: '#14532d', fontSize: '12.5pt' }
                                : { fontSize: '12pt', color: '#64748b' };
                            return (
                              <td
                                key={cp}
                                className="text-center font-mono-num font-extrabold"
                                style={cellStyle}
                              >
                                {cmp.currentCount === null ? '—' : cmp.currentCount}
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
        </div>
      ) : (
        /* SEPARATE LOG REPORT PDF (Mismatch Timeline + Full Activity & Admin Audit Trail) */
        <div className="hidden print-only space-y-5 text-slate-950">
          <div
            className="rounded-lg px-4 py-3 border"
            style={{ backgroundColor: '#0f172a', color: '#ffffff', borderColor: '#0f172a' }}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <div
                  className="font-bold uppercase tracking-wider"
                  style={{ color: '#fbbf24', fontSize: '10.5pt' }}
                >
                  හැඳල මහ පෙරහැර - 2026 · Separate Log &amp; Audit Report
                </div>
                <h1 className="font-display font-extrabold" style={{ fontSize: '17pt', lineHeight: 1.2 }}>
                  {state.eventTitle} — Activity &amp; Mismatch Log
                </h1>
              </div>
              <div className="text-right font-mono-num" style={{ fontSize: '10.5pt', lineHeight: 1.4 }}>
                <div>Mismatches Recorded: {allDiscrepancies.length}</div>
                <div>Total Audit Entries: {state.activityLog.length}</div>
                <div>Generated: {formatDateTime(new Date().toISOString())}</div>
              </div>
            </div>
          </div>

          {/* 1. Detailed Mismatch Timeline */}
          <div className="print-break-inside-avoid">
            <h2 className="font-display font-extrabold mb-2" style={{ fontSize: '13pt' }}>
              1. Detailed Mismatch Timeline &amp; Entry Times ({allDiscrepancies.length})
            </h2>
            {allDiscrepancies.length === 0 ? (
              <p style={{ fontSize: '11pt' }}>All submitted counts matched the Check Point 0 baseline.</p>
            ) : (
              <table className="w-full border-collapse" style={{ fontSize: '10.5pt' }}>
                <thead>
                  <tr style={{ backgroundColor: '#e2e8f0', color: '#0f172a' }}>
                    <th className="text-left font-extrabold">Entry Time</th>
                    <th className="text-left font-extrabold">Check Point &amp; Location</th>
                    <th className="text-left font-extrabold">Unit / Instrument</th>
                    <th className="text-right font-extrabold">Check Point 0</th>
                    <th className="text-right font-extrabold">Entered</th>
                    <th className="text-left font-extrabold">Change</th>
                    <th className="text-left font-extrabold">Submitted By</th>
                  </tr>
                </thead>
                <tbody>
                  {allDiscrepancies.map((d, i) => {
                    const isDecrease = d.variance < 0;
                    return (
                      <tr
                        key={i}
                        style={{
                          backgroundColor: isDecrease ? '#fee2e2' : '#fef9c3',
                        }}
                      >
                        <td className="font-mono-num whitespace-nowrap">
                          {formatDateTime(d.submittedAt)}
                        </td>
                        <td className="font-semibold">
                          Check Point {d.checkpoint} · {d.location}
                        </td>
                        <td className="font-bold">
                          #{d.seqNumber} {d.itemName}
                        </td>
                        <td className="text-right font-mono-num font-bold">{d.lockedCount}</td>
                        <td className="text-right font-mono-num font-extrabold">{d.enteredCount}</td>
                        <td className="font-bold">{describeVariance(d.variance)}</td>
                        <td>{d.submittedBy}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* 2. Full Activity Log & Admin Override Audit Trail */}
          <div>
            <h2 className="font-display font-extrabold mb-2" style={{ fontSize: '13pt' }}>
              2. Full Activity Log &amp; Admin Audit Trail ({state.activityLog.length} entries)
            </h2>
            <table className="w-full border-collapse" style={{ fontSize: '10pt' }}>
              <thead>
                <tr style={{ backgroundColor: '#e2e8f0', color: '#0f172a' }}>
                  <th className="text-left font-extrabold">#</th>
                  <th className="text-left font-extrabold">Timestamp</th>
                  <th className="text-left font-extrabold">Check Point / Location</th>
                  <th className="text-left font-extrabold">Actor</th>
                  <th className="text-left font-extrabold">Event Details</th>
                </tr>
              </thead>
              <tbody>
                {state.activityLog.map((log, idx) => {
                  const isHighlighted =
                    log.actionType === 'ADMIN_OVERRIDE_ITEM' ||
                    log.actionType === 'ADMIN_UNLOCK_CHECKPOINT' ||
                    log.actionType === 'ADMIN_EVENT_RESET' ||
                    log.actionType === 'CP1_LIST_UPDATED';
                  return (
                    <tr
                      key={log.id}
                      style={isHighlighted ? { backgroundColor: '#fef3c7' } : undefined}
                    >
                      <td className="font-mono-num font-bold">{idx + 1}</td>
                      <td className="font-mono-num whitespace-nowrap">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="font-semibold">
                        {log.checkpoint === null ? 'System' : `Check Point ${log.checkpoint}`}
                        {log.location ? ` · ${log.location}` : ''}
                      </td>
                      <td className="font-bold">{log.actorName}</td>
                      <td>{log.summary}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin-Only Reset Confirmation Modal */}
      {showResetModal && allowReset && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#121a2b] p-4 space-y-3.5 pb-safe">
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-bold text-red-600 dark:text-red-400">
                SECRET ADMIN ACTION
              </div>
              <h2 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-50">
                Clear &amp; Reset Entire Event?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Export your Final Report PDF/CSV first. This clears CP 0 items, CP 1–9 counts,
                locations, and logs across all devices. Team Names, PINs &amp; assignments stay
                preserved.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setShowResetModal(false)}
                className="min-h-[44px] rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isResetting}
                onClick={handleConfirmReset}
                className="min-h-[44px] rounded-xl bg-red-600 text-white font-display font-extrabold text-xs cursor-pointer"
              >
                {isResetting ? 'Clearing...' : 'Yes, Clear Event'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
