# City Rendering & 3D Pipeline Guardrails

Follow these non-negotiable rules whenever generating, updating, or rendering any 3D city in this project.

## 1. Real-World Geography Only (No Procedural Guesswork)
- **Never** invent circular peninsulas, flat discs, or guessed street layouts.
- Always source building footprints, heights, road networks, and river polygons from **OpenStreetMap** using the city's `geo` config (`lat`, `lng`, `radiusKm`) in `data/cities/<cityId>.json`.
- Export the static city base to `public/models/<cityId>/base.glb` with **Draco compression** enabled.
- Automatically cull OSM building footprints within each hero landmark's `cullRadius` to prevent z-fighting or overlapping geometry.

## 2. Hero Landmarks & Materials
- Load iconic landmarks as modular `.glb` files via `landmarks[].modelPath` rather than hand-coding them with primitive shapes.
- Preserve metallic/glass PBR materials and keep **albedo and emissive window maps separated** so Three.js can dynamically toggle night lighting.
- If a hero `.glb` is missing, render a lightweight fallback placeholder and log a dev warning—never crash the scene.

## 3. Real-Time Local Timezone Lighting
- Every city scene must use `src/lib/cityTimeLighting.ts` driven by the city's IANA `geo.timezone`, `lat`, and `lng` (`Intl.DateTimeFormat` + `suncalc`).
- Smoothly interpolate sky colors, `FogExp2`, sun/moon direction, and ambient light across **Dawn, Day, Golden Hour, Twilight, and Night**.
- Scale building `emissiveIntensity`, landmark accents, and street lights dynamically (`0.0` at midday, ramping to `1.0+` at dusk/night).
- Always display the city's live local clock in the HUD and keep the dev time-scrubbing override available.

## 4. Three.js Atmosphere & Post-Processing
- **Sky:** Use a procedural solar-driven `SkyDome` shader with horizon-matched `FogExp2` (no flat solid-color backgrounds).
- **Water:** Render OSM river/waterway polygons with Three.js `Water` (`three/examples/jsm/objects/Water.js`) and an animated normal map.
- **Post-Processing:** Use `ACESFilmicToneMapping`, time-matched PMREM/HDRI reflections, and `EffectComposer` with `UnrealBloomPass` (subtle by day; active at dusk/night around threshold `0.75`, strength `0.6`).

## 5. Performance Guardrails
- Keep compressed `.glb` payloads under **5–8 MB** per city and batch static OSM buildings to stay under **100 draw calls**.
- Cap `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))` and load the Three.js canvas dynamically (`ssr: false`).