import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  ClipboardList,
  LogOut,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoginView } from './components/LoginView.tsx';
import {
  OwnerSettingsView,
  type OwnerSettingsTab,
} from './components/OwnerSettingsView.tsx';
import { RoleRestrictedWorkspace } from './components/RoleRestrictedWorkspace.tsx';
import {
  ROLE_LABELS,
  canAccessOwnerSettings,
  fetchAuthStatus,
  signOutStaff,
  type AuthBootstrapStatus,
} from './modules/auth-rbac/index.ts';
import {
  DEFAULT_HOTEL_SETTINGS,
  fetchPmsSnapshot,
} from './modules/inventory/index.ts';
import { todayWib } from './shared/date-wib.ts';
import type {
  AddonCatalogDto,
  AuditLogDto,
  HotelSettingsDto,
  PeakOverrideDto,
  RateRuleDto,
  Role,
  RoomDto,
  RoomTypeDto,
  StaffUserDto,
} from './shared/types.ts';

function PmsShell() {
  const [authStatus, setAuthStatus] = useState<AuthBootstrapStatus | null>(null);
  const [staffProfile, setStaffProfile] = useState<StaffUserDto | null>(null);

  // Owner can preview FRONT_DESK or HOUSEKEEPING views to test RBAC enforcement
  const [previewRole, setPreviewRole] = useState<Role | null>(null);
  const effectiveRole: Role | null =
    staffProfile?.role === 'OWNER' && previewRole
      ? previewRole
      : staffProfile?.role ?? null;

  const [section, setSection] = useState<'settings' | 'operations'>('settings');
  const [ownerTab, setOwnerTab] = useState<OwnerSettingsTab>('rooms');

  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [hotelSettings, setHotelSettings] = useState<HotelSettingsDto>(DEFAULT_HOTEL_SETTINGS);
  const [roomTypes, setRoomTypes] = useState<RoomTypeDto[]>([]);
  const [rooms, setRooms] = useState<RoomDto[]>([]);
  const [rateRules, setRateRules] = useState<RateRuleDto[]>([]);
  const [peakOverrides, setPeakOverrides] = useState<PeakOverrideDto[]>([]);
  const [addons, setAddons] = useState<AddonCatalogDto[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUserDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);

  useEffect(() => {
    let active = true;
    void fetchAuthStatus()
      .then((status) => {
        if (active) setAuthStatus(status);
      })
      .catch(() => {
        if (active) {
          setAuthStatus({
            backendMode: 'memory',
            supabaseAuthEnabled: false,
            needsInitialOwnerSetup: true,
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    setLoadError(null);
    try {
      const snapshot = await fetchPmsSnapshot();
      setHotelSettings(snapshot.hotelSettings);
      setRoomTypes(snapshot.roomTypes);
      setRooms(snapshot.rooms);
      setRateRules(snapshot.rateRules);
      setPeakOverrides(snapshot.peakOverrides);
      setAddons(snapshot.addons);
      setStaffUsers(snapshot.staffUsers);
      setAuditLogs(snapshot.auditLogs);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load property data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const handleAuthenticated = async (user: StaffUserDto) => {
    setStaffProfile(user);
    setPreviewRole(null);
    setSection(user.role === 'OWNER' ? 'settings' : 'operations');
    await loadWorkspaceData();
  };

  const handleSignOut = () => {
    signOutStaff();
    setStaffProfile(null);
    setPreviewRole(null);
    void fetchAuthStatus().then(setAuthStatus).catch(() => undefined);
  };

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">
          Initializing operations console...
        </div>
      </div>
    );
  }

  if (!staffProfile || !effectiveRole) {
    return (
      <LoginView
        authStatus={authStatus}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <aside className="w-full lg:w-60 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between shrink-0">
        <div className="p-5 space-y-6">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-teal-700 shrink-0" />
            <span className="font-display text-base font-bold text-slate-900 truncate">
              {hotelSettings.hotelName}
            </span>
          </div>

          <nav className="space-y-1">
            {canAccessOwnerSettings(effectiveRole) ? (
              <button
                type="button"
                onClick={() => setSection('settings')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  section === 'settings'
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span>Owner Settings</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSection('settings')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  section === 'settings'
                    ? 'bg-red-50 text-red-800'
                    : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                }`}
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Owner Settings (Locked)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSection('operations')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                section === 'operations'
                  ? 'bg-teal-50 text-teal-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span>Room Status Board</span>
            </button>
          </nav>
        </div>

        <div className="p-5 border-t border-slate-100 space-y-3 text-xs">
          <div>
            <div className="font-semibold text-slate-900 truncate">{staffProfile.fullName}</div>
            <div className="text-slate-500 truncate">{staffProfile.email}</div>
            <div className="font-mono text-teal-700 mt-1">
              Role: {ROLE_LABELS[effectiveRole]}
            </div>
          </div>

          {staffProfile.role === 'OWNER' && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <label
                htmlFor="rbac-preview-select"
                className="block text-slate-500 font-medium"
              >
                Test RBAC View As
              </label>
              <select
                id="rbac-preview-select"
                value={effectiveRole}
                onChange={(e) => {
                  const chosen = e.target.value as Role;
                  setPreviewRole(chosen === 'OWNER' ? null : chosen);
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md bg-white text-slate-800"
              >
                <option value="OWNER">OWNER (Full Access)</option>
                <option value="FRONT_DESK">FRONT_DESK (Blocked Settings)</option>
                <option value="HOUSEKEEPING">HOUSEKEEPING (HK Only)</option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2 text-sm text-slate-600 min-w-0">
            <span className="font-semibold text-slate-900 whitespace-nowrap">
              {section === 'settings' ? 'Owner Settings' : 'Room Status Board'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs tabular-nums whitespace-nowrap">
              WIB {todayWib()}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-xs whitespace-nowrap">{ROLE_LABELS[effectiveRole]}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sync Data
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {loadError && (
            <div className="mb-6 p-4 border border-red-200 bg-red-50 rounded-xl text-sm text-red-800">
              {loadError}
            </div>
          )}

          {loadingData && rooms.length === 0 ? (
            <div className="space-y-4">
              <div className="h-8 w-56 bg-slate-200 rounded animate-pulse" />
              <div className="h-64 w-full bg-white border border-slate-200 rounded-xl" />
            </div>
          ) : section === 'settings' && canAccessOwnerSettings(effectiveRole) ? (
            <OwnerSettingsView
              activeTab={ownerTab}
              onTabChange={setOwnerTab}
              hotelSettings={hotelSettings}
              roomTypes={roomTypes}
              rooms={rooms}
              rateRules={rateRules}
              peakOverrides={peakOverrides}
              addons={addons}
              staffUsers={staffUsers}
              auditLogs={auditLogs}
              onRefresh={loadWorkspaceData}
            />
          ) : (
            <RoleRestrictedWorkspace
              activeRole={effectiveRole}
              section={section}
              rooms={rooms}
              roomTypes={roomTypes}
              onRefresh={loadWorkspaceData}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PmsShell />
    </ErrorBoundary>
  );
}
