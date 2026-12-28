import { V1Status } from "@kubernetes/client-node";
import { PassThrough, Writable } from "stream";
import { StringDecoder } from "string_decoder";
import { sleep } from "../utils/sleep";
import { k8sExec } from "./k8s";
import { getStopReason } from "./pod-status";

const COMMAND_TIMEOUT_MS = 5000;
const STOP_REASON_WAIT_MS = 5000;
const RESIZE_CHANNEL = 4;

export type Size = { cols: number; rows: number };

const reports = ["TIMEOUT", "COMPILE_TIMEOUT", "OUT_OF_MEMORY"] as const;
export type StopReport = (typeof reports)[number] | null;

export type Terminal = {
  write(data: string): void;
  resize(size: Size): void;
  close(): void;
  // The exit code is null when the connection closed before the program ended
  finished: Promise<number | null>;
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

async function open(
  podName: string,
  command: string[],
  tty: boolean,
  onOutput: (text: string) => void,
): Promise<Terminal> {
  const decoder = new StringDecoder("utf8"); // keeps split characters whole
  const output = new Writable({
    write(chunk, _encoding, done) {
      const text = decoder.write(chunk);
      if (text) onOutput(text);
      done();
    },
  });
  const input = new PassThrough();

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
      input,
      tty,
      (status) => finish(getExitCode(status)),
    )
    .catch((err) => {
      throw new PodUnreachableError(err?.message ?? "Connection failed");
    });
  socket.onclose = () => finish(null);
  socket.onerror = () => finish(null);

  return {
    write: (data) => input.write(data),
    resize: ({ cols, rows }) => {
      if (socket.readyState !== socket.OPEN) return;
      const size = JSON.stringify({ Width: cols, Height: rows });
      socket.send(Buffer.from(String.fromCharCode(RESIZE_CHANNEL) + size));
    },
    close: () => socket.close(),
    finished,
  };
}

async function runCommand(
  podName: string,
  command: string[],
  input?: string,
): Promise<{ exitCode: number | null; output: string }> {
  let output = "";
  const terminal = await open(podName, command, false, (text) => {
    output += text;
  });
  if (input !== undefined) terminal.write(input);

  const exitCode = await Promise.race([
    terminal.finished,
    sleep(COMMAND_TIMEOUT_MS).then(() => null),
  ]);
  terminal.close();
  return { exitCode, output };
}

export async function startProgram(
  podName: string,
  code: string,
  size: Size,
  onOutput: (text: string) => void,
): Promise<Terminal> {
  // Sent apart from the terminal, which would print it and cut long lines
  const { exitCode } = await runCommand(
    podName,
    ["sh", "-c", 'head -n 1 | base64 -d > "/tmp/$CODE_FILE_NAME"'],
    Buffer.from(code).toString("base64") + "\n",
  );
  if (exitCode !== 0) throw new PodUnreachableError("Could not send the code");

  const terminal = await open(podName, ["/runner/runner.sh"], true, onOutput);
  terminal.resize(size);
  return terminal;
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

// The runner writes down why it stopped the program
export async function getStopReport(
  podName: string,
  exitCode: number | null,
): Promise<StopReport> {
  const file = await runCommand(podName, ["cat", "/dev/termination-log"]).catch(
    () => null,
  );
  if (file?.exitCode === 0) {
    if (exitCode === null) throw new Error("Lost the connection to the pod");
    const report = file.output.trim();
    return reports.find((known) => known === report) ?? null;
  }

  // Kubernetes stops the whole pod when it uses too much memory
  if (await wasOutOfMemory(podName)) return "OUT_OF_MEMORY";
  if (exitCode === null) throw new Error("Lost the connection to the pod");
  return null;
}
