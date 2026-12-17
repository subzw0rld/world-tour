# Technical Architecture & 3D Asset Pipeline

## 1. Technology Stack
* **Framework & BFF Layer:** Next.js (Latest App Router) acting as both the Single Page Application (SPA) shell and Backend-for-Frontend (BFF) API layer.
* **3D Engine:** Three.js (with `@react-three/fiber`, `@react-three/drei`, and `@react-three/postprocessing` / `EffectComposer` recommended for clean React lifecycle integration, or modular vanilla Three.js wrapped in a dedicated Canvas controller).
* **3D Modeling & GIS Data:** OpenStreetMap (via Blender **Blosm** add-on or Overpass GeoJSON pipeline) + Blender 3D (exported to `.glb` / glTF 2.0).
* **Solar & Timezone Engine:** `Intl.DateTimeFormat` + `suncalc` for real-time local solar elevation.
* **UI & Styling:** Tailwind CSS + `shadcn/ui` (Radix UI primitives).
* **Data Layer:** Static JSON files per city served/validated via Next.js BFF Route Handlers (`/api/cities` and `/api/cities/[cityId]`).

## 2. High-Level Directory Structure
```text
├── public/
│   ├── models/
│   │   └── <cityId>/          # base.glb (OSM base) + modular hero landmark .glb files
│   ├── decoders/              # Local Draco & KTX2 WASM decoders
│   └── images/                # City thumbnails & landmark photos
├── scripts/
│   └── build_city_base.py     # OSM-to-Blender base generator & footprint culler
├── data/
│   └── cities/                # Individual city JSON files (e.g., paris.json, shanghai.json)
├── src/
│   ├── app/
│   │   ├── api/cities/        # Next.js BFF endpoints
│   │   ├── tour/[cityId]/     # Dynamic 3D City Tour route
│   │   └── page.tsx           # City Selection landing page
│   ├── components/
│   │   ├── ui/                # shadcn/ui components
│   │   ├── hud/               # Joystick, Compass, Live Local Clock, Landmark Modal
│   │   ├── preloader/         # Detailed multi-stage preloader
│   │   └── scene/             # Three.js Canvas, DroneCamera, SkyDome, Water, Landmarks
│   ├── hooks/                 # Custom hooks (useDroneControls, useAssetLoader)
│   ├── lib/                   # BFF fetchers, cityTimeLighting.ts, Three.js utils, Zod schemas
│   └── types/                 # TypeScript interfaces
└── tests/
    ├── unit/                  # Vitest/Jest unit & BDD specs
    └── e2e/                   # Playwright end-to-end tests
```

## 3. OSM + Hero Landmark Hybrid Pipeline
To achieve realistic real-world city geography without procedural guesswork or baked-shadow photogrammetry limitations, every city is assembled using a two-tier hybrid pipeline:

### 3.1 Real-World City Base (OpenStreetMap -> Blender)
* **Authentic Geography:** Fetch real building footprints, heights (with sensible regional defaults where height tags are missing), road networks, and river polygons from OpenStreetMap using each city's `geo` bounding box (`lat`, `lng`, `radiusKm`). Never generate circular discs or guessed layouts.
* **Silhouette & Material Separation:** Extrude OSM footprints with varied roof setbacks and assign clean UV-mapped PBR materials with **separated albedo and emissive window maps** so Three.js can dynamically dim or illuminate windows based on local time.
* **Hero Footprint Culling:** Automatically exclude or cull OSM building footprints that intersect any hero landmark's `cullRadius` to prevent overlapping geometry and z-fighting.
* **Export:** Export the static city base as a Draco-compressed `.glb` (`public/models/<cityId>/base.glb`).

### 3.2 Modular Hero Landmarks (`.glb` Asset Slots)
* Iconic landmarks (e.g., Oriental Pearl Tower, Shanghai Tower, Eiffel Tower) are loaded as dedicated `.glb` files defined in `landmarks[].modelPath` at their projected real-world coordinates.
* Hero models must preserve metallic/glass PBR materials and separate emissive accent meshes for night illumination.
* **Graceful Fallback:** If a landmark `.glb` file is missing during development, render a lightweight placeholder mesh and log a dev warning without crashing the scene.

## 4. Real-Time Local Timezone Lighting & Atmosphere
Every city renders dynamically according to its real-world local time:

### 4.1 Solar & Timezone Engine (`src/lib/cityTimeLighting.ts`)
* Read each city's IANA `timezone`, `lat`, and `lng` from the city JSON config. Compute live local time via `Intl.DateTimeFormat` and solar elevation/azimuth via `suncalc`.
* Smoothly interpolate sky colors, `FogExp2`, directional sun/moon position, and ambient light intensity across 5 phases: **Dawn**, **Day**, **Golden Hour**, **Twilight/Blue Hour**, and **Night**.
* Dynamically scale building `emissiveIntensity`, landmark accent lights, and promenade/street lights (`0.0` during bright midday, ramping smoothly to `1.0+` from twilight through night).
* Display the city's live local clock (e.g., `19:45 CST`) in the HUD, and include a dev/admin time-scrubbing override slider to preview all lighting phases on demand.

### 4.2 Three.js Shaders & Post-Processing
* **Dynamic SkyDome:** Replace flat background colors with a procedural SkyDome shader driven by solar elevation (e.g., deep indigo zenith to pink/violet horizon at twilight; crisp azure at midday) paired with horizon-matched `FogExp2`.
* **Reflective Water:** Render OSM river/waterway polygons using Three.js `Water` (`three/examples/jsm/objects/Water.js`) with an animated normal map to reflect the live sky and skyline lights.
* **Bloom & Tone Mapping:** Use `ACESFilmicToneMapping`, time-matched PMREM/HDRI environment maps for glass facade reflections, and `EffectComposer` with `UnrealBloomPass` (dynamically scaled—subtle during day, active at dusk/night around threshold `0.75`, strength `0.6`).

## 5. Performance Optimization Strategy (< 3s Load Target)
To meet the strict **3-second load time** and smooth framerate NFRs, the following optimizations are mandatory:

### 5.1 Blender 3D Export Pipeline
* **Format:** Export all city bases and hero landmarks as binary glTF (`.glb`).
* **Geometry Compression:** Apply **Draco mesh compression** (reduces geometry size by 70–90%).
* **Texture Compression:** Convert textures to **KTX2 / Basis Universal** format (GPU-compressed textures that load directly into VRAM without blocking the main thread).
* **Mesh Optimization:**
  * Merge static OSM background buildings into batched meshes to minimize draw calls (target $< 100$ draw calls per city).
  * Use `InstancedMesh` for repeating assets (trees, streetlights, boats/vehicles).
  * Keep total compressed `.glb` payload under **5–8 MB** per city for initial render, or stream hero landmarks progressively.

### 5.2 Next.js & Browser Optimizations
* **Code Splitting:** Dynamically import the Three.js scene (`next/dynamic` with `ssr: false`) so the initial landing page bundle remains lightweight and loads well under 3 seconds.
* **Web Workers:** Run Draco/KTX2 decoding off the main thread so the preloader UI remains smooth and responsive.
* **Frustum Culling & LOD:** Implement Level of Detail (LOD) for distant buildings and ensure Three.js frustum culling is active.
* **Device Pixel Ratio (DPR):** Cap `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))` to prevent GPU bottlenecks on 4K/Retina displays.

## 6. Drone Camera & Raycasting Architecture
* **Movement:** The joystick emits normalized 2D vector values `(x, y)` in the range `[-1, 1]`. The `requestAnimationFrame` loop applies velocity with delta-time (`dt`) scaling and linear interpolation (`lerp`) for frame-rate-independent, silky-smooth movement.
* **Boundary Clamping:** Drone coordinates `(x, z)` are clamped to the city's bounding box defined in the city JSON file so players cannot fly off the map.
* **Landmark Detection:**
  * Each frame (or throttled every 100ms), calculate the Euclidean distance between the drone and each landmark's 3D coordinates.
  * When `distance <= landmark.triggerRadius`, activate the floating HUD/3D marker.
  * Clicking a landmark triggers a Three.js Raycaster (or HTML overlay click handler) that pauses drone velocity and opens the shadcn Landmark Modal.