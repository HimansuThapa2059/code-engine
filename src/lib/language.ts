export interface LanguageConfig {
  image: string;
}

export const languages: Record<string, LanguageConfig> = {
  javascript: { image: "himansuthapa/runner-js:latest" },
  typescript: { image: "himansuthapa/runner-ts:latest" },
  python: { image: "himansuthapa/runner-python:latest" },
};
