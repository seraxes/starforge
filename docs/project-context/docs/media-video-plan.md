---
kind: plan
last_verified: 2026-12-21
---
# Media video — plan

**Status:** Done. Media owns video files. Live map: [architecture-current](./architecture-current.md). Owner README: `src/modules/media/README.md`. Older image pipeline history: [media-pipeline-plan](./media-pipeline-plan.md). Chat slice 9 waits on this plan: [chat-build-spec](./chat-build-spec.md).

**Queue:** This file does not move the ASN 1.0 queue. Live video stays in Social. There is no `product:stream` ([2026-11-26-chat-shop-stream](./decisions/2026-11-26-chat-shop-stream.md)).

One slice is one chat. The chat ends when that slice’s checks pass: `npm run lint`, the named `test:unit` files, `npm run check:atomic` when a manifest, schema, or public door changes, and `npm run db:migrate` on a schema slice. A UI slice is not done until the changed admin or public flow has been used in the browser.

## Already standing

| Topic | Standing |
| --- | --- |
| Store | `sf_media_*`. Blobs on MediaStorage: local disk, or S3/Spaces when `STARFORGE_MEDIA_STORAGE=s3`. Same category key path on both. |
| Images | sharp. Decode to WebP and Resize live in Media → Settings. |
| Documents | Admin library: PDF, Word, plain text, Lottie JSON. Chat PDF and plain text use `ingestChatDraftDocument` and magic-byte sniff. |
| Serve | `/api/media/[id]` redirects. `/api/media/file/[...key]` loads the whole object and returns HTTP 200. Chat and Social gates already run on those routes. |
| Players waiting on a file | Social feed theater, stories, `/feed/watch`, and the rich editor Media `<video>` already point at `/api/media/{id}`. |
| Member images | `MemberMediaPicker`, 5 MB, PNG/JPEG/GIF/WebP. Video is refused. |
| Body cap | Next `serverActions.bodySizeLimit` is `12mb`. A video upload cannot ride the image Server Action. |

## Standing choices

These stay unless a later accepted decision changes them.

| Choice | Standing |
| --- | --- |
| Owner | `product:media`. Consumers bind `mediaId`. No second library, picker, or video pipeline. |
| Bytes | MediaStorage only. Local or the existing S3/Spaces bucket. No second bucket and no host volume path. |
| Decode | ffmpeg + ffprobe. Images stay on sharp. One thin Core wrapper; rules own the flags. |
| Delivery | One H.264 + AAC MP4. Scale down only, max height 1080. Poster frame stored as the thumbnail WebP. WebM delivery stays later. |
| Accept | `video/mp4`, `video/webm`, `video/quicktime`. Magic-byte sniff. A client MIME that does not match the bytes is refused. |
| Caps | Admin library: 100 MiB and 180 seconds. Member: 50 MiB and 60 seconds. Over cap is refused and writes nothing. |
| Upload path | Dedicated route handler. Do not raise the global 12 MB Server Action cap. |
| Playback | Restricted and private files stay on `/api/media` with Range / 206. A public S3 object may still redirect; S3 already answers Range. |
| Player | Native `<video controls playsInline>`. Media owns one `MediaVideoPlayer` on `@/modules/media/api`. Social and the rich editor keep their current tags until the slice that points them at that player. Public color stays on skin tokens. |
| Missing ffmpeg | Video upload is refused with a clear error. Image and document upload stay available. |
| Jobs | First decode is synchronous inside the video cap. A durable queue waits on a Redis JobRunner. |
| ffmpeg binary | System `ffmpeg` / `ffprobe` on `PATH`, or `FFMPEG_PATH`. Do not add an npm postinstall that downloads a binary. |
| Staff | App admin and `admin.media` edit may upload, replace, and delete library video. Staff bypass stays additive. |
| Chat | Slice 9 binds one `mediaId`. Chat does not transcode and does not ship a sniffer. |
| Out | Live streaming, timeline editing, HLS ladders, a second player library, Chat calls, Marketplace video. |

## How to run a slice

Paste the start prompt for that slice. Stay on that slice. Do not start the next slice in the same chat.

Every slice:

1. Copy the nearest finished Media path named in the slice. Do not invent a second ingest, store, or serve route.
2. Cross-pack calls go through `@/modules/<id>/api` or `api.server`. Media does not import Social or Chat. Host routes keep `loadModuleDoor`.
3. Pure rules live in files that do not import `db`. Register each new test file on `test:unit`.
4. Manifest, schema, or public-door edits: `npm run modules:generate` if the manifest changed, then `npm run check:atomic`. Do not hand-edit `src/generated`.
5. Schema edits: owner-module `ADD COLUMN` on `sf_media_*` only. `npm run db:migrate`.
6. `npm run lint` must pass. Stop if a check fails. Do not weaken a check to pass it.

Shared start prompt (N is the slice number):

```
Build only slice N of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
Stay on product:media unless the slice names Social.
Do not start Chat slice 9, live video, HLS, or a second media library.
Copy the nearest finished Media path named in the slice.
Video bytes stay on MediaStorage (local or S3). Decode stays on ffmpeg. Images stay on sharp.
Add the success-path and failure-path tests named in the slice, and register them in test:unit.
Run npm run lint and the checks the slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

## Slices

```mermaid
flowchart LR
  V1[V1 Range serve]
  V2[V2 sniff and rules]
  V3[V3 admin decode store]
  V4[V4 library player]
  V5[V5 public player]
  V6[V6 member upload]
  V7[V7 Social composer]
  V8[V8 ffmpeg ops]
  V1 --> V2 --> V3 --> V4 --> V5 --> V6 --> V7 --> V8
```

### V1 — Range read and serve

MediaStorage grows a range read on local disk and S3. `/api/media/file/[...key]` honors `Range`, answers `206` with `Content-Range` and `Accept-Ranges: bytes`, and keeps the Chat and Social gates. A missing object, a denied gate, and an unsatisfiable range stay closed. Image and document responses may use the same range path.

- Success: `Range: bytes=0-1` on a stored file returns 206 and those two bytes.
- Failure: a denied Chat or Social gate still 404s, and a range past the end is 416.

Checks: `npm run lint`, the new range tests on `test:unit`.

Start prompt:

```
Build only slice V1 of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
Add Range read on MediaStorage for local disk and S3.
Make /api/media/file/[...key] honor Range and keep the Chat and Social gates.
Success: Range bytes=0-1 returns 206 and those two bytes.
Failure: a denied gate still 404s, and a range past the end is 416.
Register the new tests in test:unit. Run npm run lint and those tests.
Stop if a check fails. Do not weaken a check to pass it.
```

### V2 — Sniff, caps, and video rules

Pure sniff for MP4, WebM, and QuickTime. Pure `VideoPipelineRules` with the standing caps. Media → Settings gains the video caps on the existing settings document. No upload and no ffmpeg spawn in this slice.

- Success: an MP4 `ftyp` buffer with matching MIME is accepted.
- Failure: a `.mp4` name whose bytes are not video is refused, and a file over the admin byte cap is refused.

Checks: `npm run lint`, the new sniff and rules tests on `test:unit`. Settings selects survive post-save reset.

Start prompt:

```
Build only slice V2 of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
Add pure video sniff and VideoPipelineRules with the standing caps.
Put the video caps on Media → Settings. Do not upload or spawn ffmpeg yet.
Success: MP4 ftyp bytes with matching MIME are accepted.
Failure: a .mp4 whose bytes are not video is refused, and a file over the admin byte cap is refused.
Register the new tests in test:unit. Run npm run lint and those tests.
Stop if a check fails. Do not weaken a check to pass it.
```

### V3 — Admin upload, decode, and store

Admin `/admin/media` accepts the standing video types through a dedicated route. Sniff, cap, ffprobe duration, ffmpeg to H.264 MP4, poster WebP, write original delivery file and poster through MediaStorage (local or S3). Store `durationMs`, width, and height on `sf_media_assets`. Missing ffmpeg refuses the video and writes nothing. Image upload stays on the current action.

- Success: an allowed short MP4 becomes one library row whose stored delivery MIME is `video/mp4`, with a poster thumbnail, on the active MediaStorage adapter.
- Failure: a MIME mismatch, an over-duration clip, and a missing ffmpeg binary write no row and leave no blob.

Checks: `npm run lint`, `npm run db:migrate`, `npm run check:atomic`, the new ingest tests on `test:unit`. Browser: upload one short clip on `/admin/media`.

Start prompt:

```
Build only slice V3 of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
Admin library video upload goes through a dedicated route, not the 12 MB image Server Action.
Sniff, cap, ffprobe, ffmpeg to H.264 MP4, poster WebP, store on MediaStorage (local or S3).
Add durationMs on sf_media_assets. Missing ffmpeg refuses video and writes nothing.
Success: an allowed short MP4 is one library row with video/mp4 delivery and a poster.
Failure: MIME mismatch, over-duration, and missing ffmpeg write no row and leave no blob.
Run npm run lint, db:migrate, check:atomic, and the new tests. Use the admin library in the browser.
Stop if a check fails. Do not weaken a check to pass it.
```

### V4 — Library card and lightbox player

`mediaLibraryPreviewKind` gains `video`. The mosaic card shows the poster. The lightbox plays `MediaVideoPlayer` against `/api/media/{id}` so Range seek works. Replace file on a video reruns the V3 pipeline. MediaPicker used for images stays image-only in this slice.

- Success: a stored video opens in the lightbox and the player can seek.
- Failure: a PDF card still shows the PDF badge, and an image card still shows the image thumb.

Checks: `npm run lint`, preview-kind tests on `test:unit`. Browser: open the uploaded clip in the library lightbox and seek.

Start prompt:

```
Build only slice V4 of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
Library cards show a video poster. The lightbox plays MediaVideoPlayer via /api/media/{id}.
Replace on a video reruns the V3 pipeline. Image MediaPicker stays image-only.
Success: a stored video opens in the lightbox and can seek.
Failure: a PDF card still shows the PDF badge, and an image card still shows the image thumb.
Run npm run lint and the preview-kind tests. Open the clip in the admin lightbox in the browser.
Stop if a check fails. Do not weaken a check to pass it.
```

### V5 — Public player

Export `MediaVideoPlayer` from `@/modules/media/api`. The rich editor Media video block uses it. Poster is the thumbnail when present. Color stays on skin tokens. Social feed, stories, and `/feed/watch` keep their current `<video>` tags in this slice; they already play `/api/media/{id}` once V1 and V3 exist.

- Success: a published page with a Media video `mediaId` plays through `MediaVideoPlayer`.
- Failure: a missing or gated `mediaId` shows no player chrome that leaks the file URL of a private object.

Checks: `npm run lint`, rich-editor video tests on `test:unit`. Browser: insert a library video in the rich editor and play it on the public page.

Start prompt:

```
Build only slice V5 of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
Export MediaVideoPlayer from @/modules/media/api. Point the rich editor Media video block at it.
Use the poster thumbnail when present. Public color stays on skin tokens.
Leave Social feed, stories, and /feed/watch on their current video tags.
Success: a published page with a Media video mediaId plays through MediaVideoPlayer.
Failure: a missing or gated mediaId does not leak a private object URL.
Run npm run lint and the rich-editor video tests. Play the clip on the public page in the browser.
Stop if a check fails. Do not weaken a check to pass it.
```

### V6 — Member video upload

A signed-in member uploads one video through the Media member door, with the member caps, RateLimiter, magic-byte sniff, and the same ffmpeg delivery path. `MEMBER_UPLOAD_MIME` stays the image list. `MemberMediaPicker` accepts video only when the consumer asks. Private member contexts store `privateObject`. `memberOwnsMedia` still refuses Chat contexts for avatar and Social image binds.

- Success: a member upload writes one owned `video/mp4` row inside the member cap.
- Failure: an over-cap clip, a MIME mismatch, and a guest upload write nothing. The image 5 MB path is unchanged.

Checks: `npm run lint`, `npm run check:atomic` if the public door changed, the new member-video tests on `test:unit`. Browser: member picker upload of one short clip.

Start prompt:

```
Build only slice V6 of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
Add a member video upload door with the member caps, RateLimiter, sniff, and the V3 ffmpeg path.
Keep MEMBER_UPLOAD_MIME as the image list. MemberMediaPicker accepts video only when the consumer asks.
Private member contexts stay privateObject. memberOwnsMedia still refuses Chat contexts for image binds.
Success: a member upload writes one owned video/mp4 row inside the member cap.
Failure: over-cap, MIME mismatch, and guest upload write nothing. The image 5 MB path is unchanged.
Run npm run lint, check:atomic if the door changed, and the new tests. Upload one clip as a member in the browser.
Stop if a check fails. Do not weaken a check to pass it.
```

### V7 — Social composer and existing Social players

Social `MemberMediaPicker` on the composer, stories, and albums may request video. Attach rules stay: many images or one video, not both. `allowPostVideo` still turns video off. Feed theater, stories, and `/feed/watch` play the stored file through `/api/media/{id}` and may switch to `MediaVideoPlayer`. Social does not store bytes and does not transcode.

- Success: a member post with one owned video plays on the feed and on `/feed/watch`.
- Failure: image plus video on one post is refused, `allowPostVideo: false` refuses a video bind, and a stranger cannot read a non-public video.

Checks: `npm run lint`, Social media and short-video tests on `test:unit`. Browser: compose one video post and play it on the feed.

Start prompt:

```
Build only slice V7 of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
This slice is Social consuming Media. Social binds mediaId only. No second video pipeline.
Composer, stories, and albums may request video on MemberMediaPicker.
Keep many images or one video, not both. allowPostVideo still turns video off.
Feed theater, stories, and /feed/watch play /api/media/{id}.
Success: a member post with one owned video plays on the feed and on /feed/watch.
Failure: image plus video is refused, allowPostVideo false refuses a video bind, and a stranger cannot read a non-public video.
Run npm run lint and the Social media tests. Compose and play one video post in the browser.
Stop if a check fails. Do not weaken a check to pass it.
```

### V8 — ffmpeg ops

Document and detect the system ffmpeg binary. Local setup, production env checklist, and installer notes say video upload needs `ffmpeg` and `ffprobe` on the service user `PATH`, or `FFMPEG_PATH`. Media Settings shows whether the binary is ready. `media:sync-s3` already copies blobs; this slice confirms video keys follow the same dry-run / apply path. Image upload stays available when ffmpeg is missing.

- Success: with ffmpeg on `PATH`, Settings reports ready and V3 upload still works.
- Failure: with ffmpeg missing, Settings reports missing, video upload is refused, and an image upload still stores.

Checks: `npm run lint`, `npm run check:docs`, the new ffmpeg-ready tests on `test:unit`.

Start prompt:

```
Build only slice V8 of docs/project-context/docs/media-video-plan.md.
Do not start the next slice.
Detect system ffmpeg/ffprobe or FFMPEG_PATH. Show ready or missing on Media Settings.
Update local setup, production env checklist, and installer notes. Do not add an npm postinstall download.
Confirm media:sync-s3 copies video keys on the same dry-run / apply path.
Success: with ffmpeg on PATH, Settings reports ready.
Failure: with ffmpeg missing, video upload is refused and an image upload still stores.
Run npm run lint, check:docs, and the new tests.
Stop if a check fails. Do not weaken a check to pass it.
```

## After this plan

Chat slice 9 binds one video `mediaId` and reuses the Chat serve gate. It stays on [chat-build-spec](./chat-build-spec.md). Organizer-library video, WebM delivery, and a durable transcode queue wait on their own live-map lines.

## Checks

- V1 is the serve gate. Later slices keep Chat and Social 404s.
- V3 is the schema slice (`durationMs`).
- V5 and V6 touch the Media public door.
- V7 is the only Social slice.
- V8 is the ops slice. Do not start it before V3.
