---
kind: plan
last_verified: 2026-11-30
---
# Story editor — action plan

Text, effects, user tags, and the AI label on the story create screen. [architecture-current](./architecture-current.md) wins. This file does not move the build queue. Social polish stays Active.

The create screen and the viewer already exist (`CreateStoryForm`, `StoryScreen`). Share posts one image or one video. The six tool buttons are in the chrome. Text, effects, mention, the AI label (E1–E4), and Lottie stickers are live. Music stays disabled on the story button. Catalog search and preview live on Core `MusicCatalogPort` ([2026-12-21-music-catalog-port](./decisions/2026-12-21-music-catalog-port.md)).

One slice is one chat. The chat ends when that slice’s checks pass.

## Frozen

Music and stickers stay frozen. Later slices leave those buttons disabled and add no column, layer kind, catalog, or playback for them.

| Tool | Standing |
| --- | --- |
| Sound / music | Story button frozen until the overlay attach slice. Core `MusicCatalogPort` is the catalog. No `audio_media_id`. The story file stays image or video. Overlay playback; vendor bytes stay on the vendor CDN. |
| Sticker | Live. Public Lottie JSON in Media, purpose `sticker`. The story stores placement only. The player reads `/api/media/[id]`. A text layer kind `sticker` still refuses. |

## Already standing

| Topic | Standing |
| --- | --- |
| Story row | `sf_social_stories`: `mediaId`, `mimeType`, expiry, `extensions` jsonb. `extensions` stays Hero-only. `media_scale` (default 1), `media_x` and `media_y` (default 0.5) store the cover frame. The Media file stays original. |
| Create gate | `decideCreateStory` in `packages/module-social/src/stories.ts`. Image or video only (`invalid_media`). A background id alone is `invalid_media`. New rows store `background` null. Old ids still render. Banned author and disabled pack switch already refuse. |
| Mentions on posts | `sf_social_mentions` is `postId` + user. Story tags get their own table in E3. |
| Notify | `decideMentionNotifications` skips a block. There is no notifications pack. Story tags call that decide function and write rows. They do not add a pack. |
| People search | `listProfileDirectory` matches email. The tag picker does not call it. |
| Account copy | `AccountStoryRow` is `StoryRecord`. A new story field is exported once `StoryRecord` and `mapStory` carry it. |
| Chrome | Public chrome comes from skin tokens. Story and reel lettering is a content palette (ids, not `--sf-*`). See [2026-12-21-story-lettering-palette](./decisions/2026-12-21-story-lettering-palette.md). A photo scrim may be `--sf-ink` with type in `--sf-paper`. |

## Order

```text
E1 text layers
  └─ E2 effect preset
       └─ E3 tag users
            └─ E4 AI label
```

| Slice | Work | Chat |
| --- | --- | --- |
| E1 | `layers` jsonb, text tool, viewer paint | Done |
| E2 | `effect` column, one preset on the media | Done |
| E3 | `sf_social_story_mentions`, member search, pins | Done |
| E4 | `ai_labeled`, viewer chip | Done |

Each slice updates the Social README stories paragraph and sets this file’s slice row to Done. The live-map open-work row names the next slice.

## Shared rules

- Validate in `decideCreateStory` (and a sibling decide function when the check is not create-shaped). Success-path and failure-path tests live in `src/modules/social/stories.test.ts`, already registered in `test:unit`.
- The create action reads the new form field. Invalid JSON refuses the story.
- The original Media file stays. Overlays are data drawn on top.
- Positions are fractions of the frame (`x`, `y` from 0 to 1) so the editor and `StoryScreen` match.
- `StoryTrayBubble` carries the new fields into `StoryScreen`.
- Message copy for new controls goes in `src/modules/social/messages/en.json` and `hu.json`.
- Schema change: additive SQL as the next file under `src/core/db/migrations/`, registered in `meta/_journal.json`. Owner columns stay on `sf_social_*` in `src/modules/social/schema.ts`. Then `npm run check:atomic`.
- Close the slice with `npm run lint` and the stories unit file green.

## E1 — Text

Add `layers jsonb not null default '[]'` on `sf_social_stories`.

A text layer:

| Field | Rule |
| --- | --- |
| `id` | Unique among the story’s layers |
| `kind` | `text` only. Any other kind, including `sticker` and `mention`, refuses with `invalid_layer` |
| `text` | Plain text, 1–200 characters. HTML stripped. Empty layers are dropped |
| `color` | Palette id: `white` \| `black` \| `red` \| `orange` \| `yellow` \| `green` \| `blue` \| `purple`. Stored as the id. Not hex. Not a skin token |
| `fill` | Palette id when `style` is `background`. Null for `stroke` and `plain`. Unknown id refuses with `invalid_layer` |
| `style` | `background` (text + fill) \| `stroke` (text + automatic contrast outline) \| `plain` (text only). Read path maps `highlight` and `chip` to `background`, and `paper` → `white`, `ink` → `black`, `primary` → `blue`, `accent` → `orange` |
| `face` | `sans` \| `serif` \| `heavy` |
| `size` | `sm` \| `md` \| `lg` |
| `x`, `y` | Numbers from 0 to 1 |

At most 5 text layers. A sixth refuses with `invalid_layer`.

The text button adds a layer once a Media file is on the stage. Share stays off without that file. The text dock cycles `background`, `stroke`, and `plain`. One horizontal row: Text / Fill, then round palette dots. Fill applies only for `background`. `stroke` uses the text color plus a contrast outline and has no third picker. Face, size, and delete stay. A drag listens on `window`: a move updates `x`/`y` and does not open the input. A tap selects. A second tap, or the text control, edits.

`createStoryAction` accepts a `layers` field. `mapStory` and `StoryRecord` carry `layers`. The viewer paints the same layers over the photo or video.

**Failure tests:** unknown palette id, six layers, a canvas with no media, 201 characters, `kind: sticker`, `x` outside 0–1.

**Success test:** `background`, `stroke`, and `plain` are stored on the story. New rows store `background` null.

## E2 — Effects

Add nullable `effect text` on `sf_social_stories`.

One preset for the whole story. Allowlist: empty (no effect), `grayscale`, `warm`, `cool`, `contrast`, `fade`. Each value is a CSS filter class on the media element. Text from E1 stays unfiltered. An id outside the allowlist refuses with `invalid_effect`.

The effects button cycles or picks that allowlist. Music, stickers, mention, and the AI label stay disabled.

**Failure test:** `effect: "blur"`. **Success test:** `grayscale` is stored and the viewer frame has that class.

## E3 — Tag users

Add `sf_social_story_mentions`: `id`, `story_id`, `mentioned_user_id`, `handle`, `x`, `y`, timestamps. Unique `(story_id, mentioned_user_id)`.

Register the table on the Social account export / hide / purge registry, same shape as post mentions: export when the subject authored the story or is the tagged user; purge those rows; hide keeps them.

Add `searchPublicPersonas({ q, limit })` on `@/modules/profiles/api.server`. It matches handle and display name, returns `{ userId, handle, displayName }`, and omits email. Social calls that door from a server action. The client does not import the Profiles store.

The mention button opens that search (at least 2 characters, at most 8 hits). Results omit the author and anyone who fails `canInteract`. A pin stores `x` and `y`. Cap 10 tags.

On share, resolve each id again. `allowMentions` off refuses with `disabled`. Self, a block, a hidden account, or a ban refuses that tag with `cannot_interact` and does not write the row. The handle is the snapshot from Profiles. Then `decideMentionNotifications` builds the notify list. A notify failure does not roll back the story.

The viewer draws a name chip at `x`/`y`. The chip links with `memberFeedHref`.

**Failure tests:** self tag, blocked tag, 11 tags, `allowMentions` off. **Success test:** one interact-allowed tag is stored with its handle snapshot, and the blocked id is absent.

## E4 — AI label

Add `ai_labeled boolean not null default false` on `sf_social_stories`.

The AI button toggles the flag. Share stores true or false. A missing or non-boolean value is stored as false. The viewer shows a small AI chip when the flag is true. The chip uses skin tokens (paper type on an ink scrim). Music and stickers stay disabled.

**Failure test:** a non-boolean payload is stored false. **Success test:** `true` is stored and the viewer chip is present for that story only.

## Done for a slice

- `npm run lint`
- `src/modules/social/stories.test.ts` green (the registered `test:unit` file)
- `npm run check:atomic` when `schema.ts` or a public door changed
- Social README stories paragraph matches the new column or table
- This file’s order table marks the slice Done
- Live-map open-work row names the next slice, or Done when E4 has landed

## Leave alone

- Music button and audio columns.
- A sticker catalog fetched from LottieFiles at runtime. Admins upload the JSON into Media.
- `extensions` for these four tools.
- `sf_social_mentions` for story tags.
- `listProfileDirectory` as the member picker.
- A notifications pack, an AI generator, and pixel-baking the story into a new Media file.
- Friends and Nearby on the share bar. They stay disabled.
