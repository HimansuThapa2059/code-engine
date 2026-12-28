export function requireEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value.trim() === "") {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function parseNumber(value: string, name: string): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid number for ${name}: ${value}`);
  }
  return num;
}

export function parsePositiveNumber(value: string, name: string): number {
  const num = parseNumber(value, name);
  if (num <= 0) {
    throw new Error(`${name} must be greater than 0, received: ${value}`);
  }
  return num;
}

export function parseNonNegativeNumber(value: string, name: string): number {
  const num = parseNumber(value, name);
  if (num < 0) {
    throw new Error(`${name} must be 0 or greater, received: ${value}`);
  }
  return num;
}

export function parseEnum<T extends string>(
  value: string,
  name: string,
  allowed: readonly T[],
): T {
  const normalized = value.toUpperCase() as T;
  if (!allowed.includes(normalized)) {
    throw new Error(
      `Invalid value for ${name}: ${value}. Allowed values: ${allowed.join(", ")}`,
    );
  }
  return normalized;
}

export function parseBoolean(value: string, name: string): boolean {
  return parseEnum(value, name, ["TRUE", "FALSE"]) === "TRUE";
}

export function parseSize(value: string, name: string): number {
  const match = value.toLowerCase().match(/^(\d+)(kb|mb)?$/);
  if (!match) {
    throw new Error(
      `Invalid size format for ${name}: ${value}. Use values like 50kb or 1mb`,
    );
  }

  const [, num, unit] = match;
  const size = Number(num);

  if (size <= 0) {
    throw new Error(`${name} must be greater than 0, received: ${value}`);
  }

  switch (unit) {
    case "mb":
      return size * 1024 * 1024;
    case "kb":
    default:
      return size * 1024;
  }
}
