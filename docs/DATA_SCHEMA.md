# City & Landmark JSON Data Schema

Each city is defined by an individual JSON file stored in `/data/cities/{cityId}.json`. The Next.js BFF layer validates these files at runtime using **Zod** before serving them to the client.

## 1. Example City JSON (`/data/cities/shanghai.json`)

```json
{
  "id": "shanghai",
  "name": "Shanghai",
  "country": "China",
  "description": "Soar above the Huangpu River between the historic Bund and the futuristic skyline of Lujiazui.",
  "thumbnailUrl": "/images/cities/shanghai-thumb.webp",
  "geo": {
    "timezone": "Asia/Shanghai",
    "lat": 31.2397,
    "lng": 121.4998,
    "radiusKm": 2.5
  },
  "model": {
    "baseUrl": "/models/shanghai/base.glb",
    "fileSizeMB": 5.2,
    "dracoCompressed": true,
    "hasEmissiveWindows": true
  },
  "droneConfig": {
    "spawnPosition": [0, 85, 160],
    "lookAt": [0, 30, 0],
    "moveSpeed": 28,
    "bounds": {
      "minX": -250,
      "maxX": 250,
      "minZ": -250,
      "maxZ": 250
    }
  },
  "loadingTrivia": [
    "Shanghai Tower is the tallest building in China and features a 120-degree twisted glass facade to reduce wind load.",
    "The Huangpu River divides Shanghai into two iconic districts: Puxi (The Bund) and Pudong (Lujiazui)."
  ],
  "landmarks": [
    {
      "id": "oriental-pearl-tower",
      "name": "Oriental Pearl Tower",
      "category": "Tower",
      "meshName": "Landmark_OrientalPearl",
      "modelPath": "/models/shanghai/oriental_pearl.glb",
      "lat": 31.2397,
      "lng": 121.4998,
      "position": [-28, 0, 12],
      "scale": 1.0,
      "rotationY": 0,
      "cullRadius": 22,
      "triggerRadius": 70,
      "shortSummary": "A 468-meter futuristic TV tower famous for its glowing spheres.",
      "detailedDescription": "Completed in 1994, the Oriental Pearl Radio & Television Tower anchors the tip of the Lujiazui peninsula and has become one of Shanghai's most recognizable icons.",
      "funFacts": [
        "The tower features 11 spheres of varying sizes inspired by a Tang Dynasty poem about pearls falling onto a jade plate.",
        "Its glass-bottomed observation deck sits 259 meters above the ground."
      ],
      "yearBuilt": 1994,
      "imageUrl": "/images/landmarks/oriental-pearl.webp"
    }
  ]
}
```

## 2. Field Definitions
* **`geo.timezone`**: IANA timezone identifier (e.g., `Asia/Shanghai`, `Europe/Paris`) used by `cityTimeLighting.ts` and the HUD live clock.
* **`geo.lat` / `geo.lng` / `geo.radiusKm`**: Real-world center coordinates and bounding radius used both for `suncalc` solar elevation and for fetching OpenStreetMap footprints/rivers.
* **`model.baseUrl`**: Path to the Draco/KTX2 optimized OSM city base `.glb` file.
* **`model.hasEmissiveWindows`**: Indicates that the base `.glb` separates albedo and emissive window maps for dynamic twilight/night illumination.
* **`droneConfig.bounds`**: Prevents the user from flying outside the modeled 3D terrain.
* **`landmarks[].modelPath`**: Path to the modular hero `.glb` asset loaded over the OSM base (falls back gracefully if missing).
* **`landmarks[].lat` / `landmarks[].lng`**: Real-world coordinates used by the OSM builder to project placement and cull overlapping base buildings.
* **`landmarks[].cullRadius`**: Radius (in world units/meters) around the landmark where OSM base footprints are excluded to prevent z-fighting.
* **`landmarks[].scale` / `rotationY`**: Fine-tuning transforms for aligning the hero `.glb` asset to the OSM street grid.
* **`landmarks[].meshName`**: Exact name of the object node in Blender/Three.js so the engine can highlight or raycast against the specific building.
* **`landmarks[].triggerRadius`**: Distance (in Three.js world units) at which the UI marker illuminates to catch the player's attention.