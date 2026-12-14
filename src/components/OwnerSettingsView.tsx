import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarRange,
  Check,
  Edit3,
  History,
  Plus,
  Search,
  Settings,
  Shield,
  Tag,
} from 'lucide-react';
import {
  createOrUpdateStaffMember,
  updateStaffUserRecord,
} from '../modules/auth-rbac/index.ts';
import {
  createRoom,
  createRoomType,
  updateRoom,
  updateRoomType,
} from '../modules/inventory/index.ts';
import {
  createAddonItem,
  createPeakOverride,
  quoteStayPrice,
  updateAddonItem,
  updateHotelSettings,
  updatePeakOverride,
  upsertRateRule,
} from '../modules/pricing/index.ts';
import { addDaysWib, formatTimestampWib, formatWibDisplayDate, todayWib } from '../shared/date-wib.ts';
import { formatBpsPercent, formatIdr, parseIdrToBigInt } from '../shared/money-idr.ts';
import type {
  AddonCatalogDto,
  AuditLogDto,
  HotelSettingsDto,
  MealPlan,
  PeakOverrideDto,
  RateRuleDto,
  Role,
  RoomDto,
  RoomTypeDto,
  StaffUserDto,
} from '../shared/types.ts';

export type OwnerSettingsTab =
  | 'rooms'
  | 'rates'
  | 'peaks_addons'
  | 'hotel_staff'
  | 'audit';

interface OwnerSettingsViewProps {
  activeTab: OwnerSettingsTab;
  onTabChange: (tab: OwnerSettingsTab) => void;
  hotelSettings: HotelSettingsDto;
  roomTypes: RoomTypeDto[];
  rooms: RoomDto[];
  rateRules: RateRuleDto[];
  peakOverrides: PeakOverrideDto[];
  addons: AddonCatalogDto[];
  staffUsers: StaffUserDto[];
  auditLogs: AuditLogDto[];
  onRefresh: () => Promise<void>;
}

export const OwnerSettingsView: React.FC<OwnerSettingsViewProps> = ({
  activeTab,
  onTabChange,
  hotelSettings,
  roomTypes,
  rooms,
  rateRules,
  peakOverrides,
  addons,
  staffUsers,
  auditLogs,
  onRefresh,
}) => {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Rooms & Types state
  const [roomSearch, setRoomSearch] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const [showInactiveRooms, setShowInactiveRooms] = useState(false);

  const [newRoomTypeCode, setNewRoomTypeCode] = useState('');
  const [newRoomTypeName, setNewRoomTypeName] = useState('');
  const [newRoomTypeDesc, setNewRoomTypeDesc] = useState('');
  const [editingRoomTypeId, setEditingRoomTypeId] = useState<string | null>(null);
  const [editRoomTypeName, setEditRoomTypeName] = useState('');
  const [editRoomTypeDesc, setEditRoomTypeDesc] = useState('');
  const [editRoomTypeOrder, setEditRoomTypeOrder] = useState(1);

  const [newRoomNumber, setNewRoomNumber] = useState('');
  const [newRoomTypeId, setNewRoomTypeId] = useState(roomTypes[0]?.id ?? 'rt_sup');
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [editRoomNumber, setEditRoomNumber] = useState('');
  const [editRoomTypeId, setEditRoomTypeId] = useState('');

  // Rate Rules state
  const [rateDrafts, setRateDrafts] = useState<
    Record<string, { weekday: string; weekend: string }>
  >({});
  const [quoteRoomTypeId, setQuoteRoomTypeId] = useState(roomTypes[0]?.id ?? 'rt_sup');
  const [quoteMealPlan, setQuoteMealPlan] = useState<MealPlan>('ROOM_ONLY');
  const [quoteCheckIn, setQuoteCheckIn] = useState(() => todayWib());
  const [quoteCheckOut, setQuoteCheckOut] = useState(() => addDaysWib(todayWib(), 2));

  // Peak Overrides state
  const [peakName, setPeakName] = useState('');
  const [peakRoomTypeId, setPeakRoomTypeId] = useState(roomTypes[0]?.id ?? 'rt_sup');
  const [peakMealPlan, setPeakMealPlan] = useState<MealPlan>('ROOM_ONLY');
  const [peakStartDate, setPeakStartDate] = useState(() => todayWib());
  const [peakEndDate, setPeakEndDate] = useState(() => addDaysWib(todayWib(), 3));
  const [peakRate, setPeakRate] = useState('950000');
  const [editingPeakId, setEditingPeakId] = useState<string | null>(null);
  const [editPeakName, setEditPeakName] = useState('');
  const [editPeakStart, setEditPeakStart] = useState('');
  const [editPeakEnd, setEditPeakEnd] = useState('');
  const [editPeakRate, setEditPeakRate] = useState('');

  // Add-on Catalog state
  const [addonCode, setAddonCode] = useState('');
  const [addonName, setAddonName] = useState('');
  const [addonPrice, setAddonPrice] = useState('150000');
  const [addonPerNight, setAddonPerNight] = useState(false);
  const [editingAddonId, setEditingAddonId] = useState<string | null>(null);
  const [editAddonName, setEditAddonName] = useState('');
  const [editAddonPrice, setEditAddonPrice] = useState('');
  const [editAddonPerNight, setEditAddonPerNight] = useState(false);

  // Hotel Settings state
  const [hotelNameDraft, setHotelNameDraft] = useState(hotelSettings.hotelName);
  const [weekendIncludesFridayDraft, setWeekendIncludesFridayDraft] = useState(
    hotelSettings.weekendIncludesFriday,
  );
  const [defaultHoldHoursDraft, setDefaultHoldHoursDraft] = useState(
    String(hotelSettings.defaultHoldHours),
  );
  const [defaultOtaBankFeeBpsDraft, setDefaultOtaBankFeeBpsDraft] = useState(
    String(hotelSettings.defaultOtaBankFeeBps),
  );
  const [maxDeskDiscountDraft, setMaxDeskDiscountDraft] = useState(
    hotelSettings.maxDeskDiscountPercent === null
      ? ''
      : String(hotelSettings.maxDeskDiscountPercent),
  );
  const [bankTransferDraft, setBankTransferDraft] = useState(hotelSettings.bankTransferInfo);

  useEffect(() => {
    setHotelNameDraft(hotelSettings.hotelName);
    setWeekendIncludesFridayDraft(hotelSettings.weekendIncludesFriday);
    setDefaultHoldHoursDraft(String(hotelSettings.defaultHoldHours));
    setDefaultOtaBankFeeBpsDraft(String(hotelSettings.defaultOtaBankFeeBps));
    setMaxDeskDiscountDraft(
      hotelSettings.maxDeskDiscountPercent === null
        ? ''
        : String(hotelSettings.maxDeskDiscountPercent),
    );
    setBankTransferDraft(hotelSettings.bankTransferInfo);
  }, [hotelSettings]);

  useEffect(() => {
    if (roomTypes.length > 0) {
      if (!roomTypes.some((rt) => rt.id === newRoomTypeId)) {
        setNewRoomTypeId(roomTypes[0].id);
      }
      if (!roomTypes.some((rt) => rt.id === quoteRoomTypeId)) {
        setQuoteRoomTypeId(roomTypes[0].id);
      }
      if (!roomTypes.some((rt) => rt.id === peakRoomTypeId)) {
        setPeakRoomTypeId(roomTypes[0].id);
      }
    }
  }, [roomTypes, newRoomTypeId, quoteRoomTypeId, peakRoomTypeId]);

  // Staff provisioning state
  const [staffEmail, setStaffEmail] = useState('');
  const [staffFullName, setStaffFullName] = useState('');
  const [staffRole, setStaffRole] = useState<Role>('FRONT_DESK');
  const [staffPassword, setStaffPassword] = useState('');

  const typeMap = useMemo(() => new Map(roomTypes.map((rt) => [rt.id, rt])), [roomTypes]);

  const activeRoomsCount = useMemo(
    () => rooms.filter((r) => r.isActive).length,
    [rooms],
  );

  const filteredRooms = useMemo(() => {
    const query = roomSearch.trim().toLowerCase();
    return rooms.filter((r) => {
      if (!showInactiveRooms && !r.isActive) return false;
      if (selectedTypeFilter !== 'ALL' && r.roomTypeId !== selectedTypeFilter) return false;
      if (query && !r.roomNumber.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [rooms, roomSearch, selectedTypeFilter, showInactiveRooms]);

  const stayQuote = useMemo(() => {
    try {
      return {
        ok: true as const,
        result: quoteStayPrice({
          roomTypeId: quoteRoomTypeId,
          mealPlan: quoteMealPlan,
          checkInDate: quoteCheckIn,
          checkOutDate: quoteCheckOut,
          weekendIncludesFriday: hotelSettings.weekendIncludesFriday,
          rateRules,
          peakOverrides,
        }),
      };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Unable to compute quote.',
      };
    }
  }, [
    quoteRoomTypeId,
    quoteMealPlan,
    quoteCheckIn,
    quoteCheckOut,
    hotelSettings.weekendIncludesFriday,
    rateRules,
    peakOverrides,
  ]);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    setFeedback(null);
    try {
      await fn();
      await onRefresh();
      setFeedback({ kind: 'ok', text: label });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Operation failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddRoomType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomTypeCode.trim() || !newRoomTypeName.trim()) return;
    void runAction(`Room type "${newRoomTypeName.trim()}" added.`, async () => {
      await createRoomType({
        code: newRoomTypeCode,
        name: newRoomTypeName,
        description: newRoomTypeDesc,
        sortOrder: roomTypes.length + 1,
      });
      setNewRoomTypeCode('');
      setNewRoomTypeName('');
      setNewRoomTypeDesc('');
    });
  };

  const handleSaveRoomTypeEdit = (rt: RoomTypeDto) => {
    void runAction(`Room type "${editRoomTypeName.trim()}" updated.`, async () => {
      await updateRoomType(rt.id, {
        name: editRoomTypeName,
        description: editRoomTypeDesc || null,
        sortOrder: editRoomTypeOrder,
        isActive: rt.isActive,
      });
      setEditingRoomTypeId(null);
    });
  };

  const handleToggleRoomTypeActive = (rt: RoomTypeDto) => {
    const nextActive = !rt.isActive;
    void runAction(
      `Room type "${rt.name}" ${nextActive ? 'reactivated' : 'deactivated'}.`,
      async () => {
        await updateRoomType(rt.id, {
          name: rt.name,
          description: rt.description,
          sortOrder: rt.sortOrder,
          isActive: nextActive,
        });
      },
    );
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomNumber.trim()) return;
    void runAction(`Room ${newRoomNumber.trim()} created.`, async () => {
      await createRoom({
        roomNumber: newRoomNumber,
        roomTypeId: newRoomTypeId,
      });
      setNewRoomNumber('');
    });
  };

  const handleSaveRoomEdit = (room: RoomDto) => {
    void runAction(`Room ${editRoomNumber.trim()} updated.`, async () => {
      await updateRoom(room.id, {
        roomNumber: editRoomNumber,
        roomTypeId: editRoomTypeId,
        isActive: room.isActive,
      });
      setEditingRoomId(null);
    });
  };

  const handleToggleRoomActive = (room: RoomDto) => {
    const nextActive = !room.isActive;
    void runAction(
      `Room ${room.roomNumber} ${nextActive ? 'reactivated' : 'deactivated'}.`,
      async () => {
        await updateRoom(room.id, {
          roomNumber: room.roomNumber,
          roomTypeId: room.roomTypeId,
          isActive: nextActive,
        });
      },
    );
  };

  const getRateDraft = (roomTypeId: string, mealPlan: MealPlan, existing?: RateRuleDto) => {
    const key = `${roomTypeId}_${mealPlan}`;
    return (
      rateDrafts[key] ?? {
        weekday: String(existing?.weekdayRate ?? 0),
        weekend: String(existing?.weekendRate ?? 0),
      }
    );
  };

  const handleSaveRateRule = (
    roomType: RoomTypeDto,
    mealPlan: MealPlan,
    existing?: RateRuleDto,
  ) => {
    const draft = getRateDraft(roomType.id, mealPlan, existing);
    void runAction(
      `Updated ${roomType.name} (${mealPlan === 'ROOM_ONLY' ? 'Room Only' : 'With Breakfast'}) rates.`,
      async () => {
        await upsertRateRule({
          roomTypeId: roomType.id,
          mealPlan,
          weekdayRate: parseIdrToBigInt(draft.weekday),
          weekendRate: parseIdrToBigInt(draft.weekend),
        });
      },
    );
  };

  const handleCreatePeakOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!peakName.trim()) return;
    void runAction(`Peak override "${peakName.trim()}" added.`, async () => {
      await createPeakOverride({
        name: peakName,
        roomTypeId: peakRoomTypeId,
        mealPlan: peakMealPlan,
        startDate: peakStartDate,
        endDate: peakEndDate,
        nightlyRate: parseIdrToBigInt(peakRate),
      });
      setPeakName('');
    });
  };

  const handleSavePeakEdit = (peak: PeakOverrideDto) => {
    void runAction(`Peak override "${editPeakName.trim()}" updated.`, async () => {
      await updatePeakOverride(peak.id, {
        name: editPeakName,
        startDate: editPeakStart,
        endDate: editPeakEnd,
        nightlyRate: parseIdrToBigInt(editPeakRate),
        isActive: peak.isActive,
      });
      setEditingPeakId(null);
    });
  };

  const handleTogglePeakActive = (peak: PeakOverrideDto) => {
    void runAction(
      `Peak override "${peak.name}" ${peak.isActive ? 'deactivated' : 'reactivated'}.`,
      async () => {
        await updatePeakOverride(peak.id, {
          name: peak.name,
          startDate: peak.startDate,
          endDate: peak.endDate,
          nightlyRate: BigInt(peak.nightlyRate),
          isActive: !peak.isActive,
        });
      },
    );
  };

  const handleCreateAddon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addonCode.trim() || !addonName.trim()) return;
    void runAction(`Add-on "${addonName.trim()}" created.`, async () => {
      await createAddonItem({
        code: addonCode,
        name: addonName,
        defaultPrice: parseIdrToBigInt(addonPrice),
        isPerNight: addonPerNight,
      });
      setAddonCode('');
      setAddonName('');
    });
  };

  const handleSaveAddonEdit = (addon: AddonCatalogDto) => {
    void runAction(`Add-on "${editAddonName.trim()}" updated.`, async () => {
      await updateAddonItem(addon.id, {
        name: editAddonName,
        defaultPrice: parseIdrToBigInt(editAddonPrice),
        isPerNight: editAddonPerNight,
        isActive: addon.isActive,
      });
      setEditingAddonId(null);
    });
  };

  const handleToggleAddonActive = (addon: AddonCatalogDto) => {
    void runAction(
      `Add-on "${addon.name}" ${addon.isActive ? 'deactivated' : 'reactivated'}.`,
      async () => {
        await updateAddonItem(addon.id, {
          name: addon.name,
          defaultPrice: BigInt(addon.defaultPrice),
          isPerNight: addon.isPerNight,
          isActive: !addon.isActive,
        });
      },
    );
  };

  const handleSaveHotelSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const holdHours = Number(defaultHoldHoursDraft);
    const feeBps = Number(defaultOtaBankFeeBpsDraft);
    const maxDisc =
      maxDeskDiscountDraft.trim() === '' ? null : Number(maxDeskDiscountDraft);

    void runAction('Hotel settings saved and recorded in Audit Log.', async () => {
      await updateHotelSettings({
        hotelName: hotelNameDraft,
        weekendIncludesFriday: weekendIncludesFridayDraft,
        defaultHoldHours: holdHours,
        defaultOtaBankFeeBps: feeBps,
        maxDeskDiscountPercent: maxDisc,
        bankTransferInfo: bankTransferDraft,
      });
    });
  };

  const handleProvisionStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffEmail.trim() || !staffFullName.trim() || staffPassword.length < 8) return;
    void runAction(
      `Staff account provisioned for ${staffEmail.trim().toLowerCase()} (${staffRole}).`,
      async () => {
        await createOrUpdateStaffMember({
          email: staffEmail,
          fullName: staffFullName,
          role: staffRole,
          password: staffPassword,
        });
        setStaffEmail('');
        setStaffFullName('');
        setStaffPassword('');
      },
    );
  };

  const handleChangeStaffRole = (staff: StaffUserDto, nextRole: Role, nextActive: boolean) => {
    void runAction(`Updated ${staff.email} role to ${nextRole}.`, async () => {
      await updateStaffUserRecord(staff.id, {
        role: nextRole,
        isActive: nextActive,
      });
    });
  };

  const weekdayLabel = hotelSettings.weekendIncludesFriday
    ? 'Weekday (Sun–Thu)'
    : 'Weekday (Sun–Fri)';
  const weekendLabel = hotelSettings.weekendIncludesFriday
    ? 'Weekend (Fri–Sat)'
    : 'Weekend (Sat only)';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Owner Settings</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Configure rooms, IDR rate rules, peak overrides, add-on prices, and property RBAC controls.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'rooms', label: 'Rooms & Types', icon: Edit3 },
              { id: 'rates', label: 'Rate Rules', icon: Tag },
              { id: 'peaks_addons', label: 'Peak & Add-ons', icon: CalendarRange },
              { id: 'hotel_staff', label: 'Hotel & RBAC', icon: Settings },
              { id: 'audit', label: 'Audit Trail', icon: History },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline ml-4 whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: ROOMS & ROOM TYPES */}
      {activeTab === 'rooms' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Rooms</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {rooms.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Active Sellable</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
                {activeRoomsCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Deactivated</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-700 mt-1">
                {rooms.length - activeRoomsCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Room Categories</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {roomTypes.filter((rt) => rt.isActive).length}
              </div>
            </div>
          </div>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Room Types</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Deactivate instead of deleting to preserve historical booking & ledger integrity.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pr-4">Code</th>
                    <th className="py-2.5 px-4">Name</th>
                    <th className="py-2.5 px-4">Description</th>
                    <th className="py-2.5 px-4 text-right">Rooms</th>
                    <th className="py-2.5 px-4">State</th>
                    <th className="py-2.5 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {roomTypes.map((rt) => {
                    const count = rooms.filter((r) => r.roomTypeId === rt.id && r.isActive).length;
                    const isEditing = editingRoomTypeId === rt.id;
                    return (
                      <tr key={rt.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-800">
                          {rt.code}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editRoomTypeName}
                              onChange={(e) => setEditRoomTypeName(e.target.value)}
                              className="px-2.5 py-1 text-sm border border-slate-300 rounded-md w-full max-w-[180px]"
                            />
                          ) : (
                            rt.name
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 text-xs">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editRoomTypeDesc}
                              onChange={(e) => setEditRoomTypeDesc(e.target.value)}
                              className="px-2.5 py-1 text-xs border border-slate-300 rounded-md w-full"
                            />
                          ) : (
                            rt.description || '—'
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                          {count}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium">
                          <span className={rt.isActive ? 'text-emerald-700' : 'text-slate-500'}>
                            {rt.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-2.5 pl-4 text-right whitespace-nowrap space-x-2">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveRoomTypeEdit(rt)}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRoomTypeId(null)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRoomTypeId(rt.id);
                                  setEditRoomTypeName(rt.name);
                                  setEditRoomTypeDesc(rt.description ?? '');
                                  setEditRoomTypeOrder(rt.sortOrder);
                                }}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleRoomTypeActive(rt)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                              >
                                {rt.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={handleAddRoomType}
              className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Code
                </label>
                <input
                  type="text"
                  placeholder="DELUXE"
                  value={newRoomTypeCode}
                  onChange={(e) => setNewRoomTypeCode(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Category Name
                </label>
                <input
                  type="text"
                  placeholder="Deluxe Ocean"
                  value={newRoomTypeName}
                  onChange={(e) => setNewRoomTypeName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  placeholder="Optional room notes"
                  value={newRoomTypeDesc}
                  onChange={(e) => setNewRoomTypeDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={busy || !newRoomTypeCode.trim() || !newRoomTypeName.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Type</span>
                </button>
              </div>
            </form>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Room Inventory ({filteredRooms.length} shown)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Superior (101–120) · Superior Plus (121–130) · Standard (201–220)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Find room..."
                    value={roomSearch}
                    onChange={(e) => setRoomSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg w-36 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSelectedTypeFilter('ALL')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      selectedTypeFilter === 'ALL'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All
                  </button>
                  {roomTypes.map((rt) => (
                    <button
                      key={rt.id}
                      type="button"
                      onClick={() => setSelectedTypeFilter(rt.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                        selectedTypeFilter === rt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {rt.name}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer ml-1">
                  <input
                    type="checkbox"
                    checked={showInactiveRooms}
                    onChange={(e) => setShowInactiveRooms(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Show inactive</span>
                </label>
              </div>
            </div>

            <form
              onSubmit={handleAddRoom}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pb-4 border-b border-slate-100"
            >
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  New Room Number
                </label>
                <input
                  type="text"
                  placeholder="221"
                  value={newRoomNumber}
                  onChange={(e) => setNewRoomNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Assigned Room Type
                </label>
                <select
                  value={newRoomTypeId}
                  onChange={(e) => setNewRoomTypeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {roomTypes.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.name} ({rt.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={busy || !newRoomNumber.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Room</span>
                </button>
              </div>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pr-4">Room #</th>
                    <th className="py-2.5 px-4">Room Type</th>
                    <th className="py-2.5 px-4">HK Status</th>
                    <th className="py-2.5 px-4">Active State</th>
                    <th className="py-2.5 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRooms.map((room) => {
                    const rt = typeMap.get(room.roomTypeId);
                    const isEditing = editingRoomId === room.id;
                    return (
                      <tr key={room.id} className="hover:bg-slate-50/70">
                        <td className="py-2 pr-4 font-mono font-semibold text-slate-900 tabular-nums">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editRoomNumber}
                              onChange={(e) => setEditRoomNumber(e.target.value)}
                              className="px-2 py-1 text-sm font-mono border border-slate-300 rounded-md w-24"
                            />
                          ) : (
                            room.roomNumber
                          )}
                        </td>
                        <td className="py-2 px-4 text-slate-700">
                          {isEditing ? (
                            <select
                              value={editRoomTypeId}
                              onChange={(e) => setEditRoomTypeId(e.target.value)}
                              className="px-2 py-1 text-sm border border-slate-300 rounded-md bg-white"
                            >
                              {roomTypes.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span>
                              {rt?.name ?? room.roomTypeId}
                              <span className="text-slate-400 mx-1.5">·</span>
                              <span className="font-mono text-xs text-slate-500">
                                {rt?.code ?? ''}
                              </span>
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-4 text-xs text-slate-600">{room.hkStatus}</td>
                        <td className="py-2 px-4 text-xs font-medium">
                          <span className={room.isActive ? 'text-emerald-700' : 'text-slate-500'}>
                            {room.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-2 pl-4 text-right whitespace-nowrap space-x-3">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveRoomEdit(room)}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRoomId(null)}
                                className="px-2.5 py-1 text-xs text-slate-600"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRoomId(room.id);
                                  setEditRoomNumber(room.roomNumber);
                                  setEditRoomTypeId(room.roomTypeId);
                                }}
                                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                              >
                                Rename / Reassign
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleRoomActive(room)}
                                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                              >
                                {room.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: RATE RULES */}
      {activeTab === 'rates' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Base Rate Rules (Tax-Included Whole IDR)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Active weekend rule: {weekendLabel}. Configure Weekday vs Weekend rates for Room Only and With Breakfast plans.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pr-4">Room Type</th>
                    <th className="py-2.5 px-4">Meal Plan</th>
                    <th className="py-2.5 px-4">{weekdayLabel}</th>
                    <th className="py-2.5 px-4">{weekendLabel}</th>
                    <th className="py-2.5 pl-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {roomTypes
                    .filter((rt) => rt.isActive)
                    .flatMap((rt) =>
                      (['ROOM_ONLY', 'WITH_BREAKFAST'] as MealPlan[]).map((plan) => {
                        const existing = rateRules.find(
                          (r) => r.roomTypeId === rt.id && r.mealPlan === plan,
                        );
                        const draftKey = `${rt.id}_${plan}`;
                        const draft = getRateDraft(rt.id, plan, existing);
                        return (
                          <tr key={draftKey} className="hover:bg-slate-50/70">
                            <td className="py-3 pr-4 font-medium text-slate-900">
                              {rt.name}
                              <span className="text-slate-400 mx-1.5">·</span>
                              <span className="font-mono text-xs text-slate-500">{rt.code}</span>
                            </td>
                            <td className="py-3 px-4 text-xs font-medium text-slate-700">
                              {plan === 'ROOM_ONLY' ? 'Room Only' : 'With Breakfast'}
                            </td>
                            <td className="py-3 px-4">
                              <div className="space-y-1">
                                <input
                                  type="number"
                                  min={0}
                                  step={1000}
                                  value={draft.weekday}
                                  onChange={(e) =>
                                    setRateDrafts((prev) => ({
                                      ...prev,
                                      [draftKey]: { ...draft, weekday: e.target.value },
                                    }))
                                  }
                                  className="px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg w-40 focus:outline-none focus:ring-2 focus:ring-teal-600"
                                />
                                <div className="text-xs font-mono tabular-nums text-slate-500">
                                  {formatIdr(parseIdrToBigInt(draft.weekday || '0'))}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="space-y-1">
                                <input
                                  type="number"
                                  min={0}
                                  step={1000}
                                  value={draft.weekend}
                                  onChange={(e) =>
                                    setRateDrafts((prev) => ({
                                      ...prev,
                                      [draftKey]: { ...draft, weekend: e.target.value },
                                    }))
                                  }
                                  className="px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg w-40 focus:outline-none focus:ring-2 focus:ring-teal-600"
                                />
                                <div className="text-xs font-mono tabular-nums text-slate-500">
                                  {formatIdr(parseIdrToBigInt(draft.weekend || '0'))}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 pl-4 text-right">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveRateRule(rt, plan, existing)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Save Rate</span>
                              </button>
                            </td>
                          </tr>
                        );
                      }),
                    )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                WIB Stay Pricing Preview (BigInt Engine)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verifies Peak Override, Weekend, and Weekday resolution across Asia/Jakarta YYYY-MM-DD nights.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Room Type
                </label>
                <select
                  value={quoteRoomTypeId}
                  onChange={(e) => setQuoteRoomTypeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {roomTypes.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Meal Plan
                </label>
                <select
                  value={quoteMealPlan}
                  onChange={(e) => setQuoteMealPlan(e.target.value as MealPlan)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="ROOM_ONLY">Room Only</option>
                  <option value="WITH_BREAKFAST">With Breakfast</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Check-In (WIB)
                </label>
                <input
                  type="date"
                  value={quoteCheckIn}
                  onChange={(e) => setQuoteCheckIn(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Check-Out (WIB)
                </label>
                <input
                  type="date"
                  value={quoteCheckOut}
                  onChange={(e) => setQuoteCheckOut(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {stayQuote.ok ? (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
                  {stayQuote.result.nights.map((n) => (
                    <span key={n.date} className="font-mono tabular-nums">
                      {n.date} ({n.source}): {formatIdr(n.rate)}
                    </span>
                  ))}
                </div>
                <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                  Total Room Charge ({stayQuote.result.nights.length} nights):{' '}
                  {formatIdr(stayQuote.result.total)}
                </div>
              </div>
            ) : (
              <div className="text-xs text-red-700">{stayQuote.error}</div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: PEAK SEASON OVERRIDES & FIXED ADD-ON PRICES */}
      {activeTab === 'peaks_addons' && (
        <div className="space-y-8">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Peak Season Date Overrides (WIB YYYY-MM-DD)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Inclusive WIB calendar date ranges override standard weekday and weekend rates.
              </p>
            </div>

            <form
              onSubmit={handleCreatePeakOverride}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pb-4 border-b border-slate-100"
            >
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Season / Event Name
                </label>
                <input
                  type="text"
                  placeholder="Lebaran 2027"
                  value={peakName}
                  onChange={(e) => setPeakName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Room Type
                </label>
                <select
                  value={peakRoomTypeId}
                  onChange={(e) => setPeakRoomTypeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {roomTypes.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Meal Plan
                </label>
                <select
                  value={peakMealPlan}
                  onChange={(e) => setPeakMealPlan(e.target.value as MealPlan)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="ROOM_ONLY">Room Only</option>
                  <option value="WITH_BREAKFAST">With Breakfast</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Start Date (WIB)
                </label>
                <input
                  type="date"
                  value={peakStartDate}
                  onChange={(e) => setPeakStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  End Date (WIB)
                </label>
                <input
                  type="date"
                  value={peakEndDate}
                  onChange={(e) => setPeakEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nightly Rate (IDR)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={peakRate}
                  onChange={(e) => setPeakRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={busy || !peakName.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Override</span>
                </button>
              </div>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pr-4">Event Name</th>
                    <th className="py-2.5 px-4">Type & Plan</th>
                    <th className="py-2.5 px-4">WIB Range</th>
                    <th className="py-2.5 px-4 text-right">Nightly Rate</th>
                    <th className="py-2.5 px-4">State</th>
                    <th className="py-2.5 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {peakOverrides.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 text-xs">
                        No peak season overrides configured yet. Add an event date range above.
                      </td>
                    </tr>
                  ) : (
                    peakOverrides.map((peak) => {
                      const rt = typeMap.get(peak.roomTypeId);
                      const isEditing = editingPeakId === peak.id;
                      return (
                        <tr key={peak.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 pr-4 font-medium text-slate-900">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editPeakName}
                                onChange={(e) => setEditPeakName(e.target.value)}
                                className="px-2 py-1 text-sm border border-slate-300 rounded-md w-40"
                              />
                            ) : (
                              peak.name
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600">
                            {rt?.name ?? peak.roomTypeId} ·{' '}
                            {peak.mealPlan === 'ROOM_ONLY' ? 'Room Only' : 'With Breakfast'}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-700">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="date"
                                  value={editPeakStart}
                                  onChange={(e) => setEditPeakStart(e.target.value)}
                                  className="px-2 py-1 border border-slate-300 rounded-md"
                                />
                                <span>..</span>
                                <input
                                  type="date"
                                  value={editPeakEnd}
                                  onChange={(e) => setEditPeakEnd(e.target.value)}
                                  className="px-2 py-1 border border-slate-300 rounded-md"
                                />
                              </div>
                            ) : (
                              `${formatWibDisplayDate(peak.startDate)} – ${formatWibDisplayDate(peak.endDate)}`
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                step={1000}
                                value={editPeakRate}
                                onChange={(e) => setEditPeakRate(e.target.value)}
                                className="px-2 py-1 text-right border border-slate-300 rounded-md w-32"
                              />
                            ) : (
                              formatIdr(peak.nightlyRate)
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-xs font-medium">
                            <span className={peak.isActive ? 'text-emerald-700' : 'text-slate-500'}>
                              {peak.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="py-2.5 pl-4 text-right whitespace-nowrap space-x-3">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSavePeakEdit(peak)}
                                  className="px-2.5 py-1 text-xs font-semibold text-white bg-teal-700 rounded-md"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPeakId(null)}
                                  className="text-xs text-slate-600"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPeakId(peak.id);
                                    setEditPeakName(peak.name);
                                    setEditPeakStart(peak.startDate);
                                    setEditPeakEnd(peak.endDate);
                                    setEditPeakRate(String(peak.nightlyRate));
                                  }}
                                  className="text-xs font-medium text-slate-700 underline"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleTogglePeakActive(peak)}
                                  className="text-xs font-medium text-slate-600 underline"
                                >
                                  {peak.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Fixed Add-On Catalog</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Standardized IDR prices for Extra Bed, Early Check-In, and Late Check-Out charges.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pr-4">Code</th>
                    <th className="py-2.5 px-4">Add-On Name</th>
                    <th className="py-2.5 px-4 text-right">Fixed Price (IDR)</th>
                    <th className="py-2.5 px-4">Billing Basis</th>
                    <th className="py-2.5 px-4">State</th>
                    <th className="py-2.5 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {addons.map((addon) => {
                    const isEditing = editingAddonId === addon.id;
                    return (
                      <tr key={addon.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-800">
                          {addon.code}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editAddonName}
                              onChange={(e) => setEditAddonName(e.target.value)}
                              className="px-2.5 py-1 text-sm border border-slate-300 rounded-md w-44"
                            />
                          ) : (
                            addon.name
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {isEditing ? (
                            <input
                              type="number"
                              min={0}
                              step={5000}
                              value={editAddonPrice}
                              onChange={(e) => setEditAddonPrice(e.target.value)}
                              className="px-2.5 py-1 text-sm text-right border border-slate-300 rounded-md w-36"
                            />
                          ) : (
                            formatIdr(addon.defaultPrice)
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">
                          {isEditing ? (
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editAddonPerNight}
                                onChange={(e) => setEditAddonPerNight(e.target.checked)}
                              />
                              <span>Per Night</span>
                            </label>
                          ) : addon.isPerNight ? (
                            'Per Night'
                          ) : (
                            'One-Time Fee'
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium">
                          <span className={addon.isActive ? 'text-emerald-700' : 'text-slate-500'}>
                            {addon.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-2.5 pl-4 text-right whitespace-nowrap space-x-3">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveAddonEdit(addon)}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-teal-700 rounded-md"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAddonId(null)}
                                className="text-xs text-slate-600"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAddonId(addon.id);
                                  setEditAddonName(addon.name);
                                  setEditAddonPrice(String(addon.defaultPrice));
                                  setEditAddonPerNight(addon.isPerNight);
                                }}
                                className="text-xs font-medium text-slate-700 underline"
                              >
                                Edit Price
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleAddonActive(addon)}
                                className="text-xs font-medium text-slate-600 underline"
                              >
                                {addon.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={handleCreateAddon}
              className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
                <input
                  type="text"
                  placeholder="AIRPORT_TRANSFER"
                  value={addonCode}
                  onChange={(e) => setAddonCode(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
                <input
                  type="text"
                  placeholder="Airport Shuttle"
                  value={addonName}
                  onChange={(e) => setAddonName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Price (IDR)</label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={addonPrice}
                  onChange={(e) => setAddonPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2 pb-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addonPerNight}
                    onChange={(e) => setAddonPerNight(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  <span>Charge per night</span>
                </label>
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={busy || !addonCode.trim() || !addonName.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Item</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* TAB 4: HOTEL SETTINGS & STAFF RBAC */}
      {activeTab === 'hotel_staff' && (
        <div className="space-y-8">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Property Operational Settings
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Global policies governing weekend calculation, DP hold expiration, and OTA bank settlement fees.
              </p>
            </div>

            <form onSubmit={handleSaveHotelSettings} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Property Name
                  </label>
                  <input
                    type="text"
                    value={hotelNameDraft}
                    onChange={(e) => setHotelNameDraft(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pending DP Hold Window (Hours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={72}
                    value={defaultHoldHoursDraft}
                    onChange={(e) => setDefaultHoldHoursDraft(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Weekend Rate Calendar Rule
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setWeekendIncludesFridayDraft(false)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        !weekendIncludesFridayDraft
                          ? 'bg-teal-50 border-teal-600 text-teal-900'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      Saturday Only (Sun–Fri Weekday)
                    </button>
                    <button
                      type="button"
                      onClick={() => setWeekendIncludesFridayDraft(true)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        weekendIncludesFridayDraft
                          ? 'bg-teal-50 border-teal-600 text-teal-900'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      Friday + Saturday (Sun–Thu Weekday)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Default OTA Bank Fee (Basis Points ·{' '}
                    <span className="font-mono text-teal-700">
                      {formatBpsPercent(Number(defaultOtaBankFeeBpsDraft) || 0)}
                    </span>
                    )
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      step={10}
                      value={defaultOtaBankFeeBpsDraft}
                      onChange={(e) => setDefaultOtaBankFeeBpsDraft(e.target.value)}
                      className="w-28 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setDefaultOtaBankFeeBpsDraft('250')}
                      className="px-2.5 py-2 text-xs font-mono border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      250 bps (2.5%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDefaultOtaBankFeeBpsDraft('300')}
                      className="px-2.5 py-2 text-xs font-mono border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      300 bps (3.0%)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Max Front Desk Discount % (Optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Unrestricted"
                    value={maxDeskDiscountDraft}
                    onChange={(e) => setMaxDeskDiscountDraft(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Bank Transfer Account Details
                  </label>
                  <input
                    type="text"
                    value={bankTransferDraft}
                    onChange={(e) => setBankTransferDraft(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Hotel Settings</span>
                </button>
              </div>
            </form>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-teal-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Staff Accounts & RBAC Role Assignments
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pr-4">Email</th>
                    <th className="py-2.5 px-4">Full Name</th>
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 pl-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {staffUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-800">{u.email}</td>
                      <td className="py-2.5 px-4 text-slate-900 font-medium">{u.fullName}</td>
                      <td className="py-2.5 px-4">
                        <select
                          aria-label={`Role for ${u.email}`}
                          value={u.role}
                          disabled={busy}
                          onChange={(e) =>
                            handleChangeStaffRole(u, e.target.value as Role, u.isActive)
                          }
                          className="px-2.5 py-1 text-xs font-mono border border-slate-200 rounded-md bg-white"
                        >
                          <option value="OWNER">OWNER</option>
                          <option value="FRONT_DESK">FRONT_DESK</option>
                          <option value="HOUSEKEEPING">HOUSEKEEPING</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium">
                        <span className={u.isActive ? 'text-emerald-700' : 'text-slate-500'}>
                          {u.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="py-2.5 pl-4 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleChangeStaffRole(u, u.role, !u.isActive)}
                          className="text-xs font-medium text-slate-600 underline"
                        >
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={handleProvisionStaff}
              className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Staff Email
                </label>
                <input
                  type="email"
                  placeholder="desk2@hotel.local"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  placeholder="Siti Front Desk"
                  value={staffFullName}
                  onChange={(e) => setStaffFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Role
                </label>
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as Role)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white"
                >
                  <option value="OWNER">OWNER</option>
                  <option value="FRONT_DESK">FRONT_DESK</option>
                  <option value="HOUSEKEEPING">HOUSEKEEPING</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Password (min 8)
                </label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={
                    busy ||
                    !staffEmail.trim() ||
                    !staffFullName.trim() ||
                    staffPassword.length < 8
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Staff</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* TAB 5: IMMUTABLE AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Immutable Audit Log (WIB Timestamps)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Append-only anti-tamper record of every inventory, pricing, settings, and RBAC mutation.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pr-4">Timestamp (WIB)</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Target</th>
                  <th className="py-2.5 pl-4">Change Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No audit entries recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatTimestampWib(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-800">
                        {log.actorEmail ?? log.actorId}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-teal-800">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">
                        {log.entityType}:{log.entityId}
                      </td>
                      <td className="py-2.5 pl-4 text-slate-700">
                        {log.beforeSummary ? `${log.beforeSummary} -> ` : ''}
                        {log.afterSummary ?? log.reason ?? '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
