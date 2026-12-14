/**
 * Strict BigInt IDR currency helpers (zero floating-point money math).
 */

const IDR_GROUP_FORMATTER = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});

export function parseIdrToBigInt(input: string | number | bigint): bigint {
  if (typeof input === 'bigint') {
    if (input < 0n) throw new Error('IDR amount cannot be negative.');
    return input;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || !Number.isInteger(input) || input < 0) {
      throw new Error('IDR amount must be a non-negative whole integer.');
    }
    return BigInt(input);
  }
  const cleaned = input.replace(/[^\d]/g, '');
  if (!cleaned) return 0n;
  return BigInt(cleaned);
}

export function bigIntToSafeInteger(amount: bigint): number {
  if (amount < 0n) throw new Error('Amount cannot be negative.');
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('IDR amount exceeds safe integer range.');
  }
  return Number(amount);
}

export function formatIdr(amount: bigint | number | string): string {
  const value = typeof amount === 'bigint' ? amount : parseIdrToBigInt(amount);
  return `Rp ${IDR_GROUP_FORMATTER.format(value)}`;
}

export function formatBpsPercent(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = Math.abs(bps % 100);
  return `${whole}.${String(frac).padStart(2, '0')}%`;
}

export function calculateFeeBps(grossAmount: bigint, bps: number): { fee: bigint; net: bigint } {
  if (bps < 0 || bps > 10000) {
    throw new Error('Basis points must be between 0 and 10000.');
  }
  const fee = (grossAmount * BigInt(bps) + 5000n) / 10000n;
  return {
    fee,
    net: grossAmount - fee,
  };
}
