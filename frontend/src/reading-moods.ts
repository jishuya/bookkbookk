import happy from "./assets/bookku/reading/moods/happy.png";
import angry from "./assets/bookku/reading/moods/angry.png";
import curious from "./assets/bookku/reading/moods/curious.png";
import sad from "./assets/bookku/reading/moods/sad.png";
import scared from "./assets/bookku/reading/moods/scared.png";
import touched from "./assets/bookku/reading/moods/touched.png";

export const readingMoods = [
  [happy, "신나요"], [angry, "화나요"], [curious, "궁금해요"], [sad, "슬퍼요"], [scared, "무서워요"],
] as const;

export function readingMoodImage(mood: string) {
  if (mood === "기뻐요") return happy;
  if (mood === "몽글해요" || mood === "감동이예요") return touched;
  return readingMoods.find(([, label]) => label === mood)?.[0];
}
