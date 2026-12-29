# MoonSurvival – Technologie- & Architekturkonzept

Dieses Dokument definiert den verbindlichen Technologie-Stack und die Systemarchitektur für **MoonSurvival** – ein komplett im Browser laufendes, nach PWA-Installation **zu 100 % offline-fähiges 3D-Survival- und Sandbox-Spiel** auf der Mondoberfläche.

---

## 1. Festgelegte Eckpunkte

| Bereich | Entscheidung | Architektonische Konsequenz |
| :--- | :--- | :--- |
| **3D-Engine** | **Babylon.js** (ES6 Tree-Shaking + TypeScript) | Offizielle Havok-Physik-Integration, PBR-Pipeline, WebGPU/WebGL2, klare Material- & Shadow-APIs |
| **Terrain** | **Prozedurale Heightmap-Mondlandschaft** | Chunked LOD-Mesh im Web Worker, hohe Sichtweite, Chunk-Collider nur im Spieler-Umkreis |
| **Zielgeräte** | **Desktop & Mobile/Tablet** | Abstrakter `InputManager` (PointerLock/WASD/Gamepad + Touch-Dual-Stick), adaptive Grafik-Presets, KTX2-Texturen für geringes Mobile-VRAM |
| **Grafikstil** | **Semi-Realistisch (PBR)** | Slope-/Height-Regolith-Materialien, harte Mond-Schatten + subtiler Erdschein, `ThinInstances` für Geröll/Felsen |
| **Betriebsart** | **100 % Offline-PWA** | Zero-CDN-Regel (alle WASM/Decoder/Fonts lokal gebündelt), Workbox-Precaching, IndexedDB-Savegames + Export/Import |

---

## 2. Kern-Stack im Detail

### 2.1 3D-Engine & Rendering: Babylon.js (`@babylonjs/core`)
* **Modulare ES6-Imports:** Strikte Nutzung von Subpath-Imports (`@babylonjs/core/...`), damit Vite ungenutzte Engine-Teile per Tree-Shaking entfernt und das Offline-Bundle kompakt bleibt.
* **WebGPU + WebGL2 Fallback:**
  * Automatische Initialisierung über `WebGPUEngine` auf unterstützten Browsern mit nahtlosem Fallback auf `Engine` (WebGL2) für maximale Kompatibilität auf iOS Safari, Android-Browsern und älteren GPUs.
* **Dev-Tooling ohne Produktions-Overhead:**
  * `@babylonjs/inspector` wird ausschließlich per dynamischem Import im Entwicklungsmodus (`import.meta.env.DEV`) geladen und landet nicht im PWA-Build.
* **Semi-Realistisches Mond-Lighting & PBR:**
  * `PBRMaterial` (erweitert über `MaterialPluginBase` oder Custom `NodeMaterial`) mit ACES Filmic Tone Mapping.
  * **Sonne & Schatten:** Starkes `DirectionalLight` für hartes Sonnenlicht ohne atmosphärische Streuung. Auf Desktop **Cascaded Shadow Maps (`CascadedShadowGenerator`)** für saubere Schatten von nah bis fern; auf Mobile ein schlanker Standard-`ShadowGenerator` mit adaptiver Map-Auflösung.
  * **Lesbare Schatten (Semi-Realismus):** Sehr dezentes, kühles `HemisphericLight` (simulierter *Earthshine* / indirekte Reflexion), damit unbeleuchtete Kraterwände Tiefe behalten, ergänzt durch aktive Helmlampe (`SpotLight`), Rover-Scheinwerfer und Basis-Leuchten.
  * **Himmel:** Hochauflösende Sternen-Skybox + sichtbare Erde am Horizont (*Earthrise*) und optionaler Tag-/Nacht-Zyklus.

### 2.2 Physik: Havok Physics WASM (`@babylonjs/havok`)
* Offiziell über Babylon.js **Physics V2 (`HavokPlugin`)** integriert – schnell, stabil und sowohl auf Desktop als auch Mobile hervorragend performant.
* **Mond-Gravitation:** `scene.enablePhysics(new Vector3(0, -1.62, 0), havokPlugin)` (1,62 m/s² ≈ 1/6 g).
* **Anwendungsfälle:**
  * Terrain-Kollision über Chunk-Collider (nur im aktiven Nahbereich um Spieler und Rover, z. B. 3 × 3 Chunks).
  * Charakterbewegung (Capsule + Raycast-Bodenprüfung, Jet-Boost/Sprünge mit niedriger Gravitation, Hang-Gleitgrenzen).
  * Modulare Basis-Strukturen (Snapping-Ghost ohne Kollision → statischer `PhysicsAggregate` nach Platzierung).
  * Mond-Rover mit Raycast-Aufhängung.

### 2.3 Prozedurale Heightmap-Mondlandschaft
* **Deterministische Weltgenerierung im Web Worker:**
  * Kombination aus Seed-basiertem PRNG (`Mulberry32`) + Multi-Oktaven-Noise (`simplex-noise` / Ridged Noise für Hochland & Maria) + **analytischen Kraterfeldern** (Hash-Grid-basiert: Kraterboden, steiler Wall, Auswurfrand/Ejecta Rim, Zentralberg bei Großkratern, Mikro-Krater).
  * **Savegame-Vorteil:** Gespeichert werden nur der `worldSeed` sowie veränderte Welt-Entitäten (abgebaute Ressourcenknoten, platzierte Module, Rover-Positionen) – keine riesigen Terrain-Dateien.
* **Chunk-Streaming & LOD:**
  * Segmentierung in quadratische Chunks (z. B. 64 × 64 m), Generierung über einen **Web Worker** (Vertex-Positionen, Normalen, Slope-/Splat-Daten als `Float32Array` per Zero-Copy-Transfer).
  * **Multi-LOD + Skirts:** Nahe Chunks mit hoher Vertex-Dichte, entfernte Chunks abgestuft gröber; nach unten gezogene *Skirt*-Ränder verhindern sichtbare Spalten (Cracks) zwischen benachbarten LOD-Stufen.
* **Oberflächen-Material & Details (Semi-Realistisch):**
  * **Slope- & Height-Blending + Detail-Normal-Maps:** Feiner, staubiger Regolith auf flachen Flächen und Kraterböden, schrofferes Basaltgestein an steilen Kraterhängen; feine Mikro-Normal-Maps verhindern Kachelung.
  * **GPU-Instancing (`ThinInstances`):** Tausende Steine, Geröllbrocken, Basaltfelsen und Eis-/Erz-Vorkommen pro Chunk mit minimalen Draw-Calls. Die Instanz-Dichte skaliert automatisch mit dem Grafik-Preset.

### 2.4 Cross-Device: Desktop & Mobile/Tablet
* **Abstrakter `InputManager`:**
  * Einheitliche Spiel-Aktionen (`move`, `look`, `jump/jetpack`, `primaryAction/mine`, `interact`, `buildMode`, `hotbarSlot`, `inventory`).
  * **Desktop:** Pointer Lock API + Maus/Tastatur + **Gamepad API**.
  * **Mobile / Tablet:**
    * Linke Bildschirmhälfte: Virtueller Floating-Joystick (inkl. Sprint-Bereich).
    * Rechte Bildschirmhälfte: Touch-Drag für präzise Kamerasteuerung (mit einstellbarer Sensitivität) + kontextsensitive Daumen-Buttons (Springen/Jetpack, Abbauen, Interagieren, Bauen, Inventar).
    * Automatische Erkennung (`pointer: coarse` / Touch), aber jederzeit manuell in den Einstellungen umschaltbar.
* **Adaptive Performance & Grafik-Presets:**
  * Drei Presets (`Low / Mobil-Sparmodus`, `Medium / Mobil & Tablet`, `High / Desktop`) mit automatischer Erstauswahl.
  * Dynamisches `engine.setHardwareScalingLevel(...)` gegen Überlastung auf 3×-DPR-Mobilgeräten.
  * Anpassbare Regler: Sichtweite (Chunk-Radius), Schattenqualität, Fels-Instanzdichte, Post-Processing.
* **Mobile-Browser-Härtung:**
  * `viewport-fit=cover` + CSS Safe-Area-Insets (`env(safe-area-inset-*)`).
  * `touch-action: none` und `user-select: none` auf dem Spiel-Canvas.
  * **Screen Wake Lock API** (`navigator.wakeLock`).

### 2.5 Spielarchitektur, UI & Audio
* **Sprache & Build:** **TypeScript (strict)** + **Vite** + **`vite-plugin-pwa`** (Workbox).
* **Simulation & ECS:** **Miniplex** (oder leichtgewichtige datenorientierte Systeme) für Survival-Ticks (O₂, Energie, Temperatur, Solar-Ausbeute, Batterie-Puffer, Crafting, Basis-Netzwerke).
* **HUD & Menüs (DOM-Overlay):**
  * **Preact** (~4 kB) + **Tailwind CSS** + **Zustand (vanilla)** als gedrosselte State-Bridge (UI-Updates mit 10–15 Hz bzw. event-basiert, strikt entkoppelt vom 60-FPS-Render-Loop).
* **Audio (Web Audio API / Babylon Audio):**
  * Im Vakuum gedämpfter Körperschall im Raumanzug (Low-Pass-Filter); im druckbeaufschlagten Habitat klarer Innenraum-Sound.
  * Mix aus prozeduraler Web-Audio-Synthese und kompakten Opus/MP3-Samples.

### 2.6 Asset-Pipeline & 100 % Offline-PWA-Garantie

> **Wichtiger Babylon.js-Offline-Hinweis:** Standardmäßig lädt Babylon.js Decoder für KTX2/Basis und Draco von `cdn.babylonjs.com`. Für echten 100 %-Offline-Betrieb müssen alle Decoder- und WASM-Pfade explizit auf lokale Build-Assets konfiguriert werden!

1. **Zero-CDN-Konfiguration:**
   * Lokales Bundling von `HavokPhysics.wasm` (via `locateFile`).
   * Lokales Bundling von `msc_basis_transcoder.js/.wasm` (`KhronosTextureContainer2.URLConfig`).
   * Lokales Bundling von Meshopt/Draco-Decodern sowie lokalen `.woff2`-Fonts.
2. **Kompakte Assets:**
   * 3D-Modelle als **glTF 2.0 / GLB** (Meshopt/Draco).
   * Texturen als **KTX2 / Basis Universal** (ASTC/ETC2 auf Mobile, BC7 auf Desktop).
   * Zielgröße des initialen Offline-Caches: **ca. 15–35 MB**.
3. **Service Worker (`vite-plugin-pwa` / Workbox):**
   * Vollständiges **Precaching** aller App-Shell-, JS-, CSS-, WASM-, GLB-, KTX2-, Font- und Audio-Dateien.
   * `registerType: 'prompt'` für kontrollierte Updates ohne Session-Abbruch.
   * Web App Manifest (`display: "standalone"`, `orientation: "landscape"`, Theme `#05070a`, vollständige Icons inkl. `maskable`).
4. **Lokale Spielstände:**
   * **IndexedDB** (`idb`) für Welten, Inventare, Basis-Graphen, Ressourcen-Deltas und Einstellungen.
   * `navigator.storage.persist()` + Speicheranzeige über `navigator.storage.estimate()`.
   * **Export/Import als `.moonsave`** (komprimiert via `fflate`).

### 2.7 Qualitätssicherung & Testing
* **Vitest:** Unit-Tests für Terrain-Determinismus, Survival-Bilanzen (O₂, Solar/Batterie, Temperatur), Crafting und Savegame-Serialisierung.
* **Playwright:** Automatisierte Smoke- & echte Offline-PWA-Tests (Desktop & Mobile Viewport).

---

## 3. Systemarchitektur

```mermaid
flowchart TD
    subgraph PWA["PWA & Offline Layer (Zero-CDN)"]
        SW["Service Worker (Workbox Precache)"]
        Cache["Cache Storage (JS, Havok/KTX2 WASM, GLB, Audio)"]
        IDB["IndexedDB (Welten, Inventar, Basen, Deltas)"]
        Export["Backup Export / Import (.moonsave via fflate)"]
        SW --> Cache
    end

    subgraph MainThread["Main Thread (Desktop & Mobile)"]
        Input["InputManager (PointerLock, Keyboard, Gamepad, Touch-Sticks)"]
        UI["DOM HUD & Menüs (Preact + Tailwind, Safe-Area)"]
        Store["UI State Bridge (Zustand Vanilla, 10-15 Hz)"]
        Core["Game Core & Simulation (ECS, Survival, Basisbau, Quality-Scaler)"]
        BJS["Babylon.js Renderer (WebGPU + WebGL2 Fallback, PBR, CSM, ThinInstances)"]
        Havok["Havok Physics V2 (WASM, 1.62 m/s2, Nahbereichs-Collider)"]
        Audio["Web Audio (Raumanzug-Filter vs. Habitat)"]

        Input --> Core
        Core --> Havok
        Havok --> Core
        Core --> BJS
        Core --> Audio
        Core --> Store
        Store --> UI
        UI --> Core
    end

    subgraph Workers["Web Worker Pool"]
        TerrainW["Heightmap & Krater Worker (Noise, LOD-Meshes, Instanz-Matrizen)"]
        SaveW["Save & Compression Worker (Serialisierung, fflate)"]
    end

    Core <-->|"Transferable Float32Arrays"| TerrainW
    Core <-->|"Async Save Snapshots"| SaveW
    SaveW <--> IDB
    SaveW <--> Export
    PWA -.->|"100% Offline Auslieferung"| MainThread
```

---

## 4. Umsetzungs-Fahrplan

1. **Phase 0 – Projekt-Fundament & Offline-PWA:** Vite + TypeScript + Babylon.js (ES6) + Havok WASM + Preact/Tailwind + `vite-plugin-pwa` (lokale Decoder/WASM, automatischer Offline-Test, Basis-HUD & Quality-Presets).
2. **Phase 1 – Mondoberfläche & Cross-Device-Steuerung:** Prozedurale Heightmap mit Kratern im Web Worker, Chunk-LOD mit Skirts, semi-realistischer PBR-Regolith-Shader, `ThinInstances`-Felsen, Havok-Mondphysik (1,62 m/s²), First-Person-Controller für Desktop und Touch-Dual-Stick.
3. **Phase 2 – Survival-Kernloop & Persistenz:** HUD (O₂, Energie, Anzug-Temperatur), Ressourcenknoten abbauen (Regolith, Eis, Erz), Inventar, IndexedDB Save/Load + `.moonsave` Export/Import.
4. **Phase 3 – Basisbau & Simulation:** Modulares Snapping (Habitate, Luftschleusen, Solarpaneele, Batterien, O₂-Generatoren), lokales Strom- & Sauerstoffnetz, Crafting-Station.
5. **Phase 4 – Mond-Rover, Tag/Nacht & Polish:** Rover mit Havok-Physik, Temperatur-/Sonnenzyklus, authentisches Mond-Audio (Vakuum vs. Habitat), Performance-Feinschliff für Mobile & Desktop.
