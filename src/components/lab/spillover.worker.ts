import type { RegionCode } from "@/lib/city/types";
import { testWeekOf } from "@/lib/spillover";

addEventListener("message", ({ data }: MessageEvent<RegionCode>) => postMessage(testWeekOf(data)));
