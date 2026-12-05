/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import {
  AuthSession,
  CheckpointNumber,
  compareCheckpointItem,
  getNumberedProcessionItems,
} from './types';
import { usePeraheraStore } from './hooks/usePeraheraStore';
import { LoginScreen } from './components/LoginScreen';
import { PeraheraIntroSplash } from './components/PeraheraIntroSplash';
import { AdminEnvironment } from './components/AdminEnvironment';
import { ActiveView, TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { CheckpointTrackerView } from './components/CheckpointTrackerView';
import { PreviousCheckpointsView } from './components/PreviousCheckpointsView';
import { FinalReportsView } from './components/FinalReportsView';

const SESSION_STORAGE_KEY = 'perahera_auth_session_v3';
const ACTIVE_CP_STORAGE_KEY = 'perahera_active_cp_v3';
const THEME_STORAGE_KEY = 'perahera_theme';

function loadSavedActiveCp(): CheckpointNumber {
  try {
    const raw = localStorage.getItem(ACTIVE_CP_STORAGE_KEY);
    if (raw === null) return 1;
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 9) {
      return parsed as CheckpointNumber;
    }
    return 1;
  } catch {
    return 1;
  }
}

function loadSavedSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (parsed?.role === 'admin' && parsed.username) return parsed;
    if (parsed?.role === 'team' && parsed.teamId && parsed.teamName) return parsed;
    return null;
  } catch {
    return null;
  }
}

function loadSavedTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export default function App() {
  const {
    state,
    syncStatus,
    pendingQueueCount,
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
  } = usePeraheraStore();

  const [theme, setTheme] = useState<'dark' | 'light'>(loadSavedTheme);
  const [session, setSession] = useState<AuthSession | null>(loadSavedSession);
  const [showIntroSplash, setShowIntroSplash] = useState<boolean>(true);
  const [activeView, setActiveView] = useState<ActiveView>('checkpoint');
  const [activeCheckpoint, setActiveCheckpoint] = useState<CheckpointNumber>(loadSavedActiveCp);

  const handleSelectCheckpoint = (cp: CheckpointNumber) => {
    setActiveCheckpoint(cp);
    try {
      localStorage.setItem(ACTIVE_CP_STORAGE_KEY, String(cp));
    } catch {
      // Ignore storage errors
    }
  };

  // Sync dark/light class & Chrome Mobile address bar theme color
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0b101b' : '#f8f7f4');
    }
  }, [theme]);

  // Keep team session synchronized if Secret Admin renames or removes a team live
  useEffect(() => {
    if (session?.role !== 'team') return;
    const liveTeam = state.teams.find((t) => t.id === session.teamId);
    if (!liveTeam) {
      // Team was removed by Secret Admin
      setSession(null);
      try {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      return;
    }
    if (liveTeam.teamName !== session.teamName) {
      const updated: AuthSession = { ...session, teamName: liveTeam.teamName };
      setSession(updated);
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage errors
      }
    }
  }, [state.teams, session]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleLoginAdmin = (username: string) => {
    const adminSession: AuthSession = {
      role: 'admin',
      username,
      loggedInAt: new Date().toISOString(),
    };
    setSession(adminSession);
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(adminSession));
    } catch {
      // Ignore storage errors
    }
  };

  const handleLoginTeamWithLocation = async (params: {
    teamId: string;
    teamName: string;
    activeCheckpoint: CheckpointNumber;
    locations: { checkpoint: CheckpointNumber; location: string }[];
  }) => {
    const liveTeam = state.teams.find((t) => t.id === params.teamId);
    const savedCp = loadSavedActiveCp();
    const resumeTargetCp: CheckpointNumber =
      params.locations.length === 0 &&
      liveTeam &&
      liveTeam.assignedCheckpoints.includes(savedCp)
        ? savedCp
        : params.activeCheckpoint;

    await recordTeamLoginAndLocations({
      ...params,
      activeCheckpoint: resumeTargetCp,
    });

    const teamSession: AuthSession = {
      role: 'team',
      teamId: params.teamId,
      teamName: params.teamName,
      loggedInAt: new Date().toISOString(),
    };
    setSession(teamSession);
    handleSelectCheckpoint(resumeTargetCp);
    setActiveView('checkpoint');
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(teamSession));
    } catch {
      // Ignore storage errors
    }
  };

  const handleLogout = () => {
    setShowIntroSplash(false);
    setSession(null);
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const activeMismatchCount = useMemo(() => {
    if (!state.cp0Locked || activeCheckpoint === 0) return 0;
    const numbered = getNumberedProcessionItems(state.items);
    let count = 0;
    for (const item of numbered) {
      const cmp = compareCheckpointItem(state, activeCheckpoint, item);
      if (cmp.status === 'missing' || cmp.status === 'extra') count += 1;
    }
    return count;
  }, [state, activeCheckpoint]);

  // 1. Opening Line-Vector Procession Animation + Stealth Login Flow
  if (!session) {
    if (showIntroSplash) {
      return <PeraheraIntroSplash onComplete={() => setShowIntroSplash(false)} />;
    }
    return (
      <LoginScreen
        state={state}
        onLoginAdmin={handleLoginAdmin}
        onLoginTeamWithLocation={handleLoginTeamWithLocation}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        syncStatus={syncStatus}
        pendingQueueCount={pendingQueueCount}
      />
    );
  }

  // 2. Hidden Single Secret Admin Environment
  if (session.role === 'admin') {
    return (
      <AdminEnvironment
        state={state}
        session={session}
        syncStatus={syncStatus}
        pendingQueueCount={pendingQueueCount}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onLogout={handleLogout}
        onSaveTeams={(teams, actionType, summary) =>
          adminSaveTeams(teams, session.username, actionType, summary)
        }
        onUpdateAdminConfig={async (nextConfig) => {
          await adminUpdateConfig(nextConfig);
          const cleanUser = nextConfig.username.trim();
          if (cleanUser && cleanUser !== session.username) {
            const updated: AuthSession = { ...session, username: cleanUser };
            setSession(updated);
            try {
              localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
            } catch {
              // Ignore storage errors
            }
          }
        }}
        onConfirmLocation={(cp, loc) => confirmCheckpointLocation(cp, loc, session)}
        onSaveCp0Draft={saveCp0Draft}
        onLockCp0={(title, items) => lockCheckpoint0(title, items, session)}
        onSubmitItem={(cp, itemId, count) => submitAndLockItem(cp, itemId, count, session)}
        onUpdateProcessionAtCp1={(params) => updateProcessionAtCp1({ ...params, session })}
        onFinalizeCheckpoint={(cp) => finalizeCheckpoint(cp, session)}
        onAdminOverrideItem={(params) =>
          adminOverrideItemCount({ ...params, adminUsername: session.username })
        }
        onAdminUnlockCheckpoint={(cp, reason) =>
          adminUnlockCheckpoint(cp, reason, session.username)
        }
        onResetEvent={() => adminResetEntireEvent(session.username)}
      />
    );
  }

  // 3. Mobile-Only Volunteer Team Workspace
  return (
    <div className="min-h-dvh flex flex-col bg-stone-50 dark:bg-[#0b101b] text-slate-900 dark:text-slate-100">
      <TopBar
        session={session}
        syncStatus={syncStatus}
        pendingQueueCount={pendingQueueCount}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onLogout={handleLogout}
      />

      <main className="print-shell flex-1 w-full max-w-lg mx-auto px-2.5 pt-2">
        {activeView === 'checkpoint' && (
          <CheckpointTrackerView
            state={state}
            session={session}
            activeCheckpoint={activeCheckpoint}
            onSelectCheckpoint={handleSelectCheckpoint}
            onConfirmLocation={(cp, loc) => confirmCheckpointLocation(cp, loc, session)}
            onSaveCp0Draft={saveCp0Draft}
            onLockCp0={(title, items) => lockCheckpoint0(title, items, session)}
            onSubmitItem={(cp, itemId, count) => submitAndLockItem(cp, itemId, count, session)}
            onUpdateProcessionAtCp1={(params) => updateProcessionAtCp1({ ...params, session })}
            onFinalizeCheckpoint={(cp) => finalizeCheckpoint(cp, session)}
            onOpenPreviousCheckpoints={() => setActiveView('previous')}
          />
        )}

        {activeView === 'previous' && (
          <PreviousCheckpointsView
            state={state}
            activeCheckpoint={activeCheckpoint}
            onBackToCheckpoint={() => setActiveView('checkpoint')}
          />
        )}

        {activeView === 'reports' && (
          <FinalReportsView state={state} session={session} allowReset={false} />
        )}
      </main>

      <BottomNav
        activeView={activeView}
        onChangeView={setActiveView}
        mismatchCount={activeMismatchCount}
      />
    </div>
  );
}
