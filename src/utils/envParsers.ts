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

export function parseInteger(value: string, name: string, min = 1): number {
  const num = parseNumber(value, name);
  if (!Number.isInteger(num) || num < min) {
    throw new Error(
      `${name} must be a whole number of at least ${min}, received: ${value}`,
    );
  }
  return num;
}

export function parseBoolean(value: string, name: string): boolean {
  return parseEnum(value, name, ["TRUE", "FALSE"]) === "TRUE";
}
