// Title matching. No imports, so the browser, the server and
// scripts/build-daily-pool.mjs can all share it.

// Lowercases and strips punctuation so near-miss guesses still count:
// "haikyuu" matches "Haikyuu!!", "steins gate" matches "Steins;Gate",
// "kaiju no 8" matches "Kaiju No. 8". Apostrophes disappear, so "hells
// paradise" matches "Hell's Paradise"; every other run of characters that
// aren't letters or digits collapses to a single space.
export function normalizeTitle(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Whether a guess matches any of the accepted answers. A guess with nothing
// left after normalizing ("!!!") never does.
export function isCorrectGuess(guess: string, answers: string[]): boolean {
  const normalized = normalizeTitle(guess);
  return normalized !== "" && answers.some((answer) => normalizeTitle(answer) === normalized);
}

// Expands one title into the alternate ways a player might type it.
export function getTitleVariants(title: string): string[] {
  const variants = [title];

  // Accept the title without its subtitle, e.g. "Demon Slayer: ..." -> "Demon Slayer"
  if (title.includes(":")) {
    variants.push(title.split(":")[0].trim());
  }
  // Accept the title without punctuation, e.g. "Haikyuu!!" -> "Haikyuu"
  if (title.includes("!")) {
    variants.push(title.replace(/!/g, "").trim());
  }

  // Accept a common acronym for longer titles, e.g. "Attack on Titan" -> "AoT"
  if (title.split(" ").length >= 3) {
    const abbreviation = title
      .split(" ")
      .map((word) => word[0])
      .join("");
    variants.push(abbreviation);
  }

  return variants;
}
