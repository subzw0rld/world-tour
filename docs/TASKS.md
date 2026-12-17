# Implementation Roadmap (`TASKS.md`)

This roadmap breaks down the Virtual City Tour Game into incremental, adversarial TDD/BDD-driven sprints. Follow the **Red → Green → Break → Harden → Refactor** cycle for every task and verify $\ge 90\%$ test coverage with **zero console/runtime errors** before moving to the next sprint.

---

## Sprint 1: Project Foundation, BFF Layer & City Planner Mode
**Goal:** Set up Next.js, Tailwind CSS, `shadcn/ui`, testing frameworks, a fault-tolerant JSON-backed BFF API, and the admin-only **City Planner Mode** to generate city data and 3D assets from uploaded images.

- [x] **1.1 Project Scaffolding**
  - Initialize Next.js (App Router, TypeScript strict mode), Tailwind CSS, and `shadcn/ui`.
  - Configure Vitest, React Testing Library, `@vitest/coverage-v8` (90% threshold), and Playwright.
  - Configure test setup to fail automatically on unexpected `console.error`, `console.warn`, or unhandled promise rejections.
- [x] **1.2 Data Schema & Sample City JSON**
  - Create `/data/cities/paris.json` following `docs/DATA_SCHEMA.md`.
  - Write unit tests for Zod validation schemas (`citySchema`, `landmarkSchema`).
  - **Break & Harden:** Write negative tests with missing required fields, wrong data types, out-of-range coordinates, and corrupted/unparseable JSON syntax. Harden the parser to return structured validation errors without crashing.
  - Implement Zod schemas in `src/lib/schemas/city.ts`.
- [x] **1.3 Next.js BFF API Routes**
  - Write unit/integration tests for `GET /api/cities` and `GET /api/cities/[cityId]`.
  - **Break & Harden:** Test non-existent city IDs, path-traversal strings (e.g., `../../etc/passwd`), and unreadable/corrupted city files. Ensure the API returns clean `400`/`404` JSON responses—never unhandled `500` crashes.
  - Implement Route Handlers to read, validate, and serve city JSON files.
- [x] **1.4 City Planner Mode (Admin-Only Image-to-3D Pipeline)**
  - Create an unlisted, code-split route (`/planner`) gated behind an environment/admin check—with **zero links or references** anywhere in the player-facing game UI.
  - Build the image upload interface (`shadcn/ui`) and backend BFF endpoint (`/api/planner/generate`) to accept a city reference image, identify the city/landmarks, and generate/export the standardized city JSON and 3D rendition assets into `/data/cities/` and `/public/models/`.
  - Write unit and integration tests for access gating, image upload validation, and generated JSON schema compliance.
  - **Break & Harden:**
    - Test unauthorized/unflagged access to `/planner` and `/api/planner/generate` (must return `404` or `403`, never leak admin UI or data).
    - Test invalid file uploads (non-image files, corrupted binaries, oversized payloads, empty uploads) and AI/generation API timeouts or partial failures.
    - Verify that generated city data is strictly validated against `citySchema` before saving so malformed assets can never corrupt the game's city list.

---

## Sprint 2: City Selection UI & Transparent Preloader
**Goal:** Build an intuitive, 8+-friendly City Selection page that loads in $< 3\text{s}$ and transitions into a resilient, multi-stage preloader.

- [x] **2.1 City Selection Page (`/`)**
  - Write component tests for the City Card grid and selection navigation.
  - **Break & Harden:** Test empty city lists, broken thumbnail URLs, and BFF API fetch failures. Harden with clean fallback imagery and kid-friendly error/retry states.
  - Build the City Selection UI using `shadcn/ui` (`Card`, `Badge`, `Button`) with optimized WebP thumbnails.
- [x] **2.2 Transparent Preloader Component**
  - Write BDD tests verifying each loading stage (*Metadata → WebGL Init → 3D Geometry → Decompression → Calibration*), progress percentage, and trivia rotation.
  - **Break & Harden:** Test out-of-order progress events, `NaN` or $>100\%$ progress values, and empty `loadingTrivia` arrays. Ensure progress clamps safely to `[0, 100]` and displays default trivia if none is provided.
  - Implement `src/components/preloader/CityPreloader.tsx` using `shadcn/ui` (`Progress`).
- [x] **2.3 Asset Loader Hook (`useAssetLoader`)**
  - Write unit tests mocking `THREE.LoadingManager` and `GLTFLoader` progress events.
  - **Break & Harden:** Simulate `404`/`503` `.glb` network failures mid-download, Draco/KTX2 decoder errors, and component unmounting mid-load (abort/cleanup). Harden the preloader to halt cleanly and present "Try Again" and "Back to Cities" actions instead of hanging infinitely.
  - Implement real-time progress and error reporting from Three.js loaders to the Preloader UI.

---

## Sprint 3: 3D City Scene & Drone Flight Mechanics
**Goal:** Render the compressed `.glb` city model in Three.js and implement smooth, crash-proof, bounded drone movement.

- [x] **3.1 Three.js Canvas & Draco/KTX2 Pipeline**
  - Configure local Draco/KTX2 decoders in `/public/decoders/`.
  - Dynamically import the 3D Scene (`next/dynamic` with `ssr: false`) to protect initial page load speed.
  - Cap DPR (`Math.min(window.devicePixelRatio, 2)`) and configure lighting/skybox.
  - **Break & Harden:** Simulate `webglcontextlost` and `webglcontextrestored` events, as well as WebGL-unsupported environments. Harden with a graceful recovery handler and fallback UI.
- [x] **3.2 Drone Physics & Boundary Clamping**
  - Write unit tests for drone velocity, `lerp` damping, delta-time scaling, and bounding box clamping (`minX`, `maxX`, `minZ`, `maxZ`).
  - **Break & Harden:** Stress-test with `NaN`, `Infinity`, out-of-range vectors (e.g., `(999, -999)`), massive tab-switch delta-time spikes (`dt = 5.0s`), and continuous wall-hammering against city bounds. Harden by clamping `dt` (e.g., max `0.1s`), normalizing/sanitizing inputs, and preventing tunneling or `NaN` position corruption.
  - Implement `src/lib/dronePhysics.ts` and the `DroneCamera` controller.
- [x] **3.3 Virtual Joystick HUD**
  - Write tests for pointer/touch drag events emitting normalized `(x, y)` vectors in `[-1, 1]` and keyboard (`WASD`/Arrow) fallbacks.
  - **Break & Harden:** Test dragging far outside the joystick ring, rapid simultaneous keyboard + touch inputs, and pointer-cancel/window-blur events (ensuring the joystick snaps cleanly back to `(0, 0)` so the drone never gets stuck flying).
  - Build the responsive on-screen Virtual Joystick component.

---

## Sprint 4: Landmark Proximity, Highlighting & Educational Modal
**Goal:** Detect nearby landmarks during flight, highlight them visually, and display fault-tolerant educational content when clicked.

- [x] **4.1 Proximity Detection Engine**
  - Write unit tests for Euclidean distance checks against `landmark.triggerRadius`.
  - **Break & Harden:** Test zero/negative `triggerRadius`, overlapping landmark radii, and empty landmark arrays. Harden so distance checks never throw or produce flickering marker states.
  - Implement throttled proximity detection to activate/deactivate landmark markers.
- [x] **4.2 Interactive Landmark Markers & Raycasting**
  - Display animated, high-contrast floating markers over prominent buildings when in range.
  - Handle click/tap events to smoothly halt drone velocity and select the landmark.
  - **Break & Harden:** Test rapid double-clicks on two overlapping landmarks simultaneously, clicking a landmark whose 3D mesh is missing from the `.glb`, and clicking while the drone is at max speed. Harden to prevent duplicate modals or state corruption.
- [x] **4.3 Landmark Educational Modal**
  - Write component tests verifying landmark facts, age-friendly layout, and "Discovered" counter updates.
  - **Break & Harden:** Test landmarks with missing optional fields (empty `funFacts`, missing `yearBuilt`, broken `imageUrl`) and rapid open/close keyboard (`Escape`) spamming. Ensure clean fallbacks and reliable flight resumption on close.
  - Build the modal using `shadcn/ui` (`Dialog` or `Sheet`).

---

## Sprint 5: Performance Audit & End-to-End (E2E) Verification
**Goal:** Verify all NFRs, 90%+ coverage, zero console errors, and passing Playwright E2E suites (including failure recovery).

- [ ] **5.1 Playwright E2E Test Suite**
  - Test 1: Landing page Time to Interactive (TTI) $< 3000\text{ms}$.
  - Test 2: Full user flow (Select City → Preloader stages → 3D Canvas active → Joystick drag → Open & Close Landmark Modal).
  - **Break & Harden (E2E):**
    - Test 3 (Input Stress): Drag joystick far outside its bounds and release outside the viewport → verify drone stops cleanly without errors.
    - Test 4 (Failure Recovery): Intercept the `.glb` network request with a simulated `503` failure → verify the preloader shows a friendly error state and allows recovery without a white screen of death.
    - Test 5 (Planner Isolation): Verify `/planner` is completely unlinked from the game UI and blocked when accessed without admin authorization.
    - Enforce zero `pageerror` and zero `console.error` assertions across all E2E specs.
- [ ] **5.2 Performance & Accessibility Polish**
  - Run Lighthouse audit (Performance, Accessibility, Best Practices).
  - Verify 60 FPS target, $\ge 90\%$ coverage report (`npm run test:coverage`), and zero console/WebGL warnings.