import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getDatabase,
  ref,
  onValue,
  set,
  update,
  push,
  Database,
  Unsubscribe,
} from 'firebase/database';
import {
  ALL_CHECKPOINTS,
  ActivityLogEntry,
  AdminConfig,
  CheckpointNumber,
  PeraheraState,
  SubmittedItemRecord,
  SyncStatus,
  TeamRecord,
  createDefaultAdminConfig,
  createDefaultTeams,
  createEmptyCheckpoints,
  createInitialPeraheraState,
} from './types';

/**
 * CENTRALIZED FIREBASE REALTIME DATABASE CONFIGURATION
 * ---------------------------------------------------------------------------
 * Set VITE_FIREBASE_* environment variables in Cloudflare Pages (or .env),
 * OR replace the placeholder strings below for instant multi-device sync.
 * When placeholders are left as-is, Preview Mode runs automatically via
 * LocalStorage + BroadcastChannel.
 */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'YOUR_FIREBASE_API_KEY',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'YOUR_PROJECT_ID.firebaseapp.com',
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://YOUR_PROJECT_ID-default-rtdb.firebaseio.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'YOUR_PROJECT_ID',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || 'YOUR_MESSAGING_SENDER_ID',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || 'YOUR_FIREBASE_APP_ID',
};

const DB_ROOT_PATH = 'perahera_tracker/current_event_v3';
const LOCAL_STORAGE_KEY = 'perahera_tracker_state_v3';
const OFFLINE_QUEUE_KEY = 'perahera_offline_queue_v3';
const BROADCAST_CHANNEL_NAME = 'perahera_tracker_live_sync_v3';

export interface OfflineWriteOp {
  id: string;
  createdAt: string;
  kind: 'full' | 'atomic';
  fullState?: PeraheraState;
  atomicUpdates?: Record<string, unknown>;
  logEntry?: ActivityLogEntry;
}

function isPlaceholder(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  return (
    trimmed.length === 0 ||
    trimmed.includes('YOUR_') ||
    trimmed.includes('MY_') ||
    trimmed === 'undefined'
  );
}

export function isFirebaseConfigured(): boolean {
  return (
    !isPlaceholder(firebaseConfig.apiKey) &&
    !isPlaceholder(firebaseConfig.databaseURL) &&
    !isPlaceholder(firebaseConfig.projectId) &&
    !isPlaceholder(firebaseConfig.appId)
  );
}

let firebaseApp: FirebaseApp | null = null;
let realtimeDb: Database | null = null;
let isFirebaseConnectedNow = false;

function getRealtimeDb(): Database | null {
  if (!isFirebaseConfigured()) return null;
  if (realtimeDb) return realtimeDb;

  try {
    firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    realtimeDb = getDatabase(firebaseApp);
    return realtimeDb;
  } catch (err) {
    console.error('Firebase RTDB init failed, using Preview Mode:', err);
    return null;
  }
}

export function loadOfflineQueue(): OfflineWriteOp[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(queue: OfflineWriteOp[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}

type QueueListener = (count: number) => void;
const queueListeners = new Set<QueueListener>();

function notifyQueueListeners(count: number): void {
  queueListeners.forEach((fn) => fn(count));
}

export function subscribeOfflineQueueCount(listener: QueueListener): () => void {
  queueListeners.add(listener);
  listener(loadOfflineQueue().length);
  return () => {
    queueListeners.delete(listener);
  };
}

function enqueueOfflineOp(op: OfflineWriteOp): void {
  const queue = loadOfflineQueue();
  queue.push(op);
  saveOfflineQueue(queue);
  notifyQueueListeners(queue.length);
}

let isFlushingQueue = false;

/**
 * Automatically flushes queued writes sequentially to Firebase RTDB
 * as soon as mobile data / connectivity returns.
 */
export async function flushOfflineQueue(): Promise<void> {
  const db = getRealtimeDb();
  if (!db || !isFirebaseConnectedNow || isFlushingQueue) return;

  const queue = loadOfflineQueue();
  if (queue.length === 0) return;

  isFlushingQueue = true;
  try {
    const remaining = [...queue];
    while (remaining.length > 0 && isFirebaseConnectedNow) {
      const op = remaining[0];
      if (op.kind === 'full' && op.fullState) {
        await set(ref(db, DB_ROOT_PATH), JSON.parse(JSON.stringify(op.fullState)));
      } else if (op.kind === 'atomic' && op.atomicUpdates) {
        const updates: Record<string, unknown> = { ...op.atomicUpdates };
        if (op.logEntry) {
          const logKey = push(ref(db, `${DB_ROOT_PATH}/activityLog`)).key || op.logEntry.id;
          updates[`activityLog/${logKey}`] = JSON.parse(JSON.stringify(op.logEntry));
        }
        await update(ref(db, DB_ROOT_PATH), updates);
      }
      remaining.shift();
      saveOfflineQueue(remaining);
      notifyQueueListeners(remaining.length);
    }
  } catch (err) {
    console.warn('Offline queue flush paused until connection stabilizes:', err);
  } finally {
    isFlushingQueue = false;
  }
}

export function normalizePeraheraState(
  raw: Partial<PeraheraState> | null | undefined
): PeraheraState {
  const base = createInitialPeraheraState();
  if (!raw) return base;

  const defaultAdmin = createDefaultAdminConfig();
  const adminConfig: AdminConfig = {
    username: raw.adminConfig?.username?.trim() || defaultAdmin.username,
    password: raw.adminConfig?.password || defaultAdmin.password,
  };

  const rawTeams = raw.teams;
  const teamsArr: TeamRecord[] = Array.isArray(rawTeams)
    ? rawTeams
    : rawTeams && typeof rawTeams === 'object'
    ? (Object.values(rawTeams) as TeamRecord[])
    : [];

  const teams: TeamRecord[] =
    teamsArr.length > 0
      ? teamsArr.map((t, idx) => {
          const rawCps = Array.isArray(t.assignedCheckpoints)
            ? t.assignedCheckpoints
            : t.assignedCheckpoints && typeof t.assignedCheckpoints === 'object'
            ? (Object.values(t.assignedCheckpoints) as CheckpointNumber[])
            : [];
          const validCps = Array.from(
            new Set(
              rawCps
                .map((n) => Number(n) as CheckpointNumber)
                .filter((n) => ALL_CHECKPOINTS.includes(n))
            )
          ).sort((a, b) => a - b);

          return {
            id: t.id || `team-${idx + 1}`,
            teamName: t.teamName?.trim() || `Team ${idx + 1}`,
            pin: String(t.pin ?? ''),
            assignedCheckpoints: validCps,
          };
        })
      : createDefaultTeams();

  const checkpoints = createEmptyCheckpoints();
  if (raw.checkpoints) {
    for (const key of Object.keys(checkpoints)) {
      const incoming = raw.checkpoints[key];
      if (incoming) {
        const submittedItems: Record<string, SubmittedItemRecord> = incoming.submittedItems
          ? { ...incoming.submittedItems }
          : {};
        const counts: Record<string, number> = incoming.counts ? { ...incoming.counts } : {};
        for (const [itemId, rec] of Object.entries(submittedItems)) {
          if (rec && typeof rec.count === 'number') {
            counts[itemId] = rec.count;
          }
        }
        const locText = incoming.location || (key === '0' ? 'Temple Departure (CP 0)' : '');
        const locLocked = Boolean(
          (incoming.locationLocked || incoming.locationConfirmedAt) && locText.trim().length > 0
        );
        checkpoints[key] = {
          location: locText,
          locationLocked: locLocked,
          locationSource: incoming.locationSource === 'gps' ? 'gps' : 'manual',
          coords: incoming.coords ?? null,
          locationConfirmedBy: incoming.locationConfirmedBy ?? null,
          locationConfirmedAt: incoming.locationConfirmedAt ?? null,
          submittedItems,
          counts,
          lastUpdatedBy: incoming.lastUpdatedBy ?? null,
          lastUpdatedTeamId: incoming.lastUpdatedTeamId ?? null,
          lastUpdatedAt: incoming.lastUpdatedAt ?? null,
          firstEntryAt: incoming.firstEntryAt ?? null,
          isFinalized: Boolean(incoming.isFinalized),
          finalizedBy: incoming.finalizedBy ?? null,
          finalizedAt: incoming.finalizedAt ?? null,
        };
      }
    }
  }

  const rawItems = raw.items;
  const itemsRawArr: PeraheraState['items'] = Array.isArray(rawItems)
    ? rawItems
    : rawItems && typeof rawItems === 'object'
    ? (Object.values(rawItems) as PeraheraState['items'])
    : [];
  const items: PeraheraState['items'] = itemsRawArr.map((it) => ({
    ...it,
    itemType: it.itemType === 'instrument' ? 'instrument' : 'unit',
  }));

  const rawLog = raw.activityLog;
  const activityLog: ActivityLogEntry[] = Array.isArray(rawLog)
    ? rawLog
    : rawLog && typeof rawLog === 'object'
    ? (Object.values(rawLog) as ActivityLogEntry[])
    : [];

  activityLog.sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0));

  return {
    eventTitle: raw.eventTitle || base.eventTitle,
    cp0Locked: Boolean(raw.cp0Locked),
    cp0LockedAt: raw.cp0LockedAt ?? null,
    cp0LockedBy: raw.cp0LockedBy ?? null,
    adminConfig,
    teams,
    items,
    checkpoints,
    activityLog,
  };
}

export function loadLocalState(): PeraheraState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createInitialPeraheraState();
    return normalizePeraheraState(JSON.parse(raw));
  } catch {
    return createInitialPeraheraState();
  }
}

function saveLocalState(state: PeraheraState): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

let sharedChannel: BroadcastChannel | null = null;
function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!sharedChannel) {
    sharedChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
  }
  return sharedChannel;
}

function broadcastLocalState(state: PeraheraState): void {
  saveLocalState(state);
  const channel = getBroadcastChannel();
  channel?.postMessage({
    type: 'PERAHERA_STATE_UPDATE_V3',
    payload: state,
  });
}

export function subscribeToPeraheraState(
  onState: (state: PeraheraState) => void,
  onStatus: (status: SyncStatus) => void
): () => void {
  const db = getRealtimeDb();

  if (db) {
    onStatus('firebase-connecting');

    const connRef = ref(db, '.info/connected');
    const unsubConn: Unsubscribe = onValue(connRef, (snap) => {
      const connected = snap.val() === true;
      isFirebaseConnectedNow = connected;
      onStatus(connected ? 'firebase-connected' : 'firebase-offline');
      if (connected) {
        void flushOfflineQueue();
      }
    });

    const handleOnline = () => {
      void flushOfflineQueue();
    };
    window.addEventListener('online', handleOnline);

    const dataRef = ref(db, DB_ROOT_PATH);
    const unsubData: Unsubscribe = onValue(
      dataRef,
      (snapshot) => {
        const normalized = normalizePeraheraState(snapshot.val());
        saveLocalState(normalized);
        onState(normalized);
      },
      (error) => {
        console.error('Firebase RTDB listener error:', error);
        isFirebaseConnectedNow = false;
        onStatus('firebase-offline');
      }
    );

    return () => {
      unsubConn();
      unsubData();
      window.removeEventListener('online', handleOnline);
    };
  }

  // Automatic Preview Mode (LocalStorage + BroadcastChannel instant sync across tabs)
  const updatePreviewStatus = () => {
    onStatus(navigator.onLine ? 'local-preview' : 'firebase-offline');
  };
  updatePreviewStatus();
  onState(loadLocalState());

  const channel = getBroadcastChannel();
  const handleChannelMessage = (event: MessageEvent) => {
    if (event.data && event.data.type === 'PERAHERA_STATE_UPDATE_V3') {
      onState(normalizePeraheraState(event.data.payload));
    }
  };
  channel?.addEventListener('message', handleChannelMessage);

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key === LOCAL_STORAGE_KEY && event.newValue) {
      try {
        onState(normalizePeraheraState(JSON.parse(event.newValue)));
      } catch {
        // Ignore malformed payloads
      }
    }
  };
  window.addEventListener('storage', handleStorageEvent);
  window.addEventListener('online', updatePreviewStatus);
  window.addEventListener('offline', updatePreviewStatus);

  return () => {
    channel?.removeEventListener('message', handleChannelMessage);
    window.removeEventListener('storage', handleStorageEvent);
    window.removeEventListener('online', updatePreviewStatus);
    window.removeEventListener('offline', updatePreviewStatus);
  };
}

/**
 * Persists full state immediately (used for CP 0 setup, team reassignments, and Admin reset),
 * queuing automatically if mobile signal drops.
 */
export async function persistFullPeraheraState(nextState: PeraheraState): Promise<void> {
  saveLocalState(nextState);
  const db = getRealtimeDb();

  if (db) {
    const sanitized = JSON.parse(JSON.stringify(nextState)) as PeraheraState;
    if (!isFirebaseConnectedNow || !navigator.onLine) {
      enqueueOfflineOp({
        id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        kind: 'full',
        fullState: sanitized,
      });
      return;
    }
    try {
      await set(ref(db, DB_ROOT_PATH), sanitized);
    } catch {
      enqueueOfflineOp({
        id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        kind: 'full',
        fullState: sanitized,
      });
    }
    return;
  }

  broadcastLocalState(nextState);
}

/**
 * Conflict-free atomic multi-path write with automatic offline queue fallback.
 */
export async function persistAtomicUpdate(params: {
  atomicUpdates: Record<string, unknown>;
  logEntry?: ActivityLogEntry;
  fallbackFullState: PeraheraState;
}): Promise<void> {
  saveLocalState(params.fallbackFullState);
  const db = getRealtimeDb();

  if (db) {
    const sanitizedUpdates = JSON.parse(JSON.stringify(params.atomicUpdates)) as Record<
      string,
      unknown
    >;
    const sanitizedLog = params.logEntry
      ? (JSON.parse(JSON.stringify(params.logEntry)) as ActivityLogEntry)
      : undefined;

    if (!isFirebaseConnectedNow || !navigator.onLine) {
      enqueueOfflineOp({
        id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        kind: 'atomic',
        atomicUpdates: sanitizedUpdates,
        logEntry: sanitizedLog,
      });
      return;
    }

    try {
      const payload: Record<string, unknown> = { ...sanitizedUpdates };
      if (sanitizedLog) {
        const logKey = push(ref(db, `${DB_ROOT_PATH}/activityLog`)).key || sanitizedLog.id;
        payload[`activityLog/${logKey}`] = sanitizedLog;
      }
      await update(ref(db, DB_ROOT_PATH), payload);
    } catch {
      enqueueOfflineOp({
        id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        kind: 'atomic',
        atomicUpdates: sanitizedUpdates,
        logEntry: sanitizedLog,
      });
    }
    return;
  }

  broadcastLocalState(params.fallbackFullState);
}
