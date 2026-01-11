import { api } from "./apiClient";

export async function waitForJob(jobId: string, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await api.get(`/status/${jobId}`);
      const status = res.data.data.status;
      if (status === "success" || status === "error") return res.data.data;
    } catch (e: any) {
      if (e.response?.status === 404) {
        // job not yet ready, keep polling
      } else {
        throw e;
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Timeout waiting for job result");
}
