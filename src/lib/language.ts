export interface LanguageConfig {
  image: string;
  fileName: string;
  cpuLimit: string;
  memoryLimit: string;
  env?: Record<string, string>;
}

export const languages: Record<string, LanguageConfig> = {
  javascript: {
    image: "code-engine/runner-javascript:latest",
    fileName: "code.js",
    cpuLimit: "500m",
    memoryLimit: "256Mi",
  },
  python: {
    image: "code-engine/runner-python:latest",
    fileName: "code.py",
    cpuLimit: "400m",
    memoryLimit: "128Mi",
    env: { PYTHONUNBUFFERED: "1" },
  },
  typescript: {
    image: "code-engine/runner-typescript:latest",
    fileName: "code.ts",
    cpuLimit: "500m",
    memoryLimit: "256Mi",
  },
};

export const getLanguage = (language: string): LanguageConfig => {
  const langConfig = languages[language.toLowerCase()];
  if (!langConfig) throw new Error(`Unsupported language: ${language}`);
  return langConfig;
};
