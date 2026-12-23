import axios from "axios";

export const api = axios.create({
  baseURL: "http://localhost:3000",
  timeout: 20000,
});

export async function runJob(payload: { language: string; code: string }) {
  try {
    const res = await api.post("/run", payload);
    return res.data.data;
  } catch (e: any) {
    if (e.response?.status === 503) {
      return { status: "queue_full" };
    }
    throw e;
  }
}
