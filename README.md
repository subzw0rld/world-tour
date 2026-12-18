# World Tour 3D — Photorealistic 3D Tiles Flythrough

An interactive, browser-based 3D aerial flythrough application built with **React 19**, **Three.js**, **3D Tiles Renderer**, and **Google Photorealistic 3D Tiles**. Explore **30 cities across 12 countries** and **126 curated landmarks** with cinematic orbital flythroughs, automated city tours, free-flight controls, and a Jarvis-inspired heads-up display (HUD).

---

## Table of Contents

- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [Architecture Diagram](#architecture-diagram)
- [Application Workflow Diagram](#application-workflow-diagram)
- [Detailed Application Walkthrough](#detailed-application-walkthrough)
  - [1. Bootstrap & Device Guard](#1-bootstrap--device-guard)
  - [2. City Discovery & Landing Page](#2-city-discovery--landing-page)
  - [3. URL-Driven Routing & Fast Landmark Switching](#3-url-driven-routing--fast-landmark-switching)
  - [4. Geospatial Framing (ECEF to Local ENU Y-Up)](#4-geospatial-framing-ecef-to-local-enu-y-up)
  - [5. 3D Tiles Streaming & Memory Management](#5-3d-tiles-streaming--memory-management)
  - [6. Camera Controller & Flight Modes](#6-camera-controller--flight-modes)
  - [7. Automated City Tour & Jarvis HUD](#7-automated-city-tour--jarvis-hud)
  - [8. Screen-Space Landmark Highlighting](#8-screen-space-landmark-highlighting)
- [Project Structure](#project-structure)
- [City Data Schema & Adding a New City](#city-data-schema--adding-a-new-city)
- [Controls Reference](#controls-reference)
- [Getting Started](#getting-started)

---

## Key Features

- **Photorealistic 3D Streaming**: Streams Google Cloud Photorealistic 3D Tiles with Draco mesh decompression and KTX2/Basis Universal texture transcoding directly from local WASM decoders.
- **Jitter-Free Local Coordinate Frame**: Reorients Earth-Centered, Earth-Fixed (ECEF) globe coordinates into a local East-North-Up (ENU) Y-Up frame anchored at each city to prevent WebGL floating-point precision jitter.
- **Cinematic Flythrough & Free Flight**: Smooth `CatmullRomCurve3` orbital splines, cubic-eased parabolic-arc transitions between landmarks, `OrbitControls`, desktop `WASD / Q / E` free flight with `Shift` speed boost, and an on-screen analog `TouchJoystick` for landscape tablets/iPads.
- **Guided "All Landmarks" City Tour**: Cycles automatically through every landmark in a city with a 10-second radial countdown dwell timer, pause/resume, and instant stop-skipping.
- **Jarvis-Style Tactical HUD**: Screen-space 2D targeting brackets with dynamic radial vignette focus, animated SVG `JarvisOrb`, real-time altitude telemetry, transit status loader, and a non-modal Landmark Intel dialog.
- **Zero-Config City Manifest Pipeline**: A custom Vite plugin (`cityDataPlugin`) watches `data/cities/*.json` and automatically regenerates `data/cities/index.json` during development and production builds.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **UI & Routing** | React 19, TypeScript 5.8, React Router DOM 7, Tailwind CSS 4, Radix UI (`@radix-ui/react-dialog`, `@radix-ui/react-select`), shadcn/ui patterns, Lucide React |
| **3D Engine & Tiles** | Three.js (`0.175`), `3d-tiles-renderer` (`0.4.12`), Draco WASM decoder, KTX2/Basis Universal transcoder |
| **Build & Tooling** | Vite 6, `@tailwindcss/vite`, `@vitejs/plugin-react`, custom `cityDataPlugin` |
| **External Data** | Google Cloud Map Tiles API (`https://tile.googleapis.com/v1/3dtiles/root.json`) |

---

## Architecture Diagram

```mermaid
flowchart TB
    subgraph External["External Services"]
        GoogleAPI["Google Cloud Map Tiles API\n(Photorealistic 3D Tiles root.json)"]
    end

    subgraph BuildData["Build & Static Asset Layer"]
        VitePlugin["Vite cityDataPlugin\n(Auto-syncs index.json & copies dist/data)"]
        CityJSON["data/cities/*.json\n(30 City Presets + index.json)"]
        WasmDecoders["public/draco & public/basis\n(Local WASM Decoders)"]
    end

    subgraph UILayer["React UI & Routing Layer"]
        DeviceGuard["DeviceGuard\n(Desktop & Landscape Tablet Gate)"]
        Router["React Router\n(/, /city/:cityId, /city/:cityId/:landmarkId)"]
        Landing["LandingPage\n(Search, Country Filter, City Grid)"]
        TourView["WorldTourView\n(3D Viewport Host + HUD Orchestrator)"]
        HUD["HUD Components\n(Top Controls, Transit Loader, Tour Timer,\nJarvis Intel Dialog, JarvisOrb, TouchJoystick)"]
    end

    subgraph EngineLayer["Three.js & Geospatial Engine (Imperative Refs)"]
        CitiesClient["cities.ts\n(Manifest Fetcher & In-Memory Cache)"]
        GeoFrame["geoFrame.ts\n(WGS84 ECEF -> Local ENU Y-Up)"]
        TilesMgr["TilesManager\n(TilesRenderer + 6 Plugins + LRU Cache)"]
        CamCtrl["FlythroughCameraController\n(CatmullRom Splines, Arc Transitions,\nOrbitControls, WASD / Joystick)"]
        Highlight["LandmarkHighlight\n(3D -> 2D Screen-Space Reticle & Vignette)"]
        Renderer["Three.js Scene, PerspectiveCamera,\nWebGLRenderer (Log Depth + ACES Filmic)"]
    end

    VitePlugin -->|Generates & serves| CityJSON
    DeviceGuard --> Router
    Router --> Landing
    Router --> TourView
    TourView --> HUD

    Landing -->|fetchCityManifest| CitiesClient
    TourView -->|fetchCityManifest & fetchCityData| CitiesClient
    CitiesClient -->|HTTP GET| CityJSON

    TourView -->|Initializes & drives rAF loop| Renderer
    TourView --> TilesMgr
    TourView --> CamCtrl
    TourView --> Highlight

    TilesMgr -->|Streams tiles + auto-refresh token| GoogleAPI
    TilesMgr -->|Loads decoders| WasmDecoders
    TilesMgr -->|Reorients root group| GeoFrame
    CamCtrl -->|Projects landmarks| GeoFrame
    Highlight -->|Projects 3D anchor| Renderer
    TilesMgr -->|Adds tiles.group| Renderer
    CamCtrl -->|Updates camera & clip planes| Renderer
```

---

## Application Workflow Diagram

```mermaid
flowchart TD
    Start(["User Opens App"]) --> Guard{"DeviceGuard Check\n(Desktop or Landscape Tablet?)"}
    Guard -- "No (Phone / Portrait Tablet)" --> Blocked["Render Unsupported Device Overlay"]
    Guard -- "Yes" --> Route{"Current URL Route"}

    Route -- "/" --> Landing["LandingPage\nFetch /data/cities/index.json"]
    Landing --> Filter["Search or Filter by Country"]
    Filter --> PickCity["Click City Card\nNavigate to /city/:cityId"]

    Route -- "/city/:cityId\nor /city/:cityId/:landmarkId" --> Mount["WorldTourView Mounts\nInitialize Three.js, TilesManager,\nCameraController, LandmarkHighlight"]
    PickCity --> Mount

    Mount --> CheckCity{"Is Target City\nAlready Loaded?"}
    CheckCity -- "No" --> FetchCity["Fetch /data/cities/<id>.json\n(Cached in cityCache)"]
    FetchCity --> BuildENU["Compute ECEF -> Local ENU Y-Up Matrix\n& Call tilesManager.loadCity()"]
    BuildENU --> TargetMode{"landmarkId === 'tour'?"}

    CheckCity -- "Yes (Fast Path)" --> TargetMode

    TargetMode -- "Yes (All Landmarks Tour)" --> TourTransit["Show Transit Loader\nFly Parabolic Arc to Stop i"]
    TourTransit --> TourArrive["On Arrival:\nHide Loader, Focus Reticle,\nOpen Jarvis Intel Dialog"]
    TourArrive --> TourDwell["Dwell Phase (10s Countdown Ring)\nOrbit Landmark Spline"]
    TourDwell -->|"Timer = 0 or Next Clicked"| TourNext["Increment Stop Index (Modulo N)"]
    TourNext --> TourTransit

    TargetMode -- "No (Single Landmark)" --> SingleTransit["Show Transit Loader\nGlide / Parabolic Arc to Landmark"]
    SingleTransit --> SingleArrive["On Arrival:\nHide Loader, Focus Reticle,\nOpen Jarvis Intel Dialog"]
    SingleArrive --> OrbitLoop["Continuous Catmull-Rom\nLandmark Orbit Loop"]

    OrbitLoop -->|"User Drags, Scrolls,\nPresses WASD/QE, or Uses Joystick"| FreeOrbit["Switch to Free Orbit Mode\n(Stops Tour & Unlocks Full Flight)"]
    TourDwell -->|"User Interacts"| FreeOrbit
    FreeOrbit -->|"Click Flythrough or Select Landmark"| TargetMode
```

---

## Detailed Application Walkthrough

### 1. Bootstrap & Device Guard
- `src/main.tsx` mounts `<App />` into `#root` inside React `StrictMode` and loads global styles from `src/style.css`.
- `src/App.tsx` wraps `<BrowserRouter>` inside `<DeviceGuard>` (`src/components/DeviceGuard.tsx`).
- `DeviceGuard` inspects user-agent strings, viewport dimensions (`width < 768`), pointer coarseness, and orientation (`height > width`). Phones and portrait-oriented tablets are blocked with a full-screen prompt instructing the user to switch to a desktop or rotate their iPad to landscape.

### 2. City Discovery & Landing Page
- At route `/`, `LandingPage` (`src/components/LandingPage.tsx`) fetches `/data/cities/index.json` via `fetchCityManifest()` (`src/cities.ts`).
- The header displays live aggregate metrics (**30 Cities**, **12 Countries**, **126 Landmarks**), an animated `<JarvisOrb />`, a live search bar (matching city name, country, or featured landmark), and country filter buttons.
- Clicking any city card navigates to `/city/:cityId`.

### 3. URL-Driven Routing & Fast Landmark Switching
- `WorldTourView` (`src/components/WorldTourView.tsx`) handles both `/city/:cityId` and `/city/:cityId/:landmarkId` (including the special `:landmarkId` value `tour` for the All-Landmarks City Tour).
- URLs are canonicalized automatically (e.g., `/city/paris` resolves to `/city/paris/eiffel-tower`), enabling bookmarks, page refreshes, and browser Back/Forward navigation.
- **Fast Path**: When switching landmarks within the currently loaded city (`loadedCityIdRef.current === entry.id`), the application skips disposing and reloading the 3D tileset and immediately flies the camera to the new landmark.
- A monotonically incrementing `loadRequestTokenRef` prevents stale async callbacks from firing if the user rapidly switches cities or landmarks mid-flight.

### 4. Geospatial Framing (ECEF to Local ENU Y-Up)
- Google's Photorealistic 3D Tiles use Earth-Centered, Earth-Fixed (ECEF) coordinates (~6.37 million meters from Earth's center), which causes severe floating-point vertex jitter in 32-bit WebGL shaders.
- `src/geoFrame.ts` solves this using `WGS84_ELLIPSOID.getEastNorthUpFrame(...)` combined with an X-axis rotation (`+π/2`) and matrix inversion:
  - Origin `(0, 0, 0)` is anchored directly at the city's `(lat, lon, altitude)`.
  - Axes map cleanly to Three.js conventions: `+X = East`, `+Y = Up`, `-Z = North`.
- `geoToLocalYUp()` converts any landmark's `(lat, lon, altitude)` into local meters using the active city's matrix.

### 5. 3D Tiles Streaming & Memory Management
- `TilesManager` (`src/tilesManager.ts`) manages the `TilesRenderer` lifecycle against `https://tile.googleapis.com/v1/3dtiles/root.json` and registers six `3d-tiles-renderer` plugins:
  1. `GoogleCloudAuthPlugin` — authenticates with `VITE_GOOGLE_MAPS_API_KEY` and auto-refreshes session tokens.
  2. `GLTFExtensionsPlugin` — decodes Draco geometry (`/draco/`) and KTX2/Basis textures (`/basis/`) via shared persistent loaders (`autoDispose: false`).
  3. `ReorientationPlugin` — aligns the ECEF globe to the city's local ENU frame.
  4. `TileCompressionPlugin` — reduces GPU memory footprint.
  5. `UpdateOnChangePlugin` — avoids redundant traversal when the camera is stationary.
  6. `UnloadTilesPlugin` — unloads out-of-view tiles after a 1000 ms delay targeting 400 MB.
- Cache & queue tuning: `errorTarget = 12`, LRU cache `400 MB – 800 MB`, `downloadQueue.maxJobs = 12`, `parseQueue.maxJobs = 4`.

### 6. Camera Controller & Flight Modes
- `FlythroughCameraController` (`src/cameraController.ts`) operates in two modes:
  - **`flythrough` mode**: Follows closed `THREE.CatmullRomCurve3` splines (`positionCurve` and `lookAtCurve`) with exponential damping (`1 - exp(-4.5 * dt)`). Landmark orbits are procedurally generated as 6-segment closed loops with a gentle sinusoidal elevation wave (`±28 m`) over a 42-second cycle.
  - **`orbit` mode (Free Orbit)**: Handed over to Three.js `OrbitControls` with damping, plus altitude-scaled free-flight movement (`WASD` / Arrow keys for horizontal flight, `Q`/`E` for descent/ascent, `Shift` for `2.5x` speed boost, or `TouchJoystick` analog vectors).
- **Smooth Transitions**: Moving between landmarks uses a 2.6-second cubic-eased flight with a distance-scaled parabolic arc lift (`min(dist * 0.14, 380) * sin(t * π)`).
- **Dynamic Clip Planes & Safety Floor**: Clamps camera altitude to `≥ 15 m` and dynamically adjusts `camera.near` (`1 m – 500 m`) and `camera.far` (`≥ 25,000 m`) alongside `logarithmicDepthBuffer: true` to prevent Z-fighting at all altitudes.

### 7. Automated City Tour & Jarvis HUD
- Selecting **All Landmarks (`<City>` Tour)** transitions through every landmark sequentially:
  - **Transit Phase**: Shows the bottom Transit Loader with live tile count and load percentage while flying to the stop.
  - **Dwell Phase**: Upon arrival, hides the loader, locks the screen-space reticle, opens the non-modal Jarvis Intel Dialog (showing category, year built, elevation, formatted coordinates, summary, and fun facts), and runs a 10-second radial SVG countdown ring before advancing to the next stop.
- Inside the `requestAnimationFrame` loop in `WorldTourView`, Three.js engine updates run every frame via mutable refs while React HUD state (`telemetry`, `tourTimer`, `transitLoader`) is throttled (~90–160 ms) to avoid unnecessary re-renders.

### 8. Screen-Space Landmark Highlighting
- `LandmarkHighlight` (`src/landmarkHighlight.ts`) projects each active landmark's 3D ENU anchor and estimated bounding span into 2D Normalized Device Coordinates (NDC) every frame.
- It positions and resizes the `#landmark-reticle` corner brackets via GPU-accelerated `translate3d` transforms and updates CSS custom properties (`--focus-x`, `--focus-y`) on `#landmark-vignette` so the cinematic vignette tracks the landmark smoothly without clipping into 3D buildings.

---

## Project Structure

```text
World-Tour/
├── index.html                        # HTML entry point (dark mode root & /src/main.tsx)
├── package.json                      # Dependencies & npm scripts (dev, build, preview, typecheck)
├── tsconfig.json                     # Strict TypeScript config with @/* path alias
├── vite.config.ts                    # Vite config + custom cityDataPlugin (manifest sync & serving)
├── components.json                   # shadcn/ui configuration (New York style, Tailwind v4)
├── data/
│   └── cities/
│       ├── index.json                # Auto-generated master manifest of all 30 cities
│       ├── paris.json                # City & landmark preset (repeat for 30 global cities)
│       ├── london.json               # 10-landmark city preset
│       └── ... (28 more city JSONs)
├── public/
│   ├── draco/                        # Local Draco geometry WASM decoder & JS wrappers
│   └── basis/                        # Local Basis Universal / KTX2 texture transcoder WASM
└── src/
    ├── main.tsx                      # React 19 root mount
    ├── App.tsx                       # DeviceGuard + BrowserRouter route definitions
    ├── style.css                     # Tailwind v4 theme, Jarvis HUD animations, reticle & vignette CSS
    ├── vite-env.d.ts                 # Vite client type declarations
    ├── cities.ts                     # TypeScript interfaces, manifest/city fetchers, and in-memory cache
    ├── geoFrame.ts                   # WGS84 ECEF -> Local ENU Y-Up matrix & coordinate utilities
    ├── tilesManager.ts               # 3d-tiles-renderer wrapper, plugins, LRU cache, and attribution stats
    ├── cameraController.ts           # Spline flythroughs, parabolic transitions, OrbitControls & free flight
    ├── landmarkHighlight.ts          # 3D-to-2D screen-space targeting reticle & dynamic radial vignette
    ├── lib/
    │   └── utils.ts                  # Tailwind class merging helper (cn)
    └── components/
        ├── DeviceGuard.tsx           # Blocks mobile phones & portrait tablets
        ├── LandingPage.tsx           # City gallery with search, country filters & aggregate stats
        ├── WorldTourView.tsx         # 3D WebGL viewport, rAF loop, route sync & HUD orchestration
        ├── JarvisOrb.tsx             # 5-layer animated SVG tactical orb
        ├── TouchJoystick.tsx         # Analog flight pad + altitude buttons for touch/iPad devices
        └── ui/                       # Reusable Radix/shadcn primitives
            ├── button.tsx
            ├── card.tsx
            ├── dialog.tsx
            └── select.tsx
```

---

## City Data Schema & Adding a New City

Each file in `data/cities/<city-id>.json` conforms to the `CityPreset` interface in `src/cities.ts`:

```json
{
  "id": "paris",
  "name": "Paris",
  "country": "France",
  "featuredLandmarkId": "eiffel-tower",
  "lat": 48.8584,
  "lon": 2.2945,
  "altitude": 35,
  "tourDurationSec": 75,
  "cameraPath": [[0, 260, 520], [480, 240, 120]],
  "lookAtPath": [[0, 140, 0], [0, 160, 0]],
  "landmarks": [
    {
      "id": "eiffel-tower",
      "name": "Eiffel Tower",
      "category": "Monument",
      "yearBuilt": 1889,
      "heightMeters": 330,
      "lat": 48.8584,
      "lon": 2.2945,
      "altitude": 35,
      "orbitRadius": 480,
      "orbitAltitude": 250,
      "lookAtHeight": 145,
      "summary": "Short architectural/historical description.",
      "funFacts": ["Fact 1", "Fact 2"]
    }
  ]
}
```

**Adding a new city**: Drop a new `<city-id>.json` file into `data/cities/`. The Vite `cityDataPlugin` automatically detects the file change, regenerates `data/cities/index.json`, serves it in dev mode, and copies all JSON files to `dist/data/cities/` during production builds.

---

## Controls Reference

| Platform | Input | Action |
| --- | --- | --- |
| **Desktop** | Left-Click Drag | Orbit camera (switches to Free Orbit mode) |
| **Desktop** | Right-Click Drag / Scroll | Pan / Zoom |
| **Desktop** | `W` `A` `S` `D` or Arrow Keys | Fly forward, left, backward, right |
| **Desktop** | `E` / `Q` | Ascend / Descend altitude |
| **Desktop** | Hold `Shift` | 2.5× flight speed boost |
| **iPad / Touch** | Bottom-left Analog Pad | Omnidirectional horizontal flight |
| **iPad / Touch** | Up / Down Chevron Buttons | Ascend / Descend altitude |
| **HUD Bar** | City & Landmark Dropdowns | Switch cities, jump to landmarks, or launch All-Landmarks Tour |
| **HUD Bar** | Flythrough / Free Orbit / Pause / Intel | Switch camera modes, pause tour/spline, toggle Jarvis Intel dialog |

---

## Getting Started

### Prerequisites

- **Node.js** 18+ and **npm**
- A **Google Cloud API Key** with the **Map Tiles API** enabled

### Installation & Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Create a `.env` file in the project root:
   ```env
   VITE_GOOGLE_MAPS_API_KEY=your_google_cloud_map_tiles_api_key
   ```

3. **Run the development server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173` in a desktop browser (or landscape iPad/tablet).

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Vite dev server on port `5173` with live city manifest syncing |
| `npm run typecheck` | Runs strict TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Type-checks and builds the production bundle + copies `data/cities/` into `dist/` |
| `npm run preview` | Serves the production `dist/` build locally |
