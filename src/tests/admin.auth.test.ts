import { api } from "./apiClient";

describe("Admin dashboard", () => {
  it("is not accessible without credentials", async () => {
    const res = await api.get("/admin/queues", { validateStatus: () => true });

    // 404 when the dashboard is disabled, 401 when a password is set
    expect([401, 404]).toContain(res.status);
  });
});
