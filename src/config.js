// Shared runtime config — modified by DebugPanel, read by MapGenerator and main.js
export const config = {
    corruptionOverride: -1, // -1 = use real value, 0–1 = forced
    eelThreshold: 0.55,     // corruption must exceed this to spawn eels
    eelChance: 0.30,        // per-chunk rand threshold for eel pod spawn
    eelMax: 12,             // max concurrent eels
    anomalyRate: 0.04,      // fraction of chunks that get an anomaly (0–1)
};
