import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  Sun,
  Moon,
  Lock,
  ArrowRight,
  Wifi,
  WifiOff,
  Radio,
  Eye,
  EyeOff,
  MapPin,
  CheckCircle2,
  ArrowLeft,
  CloudUpload,
  Check,
} from 'lucide-react';
import {
  CheckpointNumber,
  PeraheraState,
  SyncStatus,
  getCheckpointShortLabel,
  isCheckpointLocationLocked,
} from '../types';

interface LoginScreenProps {
  state: PeraheraState;
  onLoginAdmin: (username: string) => void;
  onLoginTeamWithLocation: (params: {
    teamId: string;
    teamName: string;
    activeCheckpoint: CheckpointNumber;
    locations: { checkpoint: CheckpointNumber; location: string }[];
  }) => Promise<void>;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  syncStatus: SyncStatus;
  pendingQueueCount: number;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  state,
  onLoginAdmin,
  onLoginTeamWithLocation,
  theme,
  onToggleTheme,
  syncStatus,
  pendingQueueCount,
}) => {
  const [teamNameInput, setTeamNameInput] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoggingInDirect, setIsLoggingInDirect] = useState(false);
  const [liveUpdateFlash, setLiveUpdateFlash] = useState(false);

  // Step 2 after Team authentication: ONLY shown when assigned checkpoint(s) do not yet have locked locations
  const [pendingTeamId, setPendingTeamId] = useState<string | null>(null);
  const [selectedCp, setSelectedCp] = useState<CheckpointNumber>(1);
  const [locationInputs, setLocationInputs] = useState<Record<number, string>>({});
  const [locationError, setLocationError] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);

  // Derive live pending team directly from real-time state.teams
  const pendingTeam = useMemo(
    () => (pendingTeamId ? state.teams.find((t) => t.id === pendingTeamId) ?? null : null),
    [pendingTeamId, state.teams]
  );

  // Split pendingTeam's assigned checkpoints into already-locked vs. needing one-time location lock
  const pendingUnconfirmedCps = useMemo(() => {
    if (!pendingTeam) return [] as CheckpointNumber[];
    return pendingTeam.assignedCheckpoints.filter(
      (cp) => !isCheckpointLocationLocked(state.checkpoints[String(cp)])
    );
  }, [pendingTeam, state.checkpoints]);

  const pendingLockedCps = useMemo(() => {
    if (!pendingTeam) return [] as CheckpointNumber[];
    return pendingTeam.assignedCheckpoints.filter((cp) =>
      isCheckpointLocationLocked(state.checkpoints[String(cp)])
    );
  }, [pendingTeam, state.checkpoints]);

  // Derive currently selected/typed team live from real-time state.teams
  const matchedPreviewTeam = useMemo(() => {
    const trimmed = teamNameInput.trim().toLowerCase();
    if (trimmed) {
      const byName = state.teams.find((t) => t.teamName.trim().toLowerCase() === trimmed);
      if (byName) return byName;
    }
    if (selectedTeamId) {
      return state.teams.find((t) => t.id === selectedTeamId) ?? null;
    }
    return null;
  }, [teamNameInput, selectedTeamId, state.teams]);

  // Watch real-time team / checkpoint assignment changes and keep login UI synced instantaneously
  const teamsSignature = useMemo(
    () =>
      state.teams
        .map((t) => `${t.id}:${t.teamName}:${t.assignedCheckpoints.join(',')}`)
        .join('|'),
    [state.teams]
  );
  const prevSignatureRef = useRef<string>(teamsSignature);

  useEffect(() => {
    if (prevSignatureRef.current !== teamsSignature) {
      prevSignatureRef.current = teamsSignature;
      setLiveUpdateFlash(true);
      const timer = window.setTimeout(() => setLiveUpdateFlash(false), 3500);

      // If the user tapped a team card and that team was renamed live, sync the input automatically
      if (selectedTeamId) {
        const liveSelected = state.teams.find((t) => t.id === selectedTeamId);
        if (liveSelected) {
          setTeamNameInput(liveSelected.teamName);
        } else {
          setSelectedTeamId(null);
        }
      }

      return () => window.clearTimeout(timer);
    }
  }, [teamsSignature, selectedTeamId, state.teams]);

  // Keep Step 2 active checkpoint synced if assignments change live while confirming location
  useEffect(() => {
    if (!pendingTeamId) return;
    if (!pendingTeam) {
      setPendingTeamId(null);
      setError('This team was updated or removed. Please sign in again.');
      return;
    }
    if (
      pendingTeam.assignedCheckpoints.length > 0 &&
      !pendingTeam.assignedCheckpoints.includes(selectedCp)
    ) {
      const nextDefault = pendingTeam.assignedCheckpoints[0];
      setSelectedCp(nextDefault);
      setLocationInputs((prev) => {
        const next = { ...prev };
        for (const cp of pendingTeam.assignedCheckpoints) {
          if (next[cp] === undefined) {
            next[cp] = state.checkpoints[String(cp)]?.location || '';
          }
        }
        return next;
      });
    }
  }, [pendingTeamId, pendingTeam, selectedCp, state.checkpoints]);

  const syncLabel =
    syncStatus === 'firebase-connected'
      ? 'Live Sync: Firebase'
      : syncStatus === 'firebase-connecting'
      ? 'Connecting...'
      : syncStatus === 'firebase-offline'
      ? 'Weak Signal / Offline'
      : 'Preview Mode';

  const pickResumeCheckpoint = (assigned: CheckpointNumber[]): CheckpointNumber => {
    if (assigned.length === 0) return 1;
    // Prefer the first unfinished assigned checkpoint so the team resumes right where they stopped
    const unfinished = assigned.find((cp) =>
      cp === 0 ? !state.cp0Locked : !state.checkpoints[String(cp)]?.isFinalized
    );
    return unfinished ?? assigned[0];
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const enteredName = teamNameInput.trim();
    const enteredPass = passwordInput.trim();

    if (!enteredName || !enteredPass) {
      setError('Enter both Team Name and PIN.');
      return;
    }

    // Hidden single Secret Admin entry directly inside the standard Team Name & PIN form
    if (
      enteredName.toLowerCase() === state.adminConfig.username.trim().toLowerCase() &&
      enteredPass === state.adminConfig.password
    ) {
      onLoginAdmin(state.adminConfig.username.trim());
      return;
    }

    // Match against dynamic teams configured live
    const matchedTeam = state.teams.find(
      (t) =>
        t.teamName.trim().toLowerCase() === enteredName.toLowerCase() &&
        t.pin === enteredPass
    );

    if (!matchedTeam) {
      setError('Invalid Team Name or PIN. Check with your event organizer.');
      return;
    }

    const assigned = matchedTeam.assignedCheckpoints;
    const unconfirmedCps = assigned.filter(
      (cp) => !isCheckpointLocationLocked(state.checkpoints[String(cp)])
    );
    const resumeCp = pickResumeCheckpoint(assigned);

    // If all assigned checkpoint locations are already confirmed & locked (or View-Only),
    // skip the location prompt completely and resume right where the team left off!
    if (unconfirmedCps.length === 0) {
      setIsLoggingInDirect(true);
      setError('');
      try {
        await onLoginTeamWithLocation({
          teamId: matchedTeam.id,
          teamName: matchedTeam.teamName,
          activeCheckpoint: resumeCp,
          locations: [],
        });
      } finally {
        setIsLoggingInDirect(false);
      }
      return;
    }

    // First-time setup (or newly assigned unconfirmed CP): ask ONLY for unconfirmed checkpoint locations
    const initialLocs: Record<number, string> = {};
    for (const cp of unconfirmedCps) {
      initialLocs[cp] = state.checkpoints[String(cp)]?.location || '';
    }

    setPendingTeamId(matchedTeam.id);
    setSelectedCp(unconfirmedCps[0]);
    setLocationInputs(initialLocs);
    setLocationError('');
    setError('');
  };

  const handleConfirmLocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTeam) return;

    // Require location names for all unconfirmed assigned checkpoints so they lock once and are never re-asked
    const cpsToLock =
      pendingUnconfirmedCps.length > 0 ? pendingUnconfirmedCps : [selectedCp];

    const locations: { checkpoint: CheckpointNumber; location: string }[] = [];
    for (const cp of cpsToLock) {
      const val = (locationInputs[cp] || '').trim();
      if (!val) {
        setLocationError(
          `Please enter the location name for ${getCheckpointShortLabel(cp)} before locking.`
        );
        return;
      }
      locations.push({ checkpoint: cp, location: val });
    }

    setIsConfirming(true);
    try {
      await onLoginTeamWithLocation({
        teamId: pendingTeam.id,
        teamName: pendingTeam.teamName,
        activeCheckpoint: selectedCp,
        locations,
      });
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-stone-50 dark:bg-[#0b101b] text-slate-900 dark:text-slate-100">
      {/* Compact Mobile Top Bar */}
      <header className="w-full border-b border-stone-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0f1625]/95 backdrop-blur-md pt-safe">
        <div className="max-w-lg mx-auto px-3 h-11 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <span className="font-display font-bold text-sm tracking-tight truncate">
              Perahera Checkpoint Tracker
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[36px] min-w-[36px] px-2 rounded-lg border border-stone-200 dark:border-slate-700 bg-stone-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 flex items-center gap-1 text-xs font-semibold active:scale-95 transition-transform shrink-0 cursor-pointer"
            aria-label={theme === 'dark' ? 'Switch to Day theme' : 'Switch to Night theme'}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Day</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-700" />
                <span>Night</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Mobile-Only Login Shell */}
      <main className="flex-1 w-full max-w-lg mx-auto px-3 py-4 flex flex-col justify-center">
        {!pendingTeam ? (
          <form
            onSubmit={handleCredentialsSubmit}
            className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-4 space-y-3.5"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {syncStatus === 'firebase-connected' ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                ) : syncStatus === 'firebase-offline' ? (
                  <WifiOff className="w-3.5 h-3.5 text-red-500 shrink-0" />
                ) : (
                  <Radio className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
                <span>{syncLabel}</span>
                {pendingQueueCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                      <CloudUpload className="w-3 h-3" />
                      {pendingQueueCount} queued
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{state.cp0Locked ? 'CP 0 Locked · Live' : 'CP 0 Pending'}</span>
              </div>
              <h1 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-50">
                Team Sign In
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {state.eventTitle} · Enter your assigned Team Name and PIN.
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="login-team-name"
                className="block font-display font-bold text-xs text-slate-800 dark:text-slate-200"
              >
                Team Name
              </label>
              <input
                id="login-team-name"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                value={teamNameInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setTeamNameInput(val);
                  const found = state.teams.find(
                    (t) => t.teamName.trim().toLowerCase() === val.trim().toLowerCase()
                  );
                  setSelectedTeamId(found ? found.id : null);
                  setError('');
                }}
                placeholder="Enter assigned Team Name"
                className="w-full min-h-[44px] px-3 rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Live Selected-Team Assignment Callout (updates immediately when assignments change) */}
            {matchedPreviewTeam && (
              <div className="px-3 py-2 rounded-xl border border-amber-500/45 bg-amber-500/10 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">
                    Assigned to <span className="font-extrabold">{matchedPreviewTeam.teamName}</span>
                  </div>
                  <div className="font-mono-num text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {matchedPreviewTeam.assignedCheckpoints.length > 0
                      ? matchedPreviewTeam.assignedCheckpoints.map((c) => `CP ${c}`).join(', ')
                      : 'View Only (No checkpoints assigned)'}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live
                </span>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="login-team-pin"
                className="block font-display font-bold text-xs text-slate-800 dark:text-slate-200"
              >
                Team PIN
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-team-pin"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    setError('');
                  }}
                  placeholder="Enter Team PIN"
                  className="w-full min-h-[44px] pl-9 pr-10 rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524] text-sm font-mono-num text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide PIN' : 'Show PIN'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-700 text-xs font-medium text-red-800 dark:text-red-200"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoggingInDirect}
              className="w-full min-h-[46px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 active:scale-[0.98] text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 transition-transform cursor-pointer"
            >
              <span>{isLoggingInDirect ? 'Resuming Session...' : 'Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {/* Real-Time Dynamic Team Directory (live-synced without revealing PINs) */}
            <div className="pt-2.5 border-t border-stone-200 dark:border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="font-display font-bold text-slate-600 dark:text-slate-400">
                  Live Team Assignments ({state.teams.length})
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-semibold transition-colors ${
                    liveUpdateFlash
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      liveUpdateFlash ? 'bg-emerald-500 animate-ping' : 'bg-emerald-500/70'
                    }`}
                  />
                  {liveUpdateFlash ? 'Updated live' : 'Tap to select'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {state.teams.map((t) => {
                  const isSelected = matchedPreviewTeam?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTeamId(t.id);
                        setTeamNameInput(t.teamName);
                        setError('');
                      }}
                      className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-amber-500 bg-amber-500/12 ring-1 ring-amber-500/40'
                          : 'border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-[#0e1524] hover:border-amber-500/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {t.teamName}
                        </span>
                        {isSelected && (
                          <Check className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                      </div>
                      <div className="font-mono-num text-[10px] text-amber-700 dark:text-amber-400 truncate mt-0.5">
                        {t.assignedCheckpoints.length > 0
                          ? t.assignedCheckpoints.map((c) => `CP ${c}`).join(', ')
                          : 'View Only'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        ) : (
          /* Step 2: One-Time Manual Checkpoint Location Confirmation & Lock */
          <form
            onSubmit={handleConfirmLocationSubmit}
            className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#121a2b] p-4 space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Signed in as {pendingTeam.teamName}</span>
                </div>
                <h1 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-50">
                  Set Checkpoint Location (One-Time Lock)
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Enter your checkpoint location name once. Once confirmed, it locks permanently so
                  you will never be asked again on refresh or re-login.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingTeamId(null)}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-stone-200 dark:border-slate-700 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
                aria-label="Back to login"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>

            {/* Already-locked locations shown read-only */}
            {pendingLockedCps.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Already Locked Locations</span>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {pendingLockedCps.map((cp) => (
                    <div
                      key={cp}
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="font-mono-num font-bold text-emerald-800 dark:text-emerald-300 shrink-0">
                        {getCheckpointShortLabel(cp)}
                      </span>
                      <span className="text-slate-800 dark:text-slate-200 truncate flex-1 text-right">
                        {state.checkpoints[String(cp)]?.location}
                      </span>
                      <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {pendingTeam.assignedCheckpoints.length > 1 && (
              <div className="space-y-1.5">
                <label className="block font-display font-bold text-xs text-slate-800 dark:text-slate-200">
                  Starting Checkpoint
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {pendingTeam.assignedCheckpoints.map((cp) => {
                    const active = selectedCp === cp;
                    return (
                      <button
                        key={cp}
                        type="button"
                        onClick={() => {
                          setSelectedCp(cp);
                          setLocationError('');
                        }}
                        className={`min-h-[40px] rounded-xl border px-2 font-display font-bold text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-stone-50 dark:bg-[#0e1524] border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {getCheckpointShortLabel(cp)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Input fields ONLY for checkpoints that do not yet have a locked location */}
            <div className="space-y-2.5">
              {pendingUnconfirmedCps.map((cp) => {
                const isActive = cp === selectedCp;
                return (
                  <div key={cp} className="space-y-1">
                    <label
                      htmlFor={`cp-loc-${cp}`}
                      className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200"
                    >
                      <span>{getCheckpointShortLabel(cp)} Location Name</span>
                      <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                        Required · Locks once saved
                      </span>
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id={`cp-loc-${cp}`}
                        type="text"
                        maxLength={60}
                        value={locationInputs[cp] || ''}
                        onChange={(e) => {
                          setLocationInputs((prev) => ({ ...prev, [cp]: e.target.value }));
                          setLocationError('');
                        }}
                        placeholder={
                          cp === 0
                            ? 'e.g., Temple Main Gate'
                            : cp === 9
                            ? 'e.g., Temple Return Gate'
                            : `e.g., Clock Tower Junction (CP ${cp})`
                        }
                        className={`w-full min-h-[44px] pl-9 pr-3 rounded-xl border text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                          isActive
                            ? 'border-amber-500/70 bg-amber-50/40 dark:bg-[#0e1524]'
                            : 'border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-[#0e1524]'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {locationError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-700 text-xs font-medium text-red-800 dark:text-red-200"
              >
                {locationError}
              </div>
            )}

            <button
              type="submit"
              disabled={isConfirming}
              className="w-full min-h-[46px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 active:scale-[0.98] text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 transition-transform cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>
                {isConfirming
                  ? 'Locking Locations...'
                  : `Confirm & Lock ${
                      pendingUnconfirmedCps.length > 1 ? 'Locations' : 'Location'
                    } & Enter`}
              </span>
            </button>
          </form>
        )}
      </main>
    </div>
  );
};
