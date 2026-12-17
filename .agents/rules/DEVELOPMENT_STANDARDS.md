# Development Standards, TDD/BDD & Agent Guidelines

This document defines the mandatory engineering rules for developing the Virtual City Tour Game in Antigravity.

## 1. Coding Standards
* **Language:** TypeScript (Strict mode enabled: `"strict": true`). No `any` types permitted.
* **UI Components:** Exclusively use `shadcn/ui` components styled with Tailwind CSS utility classes. Avoid custom CSS files unless required for WebGL canvas sizing or keyframe animations.
* **State Management:** Use lightweight, predictable state (e.g., Zustand or React Context) to bridge the Three.js render loop and the React HUD without causing unnecessary React re-renders during 60 FPS flight.
* **Linting & Formatting:** Enforce ESLint (Next.js core-web-vitals + TypeScript rules) and Prettier on all commits.

## 2. Adversarial TDD / BDD Methodology (Break-It-to-Fix-It)
All features must follow a strict **Red → Green → Break → Harden → Refactor** cycle. **Happy-path-only testing is strictly prohibited.** Developers and AI agents must actively attempt to break the implementation with malformed inputs, race conditions, and hardware/network failures, then harden the code until zero unhandled errors remain.

### 2.1 Coverage & Error-Zero Requirements
* **Minimum Code Coverage:** **90%** across statements, branches, functions, and lines.
* **Zero Runtime/Console Errors:** All test suites (Unit, Integration, and E2E) must fail if any unexpected `console.error`, `console.warn`, or unhandled promise rejection occurs.
* **Test Runner:** Vitest + React Testing Library.
* **WebGL Mocking:** Mock Three.js WebGLRenderer / Canvas contexts in unit tests to isolate and test drone math, boundary clamping, proximity detection, and preloader state transitions—including simulated WebGL failures.

### 2.2 Mandatory Negative & Edge-Case Testing Categories
For every feature, tests **must** explicitly cover:
1. **Invalid & Malformed Data (BFF & JSON):**
   * Missing required fields, wrong data types, or corrupted JSON files in `/data/cities/`.
   * Requesting non-existent city IDs (must return structured `404` responses, never `500` crashes).
2. **Asset & Network Failures (Preloader & Three.js):**
   * Interrupted or failed `.glb` downloads, 404 model URLs, or Draco/KTX2 decoder failures.
   * Verify the Preloader catches errors gracefully and displays a kid-friendly retry/fallback UI instead of hanging infinitely.
3. **Physics & Input Stress Testing (Drone & Joystick):**
   * Extreme or erratic inputs: `NaN`, `Infinity`, out-of-range joystick vectors (e.g., `(999, -999)`), rapid simultaneous keyboard + touch inputs, and massive frame-time spikes (`dt > 1.0s` when switching browser tabs).
   * Boundary hammering: Driving the drone continuously into `minX`, `maxX`, `minZ`, `maxZ` walls must clamp cleanly without jitter, tunneling, or `NaN` position corruption.
4. **WebGL & Browser Edge Cases:**
   * Simulated `webglcontextlost` and `webglcontextrestored` events.
   * Clicking a landmark that has missing optional fields (e.g., empty `funFacts` array or broken `imageUrl`) must render a clean fallback without crashing the modal.

### 2.3 BDD Scenario Examples (Happy Path + Failure Path)
* **Drone Movement (Happy & Boundary Stress):**
  * *Given* the drone is hovering at `[0, 45, 80]`
  * *When* the player pushes the joystick forward `(0, 1)` for 1 second
  * *Then* the drone's `z` coordinate decreases smoothly without exceeding `bounds.minZ`.
  * *Break Case:* *When* a tab-switch causes a delta-time spike of `dt = 5.0` seconds while pushing forward, *Then* `dt` is clamped (e.g., max `0.1s`) so the drone does not teleport outside the city bounds.
* **Landmark Proximity & Inspection (Happy & Corrupt Data):**
  * *Given* the drone enters within `triggerRadius` of the Eiffel Tower
  * *When* the landmark marker appears and the player clicks it
  * *Then* the drone stops moving and the Landmark Information Modal opens displaying the Eiffel Tower's facts.
  * *Break Case:* *When* the player rapidly double-clicks two overlapping landmarks simultaneously, *Then* the UI prevents duplicate modals and cleanly locks onto the latest valid selection without state corruption.
* **Transparent Preloader (Happy & Network Failure):**
  * *Given* the player selects "Paris"
  * *When* assets are loading
  * *Then* the preloader displays the active loading step name and percentage until the scene is ready.
  * *Break Case:* *When* the `.glb` network request fails with a `503` error mid-download, *Then* the preloader halts cleanly, logs a structured error, and presents a "Try Again" and "Back to Cities" button.

## 3. End-to-End (E2E) Testing
* **Framework:** Playwright.
* **Mandatory E2E Flows:**
  1. **Load Performance Check:** Verify landing page loads and becomes interactive in $< 3000\text{ms}$.
  2. **City Selection to Tour:** Click a city card → verify preloader stages appear → verify 3D canvas mounts with zero console/WebGL errors.
  3. **HUD & Joystick Interaction:** Simulate pointer drag on the joystick (including dragging far outside the joystick bounds) → verify HUD/drone state updates safely.
  4. **Landmark Modal Flow:** Trigger a landmark click → verify modal content renders for 8+ readability → close modal and resume flight.
  5. **Failure Recovery Flow:** Intercept the `.glb` network request with a simulated failure → verify the preloader shows a friendly error state and allows recovery without a white screen of death.

## 4. Antigravity Agent Workflow Rules
1. Always consult `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DATA_SCHEMA.md`, and `docs/TASKS.md` before generating new components.
2. Follow **Red → Green → Break → Harden → Refactor**:
   * Write happy-path AND negative/edge-case tests first.
   * Implement the feature to pass happy-path tests.
   * Actively try to break the implementation with malformed inputs, boundary conditions, and simulated failures.
   * Harden the code with proper guards, Zod validation, and error boundaries until all tests pass with zero warnings.
3. Run coverage reports (`npm run test:coverage`) and Playwright E2E tests (`npm run test:e2e`) before marking any task complete.