import { config } from "../config";

export interface LanguageConfig {
  image: string;
  fileName: string;
  cpuLimit: string;
  memoryLimit: string;
  compileTimeoutSeconds?: number;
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
  go: {
    image: "code-engine/runner-go:latest",
    fileName: "code.go",
    cpuLimit: "1",
    memoryLimit: "512Mi",
    compileTimeoutSeconds: 10,
  },
  cpp: {
    image: "code-engine/runner-cpp:latest",
    fileName: "code.cpp",
    cpuLimit: "1",
    memoryLimit: "512Mi",
    compileTimeoutSeconds: 10,
  },
  java: {
    image: "code-engine/runner-java:latest",
    fileName: "Main.java",
    cpuLimit: "1",
    memoryLimit: "512Mi",
    compileTimeoutSeconds: 10,
  },
};

export const getLanguage = (language: string): LanguageConfig => {
  const langConfig = languages[language.toLowerCase()];
  if (!langConfig) throw new Error(`Unsupported language: ${language}`);
  return langConfig;
};

// Longest wait for the network policy before a run is stopped
export const NETWORK_TIMEOUT_SECONDS = 15;

export const getPodTimeoutSeconds = (language: string): number =>
  Math.ceil(config.codeExecTimeoutMs / 1000) +
  (getLanguage(language).compileTimeoutSeconds ?? 0) +
  NETWORK_TIMEOUT_SECONDS +
  config.podDeadlineBufferSeconds;
