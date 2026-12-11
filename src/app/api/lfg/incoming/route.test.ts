import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  user: vi.fn(), available: vi.fn(), incoming: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/db", () => ({ dbAvailable: mocks.available }));
vi.mock("@/lib/duo-activity", () => ({ hasIncomingDuoRequest: mocks.incoming }));

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

it("returns a private empty badge without a session read while matching is paused", async () => {
  vi.stubEnv("DUO_MATCHING_ENABLED", "false");
  const response = await GET();
  expect(await response.json()).toEqual({ pending: false });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.user).not.toHaveBeenCalled();
  expect(mocks.incoming).not.toHaveBeenCalled();
});

it("checks the signed-in player's incoming requests while matching is enabled", async () => {
  vi.stubEnv("DUO_MATCHING_ENABLED", "true");
  mocks.available.mockReturnValue(true);
  mocks.user.mockResolvedValue({ id: 12 });
  mocks.incoming.mockResolvedValue(true);
  expect(await (await GET()).json()).toEqual({ pending: true });
  expect(mocks.incoming).toHaveBeenCalledWith(12);
});
