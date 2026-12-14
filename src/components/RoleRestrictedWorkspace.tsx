import React, { useState } from 'react';
import { Lock, RefreshCw } from 'lucide-react';
import { updateRoomHousekeeping } from '../modules/inventory/index.ts';
import type { HkStatus, Role, RoomDto, RoomTypeDto } from '../shared/types.ts';

interface RoleRestrictedWorkspaceProps {
  activeRole: Role;
  section: 'settings' | 'operations';
  rooms: RoomDto[];
  roomTypes: RoomTypeDto[];
  onRefresh: () => Promise<void>;
}

const HK_LABELS: Record<HkStatus, { label: string; tone: string }> = {
  READY: { label: 'Ready', tone: 'text-emerald-700' },
  CLEAN_UP: { label: 'Clean Up', tone: 'text-amber-700' },
  DIRTY: { label: 'Dirty', tone: 'text-red-700' },
  OUT_OF_ORDER: { label: 'Out of Order', tone: 'text-slate-600' },
};

export const RoleRestrictedWorkspace: React.FC<RoleRestrictedWorkspaceProps> = ({
  activeRole,
  section,
  rooms,
  roomTypes,
  onRefresh,
}) => {
  const [updatingRoomId, setUpdatingRoomId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'ALL' | HkStatus>('ALL');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (section === 'settings' && activeRole !== 'OWNER') {
    return (
      <div className="max-w-2xl mx-auto my-12 bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <div className="flex items-center gap-3 text-red-700">
          <Lock className="w-5 h-5" />
          <h2 className="text-lg font-semibold text-slate-900">
            Access Restricted — Owner Role Required
          </h2>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Your current active role is <span className="font-mono font-semibold text-slate-900">{activeRole}</span>.
          Room configuration, rate rules, peak season overrides, fixed add-on prices, and hotel settings are strictly protected by RBAC and accessible only to <span className="font-mono font-semibold text-slate-900">OWNER</span> accounts.
        </p>
        <div className="pt-2 text-xs text-slate-500">
          HTTP 403 · Server RBAC middleware and PostgreSQL Row-Level Security reject non-owner access to Owner Settings.
        </div>
      </div>
    );
  }

  const typeMap = new Map(roomTypes.map((rt) => [rt.id, rt]));
  const activeRooms = rooms.filter((r) => r.isActive);
  const filteredRooms =
    filterStatus === 'ALL'
      ? activeRooms
      : activeRooms.filter((r) => r.hkStatus === filterStatus);

  const handleStatusChange = async (room: RoomDto, nextStatus: HkStatus) => {
    setUpdatingRoomId(room.id);
    setErrorMsg(null);
    try {
      await updateRoomHousekeeping(room.id, nextStatus, room.hkNote);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update housekeeping status.');
    } finally {
      setUpdatingRoomId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {activeRole === 'HOUSEKEEPING'
              ? 'Housekeeping Room Board'
              : 'Front Desk Inventory Snapshot'}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Live room readiness across {activeRooms.length} active rooms. Reservations and billing ledger arrive in Sprint 2.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'READY', 'CLEAN_UP', 'DIRTY', 'OUT_OF_ORDER'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterStatus === status
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status === 'ALL' ? 'All Active' : HK_LABELS[status].label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 border border-red-200 bg-red-50 rounded-lg text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Room</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Current Status</th>
                <th className="py-3 px-4">Update Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRooms.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-500">
                    No active rooms match the selected status filter.
                  </td>
                </tr>
              ) : (
                filteredRooms.map((room) => {
                  const rt = typeMap.get(room.roomTypeId);
                  const statusMeta = HK_LABELS[room.hkStatus];
                  return (
                    <tr key={room.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 tabular-nums">
                        {room.roomNumber}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {rt?.name ?? room.roomTypeId}
                      </td>
                      <td className={`py-2.5 px-4 font-medium ${statusMeta.tone}`}>
                        {statusMeta.label}
                      </td>
                      <td className="py-2.5 px-4">
                        <select
                          aria-label={`Housekeeping status for room ${room.roomNumber}`}
                          value={room.hkStatus}
                          disabled={updatingRoomId === room.id}
                          onChange={(e) =>
                            void handleStatusChange(room, e.target.value as HkStatus)
                          }
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                        >
                          <option value="READY">Ready</option>
                          <option value="CLEAN_UP">Clean Up</option>
                          <option value="DIRTY">Dirty</option>
                          <option value="OUT_OF_ORDER">Out of Order</option>
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
