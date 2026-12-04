export type SectionId = 'dhathu' | 'vishnu' | 'vibhishana' | 'katharagama';

/** 10 Sequential Checkpoints: CP 0 (Initial Baseline), CP 1–8 (Route), CP 9 (Final Temple Return) */
export type CheckpointNumber = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export const ALL_CHECKPOINTS: CheckpointNumber[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export const ROUTE_AND_RETURN_CHECKPOINTS: CheckpointNumber[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export interface SectionDefinition {
  id: SectionId;
  name: string;
  shortName: string;
  subtitle: string;
  /** High-visibility banner classes for screen & colour Print-to-PDF */
  bannerClass: string;
  printBannerStyle: { backgroundColor: string; color: string };
}

export const PROCESSION_SECTIONS: SectionDefinition[] = [
  {
    id: 'dhathu',
    name: 'Dhathu Perahera',
    shortName: 'Dhathu',
    subtitle: 'Sacred Relic Procession',
    bannerClass:
      'bg-amber-500 text-slate-950 border-amber-400 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400',
    printBannerStyle: { backgroundColor: '#f59e0b', color: '#0f172a' },
  },
  {
    id: 'vishnu',
    name: 'Vishnu Perahera',
    shortName: 'Vishnu',
    subtitle: 'Maha Vishnu Devale',
    bannerClass:
      'bg-blue-600 text-white border-blue-500 dark:bg-blue-600 dark:text-white dark:border-blue-400',
    printBannerStyle: { backgroundColor: '#2563eb', color: '#ffffff' },
  },
  {
    id: 'vibhishana',
    name: 'Vibhishana Perahera',
    shortName: 'Vibhishana',
    subtitle: 'Vibhishana Devale',
    bannerClass:
      'bg-emerald-600 text-white border-emerald-500 dark:bg-emerald-600 dark:text-white dark:border-emerald-400',
    printBannerStyle: { backgroundColor: '#059669', color: '#ffffff' },
  },
  {
    id: 'katharagama',
    name: 'Katharagama Perahera',
    shortName: 'Katharagama',
    subtitle: 'Katharagama Devale',
    bannerClass:
      'bg-purple-700 text-white border-purple-500 dark:bg-purple-700 dark:text-white dark:border-purple-400',
    printBannerStyle: { backgroundColor: '#7e22ce', color: '#ffffff' },
  },
];

/** Dynamic Volunteer Team managed exclusively by the Single Secret Admin */
export interface TeamRecord {
  id: string;
  teamName: string;
  pin: string;
  assignedCheckpoints: CheckpointNumber[];
}

export interface AdminConfig {
  username: string;
  password: string;
}

export type AuthSession =
  | {
      role: 'team';
      teamId: string;
      teamName: string;
      loggedInAt: string;
    }
  | {
      role: 'admin';
      username: string;
      loggedInAt: string;
    };

export interface ProcessionItem {
  id: string;
  sectionId: SectionId;
  name: string;
  /** Locked Checkpoint 0 baseline amount — all CP 1–9 compare against this */
  startCount: number;
  order: number;
}

export interface NumberedProcessionItem extends ProcessionItem {
  /** Continuous sequential number (1, 2, 3...) skipping all 4 section banners */
  seqNumber: number;
}

/** GPS-ready location coordinates (null during manual entry; ready for future Geolocation) */
export interface LocationCoordinates {
  lat: number;
  lng: number;
}

export interface SubmittedItemRecord {
  count: number;
  submittedBy: string;
  submittedTeamId: string; // teamId or 'admin'
  submittedAt: string;
  location: string;
  overriddenByAdmin?: boolean;
  overrideNote?: string;
  overriddenAt?: string;
}

export interface CheckpointData {
  /** Manual checkpoint location entered & confirmed once on first login, then locked */
  location: string;
  locationLocked?: boolean;
  locationSource: 'manual' | 'gps';
  coords: LocationCoordinates | null;
  locationConfirmedBy: string | null;
  locationConfirmedAt: string | null;
  /** Per-item submitted & locked records (irreversible for teams; Admin can override) */
  submittedItems: Record<string, SubmittedItemRecord>;
  /** Mirror of counts for fast reads */
  counts: Record<string, number>;
  lastUpdatedBy: string | null;
  lastUpdatedTeamId: string | null;
  lastUpdatedAt: string | null;
  /** Checkpoint-level final confirmation lock (CP 9 finalized unlocks PDF export) */
  isFinalized: boolean;
  finalizedBy: string | null;
  finalizedAt: string | null;
}

export type ActivityActionType =
  | 'CP0_LOCKED'
  | 'TEAM_LOGIN'
  | 'LOCATION_CONFIRMED'
  | 'ITEM_SUBMITTED'
  | 'CHECKPOINT_FINALIZED'
  | 'ADMIN_OVERRIDE_ITEM'
  | 'ADMIN_UNLOCK_CHECKPOINT'
  | 'ADMIN_TEAM_UPDATE'
  | 'ADMIN_CP_REASSIGN'
  | 'ADMIN_EVENT_RESET';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actionType: ActivityActionType;
  actorRole: 'admin' | 'team';
  actorName: string;
  actorTeamId: string;
  checkpoint: CheckpointNumber | null;
  location?: string;
  itemId?: string;
  itemSeqNumber?: number;
  itemName?: string;
  sectionId?: SectionId;
  previousValue?: number | null;
  newValue?: number;
  referenceValue?: number;
  variance?: number;
  note?: string;
  summary: string;
}

export interface PeraheraState {
  eventTitle: string;
  /** True once Checkpoint 0 initial baseline is locked */
  cp0Locked: boolean;
  cp0LockedAt: string | null;
  cp0LockedBy: string | null;
  adminConfig: AdminConfig;
  /** Dynamic volunteer teams managed exclusively by Secret Admin */
  teams: TeamRecord[];
  /** Fixed procession items once CP 0 is locked */
  items: ProcessionItem[];
  /** Checkpoints keyed "0" through "9" */
  checkpoints: Record<string, CheckpointData>;
  /** Complete chronological audit trail (including all Admin overrides) */
  activityLog: ActivityLogEntry[];
}

export type SyncStatus =
  | 'firebase-connected'
  | 'firebase-connecting'
  | 'firebase-offline'
  | 'local-preview';

export type MatchStatus = 'pending' | 'matched' | 'missing' | 'extra';

export interface CountComparison {
  status: MatchStatus;
  currentCount: number | null;
  referenceCount: number;
  variance: number; // current - CP 0 locked baseline
}

export function getCheckpointLabel(cp: CheckpointNumber): string {
  if (cp === 0) return 'CP 0 · Initial Baseline';
  if (cp === 9) return 'CP 9 · Final Temple Return';
  return `Checkpoint ${cp}`;
}

export function getCheckpointShortLabel(cp: CheckpointNumber): string {
  if (cp === 0) return 'CP 0';
  if (cp === 9) return 'CP 9';
  return `CP ${cp}`;
}

export function createDefaultAdminConfig(): AdminConfig {
  const envUser =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_ADMIN_USERNAME
      ? String(import.meta.env.VITE_ADMIN_USERNAME).trim()
      : '';
  const envPass =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_ADMIN_PASSWORD
      ? String(import.meta.env.VITE_ADMIN_PASSWORD).trim()
      : '';

  return {
    username: envUser || 'admin',
    password: envPass || 'admin1234',
  };
}

export function createDefaultTeams(): TeamRecord[] {
  return [
    { id: 'team-1', teamName: 'Team 1', pin: '1111', assignedCheckpoints: [0, 1, 2] },
    { id: 'team-2', teamName: 'Team 2', pin: '2222', assignedCheckpoints: [3, 4] },
    { id: 'team-3', teamName: 'Team 3', pin: '3333', assignedCheckpoints: [5, 6] },
    { id: 'team-4', teamName: 'Team 4', pin: '4444', assignedCheckpoints: [7, 8, 9] },
  ];
}

export function getAssignedTeamsForCheckpoint(
  teams: TeamRecord[],
  cp: CheckpointNumber
): TeamRecord[] {
  return teams.filter((t) => t.assignedCheckpoints.includes(cp));
}

export function isTeamAssignedToCheckpoint(
  teams: TeamRecord[],
  teamId: string,
  cp: CheckpointNumber
): boolean {
  const team = teams.find((t) => t.id === teamId);
  return Boolean(team && team.assignedCheckpoints.includes(cp));
}

/**
 * Continuous sequential numbering (1, 2, 3...) across the 4 sections,
 * skipping all 4 section headings without numbering or resetting.
 */
export function getNumberedProcessionItems(items: ProcessionItem[]): NumberedProcessionItem[] {
  const result: NumberedProcessionItem[] = [];
  let seq = 1;

  for (const section of PROCESSION_SECTIONS) {
    const sectionItems = items
      .filter((item) => item.sectionId === section.id)
      .sort((a, b) => a.order - b.order);

    for (const item of sectionItems) {
      result.push({ ...item, seqNumber: seq });
      seq += 1;
    }
  }

  return result;
}

/**
 * ALWAYS compares directly against Checkpoint 0 baseline (`startCount`):
 *  - Lower than CP 0  -> 'missing' (Red)
 *  - Higher than CP 0 -> 'extra'   (Yellow)
 *  - Equal to CP 0    -> 'matched' (Green)
 */
export function compareCountAgainstBaseline(
  value: number | null,
  startCount: number
): CountComparison {
  if (value === null) {
    return {
      status: 'pending',
      currentCount: null,
      referenceCount: startCount,
      variance: 0,
    };
  }

  const variance = value - startCount;
  let status: MatchStatus = 'matched';
  if (variance < 0) status = 'missing';
  else if (variance > 0) status = 'extra';

  return {
    status,
    currentCount: value,
    referenceCount: startCount,
    variance,
  };
}

export function compareCheckpointItem(
  state: PeraheraState,
  checkpoint: CheckpointNumber,
  item: ProcessionItem
): CountComparison {
  if (checkpoint === 0) {
    return compareCountAgainstBaseline(state.cp0Locked ? item.startCount : null, item.startCount);
  }
  const cpData = state.checkpoints[String(checkpoint)];
  const submitted = cpData?.submittedItems?.[item.id];
  const rawCurrent =
    submitted && typeof submitted.count === 'number'
      ? submitted.count
      : typeof cpData?.counts?.[item.id] === 'number'
      ? cpData.counts[item.id]
      : null;

  return compareCountAgainstBaseline(rawCurrent, item.startCount);
}

export function isCheckpointLocationLocked(cp: CheckpointData | undefined): boolean {
  if (!cp) return false;
  return Boolean(
    (cp.locationLocked || cp.locationConfirmedAt) && cp.location && cp.location.trim().length > 0
  );
}

export function createEmptyCheckpointData(defaultLocation = ''): CheckpointData {
  return {
    location: defaultLocation,
    locationLocked: false,
    locationSource: 'manual',
    coords: null,
    locationConfirmedBy: null,
    locationConfirmedAt: null,
    submittedItems: {},
    counts: {},
    lastUpdatedBy: null,
    lastUpdatedTeamId: null,
    lastUpdatedAt: null,
    isFinalized: false,
    finalizedBy: null,
    finalizedAt: null,
  };
}

export function createEmptyCheckpoints(): Record<string, CheckpointData> {
  const map: Record<string, CheckpointData> = {};
  for (const cp of ALL_CHECKPOINTS) {
    map[String(cp)] = createEmptyCheckpointData(
      cp === 0 ? 'Temple Departure (CP 0)' : ''
    );
  }
  return map;
}

export function createInitialPeraheraState(): PeraheraState {
  return {
    eventTitle: 'Annual Maha Perahera',
    cp0Locked: false,
    cp0LockedAt: null,
    cp0LockedBy: null,
    adminConfig: createDefaultAdminConfig(),
    teams: createDefaultTeams(),
    items: [],
    checkpoints: createEmptyCheckpoints(),
    activityLog: [],
  };
}

export function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export function formatVariance(variance: number): string {
  if (variance > 0) return `+${variance}`;
  return String(variance);
}

export function describeVariance(variance: number): string {
  if (variance < 0) return `Decreased by ${Math.abs(variance)} (${variance})`;
  if (variance > 0) return `Increased by ${variance} (+${variance})`;
  return 'Matched CP 0 (0)';
}
