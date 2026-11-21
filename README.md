# EntenCenter — Native Android App (Kotlin & Jetpack Compose)

EntenCenter ist eine vollständig native **Android (Kotlin + Jetpack Compose, Material 3)** Mediathek- und Heimnetz-NAS-Anwendung mit lokalem/NAS-Vault-Speicher, Media3-Player, Chromecast-Unterstützung und **Firebase AI Logic** Gummi-Enten-Assistent.

## Architektur & Features

- **Native UI (Material 3 & Adaptive Layout)**:
  - Responsive Navigation über `NavigationBar` (+ „Mehr“-Sheet) auf Smartphones (`Compact`) und `NavigationRail` auf Tablets/Foldables (`Medium`/`Expanded`).
  - 8 Themes inkl. „Silber & Glassy“, Custom-Hex-Design-Slots sowie Tag-/Nacht-Automatik (Systemzeit & GPS-Sonnenstandsberechnung).
- **EntenTheke & Katalog**:
  - Horizontale Karussells, anpassbare Reihenfolge, FSK-Limits pro Benutzerkonto, Merkliste, Gesehen-Status mit Datumsoptionen (Jetzt / Release / Eigenes Datum / Ohne Datum) und Online-Cover/Metadaten-Abgleich.
  - **Frag die Ente** & **Gummi-Enten-Empfehlungen** über **Firebase AI Logic** (`gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-4-argon`).
- **Media3 ExoPlayer & Google Cast**:
  - Integrierter Video-, Audio- und Bild-Viewer mit konfigurierbaren Sprung-Intervallen, Warteschlange, externem Player-Intent und Google-Cast-Steuerung über den lokalen `LocalMediaProxyServer`.
- **Serienkalender & Filmstarts DE/AT**:
  - Live-Abruf von TVMaze DE, Filmstarts.de, Uncut.at und iTunes DE/AT mit NAS-Abgleich, Favoriten-Steuerung und manueller Serien-Vormerkung.
- **Statistiken, Verlauf & Admin-Bereich**:
  - Natives `Canvas`-Balkendiagramm (Woche/Monat/Jahr), Genre-Auswertung, Admin-Broadcasts, NAS/FRITZ!Box-Setup-Assistent, LAN-Auto-Discovery, TLS `.pem`-Zertifikatsverwaltung, Wake-on-LAN und AES-256-GCM verschlüsselter Cloud-Tresor.
- **Enten-Assistent & Bild-Scanner**:
  - Multi-Turn-Streaming-Chat mit Spracheingabe (`SpeechRecognizer`) und Cover-/Screenshot-Analyse per Android Photo Picker (`PickVisualMedia`).
