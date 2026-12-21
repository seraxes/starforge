---
kind: decision
last_verified: 2026-12-21
---

# Decision: licensed music catalog is a Core port

**Date:** 2026-12-21

**Decision:** Search and preview of licensed catalog music belong to Core `MusicCatalogPort` (`src/core/music`). Soundstripe and Epidemic Sound are the first adapters. Site-wide API keys stay in the env overlay. Social owns attaching a chosen track to a story (overlay playback on the original image or video) and, later, to a Watch video post. There is no `product:music` pack. Media does not store vendor catalog bytes.

**Status:** accepted

**Supersedes:** the story-editor freeze line that forbade a track catalog. Social stories attach one track (provider, track id, title, artist) and play a fresh preview over the original file. Watch attach follows.

**Constraint (one sentence an agent can follow):** Packs call `MusicCatalogPort` for catalog search and preview; Social stores provider id plus track id on the story; vendor keys stay in env; do not ingest Soundstripe or Epidemic files into the Media library.

**Consequences:**

- Both adapters may be ready at once. A missing key leaves that adapter off. Outside production, a console stub is ready when neither vendor key is set.
- Preview returns a short-lived vendor URL (Soundstripe MP3, Epidemic HLS `/stream`). WAV and Epidemic `/download` stay off the browser in this port.
- Overlay playback keeps the original story Media file. Bake-into-video waits.
- Watch / reel attach follows the story slice.
- Epidemic Free keys are for prototype only. Production needs a plan whose licence covers go-live.

**Verification:** `src/core/music/catalog.test.ts`, Environment overlay fields `SOUNDSTRIPE_API_KEY` and `EPIDEMIC_SOUND_API_KEY`.

**Files to update:**

- Rule: `.cursor/rules/sf-architecture.mdc` (Core ports list)
- Live map: `docs/project-context/docs/architecture-current.md`
- Owner README: Social README stories paragraph (one catalog track on the story; preview plays over the original file)
