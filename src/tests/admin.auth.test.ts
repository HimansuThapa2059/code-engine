import express from "express";
import { AddressInfo } from "node:net";
import { adminAuth } from "../middlewares/adminAuth";
import { api } from "./apiClient";

describe("Admin dashboard", () => {
  it("is not accessible without credentials", async () => {
    const res = await api.get("/admin/queues", { validateStatus: () => true });

    // 404 when the dashboard is disabled, 401 when a password is set
    expect([401, 404]).toContain(res.status);
  });

  it("only accepts the right username and password", async () => {
    const app = express();
    app.use(adminAuth("admin", "secret"), (_req, res) => {
      res.send("dashboard");
    });
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;

    const statusFor = async (credentials?: string) => {
      const res = await fetch(`http://localhost:${port}`, {
        headers: credentials
          ? { authorization: `Basic ${btoa(credentials)}` }
          : {},
      });
      return res.status;
    };

    try {
      expect(await statusFor()).toBe(401);
      expect(await statusFor("admin:wrong")).toBe(401);
      expect(await statusFor("other:secret")).toBe(401);
      expect(await statusFor("admin:secret")).toBe(200);
    } finally {
      server.close();
    }
  });
});
