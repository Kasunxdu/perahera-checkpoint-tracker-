import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityLogEntry,
  AdminConfig,
  AuthSession,
  CheckpointNumber,
  PeraheraState,
  ProcessionItem,
  SubmittedItemRecord,
  SyncStatus,
  TeamRecord,
  createEmptyCheckpoints,
  createInitialPeraheraState,
  describeVariance,
  getNumberedProcessionItems,
  isCheckpointLocationLocked,
  reindexProcessionItems,
} from '../types';
import {
  persistAtomicUpdate,
  persistFullPeraheraState,
  subscribeOfflineQueueCount,
  subscribeToPeraheraState,
} from '../firebase';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function usePeraheraStore() {
  const [state, setState] = useState<PeraheraState>(() => createInitialPeraheraState());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local-preview');
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);
  const [isLoaded, setIsLoaded] = useState(false);

  const stateRef = useRef<PeraheraState>(state);
  stateRef.current = state;

  useEffect(() => {
    const unsubState = subscribeToPeraheraState(
      (nextState) => {
        setState(nextState);
        setIsLoaded(true);
      },
      (nextStatus) => {
        setSyncStatus(nextStatus);
      }
    );
    const unsubQueue = subscribeOfflineQueueCount((count) => {
      setPendingQueueCount(count);
    });
    return () => {
      unsubState();
      unsubQueue();
    };
  }, []);

  /** Record Team Login + Lock Manual Locations (only writes locations not yet locked) */
  const recordTeamLoginAndLocations = useCallback(
    async (params: {
      teamId: string;
      teamName: string;
      activeCheckpoint: CheckpointNumber;
      locations: { checkpoint: CheckpointNumber; location: string }[];
    }) => {
      const current = stateRef.current;
      const now = new Date().toISOString();
      const nextCheckpoints = { ...current.checkpoints };
      const atomicUpdates: Record<string, unknown> = {};
      const newlyLockedLabels: string[] = [];

      for (const locEntry of params.locations) {
        const cleanLoc = locEntry.location.trim();
        if (!cleanLoc) continue;
        const key = String(locEntry.checkpoint);
        const existing = nextCheckpoints[key];
        if (!existing) continue;
        // Never overwrite an already-locked checkpoint location
        if (isCheckpointLocationLocked(existing)) continue;

        nextCheckpoints[key] = {
          ...existing,
          location: cleanLoc,
          locationLocked: true,
          locationSource: 'manual',
          locationConfirmedBy: params.teamName,
          locationConfirmedAt: now,
        };
        atomicUpdates[`checkpoints/${key}/location`] = cleanLoc;
        atomicUpdates[`checkpoints/${key}/locationLocked`] = true;
        atomicUpdates[`checkpoints/${key}/locationSource`] = 'manual';
        atomicUpdates[`checkpoints/${key}/locationConfirmedBy`] = params.teamName;
        atomicUpdates[`checkpoints/${key}/locationConfirmedAt`] = now;
        newlyLockedLabels.push(`CP ${locEntry.checkpoint}: "${cleanLoc}"`);
      }

      const activeLoc =
        nextCheckpoints[String(params.activeCheckpoint)]?.location ||
        `CP ${params.activeCheckpoint}`;

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType: 'TEAM_LOGIN',
        actorRole: 'team',
        actorName: params.teamName,
        actorTeamId: params.teamId,
        checkpoint: params.activeCheckpoint,
        location: activeLoc,
        summary:
          newlyLockedLabels.length > 0
            ? `${params.teamName} logged in and locked locations (${newlyLockedLabels.join(', ')}).`
            : `${params.teamName} resumed session at CP ${params.activeCheckpoint} (${activeLoc}).`,
      };

      const nextState: PeraheraState = {
        ...current,
        checkpoints: nextCheckpoints,
        activityLog: [...current.activityLog, logEntry],
      };

      setState(nextState);
      await persistAtomicUpdate({
        atomicUpdates,
        logEntry,
        fallbackFullState: nextState,
      });
    },
    []
  );

  /** Confirm & Lock manual location once (teams cannot overwrite once locked; Admin can fix) */
  const confirmCheckpointLocation = useCallback(
    async (checkpoint: CheckpointNumber, rawLocation: string, session: AuthSession) => {
      const current = stateRef.current;
      const location = rawLocation.trim();
      if (!location) return;
      const key = String(checkpoint);
      const existing = current.checkpoints[key];
      if (!existing) return;

      // Teams cannot overwrite an already-locked location
      if (session.role !== 'admin' && isCheckpointLocationLocked(existing)) {
        return;
      }

      const now = new Date().toISOString();
      const actorName = session.role === 'admin' ? `Admin (${session.username})` : session.teamName;
      const actorTeamId = session.role === 'admin' ? 'admin' : session.teamId;

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType: 'LOCATION_CONFIRMED',
        actorRole: session.role,
        actorName,
        actorTeamId,
        checkpoint,
        location,
        summary:
          session.role === 'admin' && isCheckpointLocationLocked(existing)
            ? `ADMIN UPDATED CP ${checkpoint} location: "${existing.location}" → "${location}" by ${actorName}.`
            : `CP ${checkpoint} location confirmed & locked as "${location}" by ${actorName}.`,
      };

      const nextState: PeraheraState = {
        ...current,
        checkpoints: {
          ...current.checkpoints,
          [key]: {
            ...existing,
            location,
            locationLocked: true,
            locationSource: 'manual',
            locationConfirmedBy: actorName,
            locationConfirmedAt: now,
          },
        },
        activityLog: [...current.activityLog, logEntry],
      };

      setState(nextState);
      await persistAtomicUpdate({
        atomicUpdates: {
          [`checkpoints/${key}/location`]: location,
          [`checkpoints/${key}/locationLocked`]: true,
          [`checkpoints/${key}/locationSource`]: 'manual',
          [`checkpoints/${key}/locationConfirmedBy`]: actorName,
          [`checkpoints/${key}/locationConfirmedAt`]: now,
        },
        logEntry,
        fallbackFullState: nextState,
      });
    },
    []
  );

  /** Save CP 0 draft procession items immediately & atomically to RTDB before CP 0 is locked */
  const saveCp0Draft = useCallback(async (eventTitle: string, items: ProcessionItem[]) => {
    const current = stateRef.current;
    if (current.cp0Locked) return;

    const cleanTitle = eventTitle.trim() || 'Annual Maha Perahera';
    const next: PeraheraState = {
      ...current,
      eventTitle: cleanTitle,
      items,
    };
    setState(next);
    await persistAtomicUpdate({
      atomicUpdates: {
        eventTitle: cleanTitle,
        items,
      },
      fallbackFullState: next,
    });
  }, []);

  /** Lock Checkpoint 0 (Initial Baseline) — fixed Perahera Pelagasma order */
  const lockCheckpoint0 = useCallback(
    async (eventTitle: string, items: ProcessionItem[], session: AuthSession) => {
      const current = stateRef.current;
      const now = new Date().toISOString();
      const numbered = getNumberedProcessionItems(items);
      if (numbered.length === 0) return;

      const totalBaseline = numbered.reduce((sum, i) => sum + i.startCount, 0);
      const actorName = session.role === 'admin' ? `Admin (${session.username})` : session.teamName;
      const actorTeamId = session.role === 'admin' ? 'admin' : session.teamId;
      const cp0Loc = current.checkpoints['0']?.location || 'Temple Departure (CP 0)';

      const cp0Submitted: Record<string, SubmittedItemRecord> = {};
      const cp0Counts: Record<string, number> = {};
      for (const item of numbered) {
        cp0Submitted[item.id] = {
          count: item.startCount,
          submittedBy: actorName,
          submittedTeamId: actorTeamId,
          submittedAt: now,
          location: cp0Loc,
        };
        cp0Counts[item.id] = item.startCount;
      }

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType: 'CP0_LOCKED',
        actorRole: session.role,
        actorName,
        actorTeamId,
        checkpoint: 0,
        location: cp0Loc,
        newValue: totalBaseline,
        summary: `Checkpoint 0 baseline locked by ${actorName} (${numbered.length} units, total starting count: ${totalBaseline}).`,
      };

      const nextCheckpoints = {
        ...current.checkpoints,
        '0': {
          ...current.checkpoints['0'],
          location: cp0Loc,
          submittedItems: cp0Submitted,
          counts: cp0Counts,
          lastUpdatedBy: actorName,
          lastUpdatedTeamId: actorTeamId,
          lastUpdatedAt: now,
          firstEntryAt: current.checkpoints['0']?.firstEntryAt || now,
          isFinalized: true,
          finalizedBy: actorName,
          finalizedAt: now,
        },
      };

      const next: PeraheraState = {
        ...current,
        eventTitle: eventTitle.trim() || 'Annual Maha Perahera',
        cp0Locked: true,
        cp0LockedAt: now,
        cp0LockedBy: actorName,
        items: reindexProcessionItems(numbered.map(({ seqNumber: _seq, ...rest }) => rest)),
        checkpoints: nextCheckpoints,
        activityLog: [...current.activityLog, logEntry],
      };

      setState(next);
      await persistFullPeraheraState(next);
    },
    []
  );

  /** Save/Update a single item immediately to RTDB (remains editable until Checkpoint Final Confirmation locks the CP) */
  const submitAndLockItem = useCallback(
    async (
      checkpoint: CheckpointNumber,
      itemId: string,
      rawValue: number,
      session: AuthSession
    ) => {
      if (checkpoint === 0) return;
      const current = stateRef.current;
      if (!current.cp0Locked) return;

      const key = String(checkpoint);
      const existingCp = current.checkpoints[key];
      if (!existingCp || existingCp.isFinalized) return;

      const clampedValue = Math.max(0, Math.min(9999, Math.floor(rawValue)));
      const numbered = getNumberedProcessionItems(current.items);
      const item = numbered.find((i) => i.id === itemId);
      if (!item) return;

      const prevRecord = existingCp.submittedItems?.[itemId];
      const prevValue = prevRecord ? prevRecord.count : null;
      const baseline = item.startCount;
      const variance = clampedValue - baseline;
      const now = new Date().toISOString();
      const actorName = session.role === 'admin' ? `Admin (${session.username})` : session.teamName;
      const actorTeamId = session.role === 'admin' ? 'admin' : session.teamId;
      const loc = existingCp.location || `Checkpoint ${checkpoint}`;

      const record: SubmittedItemRecord = {
        count: clampedValue,
        submittedBy: actorName,
        submittedTeamId: actorTeamId,
        submittedAt: now,
        location: loc,
      };

      const actionVerb = prevValue === null ? 'Submitted' : `Updated (${prevValue} → ${clampedValue})`;

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType: 'ITEM_SUBMITTED',
        actorRole: session.role,
        actorName,
        actorTeamId,
        checkpoint,
        location: loc,
        itemId: item.id,
        itemSeqNumber: item.seqNumber,
        itemName: item.name,
        sectionId: item.sectionId,
        previousValue: prevValue,
        newValue: clampedValue,
        referenceValue: baseline,
        variance,
        summary: `CP ${checkpoint} (${loc}) · #${item.seqNumber} ${item.name}: ${actionVerb} ${
          prevValue === null ? clampedValue : ''
        } vs CP 0 (${baseline}) — ${describeVariance(variance)}`.replace(/\s+/g, ' '),
      };

      const existingSubmittedTimes = Object.values(existingCp.submittedItems || {})
        .map((r) => r?.submittedAt)
        .filter((ts): ts is string => Boolean(ts))
        .sort();
      const firstEntryAt = existingCp.firstEntryAt || existingSubmittedTimes[0] || now;

      const nextState: PeraheraState = {
        ...current,
        checkpoints: {
          ...current.checkpoints,
          [key]: {
            ...existingCp,
            submittedItems: {
              ...existingCp.submittedItems,
              [itemId]: record,
            },
            counts: {
              ...existingCp.counts,
              [itemId]: clampedValue,
            },
            lastUpdatedBy: actorName,
            lastUpdatedTeamId: actorTeamId,
            lastUpdatedAt: now,
            firstEntryAt,
          },
        },
        activityLog: [...current.activityLog, logEntry],
      };

      setState(nextState);
      await persistAtomicUpdate({
        atomicUpdates: {
          [`checkpoints/${key}/submittedItems/${itemId}`]: record,
          [`checkpoints/${key}/counts/${itemId}`]: clampedValue,
          [`checkpoints/${key}/lastUpdatedBy`]: actorName,
          [`checkpoints/${key}/lastUpdatedTeamId`]: actorTeamId,
          [`checkpoints/${key}/lastUpdatedAt`]: now,
          [`checkpoints/${key}/firstEntryAt`]: firstEntryAt,
        },
        logEntry,
        fallbackFullState: nextState,
      });
    },
    []
  );

  /**
   * CP 1 Procession Order Adjustment (accessible to CP 1 assigned team AND Secret Admin while CP 1 is unlocked).
   * Reordering, editing, inserting, or deleting items at CP 1 automatically syncs back to the CP 0 baseline
   * so CP 2–9 always compare cleanly against the updated procession list and counts.
   */
  const updateProcessionAtCp1 = useCallback(
    async (params: {
      nextItems: ProcessionItem[];
      session: AuthSession;
      summary: string;
      newlyAddedItem?: { id: string; count: number };
      syncCp1ItemCount?: { id: string; count: number };
    }) => {
      const current = stateRef.current;
      if (!current.cp0Locked) return;
      const cp1 = current.checkpoints['1'];
      if (!cp1 || cp1.isFinalized) return;

      const now = new Date().toISOString();
      const actorName =
        params.session.role === 'admin'
          ? `Admin (${params.session.username})`
          : params.session.teamName;
      const actorTeamId = params.session.role === 'admin' ? 'admin' : params.session.teamId;
      const cp0 = current.checkpoints['0'];
      const cp0Loc = cp0?.location || 'Temple Departure (CP 0)';
      const cp1Loc = cp1.location || 'Checkpoint 1';

      const reindexed = reindexProcessionItems(params.nextItems);
      const validIds = new Set(reindexed.map((it) => it.id));

      // Sync CP 0 baseline submittedItems & counts with the updated procession list
      const nextCp0Submitted: Record<string, SubmittedItemRecord> = {};
      const nextCp0Counts: Record<string, number> = {};
      for (const item of reindexed) {
        const prevCp0Rec = cp0?.submittedItems?.[item.id];
        nextCp0Submitted[item.id] = {
          count: item.startCount,
          submittedBy: prevCp0Rec?.submittedBy || actorName,
          submittedTeamId: prevCp0Rec?.submittedTeamId || actorTeamId,
          submittedAt: prevCp0Rec?.submittedAt || now,
          location: prevCp0Rec?.location || cp0Loc,
        };
        nextCp0Counts[item.id] = item.startCount;
      }

      // Keep CP 1 submitted items in sync (prune deleted items, auto-record newly added or count-edited item)
      const nextCp1Submitted: Record<string, SubmittedItemRecord> = {};
      const nextCp1Counts: Record<string, number> = {};
      for (const [id, rec] of Object.entries(cp1.submittedItems || {})) {
        if (validIds.has(id)) {
          nextCp1Submitted[id] = rec;
          nextCp1Counts[id] = rec.count;
        }
      }

      if (params.newlyAddedItem && validIds.has(params.newlyAddedItem.id)) {
        const clamped = Math.max(0, Math.min(9999, Math.floor(params.newlyAddedItem.count)));
        nextCp1Submitted[params.newlyAddedItem.id] = {
          count: clamped,
          submittedBy: actorName,
          submittedTeamId: actorTeamId,
          submittedAt: now,
          location: cp1Loc,
        };
        nextCp1Counts[params.newlyAddedItem.id] = clamped;
      }

      if (params.syncCp1ItemCount && validIds.has(params.syncCp1ItemCount.id)) {
        const clamped = Math.max(0, Math.min(9999, Math.floor(params.syncCp1ItemCount.count)));
        nextCp1Submitted[params.syncCp1ItemCount.id] = {
          count: clamped,
          submittedBy: actorName,
          submittedTeamId: actorTeamId,
          submittedAt: now,
          location: cp1Loc,
        };
        nextCp1Counts[params.syncCp1ItemCount.id] = clamped;
      }

      const existingCp1Times = Object.values(nextCp1Submitted)
        .map((r) => r?.submittedAt)
        .filter((ts): ts is string => Boolean(ts))
        .sort();
      const nextCp1FirstEntryAt = cp1.firstEntryAt || existingCp1Times[0] || now;

      // Also prune any removed item IDs from CP 2–9 so matrix stays completely clean
      const nextCheckpoints: Record<string, typeof cp1> = { ...current.checkpoints };
      nextCheckpoints['0'] = {
        ...cp0,
        submittedItems: nextCp0Submitted,
        counts: nextCp0Counts,
        lastUpdatedBy: actorName,
        lastUpdatedTeamId: actorTeamId,
        lastUpdatedAt: now,
      };
      nextCheckpoints['1'] = {
        ...cp1,
        submittedItems: nextCp1Submitted,
        counts: nextCp1Counts,
        lastUpdatedBy: actorName,
        lastUpdatedTeamId: actorTeamId,
        lastUpdatedAt: now,
        firstEntryAt: nextCp1FirstEntryAt,
      };

      for (const cpKey of ['2', '3', '4', '5', '6', '7', '8', '9']) {
        const otherCp = current.checkpoints[cpKey];
        if (!otherCp) continue;
        const cleanedSub: Record<string, SubmittedItemRecord> = {};
        const cleanedCounts: Record<string, number> = {};
        for (const [id, rec] of Object.entries(otherCp.submittedItems || {})) {
          if (validIds.has(id)) {
            cleanedSub[id] = rec;
            cleanedCounts[id] = rec.count;
          }
        }
        nextCheckpoints[cpKey] = {
          ...otherCp,
          submittedItems: cleanedSub,
          counts: cleanedCounts,
        };
      }

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType: 'CP1_LIST_UPDATED',
        actorRole: params.session.role,
        actorName,
        actorTeamId,
        checkpoint: 1,
        location: cp1Loc,
        summary: `CP 1 Order Sync → CP 0 Baseline (${actorName}): ${params.summary}`,
      };

      const nextState: PeraheraState = {
        ...current,
        items: reindexed,
        checkpoints: nextCheckpoints,
        activityLog: [...current.activityLog, logEntry],
      };

      setState(nextState);
      await persistFullPeraheraState(nextState);
    },
    []
  );

  /** Stage 2 Lock: Finally Confirm an entire checkpoint (CP 9 finalization unlocks PDF export) */
  const finalizeCheckpoint = useCallback(
    async (checkpoint: CheckpointNumber, session: AuthSession) => {
      if (checkpoint === 0) return;
      const current = stateRef.current;
      if (!current.cp0Locked) return;

      const key = String(checkpoint);
      const existingCp = current.checkpoints[key];
      if (!existingCp || existingCp.isFinalized) return;

      const now = new Date().toISOString();
      const actorName = session.role === 'admin' ? `Admin (${session.username})` : session.teamName;
      const actorTeamId = session.role === 'admin' ? 'admin' : session.teamId;
      const loc = existingCp.location || `Checkpoint ${checkpoint}`;
      const submittedCount = Object.keys(existingCp.submittedItems || {}).length;

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType: 'CHECKPOINT_FINALIZED',
        actorRole: session.role,
        actorName,
        actorTeamId,
        checkpoint,
        location: loc,
        summary: `Checkpoint ${checkpoint} (${loc}) FINALLY CONFIRMED & LOCKED by ${actorName} (${submittedCount}/${current.items.length} units).${
          checkpoint === 9 ? ' Final Report PDF Export is now UNLOCKED.' : ''
        }`,
      };

      const nextState: PeraheraState = {
        ...current,
        checkpoints: {
          ...current.checkpoints,
          [key]: {
            ...existingCp,
            isFinalized: true,
            finalizedBy: actorName,
            finalizedAt: now,
          },
        },
        activityLog: [...current.activityLog, logEntry],
      };

      setState(nextState);
      await persistAtomicUpdate({
        atomicUpdates: {
          [`checkpoints/${key}/isFinalized`]: true,
          [`checkpoints/${key}/finalizedBy`]: actorName,
          [`checkpoints/${key}/finalizedAt`]: now,
        },
        logEntry,
        fallbackFullState: nextState,
      });
    },
    []
  );

  /** SECRET ADMIN ONLY: Edit/Fix/Override ANY locked item (at CP 0 or CP 1–9) with audit trail */
  const adminOverrideItemCount = useCallback(
    async (params: {
      checkpoint: CheckpointNumber;
      itemId: string;
      newValue: number;
      note: string;
      adminUsername: string;
    }) => {
      const current = stateRef.current;
      const clampedValue = Math.max(0, Math.min(9999, Math.floor(params.newValue)));
      const numbered = getNumberedProcessionItems(current.items);
      const item = numbered.find((i) => i.id === params.itemId);
      if (!item) return;

      const now = new Date().toISOString();
      const actorName = `Admin (${params.adminUsername})`;
      const cleanNote = params.note.trim() || 'Admin correction override';

      // Overriding CP 0 baseline count updates item.startCount globally
      if (params.checkpoint === 0) {
        const prevVal = item.startCount;
        const updatedItems = current.items.map((i) =>
          i.id === item.id ? { ...i, startCount: clampedValue } : i
        );
        const cp0Loc = current.checkpoints['0']?.location || 'Temple Departure (CP 0)';
        const updatedRecord: SubmittedItemRecord = {
          count: clampedValue,
          submittedBy: actorName,
          submittedTeamId: 'admin',
          submittedAt: now,
          location: cp0Loc,
          overriddenByAdmin: true,
          overrideNote: cleanNote,
          overriddenAt: now,
        };

        const logEntry: ActivityLogEntry = {
          id: makeId('log'),
          timestamp: now,
          actionType: 'ADMIN_OVERRIDE_ITEM',
          actorRole: 'admin',
          actorName,
          actorTeamId: 'admin',
          checkpoint: 0,
          location: cp0Loc,
          itemId: item.id,
          itemSeqNumber: item.seqNumber,
          itemName: item.name,
          sectionId: item.sectionId,
          previousValue: prevVal,
          newValue: clampedValue,
          referenceValue: clampedValue,
          variance: 0,
          note: cleanNote,
          summary: `ADMIN OVERRIDE · CP 0 #${item.seqNumber} ${item.name}: Baseline changed ${prevVal} → ${clampedValue} (${cleanNote})`,
        };

        const nextState: PeraheraState = {
          ...current,
          items: updatedItems,
          checkpoints: {
            ...current.checkpoints,
            '0': {
              ...current.checkpoints['0'],
              submittedItems: {
                ...current.checkpoints['0'].submittedItems,
                [item.id]: updatedRecord,
              },
              counts: {
                ...current.checkpoints['0'].counts,
                [item.id]: clampedValue,
              },
              lastUpdatedBy: actorName,
              lastUpdatedTeamId: 'admin',
              lastUpdatedAt: now,
            },
          },
          activityLog: [...current.activityLog, logEntry],
        };

        setState(nextState);
        await persistFullPeraheraState(nextState);
        return;
      }

      // Overriding locked item at CP 1–9
      const key = String(params.checkpoint);
      const existingCp = current.checkpoints[key];
      if (!existingCp) return;

      const prevRecord = existingCp.submittedItems?.[item.id];
      const prevVal = prevRecord ? prevRecord.count : null;
      const variance = clampedValue - item.startCount;
      const loc = existingCp.location || `Checkpoint ${params.checkpoint}`;

      const updatedRecord: SubmittedItemRecord = {
        count: clampedValue,
        submittedBy: actorName,
        submittedTeamId: 'admin',
        submittedAt: prevRecord?.submittedAt || now,
        location: loc,
        overriddenByAdmin: true,
        overrideNote: cleanNote,
        overriddenAt: now,
      };

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType: 'ADMIN_OVERRIDE_ITEM',
        actorRole: 'admin',
        actorName,
        actorTeamId: 'admin',
        checkpoint: params.checkpoint,
        location: loc,
        itemId: item.id,
        itemSeqNumber: item.seqNumber,
        itemName: item.name,
        sectionId: item.sectionId,
        previousValue: prevVal,
        newValue: clampedValue,
        referenceValue: item.startCount,
        variance,
        note: cleanNote,
        summary: `ADMIN OVERRIDE · CP ${params.checkpoint} (${loc}) · #${item.seqNumber} ${
          item.name
        }: ${prevVal === null ? 'Pending' : prevVal} → ${clampedValue} (${describeVariance(
          variance
        )}) · Reason: ${cleanNote}`,
      };

      const nextState: PeraheraState = {
        ...current,
        checkpoints: {
          ...current.checkpoints,
          [key]: {
            ...existingCp,
            submittedItems: {
              ...existingCp.submittedItems,
              [item.id]: updatedRecord,
            },
            counts: {
              ...existingCp.counts,
              [item.id]: clampedValue,
            },
            lastUpdatedBy: actorName,
            lastUpdatedTeamId: 'admin',
            lastUpdatedAt: now,
          },
        },
        activityLog: [...current.activityLog, logEntry],
      };

      setState(nextState);
      await persistAtomicUpdate({
        atomicUpdates: {
          [`checkpoints/${key}/submittedItems/${item.id}`]: updatedRecord,
          [`checkpoints/${key}/counts/${item.id}`]: clampedValue,
          [`checkpoints/${key}/lastUpdatedBy`]: actorName,
          [`checkpoints/${key}/lastUpdatedTeamId`]: 'admin',
          [`checkpoints/${key}/lastUpdatedAt`]: now,
        },
        logEntry,
        fallbackFullState: nextState,
      });
    },
    []
  );

  /** SECRET ADMIN ONLY: Unlock a finalized checkpoint (or unlock CP 0) with audit trail */
  const adminUnlockCheckpoint = useCallback(
    async (checkpoint: CheckpointNumber, reason: string, adminUsername: string) => {
      const current = stateRef.current;
      const key = String(checkpoint);
      const existingCp = current.checkpoints[key];
      if (!existingCp) return;

      const now = new Date().toISOString();
      const actorName = `Admin (${adminUsername})`;
      const cleanReason = reason.trim() || 'Admin unlocked checkpoint for correction';

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType: 'ADMIN_UNLOCK_CHECKPOINT',
        actorRole: 'admin',
        actorName,
        actorTeamId: 'admin',
        checkpoint,
        location: existingCp.location || `Checkpoint ${checkpoint}`,
        note: cleanReason,
        summary: `ADMIN UNLOCK · Checkpoint ${checkpoint} unlocked by ${actorName}. Reason: ${cleanReason}`,
      };

      if (checkpoint === 0) {
        const nextState: PeraheraState = {
          ...current,
          cp0Locked: false,
          checkpoints: {
            ...current.checkpoints,
            '0': {
              ...existingCp,
              isFinalized: false,
              finalizedBy: null,
              finalizedAt: null,
            },
          },
          activityLog: [...current.activityLog, logEntry],
        };
        setState(nextState);
        await persistFullPeraheraState(nextState);
        return;
      }

      const nextState: PeraheraState = {
        ...current,
        checkpoints: {
          ...current.checkpoints,
          [key]: {
            ...existingCp,
            isFinalized: false,
            finalizedBy: null,
            finalizedAt: null,
          },
        },
        activityLog: [...current.activityLog, logEntry],
      };

      setState(nextState);
      await persistAtomicUpdate({
        atomicUpdates: {
          [`checkpoints/${key}/isFinalized`]: false,
          [`checkpoints/${key}/finalizedBy`]: null,
          [`checkpoints/${key}/finalizedAt`]: null,
        },
        logEntry,
        fallbackFullState: nextState,
      });
    },
    []
  );

  /** SECRET ADMIN ONLY: Save dynamic teams (names, PINs, and custom/random CP 0–9 assignments) */
  const adminSaveTeams = useCallback(
    async (
      nextTeams: TeamRecord[],
      adminUsername: string,
      actionType: 'ADMIN_TEAM_UPDATE' | 'ADMIN_CP_REASSIGN' = 'ADMIN_TEAM_UPDATE',
      detailSummary?: string
    ) => {
      const current = stateRef.current;
      const now = new Date().toISOString();
      const actorName = `Admin (${adminUsername})`;

      const assignmentSnapshot = nextTeams
        .map(
          (t) =>
            `${t.teamName}: [${
              t.assignedCheckpoints.length > 0
                ? t.assignedCheckpoints.map((c) => `CP${c}`).join(', ')
                : 'None'
            }]`
        )
        .join(' · ');

      const logEntry: ActivityLogEntry = {
        id: makeId('log'),
        timestamp: now,
        actionType,
        actorRole: 'admin',
        actorName,
        actorTeamId: 'admin',
        checkpoint: null,
        summary:
          detailSummary ||
          `Admin updated ${nextTeams.length} teams & checkpoint assignments (${assignmentSnapshot}).`,
      };

      const nextState: PeraheraState = {
        ...current,
        teams: nextTeams,
        activityLog: [...current.activityLog, logEntry],
      };

      setState(nextState);
      await persistFullPeraheraState(nextState);
    },
    []
  );

  /** SECRET ADMIN ONLY: Update single Secret Admin username & password */
  const adminUpdateConfig = useCallback(async (nextConfig: AdminConfig) => {
    const current = stateRef.current;
    const cleanUser = nextConfig.username.trim();
    const now = new Date().toISOString();

    const logEntry: ActivityLogEntry = {
      id: makeId('log'),
      timestamp: now,
      actionType: 'ADMIN_TEAM_UPDATE',
      actorRole: 'admin',
      actorName: `Admin (${cleanUser})`,
      actorTeamId: 'admin',
      checkpoint: null,
      summary: `Admin updated Secret Admin login credentials (ID: ${cleanUser}).`,
    };

    const nextState: PeraheraState = {
      ...current,
      adminConfig: {
        username: cleanUser,
        password: nextConfig.password,
      },
      activityLog: [...current.activityLog, logEntry],
    };
    setState(nextState);
    await persistFullPeraheraState(nextState);
  }, []);

  /** SECRET ADMIN ONLY: Clear / Reset entire event data while keeping Team setup intact */
  const adminResetEntireEvent = useCallback(async (adminUsername: string) => {
    const current = stateRef.current;
    const now = new Date().toISOString();
    const actorName = `Admin (${adminUsername})`;

    const fresh = createInitialPeraheraState();
    fresh.adminConfig = current.adminConfig;
    fresh.teams = current.teams;
    fresh.checkpoints = createEmptyCheckpoints();
    fresh.activityLog = [
      {
        id: makeId('log'),
        timestamp: now,
        actionType: 'ADMIN_EVENT_RESET',
        actorRole: 'admin',
        actorName,
        actorTeamId: 'admin',
        checkpoint: null,
        summary: `ADMIN RESET · Entire event cleared by ${actorName} for a fresh Perahera (Team names, PINs & assignments preserved).`,
      },
    ];

    setState(fresh);
    await persistFullPeraheraState(fresh);
  }, []);

  return {
    state,
    syncStatus,
    pendingQueueCount,
    isLoaded,
    recordTeamLoginAndLocations,
    confirmCheckpointLocation,
    saveCp0Draft,
    lockCheckpoint0,
    submitAndLockItem,
    updateProcessionAtCp1,
    finalizeCheckpoint,
    adminOverrideItemCount,
    adminUnlockCheckpoint,
    adminSaveTeams,
    adminUpdateConfig,
    adminResetEntireEvent,
  };
}
