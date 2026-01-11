/** @type {import('ts-jest').JestConfigWithTsJest} */
export const preset = "ts-jest";
export const testEnvironment = "node";
export const testTimeout = 30000;
export const moduleFileExtensions = ["ts", "js", "json", "node"];
export const testMatch = ["<rootDir>/src/tests/**/*.test.ts"];
export const transform = {
  "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.json" }],
};
