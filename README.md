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

- **Prozedurale Mondlandschaft (Web Worker):** Deterministische Heightmap mit 3-stufigen Kratern, nahtlosen 64×64 m LOD-Chunks inkl. Skirts, prozeduralen Regolith-PBR-Texturen (Albedo + Tangent-Space-Normal-Map) und Basaltfelsen.
- **1/6 g EVA-Bewegung & 4×4 Mond-Rover (Havok Physics V2):** Authentische Mondgravitation (`1.62 m/s²`), wiederaufladbares EVA-Jetpack, schaltbare Helmlampe sowie ein steuerbarer **4×4 Mond-Rover** mit gelenkten Vorderrädern, Neigungsanpassung an Kraterhänge, LED-Scheinwerfern, Solar-/Basis-Ladesystem und Verfolgerkamera.
- **Überlebenssimulation & Tag/Nacht-Zyklus:** Dynamischer Mondtag-/Mondnacht-Zyklus mit wechselndem Sonnenstand, extremen Oberflächentemperaturen (`+95 °C` bei Sonne bis `-175 °C` in Kratern/Mondnacht), EVA-Sauerstoff-, Energie- und Hüllensimulation, Lander-Versorgungszone und Rover-Kabinen-Schutz.
- **Ressourcenabbau & Crafting:** Deterministische Vorkommen (*Regolith*, *Krater-Eis*, *Ilmenit-Erz*), 3D-EVA-Abbaulaser, Inventar- & Feld-Synthese sowie effizientere Rezepte an der Basis-Werkbank.
- **Modularer Basisbau & Energienetz:** 6 PBR-Module (*Habitat, Luftschleuse, Solar-Array, Batteriemodul, O₂-Generator, Crafting-Station*) mit magnetischem Port-Snapping, Vorschau-Geist, Havok-Kollidern, 3D-Versorgungsleitungen und lokalem Strom-/Akku-/O₂-Netzwerk gekoppelt an den Tag/Nacht-Zyklus.
- **Prozedurales Offline-Audio (Web Audio API):** `0 KB` externe Audiodateien – akustischer Tiefpass-Übergang zwischen Mondvakuum (`~280 Hz`), Rover-Kabine (`~950 Hz`) und druckbeaufschlagtem Habitat (`~2400 Hz`), Regolith-Schritte, Jetpack-Schub, Abbaulaser, Rover-Elektromotor und Warn-Signale.
- **Offline-Speicherstände & PWA:** Automatisches Speichern in **IndexedDB** (Schema v3, abwärtskompatibel zu v1/v2), komprimierter Export/Import als `.moonsave` (gzip via `fflate`), Workbox-Precaching ohne externe CDNs und adaptives DPR-Qualitäts-Preset (`Niedrig` / `Mittel` / `Hoch`).

---

## Kurzanleitung (Erste Schritte auf dem Mond)

1. **Orientieren & Vorräte sichern:** Du startest direkt neben dem beleuchteten **Landepad** (sichere Versorgungszone für `O₂`, Energie & Anzug-Temperatur) und deinem geparkten **4×4 Mond-Rover**.
2. **Ressourcen abbauen:** Ziele auf leuchtende Vorkommen (*Regolith*, *Krater-Eis*, *Ilmenit-Erz*) und halte `Linksklick` / `E` (oder den Touch-Button **Abbau**), um sie mit dem EVA-Laser abzubauen.
3. **Erste Mondbasis errichten:** Öffne den Baumodus mit `B` (oder HUD-Button **Bauen**), wähle mit `1`–`6` Module wie **Solar-Array**, **Batteriemodul**, **O₂-Generator** und **Habitat**, drehe sie mit `R` und platziere sie per Klick. Module docken magnetisch an Ports an und vernetzen sich automatisch über 3D-Versorgungsleitungen.
4. **Mit dem Mond-Rover erkunden:** Gehe zum Rover und drücke `V` (oder den Button **Rover (V)**), um einzusteigen. Mit `WASD` fährst du bis zu `59 km/h` (`Shift`-Boost), schaltest mit `F` die LED-Scheinwerfer um und nutzt den Rover-Kabinen-Schutz für weite Krater-Expeditionen.
5. **Mondnacht überstehen:** Sobald die Sonne untergeht, sinkt die Solarleistung auf `0 %` und die Außentemperatur fällt unter `-155 °C`. Batteriemodule halten deine Basis durch die Nacht – über **Einstellungen → Tag / Nacht wechseln** kannst du den Zyklus auch jederzeit direkt testen.
6. **Spielstand sichern:** Dein Fortschritt wird alle 30 Sekunden automatisch lokal in IndexedDB gespeichert. Unter **Einstellungen** kannst du jederzeit manuell speichern oder ein kompaktes `.moonsave`-Backup exportieren und wieder importieren.

---

## Steuerung

| Aktion | Desktop (Maus & Tastatur) | Gamepad | Mobile / Tablet (Touch) |
| --- | --- | --- | --- |
| Bewegen / Fahren | `W A S D` / Pfeiltasten | Linker Stick | Linker virtueller Joystick |
| Umsehen / Kamera | Maus (Klick für Pointer Lock) | Rechter Stick | Rechte Bildschirmhälfte wischen |
| Sprint / Rover-Boost | `Shift` | `LB` / `L3` | Joystick ganz nach außen |
| Sprung / Jetpack / Bremse | `Leertaste` | `A` | Button **Sprung / Bremse** |
| Abbauen (Mining-Laser) | `Linksklick` oder `E` halten | `RT` / `X` | Button **Abbau** halten |
| Mond-Rover ein-/aussteigen | `V` | `B` | Button **Rover / Aussteigen** |
| Helmlampe / Scheinwerfer | `F` | `Y` | Button **Lampe / Licht** |
| Basis-Baumodus & Module | `B`, `1`–`6`, `R` (Drehen), `X` (Abbau) | — | HUD-Button **Bauen** + BuildBar |
| Inventar & Werkbank | `I` oder `Tab` | — | HUD-Button **Inventar** |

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
