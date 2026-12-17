Three.js + Google Photorealistic 3D Tiles Flythrough Blueprint
IDE / AI Coding Assistant Implementation Guide (Vite + TypeScript)
Stack: three, 3d-tiles-renderer (TilesRenderer, GoogleCloudAuthPlugin, GLTFExtensionsPlugin, ReorientationPlugin, TileCompressionPlugin, UnloadTilesPlugin), DRACOLoader, KTX2Loader, OrbitControls
1. Setup & Auth: Vite TS app with VITE_GOOGLE_MAPS_API_KEY enabled for Map Tiles API; root URL [https://tile.googleapis.com/v1/3dtiles/root.json](https://tile.googleapis.com/v1/3dtiles/root.json)
2. Coordinate Frame (ECEF → Local Y-Up): Anchor origin (lat, lon, alt) at (0, 0, 0) via ReorientationPlugin + WGS84_ELLIPSOID.getEastNorthUpFrame so +X = East, +Y = Up, -Z = North
3. Performance & Visual Tuning: errorTarget = 12, lruCache 400–800 MB, downloadQueue.maxJobs = 12, parseQueue.maxJobs = 4, dynamic near/far clip planes, FogExp2, and ACESFilmicToneMapping
4. Camera & Flythrough Controls: CatmullRomCurve3 position + lookAt splines with exponential damping, altitude-scaled WASD/QE free flight, and instant OrbitControls handoff
5. Compliance & Lifecycle: Live tiles.getAttributions() copyright overlay and tiles.dispose() cleanup on city switch


1. Enable Google Cloud Map Tiles API
1
1. Enable Google Cloud Map Tiles API
Create a Google Cloud project with billing enabled, turn on the Map Tiles API, and generate a restricted API key. Google Maps Platform policies also require displaying live tile copyright attributions on screen.
2
2. Scaffold Project and Install Dependencies
Run npm create vite@latest city-flythrough-3d -- --template vanilla, install three and 3d-tiles-renderer, copy Draco and KTX2 decoder assets from node_modules/three/examples/jsm/libs/ into public/draco and public/basis, and store VITE_GOOGLE_MAPS_API_KEY in .env.
3
3. Configure TilesRenderer and Plugins
Initialize TilesRenderer with https://tile.googleapis.com/v1/3dtiles/root.json and register GoogleCloudAuthPlugin (with autoRefreshToken: true), GLTFExtensionsPlugin (with DRACOLoader and KTX2Loader), TileCompressionPlugin, UpdateOnChangePlugin, and UnloadTilesPlugin.
4
4. Reorient ECEF Tiles to Local ENU
Convert target city latitude, longitude, and height on the WGS84 ellipsoid to Earth-Centered Earth-Fixed (ECEF) coordinates, build local East, North, and Up basis vectors, and apply the inverse rotation plus negative origin translation to tiles.group so +Y points straight up at (0, 0, 0) without floating-point jitter.
5
5. Build Dual-Mode Spline Flythrough and Orbit Camera
Use two closed THREE.CatmullRomCurve3 splines (camera position and look-at target) for guided tours, paired with OrbitControls for free exploration, logarithmicDepthBuffer on WebGLRenderer, and altitude-scaled near/far clipping planes.
6
6. Run Render Loop and Attribution Overlay
In requestAnimationFrame, advance the camera controller, call camera.updateMatrixWorld() before tiles.update(), render tiles.getAttributions() into a fixed HUD badge, and verify 200 OK responses for root.json and .glb tiles in AntiGravity IDE.