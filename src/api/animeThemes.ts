import type { ClipMap } from "../game/reducer";
import { getTitleVariants } from "../game/titles";

interface VideoOption {
  url: string;
  quality: string;
}

interface Synonym {
  text: string;
  type?: string;
}

// The parts of the AnimeThemes API response used here.
interface AnimeResponse {
  anime: {
    name: string;
    slug: string;
    year: number | null;
    animesynonyms?: Synonym[];
    animethemes: {
      type: string;
      animethemeentries: {
        videos: { link: string; quality?: string | null; overlap: string }[];
      }[];
    }[];
  }[];
}

// Ranks video qualities so the highest-resolution clip is preferred when several are available.
const QUALITY_ORDER: Record<string, number> = { "1080p": 3, "720p": 2, "480p": 1, "360p": 0 };

// Picks the highest-quality clip from a list of openings for the same anime.
function selectBestQualityVideo(videos: VideoOption[]): VideoOption {
  return videos.reduce((best, current) => {
    const currentScore = QUALITY_ORDER[current.quality] || 0;
    const bestScore = QUALITY_ORDER[best.quality] || 0;
    return currentScore > bestScore ? current : best;
  }, videos[0]);
}

// Builds the list of guesses that should count as correct for an anime.
// The primary name from AnimeThemes.moe is the romanized Japanese title
// (e.g. "Shingeki no Kyojin"); synonyms add the official English title
// (e.g. "Attack on Titan") and other alternates, so a guess in either
// language counts. Native-script titles are skipped since nobody types kanji.
function getAllAnimeNames(primaryName: string, slug: string, synonyms: Synonym[] = []): string[] {
  const titles = [
    primaryName,
    ...synonyms
      .filter((synonym) => synonym.type !== "Native")
      .map((synonym) => synonym.text),
  ];

  const names = titles.flatMap(getTitleVariants);

  // e.g. "attack-on-titan" -> "attack on titan"
  names.push(slug.replace(/-/g, " "));

  // Dedupe and lowercase so guesses can be matched case-insensitively.
  return [...new Set(names.map((name) => name.toLowerCase()))]
    .filter((name) => name.length > 0);
}

// Fetches opening themes from AnimeThemes.moe and builds the
// { videoUrl: { answers, quality, year } } map used to drive the online clip
// source. Pass `year` to only fetch anime that aired that year (year mode).
export async function fetchAnimeThemes({
  year = null,
}: { year?: number | null } = {}): Promise<ClipMap> {
  const params = new URLSearchParams({
    include: "animesynonyms,animethemes.animethemeentries.videos",
    "filter[has]": "animethemes",
    "filter[animetheme][type]": "OP",
    "page[size]": "100",
  });
  if (year) params.set("filter[year]", String(year));

  // HTTP GET Request
  const response = await fetch(`https://api.animethemes.moe/anime?${params}`);

  // Check to see if HTTP status code is 200-299
  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }

  const { anime }: AnimeResponse = await response.json();
  const videoClips: ClipMap = {};

  anime.forEach(({ name, slug, year: animeYear, animethemes, animesynonyms }) => {
    const opVideos = animethemes
      .filter((theme) => theme.type === "OP")
      .flatMap((theme) =>
        theme.animethemeentries.flatMap((entry) =>
          entry.videos
            // Skip versions with overlaid logos/credits so clips stay clean guessing material.
            .filter((video) => video.overlap === "None")
            .map((video) => ({
              url: video.link,
              quality: video.quality || "480p",
            }))
        )
      );

    if (opVideos.length > 0) {
      const bestVideo = selectBestQualityVideo(opVideos);
      const titles = getAllAnimeNames(name, slug, animesynonyms ?? []);

      videoClips[bestVideo.url] = {
        answers: titles,
        quality: bestVideo.quality,
        year: animeYear ?? null,
      };
    }
  });

  return videoClips;
}
