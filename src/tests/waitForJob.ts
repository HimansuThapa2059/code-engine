import { api } from "./apiClient";

export async function waitForJob(jobId: string, timeout = 40000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await api.get(`/status/${jobId}`);
      const data = res.data.data;

      if (
        data.status === "success" ||
        data.status === "error" ||
        data.status === "timeout"
      ) {
        return data;
      }
    } catch (e: any) {
      if (e.response?.status !== 404) throw e;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timeout waiting for job ${jobId} in test`);
}
