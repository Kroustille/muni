import { z } from "zod";

// Runs before the app (Next instrumentation-client). The CSP forbids string eval, so zod's
// JIT can never run here; without this flag zod still probes `new Function("")` on its
// first object parse, which every page would report as a `script-src` CSP violation.
z.config({ jitless: true });
