import { StreamPacket } from "../types/api";

export async function collectStreamPackets(
  jobId: string,
  {
    stopAfterStdout,
    timeoutMs = 20000,
  }: { stopAfterStdout?: number; timeoutMs?: number } = {},
): Promise<StreamPacket[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`http://localhost:3000/status/${jobId}?stream=true`, {
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Stream request failed with status ${res.status}`);
    }

    if (!res.body) {
      throw new Error("Stream response body missing");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let stdoutCount = 0;
    const packets: StreamPacket[] = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.trim()) continue;

        const packet = JSON.parse(line) as StreamPacket;
        packets.push(packet);

        if (packet.type === "stdout") {
          stdoutCount += 1;
          if (
            stopAfterStdout !== undefined &&
            stdoutCount >= stopAfterStdout
          ) {
            controller.abort();
            return packets;
          }
        }
      }
    }

    return packets;
  } finally {
    clearTimeout(timer);
  }
}
