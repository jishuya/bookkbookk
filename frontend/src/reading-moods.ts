import happy from "../../screen/logreading/happy.png";
import angry from "../../screen/logreading/angry.png";
import curious from "../../screen/logreading/curious.png";
import sad from "../../screen/logreading/sad.png";
import scared from "../../screen/logreading/scared.png";
import touched from "../../screen/logreading/touched.png";

export const readingMoods = [
  [happy, "신나요"], [angry, "화나요"], [curious, "궁금해요"], [sad, "슬퍼요"], [scared, "무서워요"],
] as const;

export function readingMoodImage(mood: string) {
  if (mood === "기뻐요") return happy;
  if (mood === "몽글해요" || mood === "감동이예요") return touched;
  return readingMoods.find(([, label]) => label === mood)?.[0];
}
