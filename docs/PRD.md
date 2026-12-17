# Product Requirements Document (PRD): Virtual City Tour Game

## 1. Product Overview
An interactive, browser-based 3D virtual city tour game designed for players aged **8 and above**. Players select a city from a curated list and explore a detailed 3D rendition from an aerial drone perspective. As players fly through the city using an intuitive on-screen joystick, prominent landmarks and buildings are dynamically highlighted. Players can pause their flight and click on any marked landmark to read engaging, educational facts about it.

## 2. Target Audience & UX Principles
* **Age Group:** 8+ years old (accessible to children, engaging for adults).
* **Intuitiveness:** Zero-tutorial-required interface. Controls must use clear iconography, high-contrast visual cues, and responsive feedback.
* **Accessibility:** Keyboard fallbacks (`WASD` / Arrow keys) alongside the on-screen virtual joystick, readable typography, and clear audio/visual indicators.

## 3. Core User Journey & Features (Player-Facing Game)

### 3.1 City Selection Screen
* Displays a visual grid/carousel of available cities with thumbnail previews, city names, and landmark counts.
* Selecting a city triggers the transition into the 3D scene via the transparent preloader.

### 3.2 Transparent Preloader (Behind-the-Scenes Progress)
* **Requirement:** Must provide complete, human-readable visibility into what is loading behind the scenes.
* **Displayed Stages:**
  1. *Fetching city metadata & landmark coordinates...* (JSON load)
  2. *Initializing 3D WebGL engine...* (Three.js renderer & lighting setup)
  3. *Downloading 3D city geometry...* (Compressed `.glb` download with percentage/MB)
  4. *Decompressing meshes & textures...* (Draco/KTX2 decoding)
  5. *Placing landmarks & calibrating drone camera...* (Final scene hydration)
* Includes a smooth progress bar and a fun city trivia tip while loading.

### 3.3 Drone Flight & HUD Interface
* **Camera:** Elevated, smooth third-person/drone perspective with subtle banking/tilting physics when moving to enhance immersion.
* **Virtual Joystick (HUD):**
  * Positioned ergonomically (bottom-left or bottom-right, configurable) for both mouse drag and touch input.
  * Supports 360-degree planar movement: **Forward, Backward, Left, and Right**.
  * Smooth acceleration and deceleration (damping) so the drone comes to a gentle stop when released.
* **HUD Elements:**
  * Minimalist compass / mini-indicator showing direction.
  * Discovery counter (e.g., `3 / 10 Landmarks Discovered`).
  * "Back to Cities" button and "Reset Drone Position" button.

### 3.4 Landmark Discovery & Educational Modal
* **Proximity Highlighting:** As the drone flies within a defined radius of a prominent building or landmark, the UI displays an animated floating marker/pin over the 3D structure to catch the player's attention.
* **Interaction:**
  * The player stops the drone and clicks/taps the landmark or its floating marker.
  * Clicking opens a clean, shadcn-styled Information Drawer/Modal containing:
    * Landmark Name & Category (e.g., Historic, Architecture, Park).
    * Age-friendly educational summary and "Fun Facts".
    * High-res photo or architectural metadata (Year built, Height, etc.).
  * Closing the modal smoothly returns control to the drone.

## 4. Internal Tooling: City Planner Mode (Admin-Only)
An internal, standalone authoring interface designed exclusively for the game creator/city planner to rapidly onboard new cities.

### 4.1 Strict Access & UI Isolation
* **Not Part of the Game:** Gamers must never be able to access or discover this mode.
* **Zero In-Game Links:** There must be **no links, buttons, menus, or navigation references** to City Planner Mode anywhere in the player-facing game UI.
* **Access Mechanism:** Accessible only via a direct, unlisted route (e.g., `/planner`) and gated behind an environment flag or admin authorization check so unauthorized users receive a `404` or access denial.
* **Bundle Isolation:** Must be strictly code-split from the main game so its assets and logic never impact the player-facing load time.

### 4.2 Image-to-3D City Generation Workflow
1. **City Image Upload:** The planner uploads a reference image of a city (e.g., aerial view, skyline, or map layout).
2. **City & Structure Identification:** The interface analyzes the uploaded image to identify the city, its layout, and prominent structures/landmarks.
3. **3D Rendition Generation:** Based on the identified features, the interface builds a 3D rendition of the city that can be previewed, refined, and exported into the game's standard `.glb` + `.json` data format.

## 5. Non-Functional Requirements (NFRs)
* **Performance & Load Time:**
  * Initial page load (City Selection) and Time to Interactive (TTI) **must be under 3 seconds** on a standard broadband connection.
  * 3D scene must maintain a stable **60 FPS** on mid-range desktops/laptops and **30+ FPS** on modern tablets.
* **Code Quality:** Latest TypeScript, React, and Next.js standards.
* **Testability:** Strict TDD/BDD approach with $\ge 90\%$ unit/integration test coverage and passing E2E suites.