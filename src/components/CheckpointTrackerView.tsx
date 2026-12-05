import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Minus,
  Check,
  AlertTriangle,
  TrendingUp,
  CheckCircle2,
  History,
  Lock,
  Unlock,
  Clock,
  MapPin,
  ShieldCheck,
  X,
  Pencil,
  Trash2,
  ArrowUpDown,
  Music2,
  Flag,
} from 'lucide-react';
import {
  ALL_CHECKPOINTS,
  AuthSession,
  CheckpointNumber,
  NumberedProcessionItem,
  PROCESSION_SECTIONS,
  PeraheraState,
  ProcessionItem,
  ProcessionItemType,
  SectionId,
  compareCheckpointItem,
  compareCountAgainstBaseline,
  formatTimeOnly,
  formatVariance,
  getAssignedTeamsForCheckpoint,
  getCheckpointLabel,
  getNumberedProcessionItems,
  insertProcessionItemAtPosition,
  isCheckpointLocationLocked,
  isInstrumentItem,
  isTeamAssignedToCheckpoint,
  moveProcessionItemToPosition,
} from '../types';

const CP_DRAFTS_STORAGE_KEY = 'perahera_cp_drafts_v3';
const CP0_INPUTS_STORAGE_KEY = 'perahera_cp0_inputs_v3';

function loadSavedDraftCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(CP_DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function loadSavedCp0Inputs(): {
  names: Record<SectionId, string>;
  counts: Record<SectionId, number>;
} {
  const fallback = {
    names: { dhathu: '', vishnu: '', vibhishana: '', katharagama: '' },
    counts: { dhathu: 1, vishnu: 1, vibhishana: 1, katharagama: 1 },
  };
  try {
    const raw = localStorage.getItem(CP0_INPUTS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      names: { ...fallback.names, ...(parsed?.names || {}) },
      counts: { ...fallback.counts, ...(parsed?.counts || {}) },
    };
  } catch {
    return fallback;
  }
}

type FilterMode = 'all' | 'pending' | 'mismatches' | 'submitted';

interface CheckpointTrackerViewProps {
  state: PeraheraState;
  session: AuthSession;
  activeCheckpoint: CheckpointNumber;
  onSelectCheckpoint: (cp: CheckpointNumber) => void;
  onConfirmLocation: (checkpoint: CheckpointNumber, location: string) => Promise<void>;
  onSaveCp0Draft: (eventTitle: string, items: ProcessionItem[]) => Promise<void>;
  onLockCp0: (eventTitle: string, items: ProcessionItem[]) => Promise<void>;
  onSubmitItem: (
    checkpoint: CheckpointNumber,
    itemId: string,
    count: number
  ) => Promise<void>;
  onUpdateProcessionAtCp1?: (params: {
    nextItems: ProcessionItem[];
    summary: string;
    newlyAddedItem?: { id: string; count: number };
    syncCp1ItemCount?: { id: string; count: number };
  }) => Promise<void>;
  onFinalizeCheckpoint: (checkpoint: CheckpointNumber) => Promise<void>;
  onAdminOverrideItem?: (params: {
    checkpoint: CheckpointNumber;
    itemId: string;
    newValue: number;
    note: string;
  }) => Promise<void>;
  onAdminUnlockCheckpoint?: (checkpoint: CheckpointNumber, reason: string) => Promise<void>;
  onOpenPreviousCheckpoints?: () => void;
}

export const CheckpointTrackerView: React.FC<CheckpointTrackerViewProps> = ({
  state,
  session,
  activeCheckpoint,
  onSelectCheckpoint,
  onConfirmLocation,
  onSaveCp0Draft,
  onLockCp0,
  onSubmitItem,
  onUpdateProcessionAtCp1,
  onFinalizeCheckpoint,
  onAdminOverrideItem,
  onAdminUnlockCheckpoint,
  onOpenPreviousCheckpoints,
}) => {
  const isAdmin = session.role === 'admin';
  const [filter, setFilter] = useState<FilterMode>('all');
  const [draftCounts, setDraftCounts] = useState<Record<string, number>>(loadSavedDraftCounts);
  const [savingItemIds, setSavingItemIds] = useState<Record<string, boolean>>({});

  // CP 0 setup state (before CP 0 is locked)
  const [eventTitleDraft, setEventTitleDraft] = useState(state.eventTitle);
  const [cp0DraftItems, setCp0DraftItems] = useState<ProcessionItem[]>(state.items);
  const initialCp0Inputs = useMemo(() => loadSavedCp0Inputs(), []);
  const [newUnitNames, setNewUnitNames] = useState<Record<SectionId, string>>(
    initialCp0Inputs.names
  );
  const [newUnitCounts, setNewUnitCounts] = useState<Record<SectionId, number>>(
    initialCp0Inputs.counts
  );
  const [newUnitPositions, setNewUnitPositions] = useState<Record<SectionId, string>>({
    dhathu: '',
    vishnu: '',
    vibhishana: '',
    katharagama: '',
  });
  const [showLockCp0Modal, setShowLockCp0Modal] = useState(false);
  const [isLockingCp0, setIsLockingCp0] = useState(false);

  // Cascading Position-Number Move Modal (works in both CP 0 and unlocked CP 1)
  const [moveModalTarget, setMoveModalTarget] = useState<{
    mode: 'cp0' | 'cp1';
    item: NumberedProcessionItem;
    targetPosInput: string;
  } | null>(null);
  const [isApplyingOrderChange, setIsApplyingOrderChange] = useState(false);

  // CP 1 Insert Unit / Instrument Modal (syncs back to CP 0 baseline)
  const [cp1AddModal, setCp1AddModal] = useState<{
    itemType: ProcessionItemType;
    sectionId: SectionId;
    name: string;
    countInput: string;
    positionInput: string;
  } | null>(null);

  // CP 1 Edit Item Modal (syncs name, type, position #, count, or removal back to CP 0 baseline)
  const [cp1EditModal, setCp1EditModal] = useState<{
    item: NumberedProcessionItem;
    name: string;
    itemType: ProcessionItemType;
    countInput: string;
    positionInput: string;
    confirmDelete: boolean;
  } | null>(null);

  // Persist local unsubmitted drafts to localStorage so phone sleep / refresh never loses edits
  useEffect(() => {
    try {
      localStorage.setItem(CP_DRAFTS_STORAGE_KEY, JSON.stringify(draftCounts));
    } catch {
      // Ignore storage quota errors
    }
  }, [draftCounts]);

  useEffect(() => {
    try {
      localStorage.setItem(
        CP0_INPUTS_STORAGE_KEY,
        JSON.stringify({ names: newUnitNames, counts: newUnitCounts })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [newUnitNames, newUnitCounts]);

  // Sync CP 0 drafts from remote updates while unlocked
  useEffect(() => {
    setEventTitleDraft(state.eventTitle);
    setCp0DraftItems(state.items);
  }, [state.eventTitle, state.items, state.cp0Locked]);

  // Direct numeric keypad modal
  const [keypadItem, setKeypadItem] = useState<{
    item: NumberedProcessionItem;
    inputValue: string;
  } | null>(null);

  // Final Checkpoint Confirm Guard modal (locks the entire checkpoint permanently for teams)
  const [showFinalizeModal, setShowFinalizeModal] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);

  // Admin Override Locked Item modal
  const [overrideTarget, setOverrideTarget] = useState<{
    item: NumberedProcessionItem;
    valueInput: string;
    noteInput: string;
  } | null>(null);
  const [isSavingOverride, setIsSavingOverride] = useState(false);

  // Admin Unlock Finalized Checkpoint modal
  const [showUnlockCpModal, setShowUnlockCpModal] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');
  const [isUnlockingCp, setIsUnlockingCp] = useState(false);

  // Inline manual location confirmation (one-time lock for teams; Admin can edit anytime)
  const [locInput, setLocInput] = useState('');
  const [isAdminEditingLoc, setIsAdminEditingLoc] = useState(false);
  const [isSavingLoc, setIsSavingLoc] = useState(false);

  useEffect(() => {
    setIsAdminEditingLoc(false);
    setLocInput('');
  }, [activeCheckpoint]);

  const numberedItems = useMemo(
    () => getNumberedProcessionItems(state.cp0Locked ? state.items : cp0DraftItems),
    [state.cp0Locked, state.items, cp0DraftItems]
  );

  const assignedTeamsForActive = useMemo(
    () => getAssignedTeamsForCheckpoint(state.teams, activeCheckpoint),
    [state.teams, activeCheckpoint]
  );

  const isAssignedToActive =
    isAdmin ||
    (session.role === 'team' &&
      isTeamAssignedToCheckpoint(state.teams, session.teamId, activeCheckpoint));

  const cpData = state.checkpoints[String(activeCheckpoint)];
  const isCheckpointFinalized = Boolean(cpData?.isFinalized);
  const isLocationLocked = isCheckpointLocationLocked(cpData);
  const hasLocation = Boolean(cpData?.location && cpData.location.trim().length > 0);
  const canEditRouteCp =
    activeCheckpoint > 0 &&
    state.cp0Locked &&
    isAssignedToActive &&
    !isCheckpointFinalized &&
    (hasLocation || isAdmin);
  const canManageCp1Order =
    activeCheckpoint === 1 && canEditRouteCp && Boolean(onUpdateProcessionAtCp1);

  const getDraftKey = (cp: CheckpointNumber, itemId: string) => `${cp}:${itemId}`;

  const getEditableCount = (item: NumberedProcessionItem): number => {
    const key = getDraftKey(activeCheckpoint, item.id);
    if (typeof draftCounts[key] === 'number') return draftCounts[key];
    const saved = cpData?.submittedItems?.[item.id];
    if (saved && typeof saved.count === 'number') return saved.count;
    return item.startCount;
  };

  const setEditableCount = (itemId: string, val: number) => {
    const clamped = Math.max(0, Math.min(9999, Math.floor(val)));
    setDraftCounts((prev) => ({
      ...prev,
      [getDraftKey(activeCheckpoint, itemId)]: clamped,
    }));
  };

  // Mismatch badge count across CP 1–9
  const cpMismatchMap = useMemo(() => {
    const map: Record<number, number> = {};
    for (const cp of ALL_CHECKPOINTS) {
      if (cp === 0) {
        map[cp] = 0;
        continue;
      }
      let mismatches = 0;
      for (const item of numberedItems) {
        const cmp = compareCheckpointItem(state, cp, item);
        if (cmp.status === 'missing' || cmp.status === 'extra') mismatches += 1;
      }
      map[cp] = mismatches;
    }
    return map;
  }, [state, numberedItems]);

  // Active checkpoint stats
  const stats = useMemo(() => {
    let matched = 0;
    let missing = 0;
    let extra = 0;
    let pending = 0;
    let totalSubmittedCount = 0;
    let totalBaseline = 0;

    for (const item of numberedItems) {
      totalBaseline += item.startCount;
      if (activeCheckpoint === 0) {
        if (state.cp0Locked) {
          matched += 1;
          totalSubmittedCount += item.startCount;
        } else {
          pending += 1;
        }
        continue;
      }
      const cmp = compareCheckpointItem(state, activeCheckpoint, item);
      if (cmp.status === 'matched') {
        matched += 1;
        totalSubmittedCount += cmp.currentCount ?? 0;
      } else if (cmp.status === 'missing') {
        missing += 1;
        totalSubmittedCount += cmp.currentCount ?? 0;
      } else if (cmp.status === 'extra') {
        extra += 1;
        totalSubmittedCount += cmp.currentCount ?? 0;
      } else {
        pending += 1;
      }
    }

    return {
      matched,
      missing,
      extra,
      mismatches: missing + extra,
      pending,
      submitted: matched + missing + extra,
      totalUnits: numberedItems.length,
      totalSubmittedCount,
      totalBaseline,
    };
  }, [state, activeCheckpoint, numberedItems]);

  // CP 0 Draft handlers (with cascading position-number insertion & Instrument support)
  const commitCp0Draft = (nextTitle: string, nextItems: ProcessionItem[]) => {
    setEventTitleDraft(nextTitle);
    setCp0DraftItems(nextItems);
    void onSaveCp0Draft(nextTitle, nextItems);
  };

  const handleAddCp0Item = (sectionId: SectionId, itemType: ProcessionItemType = 'unit') => {
    const trimmed = newUnitNames[sectionId].trim();
    if (!trimmed) return;
    const rawPos = newUnitPositions[sectionId]?.trim() || '';
    const parsedPos = rawPos ? parseInt(rawPos, 10) : null;
    const targetSeq =
      parsedPos !== null && !Number.isNaN(parsedPos) && parsedPos >= 1 ? parsedPos : null;

    const created: Omit<ProcessionItem, 'order'> = {
      id: `${itemType === 'instrument' ? 'inst' : 'unit'}-${sectionId}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}`,
      sectionId,
      name: trimmed,
      startCount: Math.max(1, Math.min(9999, newUnitCounts[sectionId] || 1)),
      itemType,
    };

    const nextItems = insertProcessionItemAtPosition(cp0DraftItems, created, targetSeq);
    commitCp0Draft(eventTitleDraft, nextItems);
    setNewUnitNames((prev) => ({ ...prev, [sectionId]: '' }));
    setNewUnitCounts((prev) => ({ ...prev, [sectionId]: 1 }));
    setNewUnitPositions((prev) => ({ ...prev, [sectionId]: '' }));
  };

  const handleUpdateCp0Item = (id: string, patch: Partial<ProcessionItem>) => {
    commitCp0Draft(
      eventTitleDraft,
      cp0DraftItems.map((i) => (i.id === id ? { ...i, ...patch } : i))
    );
  };

  const handleDeleteCp0Item = (id: string) => {
    commitCp0Draft(
      eventTitleDraft,
      cp0DraftItems.filter((i) => i.id !== id)
    );
  };

  const handleConfirmMovePosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveModalTarget) return;
    const parsed = parseInt(moveModalTarget.targetPosInput, 10);
    if (Number.isNaN(parsed) || parsed < 1) return;

    const maxPos = numberedItems.length;
    const clampedTarget = Math.max(1, Math.min(maxPos, parsed));
    if (clampedTarget === moveModalTarget.item.seqNumber) {
      setMoveModalTarget(null);
      return;
    }

    if (moveModalTarget.mode === 'cp0') {
      const nextItems = moveProcessionItemToPosition(
        cp0DraftItems,
        moveModalTarget.item.id,
        clampedTarget
      );
      commitCp0Draft(eventTitleDraft, nextItems);
      setMoveModalTarget(null);
      return;
    }

    if (onUpdateProcessionAtCp1) {
      setIsApplyingOrderChange(true);
      try {
        const nextItems = moveProcessionItemToPosition(
          state.items,
          moveModalTarget.item.id,
          clampedTarget
        );
        await onUpdateProcessionAtCp1({
          nextItems,
          summary: `Moved "${moveModalTarget.item.name}" from #${moveModalTarget.item.seqNumber} → #${clampedTarget}`,
        });
        setMoveModalTarget(null);
      } finally {
        setIsApplyingOrderChange(false);
      }
    }
  };

  const handleConfirmCp1Add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cp1AddModal || !onUpdateProcessionAtCp1) return;
    const cleanName = cp1AddModal.name.trim();
    const parsedCount = parseInt(cp1AddModal.countInput, 10);
    if (!cleanName || Number.isNaN(parsedCount) || parsedCount < 1) return;

    const clampedCount = Math.max(1, Math.min(9999, parsedCount));
    const rawPos = cp1AddModal.positionInput.trim();
    const parsedPos = rawPos ? parseInt(rawPos, 10) : null;
    const targetSeq =
      parsedPos !== null && !Number.isNaN(parsedPos) && parsedPos >= 1 ? parsedPos : null;

    const newId = `${
      cp1AddModal.itemType === 'instrument' ? 'inst' : 'unit'
    }-${cp1AddModal.sectionId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const nextItems = insertProcessionItemAtPosition(
      state.items,
      {
        id: newId,
        sectionId: cp1AddModal.sectionId,
        name: cleanName,
        startCount: clampedCount,
        itemType: cp1AddModal.itemType,
      },
      targetSeq
    );

    const insertedNumbered = getNumberedProcessionItems(nextItems).find((i) => i.id === newId);
    const kindLabel = cp1AddModal.itemType === 'instrument' ? 'Instrument' : 'Unit';

    setIsApplyingOrderChange(true);
    try {
      await onUpdateProcessionAtCp1({
        nextItems,
        newlyAddedItem: { id: newId, count: clampedCount },
        summary: `Inserted ${kindLabel} "${cleanName}" (Count: ${clampedCount}) at #${
          insertedNumbered?.seqNumber ?? nextItems.length
        }`,
      });
      setCp1AddModal(null);
    } finally {
      setIsApplyingOrderChange(false);
    }
  };

  const handleConfirmCp1Edit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cp1EditModal || !onUpdateProcessionAtCp1) return;
    const cleanName = cp1EditModal.name.trim();
    const parsedCount = parseInt(cp1EditModal.countInput, 10);
    if (!cleanName || Number.isNaN(parsedCount) || parsedCount < 0) return;

    const clampedCount = Math.max(0, Math.min(9999, parsedCount));
    const parsedPos = parseInt(cp1EditModal.positionInput, 10);
    const targetSeq =
      !Number.isNaN(parsedPos) && parsedPos >= 1
        ? Math.max(1, Math.min(numberedItems.length, parsedPos))
        : cp1EditModal.item.seqNumber;

    let nextItems = state.items.map((it) =>
      it.id === cp1EditModal.item.id
        ? {
            ...it,
            name: cleanName,
            startCount: clampedCount,
            itemType: cp1EditModal.itemType,
          }
        : it
    );

    if (targetSeq !== cp1EditModal.item.seqNumber) {
      nextItems = moveProcessionItemToPosition(nextItems, cp1EditModal.item.id, targetSeq);
    }

    const parts: string[] = [];
    if (cleanName !== cp1EditModal.item.name) {
      parts.push(`renamed "${cp1EditModal.item.name}" → "${cleanName}"`);
    }
    if (clampedCount !== cp1EditModal.item.startCount) {
      parts.push(`baseline ${cp1EditModal.item.startCount} → ${clampedCount}`);
    }
    if (targetSeq !== cp1EditModal.item.seqNumber) {
      parts.push(`position #${cp1EditModal.item.seqNumber} → #${targetSeq}`);
    }
    if (cp1EditModal.itemType !== (cp1EditModal.item.itemType ?? 'unit')) {
      parts.push(`type → ${cp1EditModal.itemType}`);
    }

    setIsApplyingOrderChange(true);
    try {
      await onUpdateProcessionAtCp1({
        nextItems,
        syncCp1ItemCount:
          clampedCount !== cp1EditModal.item.startCount
            ? { id: cp1EditModal.item.id, count: clampedCount }
            : undefined,
        summary:
          parts.length > 0
            ? `Edited #${targetSeq} "${cleanName}" (${parts.join(', ')})`
            : `Updated #${targetSeq} "${cleanName}"`,
      });
      setCp1EditModal(null);
    } finally {
      setIsApplyingOrderChange(false);
    }
  };

  const handleConfirmCp1Delete = async () => {
    if (!cp1EditModal || !onUpdateProcessionAtCp1) return;
    setIsApplyingOrderChange(true);
    try {
      const nextItems = state.items.filter((it) => it.id !== cp1EditModal.item.id);
      await onUpdateProcessionAtCp1({
        nextItems,
        summary: `Removed #${cp1EditModal.item.seqNumber} "${cp1EditModal.item.name}" from procession list`,
      });
      setCp1EditModal(null);
    } finally {
      setIsApplyingOrderChange(false);
    }
  };

  const handleConfirmLockCp0 = async () => {
    if (numberedItems.length === 0) return;
    setIsLockingCp0(true);
    try {
      await onLockCp0(eventTitleDraft, cp0DraftItems);
      setShowLockCp0Modal(false);
    } finally {
      setIsLockingCp0(false);
    }
  };

  const handleSaveInlineLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = locInput.trim();
    if (!trimmed) return;
    setIsSavingLoc(true);
    try {
      await onConfirmLocation(activeCheckpoint, trimmed);
      setLocInput('');
      setIsAdminEditingLoc(false);
    } finally {
      setIsSavingLoc(false);
    }
  };

  /** Immediately save/update an item count to Firebase RTDB (remains editable until Final Checkpoint Confirm) */
  const handleInstantSubmitItem = async (itemId: string, count: number) => {
    const draftKey = getDraftKey(activeCheckpoint, itemId);
    setSavingItemIds((prev) => ({ ...prev, [itemId]: true }));
    try {
      await onSubmitItem(activeCheckpoint, itemId, count);
      setDraftCounts((prev) => {
        if (!(draftKey in prev)) return prev;
        const next = { ...prev };
        delete next[draftKey];
        return next;
      });
    } finally {
      setSavingItemIds((prev) => ({ ...prev, [itemId]: false }));
    }
  };

  const handleConfirmFinalize = async () => {
    setIsFinalizing(true);
    try {
      await onFinalizeCheckpoint(activeCheckpoint);
      setShowFinalizeModal(false);
    } finally {
      setIsFinalizing(false);
    }
  };

  const handleConfirmOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget || !onAdminOverrideItem) return;
    const parsed = parseInt(overrideTarget.valueInput, 10);
    if (Number.isNaN(parsed) || parsed < 0) return;
    setIsSavingOverride(true);
    try {
      await onAdminOverrideItem({
        checkpoint: activeCheckpoint,
        itemId: overrideTarget.item.id,
        newValue: parsed,
        note: overrideTarget.noteInput,
      });
      setOverrideTarget(null);
    } finally {
      setIsSavingOverride(false);
    }
  };

  const handleConfirmUnlockCp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAdminUnlockCheckpoint) return;
    setIsUnlockingCp(true);
    try {
      await onAdminUnlockCheckpoint(activeCheckpoint, unlockReason);
      setUnlockReason('');
      setShowUnlockCpModal(false);
    } finally {
      setIsUnlockingCp(false);
    }
  };

  const allUnitsSubmitted = stats.totalUnits > 0 && stats.pending === 0;

  return (
    <div className="space-y-2 pb-18">
      {/* 10-Checkpoint Selector Grid (CP 0 through CP 9) */}
      <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-2">
        <div className="grid grid-cols-5 gap-1">
          {ALL_CHECKPOINTS.map((cp) => {
            const isActive = cp === activeCheckpoint;
            const isMine =
              session.role === 'team' &&
              isTeamAssignedToCheckpoint(state.teams, session.teamId, cp);
            const hasAlert = (cpMismatchMap[cp] || 0) > 0;
            const isFin =
              cp === 0 ? state.cp0Locked : Boolean(state.checkpoints[String(cp)]?.isFinalized);

            return (
              <button
                key={cp}
                type="button"
                onClick={() => onSelectCheckpoint(cp)}
                className={`relative min-h-[38px] rounded-lg border px-1 py-1 flex flex-col items-center justify-center transition-all active:scale-95 cursor-pointer ${
                  isActive
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold ring-1 ring-amber-400'
                    : isMine
                    ? 'bg-amber-500/15 border-amber-500/55 text-amber-900 dark:text-amber-200 font-bold'
                    : cp === 9
                    ? 'bg-purple-500/10 border-purple-500/35 text-purple-800 dark:text-purple-300 font-semibold'
                    : 'bg-stone-50 dark:bg-[#182235] border-stone-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 font-semibold'
                }`}
              >
                <span className="font-mono-num text-[11px] leading-none flex items-center gap-0.5">
                  <span>CP{cp}</span>
                  {isFin && <Lock className="w-2.5 h-2.5 shrink-0" />}
                </span>
                <span
                  className={`text-[8.5px] leading-tight mt-0.5 truncate max-w-full ${
                    isActive
                      ? 'text-slate-900 font-bold'
                      : isMine
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {cp === 0 ? 'Base' : cp === 9 ? 'Return' : isMine ? 'Assigned' : 'View'}
                </span>
                {hasAlert && (
                  <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-red-600 text-white text-[9px] font-mono-num font-bold flex items-center justify-center">
                    {cpMismatchMap[cp]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Compact Active Checkpoint Info & Action Bar */}
      <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-2.5 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1 className="font-display font-extrabold text-fluid-title text-slate-900 dark:text-slate-50">
                {getCheckpointLabel(activeCheckpoint)}
              </h1>
              {activeCheckpoint > 0 && state.cp0Locked && (
                <span className="text-[11px] font-mono-num font-bold text-slate-500 dark:text-slate-400">
                  ({stats.submitted}/{stats.totalUnits})
                </span>
              )}
              {(activeCheckpoint === 0 ? state.cp0Locked : isCheckpointFinalized) && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-600 dark:text-slate-300 mt-0.5">
              <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700 dark:text-amber-400">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate max-w-[165px]">
                  {cpData?.location || 'Location not set'}
                </span>
                {isLocationLocked && (
                  <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0 ml-0.5" />
                )}
                {isAdmin && isLocationLocked && !isAdminEditingLoc && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocInput(cpData?.location || '');
                      setIsAdminEditingLoc(true);
                    }}
                    aria-label="Admin edit location"
                    className="ml-1 p-0.5 rounded text-amber-600 dark:text-amber-400 hover:bg-amber-500/15 cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5">
                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                {cpData?.lastUpdatedBy ? (
                  <span>
                    {cpData.lastUpdatedBy} ({formatTimeOnly(cpData.lastUpdatedAt)})
                  </span>
                ) : (
                  <span>No entries yet</span>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isAdmin && (activeCheckpoint === 0 ? state.cp0Locked : isCheckpointFinalized) && (
              <button
                type="button"
                onClick={() => setShowUnlockCpModal(true)}
                className="min-h-[34px] px-2 rounded-lg border border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold text-[10.5px] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Unlock className="w-3 h-3 shrink-0" />
                <span>Unlock</span>
              </button>
            )}
            {onOpenPreviousCheckpoints && activeCheckpoint > 0 && state.cp0Locked && (
              <button
                type="button"
                onClick={onOpenPreviousCheckpoints}
                className="min-h-[34px] px-2 rounded-lg bg-slate-900 dark:bg-[#1e2b45] border border-slate-700 text-white font-display font-bold text-[10.5px] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <History className="w-3 h-3 text-amber-400 shrink-0" />
                <span>Prev</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Manual Location Entry: shown ONCE if not yet locked (or when Admin edits location) */}
        {((isAssignedToActive &&
          !(activeCheckpoint === 0 ? state.cp0Locked : isCheckpointFinalized) &&
          !isLocationLocked) ||
          (isAdmin && isAdminEditingLoc)) && (
          <form
            onSubmit={handleSaveInlineLocation}
            className="p-2 rounded-lg border border-amber-500/60 bg-amber-50 dark:bg-amber-500/10 flex items-center gap-1.5"
          >
            <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <input
              type="text"
              maxLength={60}
              value={locInput}
              onChange={(e) => setLocInput(e.target.value)}
              placeholder={`Enter manual CP ${activeCheckpoint} location (locks once saved)...`}
              className="flex-1 min-w-0 min-h-[34px] px-2 rounded-md border border-stone-300 dark:border-slate-700 bg-white dark:bg-[#0e1524] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={isSavingLoc || !locInput.trim()}
              className="min-h-[34px] px-2.5 rounded-md bg-amber-500 text-slate-950 font-bold text-xs disabled:opacity-40 shrink-0 cursor-pointer"
            >
              {isAdminEditingLoc ? 'Save' : 'Lock'}
            </button>
            {isAdminEditingLoc && (
              <button
                type="button"
                onClick={() => {
                  setIsAdminEditingLoc(false);
                  setLocInput('');
                }}
                className="min-h-[34px] px-2 rounded-md border border-stone-300 dark:border-slate-700 text-xs font-bold shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>
        )}

        {/* View-Only Banner for Unassigned Checkpoints */}
        {!isAssignedToActive && (
          <div className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 text-[11px] text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              View-Only · Assigned to:{' '}
              <strong>
                {assignedTeamsForActive.length > 0
                  ? assignedTeamsForActive.map((t) => t.teamName).join(', ')
                  : 'Secret Admin'}
              </strong>
            </span>
          </div>
        )}

        {/* CP 9 Final Return Banner */}
        {activeCheckpoint === 9 && state.cp0Locked && !isCheckpointFinalized && (
          <div className="px-2.5 py-1.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-300 dark:border-purple-700/70 text-[11px] text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
            <Flag className="w-3.5 h-3.5 shrink-0" />
            <span>
              Final Temple Return: Submit &amp; Finally Confirm CP 9 to unlock PDF Final Report export.
            </span>
          </div>
        )}

        {/* Finalized Checkpoint Locked Banner */}
        {activeCheckpoint > 0 && isCheckpointFinalized && (
          <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-400/70 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Finally Confirmed &amp; Locked by {cpData?.finalizedBy} at{' '}
              {formatTimeOnly(cpData?.finalizedAt)}.
              {isAdmin ? ' (Admin can override items or unlock.)' : ' Locked against edits.'}
            </span>
          </div>
        )}

        {/* Filter Bar (CP 1–9 when CP 0 is locked) */}
        {activeCheckpoint > 0 && state.cp0Locked && (
          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-stone-100 dark:bg-[#0e1524]">
            {(
              [
                { id: 'all', label: `All ${stats.totalUnits}` },
                { id: 'pending', label: `Wait ${stats.pending}` },
                { id: 'mismatches', label: `Diff ${stats.mismatches}` },
                { id: 'submitted', label: `Done ${stats.submitted}` },
              ] as { id: FilterMode; label: string }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[30px] px-1 rounded-md text-[10.5px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? tab.id === 'mismatches' && stats.mismatches > 0
                        ? 'bg-red-600 text-white'
                        : 'bg-white dark:bg-[#1c2840] text-slate-900 dark:text-white shadow-xs'
                      : tab.id === 'mismatches' && stats.mismatches > 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* CASE A: CP 0 INITIAL BASELINE EDITOR (BEFORE CP 0 IS LOCKED) */}
      {activeCheckpoint === 0 && !state.cp0Locked && (
        <div className="space-y-2.5">
          {!isAssignedToActive ? (
            <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-4 text-center space-y-1.5">
              <Lock className="w-6 h-6 mx-auto text-amber-500" />
              <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                Checkpoint 0 Locked at 0
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Waiting for Secret Admin or the CP 0 assigned team to enter and lock the initial
                Perahera Pelagasma counts.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-2.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Event Title"
                    value={eventTitleDraft}
                    onChange={(e) => commitCp0Draft(e.target.value, cp0DraftItems)}
                    placeholder="Perahera Event Title"
                    className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <span className="font-mono-num text-xs font-extrabold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                    {numberedItems.length}u · {stats.totalBaseline}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Auto-saved live to database on every Add / Edit
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-normal">
                    Locks only on Confirm below
                  </span>
                </div>
              </div>

              {PROCESSION_SECTIONS.map((section) => {
                const sectionItems = numberedItems.filter((i) => i.sectionId === section.id);
                const sectionSum = sectionItems.reduce((s, i) => s + i.startCount, 0);

                return (
                  <section
                    key={section.id}
                    className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] overflow-hidden"
                  >
                    <div
                      className={`px-2.5 py-1.5 flex items-center justify-between gap-2 border-b ${section.bannerClass}`}
                    >
                      <h2 className="font-display font-extrabold text-xs tracking-tight truncate">
                        {section.name}
                      </h2>
                      <span className="font-mono-num text-[10.5px] font-bold shrink-0">
                        {sectionItems.length}u · {sectionSum}
                      </span>
                    </div>

                    <div className="divide-y divide-stone-200 dark:divide-slate-800/80">
                      {sectionItems.map((item) => {
                        const isInst = isInstrumentItem(item);
                        return (
                          <div
                            key={item.id}
                            className="px-2 py-1.5 flex items-center justify-between gap-1.5"
                          >
                            {/* Tappable sequence # button for direct cascading position move */}
                            <button
                              type="button"
                              onClick={() =>
                                setMoveModalTarget({
                                  mode: 'cp0',
                                  item,
                                  targetPosInput: String(item.seqNumber),
                                })
                              }
                              title="Tap to move to another sequence number"
                              aria-label={`Move #${item.seqNumber} ${item.name}`}
                              className="font-mono-num font-bold text-[11px] min-w-[34px] min-h-[34px] px-1 rounded-md border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 flex items-center justify-center gap-0.5 shrink-0 active:scale-95 transition-transform cursor-pointer"
                            >
                              <span>{item.seqNumber}</span>
                              <ArrowUpDown className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            </button>

                            <div className="flex-1 min-w-0 space-y-0.5">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) =>
                                  handleUpdateCp0Item(item.id, { name: e.target.value })
                                }
                                className="w-full min-h-[34px] px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs font-medium text-slate-900 dark:text-slate-100"
                              />
                              {isInst && (
                                <div className="flex items-center gap-1 pl-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                  <Music2 className="w-2.5 h-2.5 shrink-0" />
                                  <span>Instrument · වාද්‍ය භාණ්ඩ</span>
                                </div>
                              )}
                            </div>

                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={9999}
                              value={item.startCount}
                              onChange={(e) => {
                                const p = parseInt(e.target.value, 10);
                                handleUpdateCp0Item(item.id, {
                                  startCount: Number.isNaN(p) ? 1 : Math.max(1, Math.min(9999, p)),
                                });
                              }}
                              className="w-12 min-h-[34px] text-center font-mono-num font-bold text-xs rounded-md border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524]"
                            />

                            <button
                              type="button"
                              onClick={() => handleDeleteCp0Item(item.id)}
                              aria-label="Remove"
                              className="min-h-[34px] min-w-[30px] rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Add Unit or Instrument Row (with optional exact # position for cascading insert) */}
                    <div className="p-2 bg-stone-50 dark:bg-[#0e1524] border-t border-stone-200 dark:border-slate-800 space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newUnitNames[section.id]}
                          onChange={(e) =>
                            setNewUnitNames((prev) => ({ ...prev, [section.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCp0Item(section.id, 'unit');
                            }
                          }}
                          placeholder={`Name / වාද්‍ය භාණ්ඩ (${section.shortName})...`}
                          className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-[#141d2f] text-xs text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={9999}
                          aria-label="Count"
                          title="Starting count"
                          value={newUnitCounts[section.id]}
                          onChange={(e) => {
                            const p = parseInt(e.target.value, 10);
                            setNewUnitCounts((prev) => ({
                              ...prev,
                              [section.id]: Number.isNaN(p) ? 1 : Math.max(1, Math.min(9999, p)),
                            }));
                          }}
                          className="w-13 min-h-[38px] text-center font-mono-num font-bold text-xs rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-[#141d2f]"
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={numberedItems.length + 1}
                          aria-label="Insert at position number"
                          title="Optional position # (e.g. 15 shifts old 15 to 16)"
                          placeholder="#Pos"
                          value={newUnitPositions[section.id]}
                          onChange={(e) =>
                            setNewUnitPositions((prev) => ({
                              ...prev,
                              [section.id]: e.target.value,
                            }))
                          }
                          className="w-13 min-h-[38px] text-center font-mono-num font-bold text-xs rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-[#141d2f] placeholder:text-slate-400"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAddCp0Item(section.id, 'unit')}
                          disabled={!newUnitNames[section.id].trim()}
                          className="min-h-[38px] px-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-bold text-xs flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>Add Unit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddCp0Item(section.id, 'instrument')}
                          disabled={!newUnitNames[section.id].trim()}
                          className="min-h-[38px] px-2.5 rounded-lg border border-indigo-500/60 bg-indigo-50 dark:bg-indigo-950/45 text-indigo-800 dark:text-indigo-200 font-bold text-xs flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
                        >
                          <Music2 className="w-3.5 h-3.5 shrink-0" />
                          <span>+ Instrument</span>
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}

              <button
                type="button"
                disabled={numberedItems.length === 0}
                onClick={() => setShowLockCp0Modal(true)}
                className="w-full min-h-[46px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Confirm &amp; Lock CP 0 Baseline ({numberedItems.length} Units)</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* CASE B: ROUTE CP 1–9 BEFORE CP 0 IS LOCKED */}
      {activeCheckpoint > 0 && !state.cp0Locked && (
        <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-5 text-center space-y-2.5">
          <Lock className="w-7 h-7 mx-auto text-amber-500" />
          <h2 className="font-display font-extrabold text-sm text-slate-900 dark:text-slate-100">
            Waiting for Checkpoint 0 Baseline
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Checkpoint {activeCheckpoint} unlocks automatically as soon as Checkpoint 0 initial
            counts are locked.
          </p>
          <button
            type="button"
            onClick={() => onSelectCheckpoint(0)}
            className="min-h-[40px] px-4 rounded-xl bg-amber-500 text-slate-950 font-display font-bold text-xs cursor-pointer"
          >
            View Checkpoint 0
          </button>
        </div>
      )}

      {/* CASE C: LOCKED CP 0 VIEW OR LIVE CP 1–9 TRACKING LIST */}
      {state.cp0Locked && (
        <div className="space-y-2">
          {/* CP 1 Order Adjustment & Instrument Bar (CP 1 Assigned Team & Secret Admin before CP 1 locks) */}
          {canManageCp1Order && (
            <section className="rounded-xl border border-amber-500/50 bg-amber-50/75 dark:bg-amber-950/25 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold text-amber-900 dark:text-amber-200 leading-snug">
                  CP 1 Order &amp; List Manager · Tap any <strong>#</strong> to move position or{' '}
                  <strong>Edit</strong> to adjust (syncs to CP 0 baseline)
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setCp1AddModal({
                      itemType: 'unit',
                      sectionId: 'dhathu',
                      name: '',
                      countInput: '1',
                      positionInput: '',
                    })
                  }
                  className="min-h-[40px] px-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-display font-extrabold text-xs flex items-center justify-center gap-1 active:scale-95 transition-transform cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Insert Unit</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCp1AddModal({
                      itemType: 'instrument',
                      sectionId: 'dhathu',
                      name: '',
                      countInput: '1',
                      positionInput: '',
                    })
                  }
                  className="min-h-[40px] px-2.5 rounded-lg border border-indigo-500/65 bg-indigo-50 dark:bg-indigo-950/55 text-indigo-900 dark:text-indigo-200 font-display font-extrabold text-xs flex items-center justify-center gap-1 active:scale-95 transition-transform cursor-pointer"
                >
                  <Music2 className="w-3.5 h-3.5 shrink-0" />
                  <span>+ Instrument</span>
                </button>
              </div>
            </section>
          )}

          {PROCESSION_SECTIONS.map((section) => {
            const sectionItems = numberedItems.filter((item) => item.sectionId === section.id);
            const filteredItems = sectionItems.filter((item) => {
              if (activeCheckpoint === 0) return true;
              const cmp = compareCheckpointItem(state, activeCheckpoint, item);
              if (filter === 'pending') return cmp.status === 'pending';
              if (filter === 'mismatches') return cmp.status === 'missing' || cmp.status === 'extra';
              if (filter === 'submitted') return cmp.status !== 'pending';
              return true;
            });

            if (activeCheckpoint > 0 && filter !== 'all' && filteredItems.length === 0) return null;

            const sectionSubmittedSum = sectionItems.reduce((sum, item) => {
              if (activeCheckpoint === 0) return sum + item.startCount;
              const rec = cpData?.submittedItems?.[item.id];
              return sum + (rec ? rec.count : 0);
            }, 0);
            const sectionBaselineSum = sectionItems.reduce((sum, item) => sum + item.startCount, 0);

            return (
              <section
                key={section.id}
                className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] overflow-hidden"
              >
                {/* Unnumbered High-Visibility Colour Section Banner */}
                <div
                  className={`px-2.5 py-1.5 flex items-center justify-between gap-2 border-b ${section.bannerClass}`}
                >
                  <h2 className="font-display font-extrabold text-xs tracking-tight truncate">
                    {section.name}
                  </h2>
                  <span className="font-mono-num text-[10.5px] font-bold whitespace-nowrap shrink-0">
                    {activeCheckpoint === 0
                      ? `Base: ${sectionBaselineSum}`
                      : `${sectionSubmittedSum} / ${sectionBaselineSum}`}
                  </span>
                </div>

                {/* Continuous Numbered Items */}
                <div className="divide-y divide-stone-200 dark:divide-slate-800/80">
                  {filteredItems.map((item) => {
                    const submittedRecord = cpData?.submittedItems?.[item.id];
                    const isItemSubmitted =
                      activeCheckpoint === 0 ? true : Boolean(submittedRecord);
                    // Items lock ONLY at CP 0 or once the entire checkpoint is Finally Confirmed!
                    const isRowLocked = activeCheckpoint === 0 || isCheckpointFinalized;

                    const editableValue = getEditableCount(item);
                    const isValueModified =
                      Boolean(submittedRecord) && editableValue !== submittedRecord!.count;
                    const isSavingThisItem = Boolean(savingItemIds[item.id]);

                    const displayComparison =
                      activeCheckpoint === 0
                        ? compareCountAgainstBaseline(item.startCount, item.startCount)
                        : canEditRouteCp
                        ? compareCountAgainstBaseline(editableValue, item.startCount)
                        : isItemSubmitted && submittedRecord
                        ? compareCountAgainstBaseline(submittedRecord.count, item.startCount)
                        : compareCountAgainstBaseline(null, item.startCount);

                    const rowBgClass =
                      activeCheckpoint === 0
                        ? 'bg-transparent'
                        : displayComparison.status === 'missing'
                        ? 'bg-red-50/95 dark:bg-red-950/45'
                        : displayComparison.status === 'extra'
                        ? 'bg-yellow-50/95 dark:bg-yellow-950/40'
                        : isItemSubmitted && displayComparison.status === 'matched'
                        ? 'bg-emerald-50/75 dark:bg-emerald-950/30'
                        : 'bg-transparent';

                    const seqBadgeClass =
                      activeCheckpoint === 0
                        ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                        : displayComparison.status === 'missing'
                        ? 'bg-red-600 text-white'
                        : displayComparison.status === 'extra'
                        ? 'bg-yellow-400 text-slate-950'
                        : isItemSubmitted && displayComparison.status === 'matched'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100';

                    return (
                      <div
                        key={item.id}
                        className={`px-2 py-1.5 transition-colors duration-150 ${rowBgClass}`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          {/* Left: Continuous # + Name + CP 0 Baseline + Instrument Tag + Status */}
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {canManageCp1Order ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setMoveModalTarget({
                                    mode: 'cp1',
                                    item,
                                    targetPosInput: String(item.seqNumber),
                                  })
                                }
                                title="Tap to change sequence number"
                                aria-label={`Move #${item.seqNumber} ${item.name}`}
                                className={`font-mono-num font-bold text-[11px] min-w-[32px] min-h-[30px] px-1 rounded-md flex items-center justify-center gap-0.5 shrink-0 active:scale-95 transition-transform cursor-pointer ${seqBadgeClass}`}
                              >
                                <span>{item.seqNumber}</span>
                                <ArrowUpDown className="w-2.5 h-2.5 opacity-80 shrink-0" />
                              </button>
                            ) : (
                              <span
                                className={`font-mono-num font-bold text-[11px] min-w-[24px] h-[24px] px-1 rounded-md flex items-center justify-center shrink-0 ${seqBadgeClass}`}
                              >
                                {item.seqNumber}
                              </span>
                            )}

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1 min-w-0">
                                <span className="font-semibold text-fluid-item text-slate-900 dark:text-slate-50 truncate">
                                  {item.name}
                                </span>
                                {canManageCp1Order && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCp1EditModal({
                                        item,
                                        name: item.name,
                                        itemType: item.itemType === 'instrument' ? 'instrument' : 'unit',
                                        countInput: String(item.startCount),
                                        positionInput: String(item.seqNumber),
                                        confirmDelete: false,
                                      })
                                    }
                                    aria-label={`Edit ${item.name}`}
                                    className="p-1 rounded text-amber-700 dark:text-amber-400 hover:bg-amber-500/15 shrink-0 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1 text-[10px] leading-tight mt-0.5 flex-wrap">
                                <span className="font-mono-num text-slate-500 dark:text-slate-400">
                                  CP0:{' '}
                                  <strong className="text-slate-700 dark:text-slate-200">
                                    {item.startCount}
                                  </strong>
                                </span>

                                {isInstrumentItem(item) && (
                                  <span className="inline-flex items-center gap-0.5 font-bold text-indigo-700 dark:text-indigo-300">
                                    · <Music2 className="w-2.5 h-2.5 shrink-0" />
                                    <span>Instrument</span>
                                  </span>
                                )}

                                {activeCheckpoint > 0 && displayComparison.status === 'missing' && (
                                  <span className="inline-flex items-center gap-0.5 font-mono-num font-extrabold text-red-700 dark:text-red-300">
                                    <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                    {formatVariance(displayComparison.variance)}
                                  </span>
                                )}

                                {activeCheckpoint > 0 && displayComparison.status === 'extra' && (
                                  <span className="inline-flex items-center gap-0.5 font-mono-num font-extrabold text-yellow-800 dark:text-yellow-300">
                                    <TrendingUp className="w-2.5 h-2.5 shrink-0" />
                                    {formatVariance(displayComparison.variance)}
                                  </span>
                                )}

                                {activeCheckpoint > 0 &&
                                  isItemSubmitted &&
                                  displayComparison.status === 'matched' && (
                                    <span className="inline-flex items-center gap-0.5 font-bold text-emerald-700 dark:text-emerald-400">
                                      <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                      OK
                                    </span>
                                  )}

                                {submittedRecord && activeCheckpoint > 0 && (
                                  <span className="font-mono-num text-slate-500 dark:text-slate-400">
                                    · {formatTimeOnly(submittedRecord.submittedAt)}
                                  </span>
                                )}

                                {submittedRecord?.overriddenByAdmin && (
                                  <span className="font-bold text-amber-700 dark:text-amber-400">
                                    · Admin Fixed
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Right: Locked Badge (CP 0 or Finalized CP) OR Editable Live-Saving Stepper + Instant Submit */}
                          {isRowLocked ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <div
                                className={`min-h-[32px] px-2 rounded-lg border font-mono-num font-extrabold text-xs flex items-center gap-1 ${
                                  activeCheckpoint === 0
                                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                                    : !isItemSubmitted
                                    ? 'border-stone-200 dark:border-slate-700 text-slate-400'
                                    : displayComparison.status === 'missing'
                                    ? 'border-red-500 bg-red-100 dark:bg-red-950/80 text-red-900 dark:text-red-100'
                                    : displayComparison.status === 'extra'
                                    ? 'border-yellow-500 bg-yellow-100 dark:bg-yellow-950/80 text-yellow-950 dark:text-yellow-100'
                                    : 'border-emerald-500/70 bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-100'
                                }`}
                              >
                                <span>
                                  {activeCheckpoint === 0
                                    ? item.startCount
                                    : submittedRecord
                                    ? submittedRecord.count
                                    : '—'}
                                </span>
                                <Lock className="w-2.5 h-2.5 opacity-75" />
                              </div>

                              {/* Exclusive Secret Admin Edit/Override Control */}
                              {isAdmin && onAdminOverrideItem && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOverrideTarget({
                                      item,
                                      valueInput: String(
                                        activeCheckpoint === 0
                                          ? item.startCount
                                          : submittedRecord
                                          ? submittedRecord.count
                                          : item.startCount
                                      ),
                                      noteInput: '',
                                    })
                                  }
                                  aria-label={`Admin override ${item.name}`}
                                  className="min-h-[32px] min-w-[32px] rounded-lg border border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300 flex items-center justify-center cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : canEditRouteCp ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={editableValue <= 0 || isSavingThisItem}
                                onClick={() => setEditableCount(item.id, editableValue - 1)}
                                aria-label={`Decrease ${item.name}`}
                                className="min-h-[36px] min-w-[34px] rounded-lg border border-stone-300 dark:border-slate-600 bg-stone-100 dark:bg-[#1c2840] disabled:opacity-35 text-slate-900 dark:text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                              </button>

                              <button
                                type="button"
                                disabled={isSavingThisItem}
                                onClick={() =>
                                  setKeypadItem({ item, inputValue: String(editableValue) })
                                }
                                aria-label={`Type count for ${item.name}`}
                                className={`min-h-[36px] min-w-[40px] px-1 rounded-lg border-2 font-mono-num font-extrabold text-fluid-count flex items-center justify-center cursor-pointer ${
                                  displayComparison.status === 'missing'
                                    ? 'border-red-500 bg-red-100 dark:bg-red-950/80 text-red-900 dark:text-red-100'
                                    : displayComparison.status === 'extra'
                                    ? 'border-yellow-500 bg-yellow-100 dark:bg-yellow-950/80 text-yellow-950 dark:text-yellow-100'
                                    : isItemSubmitted && !isValueModified
                                    ? 'border-emerald-500/75 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-100'
                                    : 'border-stone-300 dark:border-slate-600 bg-stone-50 dark:bg-[#0e1524] text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {editableValue}
                              </button>

                              <button
                                type="button"
                                disabled={isSavingThisItem}
                                onClick={() => setEditableCount(item.id, editableValue + 1)}
                                aria-label={`Increase ${item.name}`}
                                className="min-h-[36px] min-w-[34px] rounded-lg border border-stone-300 dark:border-slate-600 bg-stone-100 dark:bg-[#1c2840] text-slate-900 dark:text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                              </button>

                              <button
                                type="button"
                                disabled={isSavingThisItem}
                                onClick={() => handleInstantSubmitItem(item.id, editableValue)}
                                className={`min-h-[36px] min-w-[66px] px-2 rounded-lg font-display font-extrabold text-[11px] flex items-center justify-center gap-0.5 active:scale-95 transition-all cursor-pointer ${
                                  isItemSubmitted && !isValueModified
                                    ? 'border border-emerald-500/70 bg-emerald-600/15 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                }`}
                              >
                                <Check className="w-3 h-3 stroke-[3] shrink-0" />
                                <span>
                                  {isSavingThisItem
                                    ? '...'
                                    : isItemSubmitted && !isValueModified
                                    ? 'Saved'
                                    : isValueModified
                                    ? 'Update'
                                    : 'Submit'}
                                </span>
                              </button>
                            </div>
                          ) : isItemSubmitted && submittedRecord ? (
                            <div
                              className={`min-h-[32px] px-2.5 rounded-lg border font-mono-num font-extrabold text-xs flex items-center gap-1 shrink-0 ${
                                displayComparison.status === 'missing'
                                  ? 'border-red-500 bg-red-100 dark:bg-red-950/80 text-red-900 dark:text-red-100'
                                  : displayComparison.status === 'extra'
                                  ? 'border-yellow-500 bg-yellow-100 dark:bg-yellow-950/80 text-yellow-950 dark:text-yellow-100'
                                  : 'border-emerald-500/70 bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-100'
                              }`}
                            >
                              <span>{submittedRecord.count}</span>
                            </div>
                          ) : (
                            <span className="font-mono-num text-[11px] text-slate-400 dark:text-slate-500 px-1.5 shrink-0">
                              Pending
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {activeCheckpoint > 0 &&
            filter !== 'all' &&
            ((filter === 'mismatches' && stats.mismatches === 0) ||
              (filter === 'pending' && stats.pending === 0) ||
              (filter === 'submitted' && stats.submitted === 0)) && (
              <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-4 text-center space-y-2">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  No units match this filter.
                </p>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="min-h-[34px] px-3 rounded-lg bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
                >
                  Show All Units
                </button>
              </div>
            )}

          {/* Final Checkpoint Lock: Locks the entire checkpoint once all procession units pass */}
          {canEditRouteCp && (
            <section
              className={`rounded-xl border p-2.5 space-y-2 ${
                allUnitsSubmitted
                  ? 'border-emerald-500/70 bg-emerald-50 dark:bg-emerald-950/35'
                  : 'border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                  Finally Confirm &amp; Lock{' '}
                  {activeCheckpoint === 9 ? 'CP 9 (Temple Return)' : `CP ${activeCheckpoint}`}
                </span>
                <span className="font-mono-num font-bold text-amber-700 dark:text-amber-400">
                  {stats.submitted}/{stats.totalUnits} saved live
                </span>
              </div>
              <p className="text-[10.5px] text-slate-600 dark:text-slate-300">
                {allUnitsSubmitted
                  ? activeCheckpoint === 9
                    ? 'All units are saved live! Once the entire procession has finished, tap below to permanently lock CP 9 and unlock Final Report PDF export.'
                    : `All ${stats.totalUnits} units are saved live. You can still update any count above until you tap below to permanently lock Checkpoint ${activeCheckpoint}.`
                  : `Every Submit saves live to the database right away. Submit the remaining ${stats.pending} unit(s) above, then confirm below to lock this checkpoint.`}
              </p>
              <button
                type="button"
                disabled={!allUnitsSubmitted}
                onClick={() => setShowFinalizeModal(true)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-display font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {activeCheckpoint === 9
                    ? 'Finally Confirm CP 9 & Unlock PDF Report'
                    : `Finally Confirm & Lock CP ${activeCheckpoint}`}
                </span>
              </button>
            </section>
          )}
        </div>
      )}

      {/* CONFIRM GUARD: Lock CP 0 Baseline */}
      {showLockCp0Modal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#121a2b] p-4 space-y-3.5 pb-safe">
            <div className="space-y-1">
              <h2 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-50">
                Confirm &amp; Lock Checkpoint 0 Baseline?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                <strong className="font-mono-num">{numberedItems.length}</strong> units (Total:{' '}
                <strong className="font-mono-num">{stats.totalBaseline}</strong>) will lock as the
                fixed procession order (Perahera Pelagasma). Every checkpoint CP 1–9 will compare
                against these counts.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isLockingCp0}
                onClick={() => setShowLockCp0Modal(false)}
                className="min-h-[44px] rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLockingCp0}
                onClick={handleConfirmLockCp0}
                className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-display font-extrabold text-xs cursor-pointer"
              >
                {isLockingCp0 ? 'Locking...' : 'Confirm & Lock CP 0'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM GUARD: Final Checkpoint Lock */}
      {showFinalizeModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#121a2b] p-4 space-y-3 pb-safe">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-50">
                  Finally Confirm Checkpoint {activeCheckpoint}?
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Location: <strong>{cpData?.location || `CP ${activeCheckpoint}`}</strong> · Total:{' '}
                  <strong className="font-mono-num">{stats.totalSubmittedCount}</strong> vs CP 0{' '}
                  <strong className="font-mono-num">{stats.totalBaseline}</strong>. Once finally
                  confirmed, teams can no longer edit anything in Checkpoint {activeCheckpoint}.
                  {activeCheckpoint === 9 && ' This also unlocks Final Report PDF export.'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isFinalizing}
                onClick={() => setShowFinalizeModal(false)}
                className="min-h-[44px] rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isFinalizing}
                onClick={handleConfirmFinalize}
                className="min-h-[44px] rounded-xl bg-emerald-600 text-white font-display font-extrabold text-xs cursor-pointer"
              >
                {isFinalizing ? 'Locking...' : 'Finally Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECRET ADMIN ONLY: Override Locked Item Modal */}
      {overrideTarget && isAdmin && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmOverride}
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-amber-500/60 bg-white dark:bg-[#121a2b] p-4 space-y-3 pb-safe"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400">
                  SECRET ADMIN OVERRIDE · CP {activeCheckpoint}
                </div>
                <h2 className="font-display font-extrabold text-sm text-slate-900 dark:text-slate-50">
                  #{overrideTarget.item.seqNumber} {overrideTarget.item.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Corrected Count
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={9999}
                  autoFocus
                  required
                  value={overrideTarget.valueInput}
                  onChange={(e) =>
                    setOverrideTarget((prev) =>
                      prev ? { ...prev, valueInput: e.target.value } : null
                    )
                  }
                  className="w-full min-h-[46px] text-center font-mono-num font-extrabold text-xl rounded-xl border-2 border-amber-500 bg-stone-50 dark:bg-[#0e1524]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Override Reason (Logged in Audit Trail)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={overrideTarget.noteInput}
                  onChange={(e) =>
                    setOverrideTarget((prev) =>
                      prev ? { ...prev, noteInput: e.target.value } : null
                    )
                  }
                  placeholder="e.g., Volunteer mistapped count"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isSavingOverride}
                onClick={() => setOverrideTarget(null)}
                className="min-h-[44px] rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingOverride}
                className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-display font-extrabold text-xs cursor-pointer"
              >
                {isSavingOverride ? 'Saving...' : 'Save Override'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SECRET ADMIN ONLY: Unlock Finalized Checkpoint Modal */}
      {showUnlockCpModal && isAdmin && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmUnlockCp}
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-amber-500/60 bg-white dark:bg-[#121a2b] p-4 space-y-3 pb-safe"
          >
            <div>
              <div className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400">
                SECRET ADMIN UNLOCK
              </div>
              <h2 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-50">
                Unlock Checkpoint {activeCheckpoint}?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                This reopens Checkpoint {activeCheckpoint} and records an Admin Unlock entry in the
                Audit Trail.
              </p>
            </div>

            <input
              type="text"
              maxLength={80}
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
              placeholder="Reason for unlocking (recorded in audit log)"
              className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs"
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isUnlockingCp}
                onClick={() => setShowUnlockCpModal(false)}
                className="min-h-[44px] rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUnlockingCp}
                className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-display font-extrabold text-xs cursor-pointer"
              >
                {isUnlockingCp ? 'Unlocking...' : 'Confirm Unlock'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MANUAL NUMBER KEYPAD MODAL */}
      {keypadItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseInt(keypadItem.inputValue, 10);
              if (!Number.isNaN(parsed) && parsed >= 0) {
                setEditableCount(keypadItem.item.id, parsed);
              }
              setKeypadItem(null);
            }}
            className="w-full max-w-xs rounded-t-2xl sm:rounded-2xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#121a2b] p-4 space-y-3 pb-safe"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                  #{keypadItem.item.seqNumber} · CP 0: {keypadItem.item.startCount}
                </div>
                <h2 className="font-display font-bold text-sm text-slate-900 dark:text-slate-50">
                  {keypadItem.item.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setKeypadItem(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={9999}
              autoFocus
              value={keypadItem.inputValue}
              onChange={(e) =>
                setKeypadItem((prev) => (prev ? { ...prev, inputValue: e.target.value } : null))
              }
              className="w-full min-h-[48px] text-center font-mono-num font-extrabold text-xl rounded-xl border-2 border-amber-500 bg-stone-50 dark:bg-[#0e1524] text-slate-900 dark:text-white focus:outline-none"
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditableCount(keypadItem.item.id, keypadItem.item.startCount);
                  setKeypadItem(null);
                }}
                className="min-h-[42px] rounded-xl border border-emerald-500/60 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-bold text-xs cursor-pointer"
              >
                Set CP 0 ({keypadItem.item.startCount})
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-amber-500 text-slate-950 font-display font-extrabold text-xs cursor-pointer"
              >
                Apply
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CASCADING POSITION-NUMBER MOVE MODAL (CP 0 & Unlocked CP 1) */}
      {moveModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmMovePosition}
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-amber-500/60 bg-white dark:bg-[#121a2b] p-4 space-y-3 pb-safe"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400">
                  MOVE SEQUENCE POSITION · CURRENTLY #{moveModalTarget.item.seqNumber}
                </div>
                <h2 className="font-display font-extrabold text-sm text-slate-900 dark:text-slate-50">
                  {moveModalTarget.item.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMoveModalTarget(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                New Position # (1 to {numberedItems.length})
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={numberedItems.length}
                autoFocus
                required
                value={moveModalTarget.targetPosInput}
                onChange={(e) =>
                  setMoveModalTarget((prev) =>
                    prev ? { ...prev, targetPosInput: e.target.value } : null
                  )
                }
                className="w-full min-h-[48px] text-center font-mono-num font-extrabold text-xl rounded-xl border-2 border-amber-500 bg-stone-50 dark:bg-[#0e1524] text-slate-900 dark:text-white focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Existing items at and below this number automatically shift down (e.g. #15 → #16)
                with no overwrites.
                {moveModalTarget.mode === 'cp1' && ' Syncs live to CP 0 baseline.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isApplyingOrderChange}
                onClick={() => setMoveModalTarget(null)}
                className="min-h-[44px] rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isApplyingOrderChange}
                className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-display font-extrabold text-xs cursor-pointer"
              >
                {isApplyingOrderChange ? 'Moving...' : 'Move Position'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CP 1 INSERT UNIT OR INSTRUMENT MODAL (Cascading # Insert + Syncs to CP 0 Baseline) */}
      {cp1AddModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmCp1Add}
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-amber-500/60 bg-white dark:bg-[#121a2b] p-4 space-y-3 pb-safe"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400">
                  CP 1 INSERT · SYNCS TO CP 0 BASELINE
                </div>
                <h2 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-50 flex items-center gap-1.5">
                  {cp1AddModal.itemType === 'instrument' && (
                    <Music2 className="w-4 h-4 text-indigo-500 shrink-0" />
                  )}
                  <span>
                    {cp1AddModal.itemType === 'instrument'
                      ? 'Add Instrument (වාද්‍ය භාණ්ඩ)'
                      : 'Insert Procession Unit'}
                  </span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCp1AddModal(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Perahera Section
                </label>
                <select
                  value={cp1AddModal.sectionId}
                  onChange={(e) =>
                    setCp1AddModal((prev) =>
                      prev ? { ...prev, sectionId: e.target.value as SectionId } : null
                    )
                  }
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs font-semibold"
                >
                  {PROCESSION_SECTIONS.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {cp1AddModal.itemType === 'instrument'
                    ? 'Instrument Description (හේවිසි / බෙර / දවුල් / මූලම්)'
                    : 'Unit Name / Description'}
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  maxLength={80}
                  value={cp1AddModal.name}
                  onChange={(e) =>
                    setCp1AddModal((prev) => (prev ? { ...prev, name: e.target.value } : null))
                  }
                  placeholder={
                    cp1AddModal.itemType === 'instrument'
                      ? 'e.g., හේවිසි / දවුල් / තම්මැට්ටම්'
                      : 'e.g., වෙස් නැටුම් කණ්ඩායම'
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Count (CP 0 &amp; CP 1)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={9999}
                    required
                    value={cp1AddModal.countInput}
                    onChange={(e) =>
                      setCp1AddModal((prev) =>
                        prev ? { ...prev, countInput: e.target.value } : null
                      )
                    }
                    className="w-full min-h-[42px] text-center font-mono-num font-extrabold text-sm rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Insert at # (Optional)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={numberedItems.length + 1}
                    placeholder={`1–${numberedItems.length + 1}`}
                    value={cp1AddModal.positionInput}
                    onChange={(e) =>
                      setCp1AddModal((prev) =>
                        prev ? { ...prev, positionInput: e.target.value } : null
                      )
                    }
                    className="w-full min-h-[42px] text-center font-mono-num font-extrabold text-sm rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524]"
                  />
                </div>
              </div>

              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Leave Position # blank to append to the selected section, or enter e.g.{' '}
                <strong>15</strong> to insert between #14 &amp; #15 (shifting old #15 → #16).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isApplyingOrderChange}
                onClick={() => setCp1AddModal(null)}
                className="min-h-[44px] rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isApplyingOrderChange || !cp1AddModal.name.trim()}
                className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-display font-extrabold text-xs disabled:opacity-40 cursor-pointer"
              >
                {isApplyingOrderChange ? 'Saving...' : 'Insert & Sync CP 0'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CP 1 EDIT ITEM MODAL (Edit Name, Type, Position #, Baseline Count, or Remove -> Syncs CP 0) */}
      {cp1EditModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmCp1Edit}
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-amber-500/60 bg-white dark:bg-[#121a2b] p-4 space-y-3 pb-safe"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400">
                  CP 1 EDIT · SYNCS TO CP 0 BASELINE
                </div>
                <h2 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-50">
                  Edit #{cp1EditModal.item.seqNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCp1EditModal(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Item Name / Description
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={cp1EditModal.name}
                  onChange={(e) =>
                    setCp1EditModal((prev) => (prev ? { ...prev, name: e.target.value } : null))
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setCp1EditModal((prev) => (prev ? { ...prev, itemType: 'unit' } : null))
                  }
                  className={`min-h-[38px] rounded-xl border text-xs font-bold cursor-pointer ${
                    cp1EditModal.itemType === 'unit'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-stone-50 dark:bg-[#0e1524] border-stone-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Procession Unit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCp1EditModal((prev) => (prev ? { ...prev, itemType: 'instrument' } : null))
                  }
                  className={`min-h-[38px] rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    cp1EditModal.itemType === 'instrument'
                      ? 'bg-indigo-600 text-white border-indigo-500'
                      : 'bg-stone-50 dark:bg-[#0e1524] border-stone-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Music2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Instrument</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Position # (1–{numberedItems.length})
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={numberedItems.length}
                    required
                    value={cp1EditModal.positionInput}
                    onChange={(e) =>
                      setCp1EditModal((prev) =>
                        prev ? { ...prev, positionInput: e.target.value } : null
                      )
                    }
                    className="w-full min-h-[42px] text-center font-mono-num font-extrabold text-sm rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    CP 0 Baseline Count
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={9999}
                    required
                    value={cp1EditModal.countInput}
                    onChange={(e) =>
                      setCp1EditModal((prev) =>
                        prev ? { ...prev, countInput: e.target.value } : null
                      )
                    }
                    className="w-full min-h-[42px] text-center font-mono-num font-extrabold text-sm rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isApplyingOrderChange}
                onClick={() => setCp1EditModal(null)}
                className="min-h-[44px] rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isApplyingOrderChange || !cp1EditModal.name.trim()}
                className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-display font-extrabold text-xs disabled:opacity-40 cursor-pointer"
              >
                {isApplyingOrderChange ? 'Saving...' : 'Save & Sync CP 0'}
              </button>
            </div>

            {/* Secondary Delete with inline guard */}
            <div className="pt-1 border-t border-stone-200 dark:border-slate-800">
              {!cp1EditModal.confirmDelete ? (
                <button
                  type="button"
                  onClick={() =>
                    setCp1EditModal((prev) => (prev ? { ...prev, confirmDelete: true } : null))
                  }
                  className="w-full min-h-[36px] rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Item from Procession</span>
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-red-600 dark:text-red-400">
                    Remove from CP 0 &amp; CP 1?
                  </span>
                  <button
                    type="button"
                    disabled={isApplyingOrderChange}
                    onClick={handleConfirmCp1Delete}
                    className="min-h-[34px] px-3 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Yes, Remove
                  </button>
                </div>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
