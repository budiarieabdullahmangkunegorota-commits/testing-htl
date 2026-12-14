import { apiRequest } from '../../lib/api-client.ts';
import { enumerateWibNights, isWeekendWib } from '../../shared/date-wib.ts';
import { parseIdrToBigInt } from '../../shared/money-idr.ts';
import type {
  HotelSettingsDto,
  MealPlan,
  PeakOverrideDto,
  RateRuleDto,
} from '../../shared/types.ts';

export async function updateHotelSettings(
  next: Omit<HotelSettingsDto, 'id' | 'updatedAt'>,
): Promise<void> {
  await apiRequest('/api/owner/settings', {
    method: 'PUT',
    body: JSON.stringify(next),
  });
}

export async function upsertRateRule(input: {
  roomTypeId: string;
  mealPlan: MealPlan;
  weekdayRate: bigint;
  weekendRate: bigint;
}): Promise<void> {
  await apiRequest('/api/owner/rate-rules', {
    method: 'PUT',
    body: JSON.stringify({
      roomTypeId: input.roomTypeId,
      mealPlan: input.mealPlan,
      weekdayRate: input.weekdayRate.toString(),
      weekendRate: input.weekendRate.toString(),
    }),
  });
}

export async function createPeakOverride(input: {
  name: string;
  roomTypeId: string;
  mealPlan: MealPlan;
  startDate: string;
  endDate: string;
  nightlyRate: bigint;
}): Promise<void> {
  await apiRequest('/api/owner/peak-overrides', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      roomTypeId: input.roomTypeId,
      mealPlan: input.mealPlan,
      startDate: input.startDate,
      endDate: input.endDate,
      nightlyRate: input.nightlyRate.toString(),
    }),
  });
}

export async function updatePeakOverride(
  id: string,
  updates: {
    name: string;
    startDate: string;
    endDate: string;
    nightlyRate: bigint;
    isActive: boolean;
  },
): Promise<void> {
  await apiRequest(`/api/owner/peak-overrides/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      name: updates.name,
      startDate: updates.startDate,
      endDate: updates.endDate,
      nightlyRate: updates.nightlyRate.toString(),
      isActive: updates.isActive,
    }),
  });
}

export async function createAddonItem(input: {
  code: string;
  name: string;
  defaultPrice: bigint;
  isPerNight: boolean;
}): Promise<void> {
  await apiRequest('/api/owner/addons', {
    method: 'POST',
    body: JSON.stringify({
      code: input.code,
      name: input.name,
      defaultPrice: input.defaultPrice.toString(),
      isPerNight: input.isPerNight,
    }),
  });
}

export async function updateAddonItem(
  id: string,
  updates: {
    name: string;
    defaultPrice: bigint;
    isPerNight: boolean;
    isActive: boolean;
  },
): Promise<void> {
  await apiRequest(`/api/owner/addons/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      name: updates.name,
      defaultPrice: updates.defaultPrice.toString(),
      isPerNight: updates.isPerNight,
      isActive: updates.isActive,
    }),
  });
}

export function quoteStayPrice(params: {
  roomTypeId: string;
  mealPlan: MealPlan;
  checkInDate: string;
  checkOutDate: string;
  weekendIncludesFriday: boolean;
  rateRules: RateRuleDto[];
  peakOverrides: PeakOverrideDto[];
}): { nights: { date: string; rate: bigint; source: 'PEAK' | 'WEEKEND' | 'WEEKDAY' }[]; total: bigint } {
  const rule = params.rateRules.find(
    (r) => r.roomTypeId === params.roomTypeId && r.mealPlan === params.mealPlan,
  );
  if (!rule) {
    throw new Error('No base RateRule configured for selected RoomType and MealPlan.');
  }

  const dates = enumerateWibNights(params.checkInDate, params.checkOutDate);
  let total = 0n;
  const nights = dates.map((date) => {
    const peak = params.peakOverrides.find(
      (p) =>
        p.isActive &&
        p.roomTypeId === params.roomTypeId &&
        p.mealPlan === params.mealPlan &&
        date >= p.startDate &&
        date <= p.endDate,
    );
    if (peak) {
      const rate = parseIdrToBigInt(peak.nightlyRate);
      total += rate;
      return { date, rate, source: 'PEAK' as const };
    }
    const weekend = isWeekendWib(date, params.weekendIncludesFriday);
    const rate = parseIdrToBigInt(weekend ? rule.weekendRate : rule.weekdayRate);
    total += rate;
    return { date, rate, source: weekend ? ('WEEKEND' as const) : ('WEEKDAY' as const) };
  });

  return { nights, total };
}
