import { afterEach, expect, it, vi } from "vitest";
import { api, getApiUrl } from "./client";
import { login, logout, panelToken } from "./panelSession";

afterEach(() => {
  logout();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("sends the session only to the API where the operator logged in", async () => {
  const base = getApiUrl();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({ token: "test-token", lifetimeMs: 60000 }),
    )
    .mockResolvedValueOnce(Response.json({}));
  await login(base, "test-key");
  await api("/admin/test");
  expect(request.mock.calls[1][1]?.headers).toMatchObject({
    Authorization: "Bearer test-token",
  });
  expect(panelToken("https://other.invalid")).toBeUndefined();
  expect(panelToken(base)).toBeUndefined();
});

it("expires locally and clears the session on 401", async () => {
  vi.useFakeTimers();
  const base = getApiUrl();
  const response = () => Response.json({ token: "tmp", lifetimeMs: 5000 });
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(
      Response.json({ error: "expirada" }, { status: 401 }),
    );
  await login(base, "test");
  vi.advanceTimersByTime(5001);
  expect(panelToken(base)).toBeUndefined();
  await login(base, "test");
  await expect(api("/admin/test")).rejects.toThrow("expirada");
  expect(panelToken(base)).toBeUndefined();
});
