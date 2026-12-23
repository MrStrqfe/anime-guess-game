// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { readItem, writeItem } from "./storage";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("a written item can be read back", () => {
  writeItem("key", "value");
  expect(readItem("key")).toBe("value");
  expect(readItem("missing")).toBeNull();
});

test("blocked storage returns null and does not throw", () => {
  const blocked = () => {
    throw new DOMException("denied", "SecurityError");
  };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, clear: () => {} });
  expect(readItem("key")).toBeNull();
  expect(() => writeItem("key", "value")).not.toThrow();
});
