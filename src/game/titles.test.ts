import { expect, test } from "vitest";
import { getTitleVariants, isCorrectGuess } from "./titles";

test("matching ignores case and punctuation", () => {
  expect(isCorrectGuess("steins gate", ["Steins;Gate"])).toBe(true);
  expect(isCorrectGuess("KAIJU NO 8", ["Kaiju No. 8"])).toBe(true);
});

test("apostrophes are optional, straight or curly", () => {
  expect(isCorrectGuess("hells paradise", ["Hell's Paradise"])).toBe(true);
  expect(isCorrectGuess("hells paradise", ["Hell’s Paradise"])).toBe(true);
  expect(isCorrectGuess("Hell's Paradise", ["Hell’s Paradise"])).toBe(true);
});

test("any accepted answer counts, and other titles do not", () => {
  expect(isCorrectGuess("shingeki no kyojin", ["Attack on Titan", "Shingeki no Kyojin"])).toBe(true);
  expect(isCorrectGuess("naruto", ["Bleach"])).toBe(false);
});

test("a guess with no letters or digits is never correct", () => {
  expect(isCorrectGuess("!!!", ["Bleach", "???"])).toBe(false);
});

test("title variants cover acronyms, subtitles and exclamation marks", () => {
  expect(getTitleVariants("Attack on Titan")).toContain("AoT");
  expect(getTitleVariants("Demon Slayer: Kimetsu no Yaiba")).toContain("Demon Slayer");
  expect(getTitleVariants("Haikyuu!!")).toContain("Haikyuu");
});
