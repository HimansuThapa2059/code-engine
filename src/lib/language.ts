export interface LanguageConfig {
  image: string;
  extension: string;
  runCmd: (filePath: string) => string;
  cpuLimit: string;
  memoryLimit: string;
  env?: Record<string, string>;
  preRun?: string;
}

export const languages: Record<string, LanguageConfig> = {
  javascript: {
    image: "code-engine/runner-javascript:latest",
    extension: "js",
    runCmd: (path) => `node ${path}`,
    cpuLimit: "500m",
    memoryLimit: "256Mi",
  },
  python: {
    image: "code-engine/runner-python:latest",
    extension: "py",
    runCmd: (path) => `python3 ${path}`,
    cpuLimit: "400m",
    memoryLimit: "128Mi",
    env: { PYTHONUNBUFFERED: "1" },
  },
};
