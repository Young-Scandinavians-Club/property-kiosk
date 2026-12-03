/**
 * Random identifier (24 hex chars + timestamp prefix) used as idempotency keys
 * for check-ins and signatures. Not security sensitive: it only has to be
 * unique, and the backend enforces uniqueness (8–64 characters).
 */
export function makeId(prefix = ''): string {
  const bytes = Array.from({ length: 12 }, () => Math.floor(Math.random() * 256));
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}${Date.now().toString(36)}${hex}`.slice(0, 64);
}
