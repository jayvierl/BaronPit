import { afterEach, expect, it, vi } from "vitest";
import { recordQueueEvent } from "./queue-pilot";
import { QUEUE_STUDY_MARKER } from "@/lib/queue-study-marker";
import { memoryStorage } from "../../test/browser-storage";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it("skips guests and invalid/expired markers and bounds open requests on visibility changes", () => {
  const storage = memoryStorage();
  const send = vi.fn(async () => new Response());
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T23:59:59Z"));
  vi.stubGlobal("localStorage",storage);
  vi.stubGlobal("window",{});
  vi.stubGlobal("document",{visibilityState:"visible"});
  vi.stubGlobal("location",{search:"?game=cargo-clues&via=duo-share"});
  vi.stubGlobal("fetch",send);
  const open = () => recordQueueEvent("cargo-clues", "open", "2026-12-10");
  for (const raw of [null, "broken json", '{"token":123}', JSON.stringify({token:crypto.randomUUID(),until:"2026-12-10"})]) {
    if (raw) storage.setItem(QUEUE_STUDY_MARKER,raw);
    open();
  }
  expect(send).not.toHaveBeenCalled();
  const token = crypto.randomUUID();
  storage.setItem(QUEUE_STUDY_MARKER,JSON.stringify({token,until:"2026-12-24"}));
  open(); open();
  expect(send).toHaveBeenCalledTimes(1);
  vi.setSystemTime(new Date("2026-12-11T00:01:00Z"));
  open(); open();
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith("/api/pilot/queue", expect.objectContaining({
    body:JSON.stringify({action:"event",token,game:"cargo-clues",event:"open",dailyDay:"2026-12-10",fromShare:true})
  }));
  storage.setItem(QUEUE_STUDY_MARKER,JSON.stringify({token:crypto.randomUUID(),until:"2026-12-24"}));
  open();
  expect(send).toHaveBeenCalledTimes(3);
});
