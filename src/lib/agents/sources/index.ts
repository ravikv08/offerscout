import type { Ats } from "../../types";
import { ashby } from "./ashby";
import { greenhouse } from "./greenhouse";
import { lever } from "./lever";
import type { AtsAgent } from "./types";
import { workday } from "./workday";

export const ATS_AGENTS: Record<Ats, AtsAgent> = { greenhouse, lever, ashby, workday };
export type { AtsAgent };
