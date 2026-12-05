import React, { useEffect, useMemo, useState } from 'react';
import {
  Shield,
  Users,
  ClipboardEdit,
  FileBarChart2,
  Sun,
  Moon,
  LogOut,
  Wifi,
  WifiOff,
  Radio,
  Eye,
  EyeOff,
  Check,
  KeyRound,
  Plus,
  Trash2,
  Shuffle,
  CloudUpload,
} from 'lucide-react';
import {
  ALL_CHECKPOINTS,
  AdminConfig,
  AuthSession,
  CheckpointNumber,
  PeraheraState,
  ProcessionItem,
  SyncStatus,
  TeamRecord,
} from '../types';
import { CheckpointTrackerView } from './CheckpointTrackerView';
import { FinalReportsView } from './FinalReportsView';

type AdminTab = 'teams' | 'checkpoints' | 'reports';

interface AdminEnvironmentProps {
  state: PeraheraState;
  session: Extract<AuthSession, { role: 'admin' }>;
  syncStatus: SyncStatus;
  pendingQueueCount: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onLogout: () => void;
  onSaveTeams: (
    teams: TeamRecord[],
    actionType: 'ADMIN_TEAM_UPDATE' | 'ADMIN_CP_REASSIGN',
    summary?: string
  ) => Promise<void>;
  onUpdateAdminConfig: (config: AdminConfig) => Promise<void>;
  onConfirmLocation: (checkpoint: CheckpointNumber, location: string) => Promise<void>;
  onSaveCp0Draft: (eventTitle: string, items: ProcessionItem[]) => Promise<void>;
  onLockCp0: (eventTitle: string, items: ProcessionItem[]) => Promise<void>;
  onSubmitItem: (checkpoint: CheckpointNumber, itemId: string, count: number) => Promise<void>;
  onUpdateProcessionAtCp1: (params: {
    nextItems: ProcessionItem[];
    summary: string;
    newlyAddedItem?: { id: string; count: number };
    syncCp1ItemCount?: { id: string; count: number };
  }) => Promise<void>;
  onFinalizeCheckpoint: (checkpoint: CheckpointNumber) => Promise<void>;
  onAdminOverrideItem: (params: {
    checkpoint: CheckpointNumber;
    itemId: string;
    newValue: number;
    note: string;
  }) => Promise<void>;
  onAdminUnlockCheckpoint: (checkpoint: CheckpointNumber, reason: string) => Promise<void>;
  onResetEvent: () => Promise<void>;
}

export const AdminEnvironment: React.FC<AdminEnvironmentProps> = ({
  state,
  session,
  syncStatus,
  pendingQueueCount,
  theme,
  onToggleTheme,
  onLogout,
  onSaveTeams,
  onUpdateAdminConfig,
  onConfirmLocation,
  onSaveCp0Draft,
  onLockCp0,
  onSubmitItem,
  onUpdateProcessionAtCp1,
  onFinalizeCheckpoint,
  onAdminOverrideItem,
  onAdminUnlockCheckpoint,
  onResetEvent,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('teams');
  const [adminActiveCp, setAdminActiveCp] = useState<CheckpointNumber>(state.cp0Locked ? 1 : 0);

  const [teamsDraft, setTeamsDraft] = useState<TeamRecord[]>(state.teams);
  const [showTeamPins, setShowTeamPins] = useState(false);
  const [hasUnsavedTextEdits, setHasUnsavedTextEdits] = useState(false);
  const [teamsSavedMsg, setTeamsSavedMsg] = useState('');
  const [teamsError, setTeamsError] = useState('');

  const [adminUserDraft, setAdminUserDraft] = useState(state.adminConfig.username);
  const [adminPassDraft, setAdminPassDraft] = useState(state.adminConfig.password);
  const [adminPassConfirm, setAdminPassConfirm] = useState(state.adminConfig.password);
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [adminSavedMsg, setAdminSavedMsg] = useState('');
  const [adminError, setAdminError] = useState('');

  const remoteTeamsSig = useMemo(() => JSON.stringify(state.teams), [state.teams]);

  useEffect(() => {
    setTeamsDraft(state.teams);
    setHasUnsavedTextEdits(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteTeamsSig]);

  useEffect(() => {
    setAdminUserDraft(state.adminConfig.username);
    setAdminPassDraft(state.adminConfig.password);
    setAdminPassConfirm(state.adminConfig.password);
  }, [state.adminConfig.username, state.adminConfig.password]);

  const syncText =
    syncStatus === 'firebase-connected'
      ? 'Firebase Live'
      : syncStatus === 'firebase-connecting'
      ? 'Connecting...'
      : syncStatus === 'firebase-offline'
      ? 'Offline'
      : 'Preview Mode';

  // Coverage map of CP 0–9 across draft teams
  const unassignedCps = useMemo(() => {
    const assignedSet = new Set<CheckpointNumber>();
    for (const t of teamsDraft) {
      for (const cp of t.assignedCheckpoints) assignedSet.add(cp);
    }
    return ALL_CHECKPOINTS.filter((cp) => !assignedSet.has(cp));
  }, [teamsDraft]);

  const validateTeams = (
    list: TeamRecord[]
  ): { ok: true; cleaned: TeamRecord[] } | { ok: false; error: string } => {
    const seen = new Set<string>();
    for (const t of list) {
      const cleanName = t.teamName.trim();
      const cleanPin = t.pin.trim();
      if (!cleanName || !cleanPin) {
        return { ok: false, error: 'Every team must have both a Team Name and a Password / PIN.' };
      }
      if (cleanName.toLowerCase() === state.adminConfig.username.trim().toLowerCase()) {
        return { ok: false, error: 'A Team Name cannot match the Secret Admin ID.' };
      }
      const lower = cleanName.toLowerCase();
      if (seen.has(lower)) {
        return {
          ok: false,
          error: `Duplicate Team Name "${cleanName}". Each team name must be unique.`,
        };
      }
      seen.add(lower);
    }
    return {
      ok: true,
      cleaned: list.map((t) => ({
        ...t,
        teamName: t.teamName.trim(),
        pin: t.pin.trim(),
      })),
    };
  };

  const pushTeamsLive = async (
    nextList: TeamRecord[],
    actionType: 'ADMIN_TEAM_UPDATE' | 'ADMIN_CP_REASSIGN',
    toastText: string
  ) => {
    const check = validateTeams(nextList);
    if (!check.ok) {
      setTeamsError(check.error);
      return;
    }
    await onSaveTeams(check.cleaned, actionType);
    setHasUnsavedTextEdits(false);
    setTeamsError('');
    setTeamsSavedMsg(toastText);
    window.setTimeout(() => setTeamsSavedMsg(''), 2800);
  };

  const handleTeamField = (id: string, field: 'teamName' | 'pin', value: string) => {
    setTeamsDraft((prev) => prev.map((t) => (t.id === id ? { ...t, [field]: value } : t)));
    setHasUnsavedTextEdits(true);
    setTeamsError('');
    setTeamsSavedMsg('');
  };

  /** Toggle CP assignment on a team — pushes live immediately to all connected login screens */
  const handleToggleTeamCp = (teamId: string, cp: CheckpointNumber) => {
    const targetHadCp =
      teamsDraft.find((t) => t.id === teamId)?.assignedCheckpoints.includes(cp) ?? false;

    const nextList = teamsDraft.map((team) => {
      const hasCp = team.assignedCheckpoints.includes(cp);
      if (team.id === teamId) {
        const nextCps = hasCp
          ? team.assignedCheckpoints.filter((c) => c !== cp)
          : [...team.assignedCheckpoints, cp].sort((a, b) => a - b);
        return { ...team, assignedCheckpoints: nextCps };
      }
      // If assigning cp to teamId, automatically remove it from any other team
      if (!targetHadCp && hasCp) {
        return {
          ...team,
          assignedCheckpoints: team.assignedCheckpoints.filter((c) => c !== cp),
        };
      }
      return team;
    });

    setTeamsDraft(nextList);
    void pushTeamsLive(nextList, 'ADMIN_CP_REASSIGN', `CP ${cp} assignment synced live.`);
  };

  const handleAddTeam = () => {
    let nextIdx = teamsDraft.length + 1;
    const existingNames = new Set(teamsDraft.map((t) => t.teamName.trim().toLowerCase()));
    while (existingNames.has(`team ${nextIdx}`)) {
      nextIdx += 1;
    }
    const randomPin = String(Math.floor(1000 + Math.random() * 9000));
    const newTeam: TeamRecord = {
      id: `team-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      teamName: `Team ${nextIdx}`,
      pin: randomPin,
      assignedCheckpoints: [],
    };
    const nextList = [...teamsDraft, newTeam];
    setTeamsDraft(nextList);
    void pushTeamsLive(nextList, 'ADMIN_TEAM_UPDATE', `${newTeam.teamName} added & synced live.`);
  };

  const handleRemoveTeam = (id: string) => {
    if (teamsDraft.length <= 1) {
      setTeamsError('At least 1 team must remain.');
      return;
    }
    const removed = teamsDraft.find((t) => t.id === id);
    const nextList = teamsDraft.filter((t) => t.id !== id);
    setTeamsDraft(nextList);
    void pushTeamsLive(
      nextList,
      'ADMIN_TEAM_UPDATE',
      `${removed?.teamName || 'Team'} removed & synced live.`
    );
  };

  /** Randomize CP 0–9 cleanly across all active teams and push live immediately */
  const handleRandomAssign = () => {
    if (teamsDraft.length === 0) return;
    const shuffled: CheckpointNumber[] = [...ALL_CHECKPOINTS];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const buckets: CheckpointNumber[][] = teamsDraft.map(() => []);
    shuffled.forEach((cp, idx) => {
      buckets[idx % teamsDraft.length].push(cp);
    });

    const nextList = teamsDraft.map((team, idx) => ({
      ...team,
      assignedCheckpoints: buckets[idx].sort((a, b) => a - b),
    }));
    setTeamsDraft(nextList);
    void pushTeamsLive(nextList, 'ADMIN_CP_REASSIGN', 'Random CP 0–9 assignments pushed live.');
  };

  const handleSaveTeams = async (e: React.FormEvent) => {
    e.preventDefault();
    await pushTeamsLive(
      teamsDraft,
      'ADMIN_TEAM_UPDATE',
      'Team names, passwords & assignments synced live.'
    );
  };

  const isChangingAdminPass = adminPassDraft !== state.adminConfig.password;

  const handleSaveAdminCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = adminUserDraft.trim();
    const cleanPass = adminPassDraft.trim();
    if (!cleanUser || cleanPass.length < 4) {
      setAdminError('Secret Admin ID is required and password must be at least 4 characters.');
      return;
    }
    if (isChangingAdminPass && cleanPass !== adminPassConfirm.trim()) {
      setAdminError('New Admin Password and Confirm Password do not match.');
      return;
    }
    const conflict = state.teams.some(
      (t) => t.teamName.trim().toLowerCase() === cleanUser.toLowerCase()
    );
    if (conflict) {
      setAdminError('Secret Admin ID cannot match an existing Team Name.');
      return;
    }
    await onUpdateAdminConfig({ username: cleanUser, password: cleanPass });
    setAdminError('');
    setAdminSavedMsg('Admin ID & Password updated live.');
    window.setTimeout(() => setAdminSavedMsg(''), 3000);
  };

  return (
    <div className="min-h-dvh flex flex-col bg-stone-50 dark:bg-[#0b101b] text-slate-900 dark:text-slate-100">
      {/* Compact Secret Admin Top Bar */}
      <header className="no-print sticky top-0 z-30 w-full border-b border-amber-500/35 bg-white/95 dark:bg-[#101726]/95 backdrop-blur-md pt-safe">
        <div className="max-w-lg mx-auto px-2.5 h-11 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-extrabold text-xs leading-tight truncate">
                Secret Admin Environment
              </div>
              <div className="flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-400 leading-none mt-0.5">
                {syncStatus === 'firebase-connected' ? (
                  <Wifi className="w-2.5 h-2.5 shrink-0" />
                ) : syncStatus === 'firebase-offline' ? (
                  <WifiOff className="w-2.5 h-2.5 text-red-500 shrink-0" />
                ) : (
                  <Radio className="w-2.5 h-2.5 shrink-0" />
                )}
                <span className="truncate">{syncText}</span>
                {pendingQueueCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 font-mono-num font-bold shrink-0">
                    · <CloudUpload className="w-2.5 h-2.5" /> {pendingQueueCount}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[34px] min-w-[34px] rounded-lg border border-stone-200 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
              aria-label="Toggle theme"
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
              className="min-h-[34px] px-2 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          </div>
        </div>
      </header>

      {/* Admin 3-Tab Switcher */}
      <div className="no-print w-full max-w-lg mx-auto px-2.5 pt-2.5">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stone-200/70 dark:bg-[#121a2b] border border-stone-200 dark:border-slate-800">
          {(
            [
              { id: 'teams', label: 'Teams & CPs', icon: Users },
              { id: 'checkpoints', label: 'CP 0–9 Live', icon: ClipboardEdit },
              { id: 'reports', label: 'Reports & Reset', icon: FileBarChart2 },
            ] as { id: AdminTab; label: string; icon: React.FC<{ className?: string }> }[]
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Admin Content */}
      <main className="print-shell flex-1 w-full max-w-lg mx-auto px-2.5 pt-2.5 pb-6">
        {activeTab === 'teams' && (
          <div className="space-y-3">
            {/* Dynamic Teams + Custom/Random CP 0–9 Assignment */}
            <form
              onSubmit={handleSaveTeams}
              className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-3 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h1 className="font-display font-extrabold text-sm text-slate-900 dark:text-slate-50">
                    Dynamic Teams, Passwords &amp; CP 0–9
                  </h1>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Only Admin can set or change team passwords. CP taps update the Login screen live.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTeamPins((v) => !v)}
                  className="min-h-[32px] px-2 rounded-lg border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-[10.5px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {showTeamPins ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{showTeamPins ? 'Hide' : 'Show'}</span>
                </button>
              </div>

              {/* Quick Actions: Randomize + Add Team */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleRandomAssign}
                  className="min-h-[38px] px-2.5 rounded-lg border border-amber-500/60 bg-amber-500/15 text-amber-900 dark:text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
                >
                  <Shuffle className="w-3.5 h-3.5 shrink-0" />
                  <span>Random Assign 0–9</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddTeam}
                  className="min-h-[38px] px-2.5 rounded-lg border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-[#182235] text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Add Team ({teamsDraft.length})</span>
                </button>
              </div>

              {/* Coverage Indicator */}
              {unassignedCps.length > 0 && (
                <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-400/50 text-[10.5px] text-amber-900 dark:text-amber-200">
                  Unassigned (Admin only):{' '}
                  <strong className="font-mono-num">
                    {unassignedCps.map((c) => `CP ${c}`).join(', ')}
                  </strong>
                </div>
              )}

              {/* Team Cards */}
              <div className="space-y-2">
                {teamsDraft.map((team, idx) => (
                  <div
                    key={team.id}
                    className="rounded-xl border border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-[#0e1524] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-xs text-slate-700 dark:text-slate-300">
                        Slot #{idx + 1} ·{' '}
                        <span className="font-mono-num text-amber-700 dark:text-amber-400">
                          {team.assignedCheckpoints.length > 0
                            ? team.assignedCheckpoints.map((c) => `CP${c}`).join(', ')
                            : 'No CPs'}
                        </span>
                      </span>
                      {teamsDraft.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTeam(team.id)}
                          aria-label={`Remove ${team.teamName}`}
                          className="min-h-[28px] min-w-[28px] rounded-md text-red-600 dark:text-red-400 hover:bg-red-500/15 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                          Team Name
                        </label>
                        <input
                          type="text"
                          maxLength={28}
                          value={team.teamName}
                          onChange={(e) => handleTeamField(team.id, 'teamName', e.target.value)}
                          className="w-full min-h-[36px] px-2 rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-[#141d2f] text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                          Team Password / PIN
                        </label>
                        <input
                          type={showTeamPins ? 'text' : 'password'}
                          maxLength={24}
                          value={team.pin}
                          onChange={(e) => handleTeamField(team.id, 'pin', e.target.value)}
                          className="w-full min-h-[36px] px-2 rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-[#141d2f] text-xs font-mono-num font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    </div>

                    {/* Custom Checkpoint 0–9 Assignment Toggles (auto-sync live on tap) */}
                    <div>
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Assign Checkpoints (taps push live immediately):
                      </div>
                      <div className="grid grid-cols-10 gap-1">
                        {ALL_CHECKPOINTS.map((cp) => {
                          const assignedHere = team.assignedCheckpoints.includes(cp);
                          return (
                            <button
                              key={cp}
                              type="button"
                              onClick={() => handleToggleTeamCp(team.id, cp)}
                              className={`min-h-[30px] rounded-md font-mono-num text-[11px] font-bold border transition-colors cursor-pointer ${
                                assignedHere
                                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-white dark:bg-[#152035] border-stone-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {cp}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {teamsError && (
                <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-700 text-xs text-red-800 dark:text-red-200">
                  {teamsError}
                </div>
              )}

              {teamsSavedMsg && (
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-400 dark:border-emerald-700 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{teamsSavedMsg}</span>
                </div>
              )}

              <button
                type="submit"
                className={`w-full min-h-[44px] rounded-xl font-display font-extrabold text-sm cursor-pointer active:scale-[0.98] transition-all ${
                  hasUnsavedTextEdits
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 ring-2 ring-amber-400/50'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {hasUnsavedTextEdits
                  ? 'Save Team Name / Password Changes Live'
                  : 'Save Teams & Passwords Live'}
              </button>
            </form>

            {/* Single Secret Admin Password & ID Card */}
            <form
              onSubmit={handleSaveAdminCreds}
              className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-3 space-y-2.5"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-500 shrink-0" />
                <div>
                  <h2 className="font-display font-extrabold text-xs text-slate-900 dark:text-slate-50">
                    Change Admin Password &amp; Secret ID
                  </h2>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    Only Admin can update Admin credentials. Entered silently on the Team Sign In screen.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                    Secret Admin ID
                  </label>
                  <input
                    type="text"
                    maxLength={28}
                    value={adminUserDraft}
                    onChange={(e) => {
                      setAdminUserDraft(e.target.value);
                      setAdminError('');
                    }}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                    Admin Password
                  </label>
                  <div className="relative">
                    <input
                      type={showAdminPass ? 'text' : 'password'}
                      maxLength={32}
                      value={adminPassDraft}
                      onChange={(e) => {
                        setAdminPassDraft(e.target.value);
                        setAdminError('');
                      }}
                      className="w-full min-h-[38px] pl-2.5 pr-8 rounded-lg border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-xs font-mono-num font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass((v) => !v)}
                      aria-label="Toggle admin password"
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 cursor-pointer"
                    >
                      {showAdminPass ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {isChangingAdminPass && (
                <div>
                  <label className="block text-[10px] font-semibold text-amber-700 dark:text-amber-400 mb-0.5">
                    Confirm New Admin Password
                  </label>
                  <input
                    type={showAdminPass ? 'text' : 'password'}
                    maxLength={32}
                    value={adminPassConfirm}
                    onChange={(e) => {
                      setAdminPassConfirm(e.target.value);
                      setAdminError('');
                    }}
                    placeholder="Re-enter new Admin password"
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-amber-500/60 bg-stone-50 dark:bg-[#0e1524] text-xs font-mono-num font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              {adminError && (
                <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-700 text-xs text-red-800 dark:text-red-200">
                  {adminError}
                </div>
              )}

              {adminSavedMsg && (
                <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-400 dark:border-emerald-700 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{adminSavedMsg}</span>
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[40px] rounded-xl border border-amber-500/60 bg-amber-500/15 text-amber-900 dark:text-amber-300 font-display font-bold text-xs cursor-pointer active:scale-[0.98] transition-transform"
              >
                Update Admin Password &amp; ID
              </button>
            </form>
          </div>
        )}

        {activeTab === 'checkpoints' && (
          <CheckpointTrackerView
            state={state}
            session={session}
            activeCheckpoint={adminActiveCp}
            onSelectCheckpoint={setAdminActiveCp}
            onConfirmLocation={onConfirmLocation}
            onSaveCp0Draft={onSaveCp0Draft}
            onLockCp0={onLockCp0}
            onSubmitItem={onSubmitItem}
            onUpdateProcessionAtCp1={onUpdateProcessionAtCp1}
            onFinalizeCheckpoint={onFinalizeCheckpoint}
            onAdminOverrideItem={onAdminOverrideItem}
            onAdminUnlockCheckpoint={onAdminUnlockCheckpoint}
          />
        )}

        {activeTab === 'reports' && (
          <FinalReportsView
            state={state}
            session={session}
            onResetEvent={onResetEvent}
            allowReset={true}
          />
        )}
      </main>
    </div>
  );
};
