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
    image: "node:20-alpine",
    extension: "js",
    runCmd: (path) => `node ${path}`,
    cpuLimit: "500m",
    memoryLimit: "256Mi",
  },
  typescript: {
    image: "node:20-alpine",
    extension: "ts",
    runCmd: (path) => `npx -y tsx ${path}`,
    cpuLimit: "800m",
    memoryLimit: "512Mi",
    preRun: "mkdir -p /tmp/.npm",
    env: {
      npm_config_cache: "/tmp/.npm",
      npm_config_loglevel: "silent",
      npm_config_update_notifier: "false",
      HOME: "/tmp",
    },
  },
  python: {
    image: "python:3.11-alpine",
    extension: "py",
    runCmd: (path) => `python3 ${path}`,
    cpuLimit: "400m",
    memoryLimit: "128Mi",
    env: { PYTHONUNBUFFERED: "1" },
  },
  go: {
    image: "golang:1.21-alpine",
    extension: "go",
    preRun:
      "mkdir -p /tmp/.cache /tmp/go && export GO111MODULE=off && go build -o /tmp/main /tmp/code.go",
    runCmd: () => "/tmp/main",
    cpuLimit: "1000m",
    memoryLimit: "512Mi",
    env: {
      GOCACHE: "/tmp/.cache",
      GOPATH: "/tmp/go",
      GO111MODULE: "off",
    },
  },
  cpp: {
    image: "gcc:13-alpine",
    extension: "cpp",
    preRun: "g++ /tmp/code.cpp -o /tmp/out",
    runCmd: () => "/tmp/out",
    cpuLimit: "1000m",
    memoryLimit: "256Mi",
  },
};
