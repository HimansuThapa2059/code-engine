export function requireEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export function parseNumber(value: string, name: string): number {
  const num = Number(value);
  if (Number.isNaN(num)) {
    throw new Error(`Invalid number for ${name}: ${value}`);
  }
  return num;
}

export function parseSize(value: string): number {
  const match = value.toLowerCase().match(/^(\d+)(kb|mb)?$/);
  if (!match) {
    throw new Error(`Invalid size format: ${value}`);
  }

  const [, num, unit] = match;
  const size = Number(num);

  switch (unit) {
    case "mb":
      return size * 1024 * 1024;
    case "kb":
    default:
      return size * 1024;
  }
}
