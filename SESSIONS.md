# EELS - Session History

This file tracking format is explicitly maintained so that brand new context windows can read it and instantly understand the current state of the architecture, what the tone of the game is, and exactly what we accomplished previously without wasting context window depth.

---

## Session 1: Geographic Corruption & The Dimensional Eels
**Date:** April 2026

### Where We Started:
- The repository began as a flat, randomized "poolrooms" liminal space generator using Three.js (originally titled `liminal-poolrooms` / `Unnerve`).
- The environment was dark, flat, and lacked true terrifying depth. The audio was a static drone.

### What We Did:
1. **PBR Water Engine**: Replaced dark custom shaders with standard materials and hooked vertex displacement loops into `.onBeforeCompile` to generate real-time physical ripples that react to the player's footsteps.
2. **Geographic Corruption Maps**: Replaced absolute random bounds with deterministic Low-Frequency Macro-Noise based on the grid's X/Z coordinates. 
   - Massive quadrants of the map are now permanently "Hostile".
   - Upon entering a Hostile zone, lighting and texturing seamlessly lerp from stark bright cyan/white to a horrifying rusted sludge/green.
   - The WebAudio drone directly reads the coordinate hostility mapping and mathematically crushes itself via an intense WaveShaper distortion node, making the darkness "growl".
3. **Dynamic Topology**: The engine dynamically warps geometry in Corrupt zones. The ceiling crushes downward and the floor sinks creating deep-water slough pits. Wall meshes gracefully stretch via their `scale` matrix to maintain seamless geometry without massive memory overhead.
4. **EntityEel.js Engine**: Built procedural, math-driven serpentine entities to stalk the deep water zones. They use Inverse Kinematics for ultra-satisfying trailing snaking, sideways swerving vectors for movement, and mathematical sine waves to physically shrink their body segments out of the 3rd dimension as they swim. They only spawn natively in Corrupt deep pits in pods of 3.
5. **Chroma Fixing**: Applied aggressive threshold Chroma keying and `alphaTest: 0.5` to hallucination sprites (Bananas, Chairs) to completely obliterate transparent quad depth rendering bugs.
6. **Rebrand**: Declared the game formally as **EELS**.

### The "Vision" Code Architecture:
- `MapGenerator.js` maintains a memory-safe `Map` of generated and visited tiles. It borrows 15 `PointLights` dynamically to save WebGL recompilation lag.
- `AudioSystem.js` relies purely on synthesized WebAudio APIs using distortion and ring-modulation.
- `main.js` is the loop holder. 
- *Aesthetic focus*: PS1-style low resolution texturing, `NearestFilter` crunch, absolutely no flat black lighting (always vibrant but deeply unsettling colors).

### Potential Next Up:
- Connecting User "Gaze" tracking to the hallucination sprites to make them vanish when stared at/looked away from.
