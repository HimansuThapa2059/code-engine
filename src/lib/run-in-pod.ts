import { V1Status } from "@kubernetes/client-node";
import { Readable, Writable } from "stream";
import { StringDecoder } from "string_decoder";
import { sleep } from "../utils/sleep";
import { k8sExec } from "./k8s";
import { getStopReason } from "./pod-status";

const STOP_REASON_WAIT_MS = 5000;

export type RunResult = {
  exitCode: number | null;
  reason: "TIMEOUT" | "OUT_OF_MEMORY" | null;
};

// The pod could not be reached, so nothing ran in it
export class PodUnreachableError extends Error {}

function getExitCode(status: V1Status): number | null {
  if (status.status === "Success") return 0;
  const code = status.details?.causes?.find(
    (cause) => cause.reason === "ExitCode",
  )?.message;
  return code === undefined ? null : Number(code);
}

// The exit code is null when the connection closed before the command ended
async function exec(
  podName: string,
  command: string[],
  onOutput: (text: string) => void,
  { input, timeoutMs }: { input?: string; timeoutMs: number },
): Promise<{ exitCode: number | null; isTimeout: boolean }> {
  const decoder = new StringDecoder("utf8"); // keeps split characters whole
  const output = new Writable({
    write(chunk, _encoding, done) {
      const text = decoder.write(chunk);
      if (text) onOutput(text);
      done();
    },
  });

  let finish: (exitCode: number | null) => void = () => {};
  const finished = new Promise<number | null>((resolve) => (finish = resolve));

  const socket = await k8sExec
    .exec(
      "code-engine",
      podName,
      "runner",
      command,
      output,
      null,
      input === undefined ? null : Readable.from([Buffer.from(input)]),
      false,
      (status) => finish(getExitCode(status)),
    )
    .catch((err) => {
      throw new PodUnreachableError(err?.message ?? "Connection failed");
    });
  socket.onclose = () => finish(null);
  socket.onerror = () => finish(null);

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });

  const result = await Promise.race([finished, timeout]);
  clearTimeout(timer);
  socket.close();

  return result === "timeout"
    ? { exitCode: null, isTimeout: true }
    : { exitCode: result, isTimeout: false };
}

// The runner writes down why it stopped the program
async function readReport(podName: string): Promise<string> {
  let report = "";
  await exec(
    podName,
    ["cat", "/dev/termination-log"],
    (text) => (report += text),
    { timeoutMs: 2000 },
  ).catch(() => {});
  return report.trim();
}

async function wasOutOfMemory(podName: string): Promise<boolean> {
  const end = Date.now() + STOP_REASON_WAIT_MS;
  while (Date.now() < end) {
    const reason = await getStopReason(podName);
    if (reason) return reason === "OOMKilled";
    await sleep(200);
  }
  return false;
}

export async function runInPod(
  podName: string,
  code: string,
  timeoutMs: number,
  onOutput: (text: string) => void,
): Promise<RunResult> {
  const { exitCode, isTimeout } = await exec(
    podName,
    ["/runner/runner.sh"],
    onOutput,
    { input: Buffer.from(code).toString("base64") + "\n", timeoutMs },
  );

  if (isTimeout) return { exitCode: null, reason: "TIMEOUT" };
  if (exitCode === 0) return { exitCode, reason: null };

  const report = await readReport(podName);
  if (report === "TIMEOUT" || report === "OUT_OF_MEMORY") {
    return { exitCode, reason: report };
  }

  // Kubernetes stops the whole pod when it uses too much memory
  const isKilled = exitCode === null || exitCode === 137;
  if (isKilled && (await wasOutOfMemory(podName))) {
    return { exitCode, reason: "OUT_OF_MEMORY" };
  }
  if (exitCode === null) throw new Error("Lost the connection to the pod");

  return { exitCode, reason: null };
}
