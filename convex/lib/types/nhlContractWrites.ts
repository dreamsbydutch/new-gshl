import type { Infer } from "convex/values";
import { type nhlContractObservation } from "../nhlContractFields";

export type Observation = Infer<typeof nhlContractObservation>;
