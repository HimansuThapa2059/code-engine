export interface LanguageConfig {
  image: string;
}

export const languages: Record<string, LanguageConfig> = {
  javascript: { image: "himansuthapa/runner-js:latest" },
  typescript: { image: "myregistry/runner-ts:latest" },
  python: { image: "myregistry/runner-python:latest" },
  go: { image: "myregistry/runner-go:latest" },
};
