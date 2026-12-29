# MoonSurvival

Ein vollständig im Browser laufendes **3D-Survival- und Sandbox-Spiel auf der Mondoberfläche** – entwickelt mit **Babylon.js (WebGPU / WebGL2)**, **Havok Physics V2 (WASM)**, **Preact + Tailwind CSS v4** und **100 % Offline-PWA-Architektur (Zero-CDN)**.

Einmal als Progressive Web App (PWA) installiert, startet und läuft das gesamte Spiel – inklusive 3D-Engine, Physik-WASM, prozeduralem Terrain, prozeduraler Sound-Synthese und lokalen Spielständen – komplett ohne Internetverbindung.

---

## Screenshots

### Mondtag, prozedurale Kraterlandschaft & modularer Basisbau
![MoonSurvival bei Mondtag mit Solar-Array, Landepad und Erdaufgang](docs/screenshots/lunar-day-base.png)

### Mondnacht (`-155 °C`) & 4×4 Mond-Rover mit LED-Scheinwerfern
![MoonSurvival bei Mondnacht mit 4x4 Mond-Rover, LED-Scheinwerfern und Rover-Telemetrie](docs/screenshots/lunar-night-rover.png)

---

## Features

- **Gelandetes SpaceX Starship als Mondbasis:** Begehbare Landezone rund um ein gelandetes SpaceX Starship (Edelstahl-Rumpf, Hitzeschild, Ogive-Nase, Aerodynamik-Flaps, 6 Landebeine, Raptor-Triebwerke, Ladefeld & externer Stromverteiler zum Anschluss erster Stromleitungen).
- **Tesla Optimus Roboter (POV) & Mechanischer Bohrer:** Du steuerst einen an den *Tesla Optimus* angelehnten humanoiden Roboter mit animierten First-Person-Roboterarmen und einem physischen, rotierenden Kernbohrer (kein Laserstrahl) inkl. Gesteins-/Eissplittern und Bohrgeräuschen.
- **Energie-Fokus statt Sauerstoff:** Als Roboter benötigt Optimus keinen Sauerstoff zum Überleben – dafür wird **Energie** zentral: Je schneller und aktiver du dich bewegst, sprintest, springst oder bohrst, desto höher ist der Echtzeit-Stromverbrauch.
- **Explizite Stromleitungen & 3-stufiges Tech-Baumenü:** 13 prozedurale PBR-Module in 3 Tech-Stufen (*Stufe 1: Roboter & Energie* mit Solar-Array, Akku-Speicher, Strommast & Ladestation · *Stufe 2: Industrie & Fabriken* mit Erz-Raffinerie, Komponenten-Fabrik & Eis-Treibstoffwerk · *Stufe 3: Menschliche Siedlung* mit Luftschleuse, Wohn-Habitat, geodätischer Kuppel, Hydroponik-Gewächshaus, O₂-Lebenserhaltung & Med-Labor). **Stromleitungen (Taste `C`)** müssen aktiv zwischen Solarpanels, Akkus, Masten, Fabriken und Habitaten gezogen werden.
- **Sparsame, geologisch realistische Ressourcen:** Wassereis existiert ausschließlich in tiefen, abgeschotteten Schattenkratern, Ilmenit-Erz an Kraterrändern und in dunklen Basalt-Maria, Silikat-Regolith im Hochland.
- **Realistische Erde (NASA Blue Marble) & Mondlandschaft:** Photorealistische Erd-Textur aus dem *NASA Earth Observatory Blue Marble Next Generation*-Datensatz (Public Domain via Wikimedia Commons, lokal für 100 % Offline-PWA gebündelt) mit Achsenneigung, Wolkenschicht und Atmosphären-Glühen sowie 64×64 m LOD-Kraterterrain und 4×4 Mond-Rover.
- **Offline-Speicherstände & PWA:** Automatisches Speichern in **IndexedDB** (Schema v4 inkl. Stromleitungen, abwärtskompatibel zu v1–v3), `.moonsave`-Export/Import (gzip via `fflate`) und Workbox-Precaching ohne externe CDNs.

---

## Kurzanleitung (Erste Schritte auf dem Mond)

1. **Orientieren am SpaceX Starship:** Dein Optimus-Roboter startet direkt vor dem gelandeten **SpaceX Starship** (Ladefeld für Energie & Chassis) und dem geparkten **4×4 Mond-Rover**.
2. **Ressourcen mit dem Bohrer abbauen:** Gehe nah an Vorkommen heran (*Regolith*, *Ilmenit-Erz*, oder fahre in tiefe Schattenkrater für *Wassereis*) und halte `Linksklick` / `E`, um sie mit dem rotierenden Bohrer abzubauen. Achte auf deinen Energieverbrauch beim Sprinten!
3. **Stufe 1 — Energie-Netz & Stromleitungen (`B` & `C`):** Baue zuerst **Solar-Array**, **Akku-Speicher**, **Strommasten** und eine **Ladestation**. Drücke **`C`** (oder den Button **⚡ Kabel**), um sichtbare Stromleitungen vom Starship-Verteiler bzw. Solar-Array zu Akkus und Verbrauchern zu ziehen.
4. **Stufe 2 — Industrie & Fabriken:** Sobald ein verkabeltes Solar- + Akku-Netz läuft, schalten sich **Erz-Raffinerie**, **Komponenten-Fabrik** und **Eis- & Treibstoffwerk** frei, um *Titan-Legierungen* und *Elektronik-Module* herzustellen.
5. **Stufe 3 — Menschliche Siedlung:** Mit einer bestromten Fabrik der Stufe 2 schaltest du **Wohn-Habitate**, **geodätische Kuppeln**, **Hydroponik-Gewächshäuser**, **O₂-Lebenserhaltung** und das **Med- & Forschungslabor** für menschliche Kolonisten frei.
6. **Mondnacht & Rover-Expeditionen:** Steige mit `V` in den 4×4 Mond-Rover (lädt Optimus über den Bord-Strombus) und erkunde weit entfernte Schattenkrater auf der Suche nach Wassereis.

---

## Steuerung

| Aktion | Desktop (Maus & Tastatur) | Gamepad | Mobile / Tablet (Touch) |
| --- | --- | --- | --- |
| Bewegen / Fahren | `W A S D` / Pfeiltasten | Linker Stick | Linker virtueller Joystick |
| Umsehen / Kamera | Maus (Klick für Pointer Lock) | Rechter Stick | Rechte Bildschirmhälfte wischen |
| Sprint / Rover-Boost | `Shift` (höherer Energieverbrauch!) | `LB` / `L3` | Joystick ganz nach außen |
| Sprung / Schubdüsen / Bremse | `Leertaste` | `A` | Button **Sprung / Bremse** |
| Abbauen (Mechanischer Bohrer) | `Linksklick` oder `E` halten | `RT` / `X` | Button **Bohren** halten |
| Mond-Rover ein-/aussteigen | `V` | `B` | Button **Rover / Aussteigen** |
| Visier-Lampe / Scheinwerfer | `F` | `Y` | Button **Lampe / Licht** |
| Tech-Baumenü & Module | `B`, `1`–`6`, `R` (Drehen), `X` (Rückbau) | — | HUD-Button **Bauen** + BuildBar |
| Stromleitungen ziehen / trennen | `C`, `Linksklick` (Start/Ziel), `X` (Lösen) | — | HUD-Button **⚡ Kabel** |
| Frachtraum & Fabriken | `I` oder `Tab` | — | HUD-Button **Fracht** |

---

## Setup & lokale Entwicklung

### Voraussetzungen

- **Node.js 20+** und **npm 10+**
- Moderner Browser mit **WebGPU** oder **WebGL2** (Chrome, Edge, Firefox, Safari)

### Installation & Start

```bash
# 1. Repository klonen
git clone https://github.com/spaceralf83/MoonSurvival.git
cd MoonSurvival

# 2. Abhängigkeiten installieren (kopiert lokale KTX2-WASM-Decoder in public/wasm/)
npm install

# 3. Entwicklungsserver starten (mit Hot Reload & Babylon Inspector im DEV-Modus)
npm run dev
```

### Tests, Typprüfung & Offline-PWA-Build

```bash
# TypeScript-Typprüfung
npm run typecheck

# Unit-Tests (Vitest)
npm test

# Produktions-Build inkl. Service Worker (dist/sw.js) & Workbox-Precache
npm run build

# Produktions-Build lokal im Preview-Server testen
npm run preview
```

### Als Offline-PWA installieren

1. Öffne den Produktions-Build (`npm run preview` oder ein HTTPS-Deployment) im Browser.
2. Warte kurz auf den Hinweis **„PWA Offline bereit“** (alle Engine-, WASM- und UI-Assets werden lokal im Cache gespeichert).
3. Klicke in **Einstellungen → Als Offline-App (PWA) installieren** (oder über das Install-Symbol in der Adressleiste bzw. *„Zum Home-Bildschirm“* auf iOS/Android).
4. Optional: Klicke in **Einstellungen → Schutz anfordern** (`navigator.storage.persist()`), damit Browser deine Offline-Spielstände nicht automatisch bereinigen.

---

## Projektstruktur & Architektur

```text
src/
├── audio/        # Prozedurale Web-Audio-API-Engine (Vakuum / Rover / Habitat)
├── building/     # Modulkatalog, magnetisches Snapping, 3D-Manager & Strom-/O2-Netz
├── config/       # Zero-CDN Babylon-Konfiguration & adaptive Grafik-Presets
├── engine/       # WebGPU/WebGL2-Bootstrap, Havok-Physik & MoonScene-Orchestrator
├── input/        # Desktop-, Gamepad- & Touch-Eingabeabstraktion
├── persistence/  # IndexedDB-Speicher & gzip `.moonsave` (Schema v3, v1/v2-kompatibel)
├── player/       # 1/6 g First-Person-EVA-Controller mit Jetpack & Helmlampe
├── pwa/          # Service-Worker-Lifecycle, Install-Prompt & Storage-Status
├── state/        # Zustand-Vanilla-Store + Preact-Hook
├── survival/     # EVA-Anzug-Simulation, Inventar & Feld-/Basis-Crafting
├── terrain/      # Deterministische Mond-Heightmap, Web-Worker-Chunks & PBR-Regolith
├── ui/           # Preact + Tailwind CSS v4 HUD, BuildBar, Inventar, Touch & Settings
├── vehicle/      # 4x4 Havok Mond-Rover mit Scheinwerfern & Verfolgerkamera
└── world/        # Tag/Nacht-Zyklus & deterministische Ressourcen-Vorkommen
```

Die vollständige technische Architektur (Engine-Entscheidung, Zero-CDN-Strategie, Chunk-Pipeline und Phasenplan) findest du in [docs/TECH_CONCEPT.md](docs/TECH_CONCEPT.md).
