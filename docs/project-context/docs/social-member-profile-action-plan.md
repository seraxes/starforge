---
kind: plan
last_verified: 2026-12-02
---
# Member profile particle — action plan

Profile and albums on the member page can move into a layout particle. The posts wall stays on that page. [architecture-current](./architecture-current.md) wins. This file does not move the build queue. Social polish stays Active.

The member page is [`SocialMemberFeedPage`](../../../src/modules/social/public/SocialMemberFeedPage.tsx) at `/feed/[handle]` and `/feed/u/[handle]`. It draws Profiles’ `PublicProfile` (cover, name, Follow, Edit in admin, Details, about, links), then the member’s albums, then posts. People (`/feed/people`) is the directory and is unchanged.

One slice is one chat. The chat ends when that slice’s checks pass.

## Frozen

Posts stay on the member page. The particle has no wall, no feed tabs, and no composer.

| Piece | Standing |
| --- | --- |
| Posts | Member page only. `showMemberProfileOnPage` does not hide them. |
| `social-albums` | Cover tiles for the viewer, selected groups, or recent albums. This plan does not change that particle. |
| Builtin `social` | Footer links. The member header id is `social-header` (renamed from `social-member` in H1). |
| Profile facts | Profiles owns them. The block calls `PublicProfile` through `@/modules/profiles/api.server`. |

## Already standing

| Topic | Standing |
| --- | --- |
| Member page | `SocialMemberFeedPage`. Reserved handles use `/feed/u/[handle]` via `memberFeedHref` / `isReservedFeedHandle` in `src/modules/social/posts.ts`. |
| Profile body | `PublicProfile` in Profiles. Social passes `memberSince`, `underName` (mutual friends), `headerExtra` (follow), and `adminEditHref` for an app admin. |
| Albums | `social-member-albums` particle: `listAlbumsForOwner` + `canViewAlbum`. The owner sees `CreateAlbumForm`. Does not replace `social-albums`. |
| Pack flag pattern | `showMemberProfileOnPage` joins `SocialModuleSettings` in `src/modules/social/pack-settings.ts`. Default true. People admin saves through `socialPeopleSettingsFromForm`. |
| Path header | The proxy stamps `x-sf-pathname`. Layout particles do not receive the route handle. |
| Particle shape | Copy `social-friends`: manifest, module, config reader, editor in `social-particle-editors.tsx`, row in `src/modules/manifest-index.ts`, id in `starforge.modules.json`, then `npm run modules:generate`. Do not hand-edit `src/generated`. |

## Order

```text
M1 path + show flag
  └─ M2 member page honors the flag
       └─ M3 social-member particle
            └─ H1 Social header + menu
                 └─ H2 personal info particle
                      └─ H3 member friends particle
                           └─ H4 member albums particle
```

| Slice | Work | Chat |
| --- | --- | --- |
| M1 | `memberHandleFromPathname`, `memberPageShowsProfile` | Done |
| M2 | People admin switch; page skips profile and albums when the flag is off; shared block | Done |
| M3 | `social-member` particle calls that block for the route member | Done |
| H1 | `social-header` + bottom menu. Stream stays the people view | Done |
| H2 | Personal info particle | Done |
| H3 | This member’s friends particle | Done |
| H4 | This member’s albums particle; albums leave the page body | Done |

Each slice updates the Social README particle note and sets this file’s slice row to Done. The live-map open-work row names the next slice.

## Shared rules

- One server component owns the profile and the albums. The member page and, in M3, the particle both render it. Block, ban, album visibility, follow, mutual count, and the admin edit link stay in that component.
- Posts render after that component on the member page, on every flag value.
- A missing `showMemberProfileOnPage` reads as true.
- The People admin checkbox is controlled (`value` + `onChange`, synced from props). `defaultChecked` alone snaps back after `useActionState` save.
- Public color stays on skin tokens. Layout stays in `social.css`.
- Close a slice with `npm run lint` and the slice’s registered unit file green. M3 also runs `npm run check:atomic` and `npm run modules:generate`.

## M1 — Path and show flag

Add `src/modules/social/member-profile.ts`.

`memberHandleFromPathname(pathname)` returns the handle the member page would load, or `null`.

| Path | Result |
| --- | --- |
| `/feed/demo`, `/en/feed/demo` | `demo` |
| `/feed/u/people` | `people` (reserved handle on the `/u/` route) |
| `/feed/people`, `/feed/post/abc`, `/feed/g/team`, `/feed/tag/x`, `/feed/u/demo` | `null` |
| empty, `/feed`, `/feed/u` | `null` |

Strip a query and hash. A leading app-locale segment is optional. Decode the handle. `/feed/{handle}` applies when the handle is not reserved. `/feed/u/{handle}` applies when it is reserved. That matches `loadMember` in `SocialMemberFeedPage`.

`memberPageShowsProfile(settings)` is true unless `showMemberProfileOnPage` is false.

Register `src/modules/social/member-profile.test.ts` in `package.json` on the same `test:unit` script as `social-friends-config.test.ts`.

**Failure tests:** `/feed/people`, `/feed/u/demo`, `/feed/post/abc`. **Success tests:** `/en/feed/demo` → `demo`; `/feed/u/people` → `people`; a missing flag shows the profile.

## M2 — View toggle

Add `showMemberProfileOnPage: true` on `DEFAULT_SOCIAL_MODULE_SETTINGS`. Read it with the other People flags. `socialPeopleSettingsFromForm` stores the checkbox (`1` → true).

On `/admin/social/people`, add a **Member page** panel with one flag: profile and albums on the member page. Hint: posts stay on the page. When the flag is off, place the Social member particle in the layout. The checkbox is controlled.

`SocialMemberFeedPage` still loads the member and still renders `FeedTabs` and the posts wall. When `memberPageShowsProfile` is false it skips `PublicProfile` and the albums section.

Move that profile-and-albums markup into one component under `src/modules/social/public/` (same data the page loads today). The page calls it when the flag is on.

**Failure test:** form without the checkbox stores false, and `memberPageShowsProfile` is false. **Success test:** omitted stored value stays true, and a posted `1` stores true.

## M3 — `social-member` particle

Add the particle the same way as `social-friends`.

| File | Role |
| --- | --- |
| `src/modules/social/particles/social-member-manifest.ts` | id `social-member`, `kind: 'particle'`, `layer: 'advanced'`, `requires: ['product:social']` |
| `src/modules/social/particles/social-member-module.ts` | render |
| `src/modules/social/particles/social-member-config.ts` | heading only, default `Profile` |
| `src/modules/social/admin/social-particle-editors.tsx` | heading field, same autosave as the other Social editors |
| `src/modules/manifest-index.ts` | import the manifest |
| `starforge.modules.json` | id on `presets.core` and `modules`, beside the other `social-*` particles |

`npm run modules:generate` rewrites `src/generated`. Leave those files otherwise untouched.

Render: Social off → nothing. Read `x-sf-pathname` via `headers()`. `memberHandleFromPathname` null → nothing. Unknown handle, or a guest blocked by Social lockdown → nothing. Otherwise render the M2 component for that member, with the same follow, mutual line, albums, and admin edit link the page uses. The particle does not render posts.

Config test follows `social-friends-config.test.ts`: a missing heading stays `Profile`.

README particle table and the standing cheat sheet gain a `social-member` row: profile and albums for the member on the current `/feed` URL. Posts stay on the member page.

**Failure test:** a non-member path is null (M1). **Success test:** `/feed/demo` and `/en/feed/u/people` resolve to the handle the page would load.

## Member menu

The people view is one URL: `/feed/[handle]` (and `/feed/u/[handle]`). Its page body is the stream (posts). Personal info, friends, and albums are particles beside that stream. The header menu does not open a second page and does not swap the stream out for a full-width view.

```text
[ Social header — cover, name, actions, menu ]
[ personal info ] [ friends ] [ albums ]     [ stream = people view ]
        left column, these stay mounted           page-content
```

A menu click is an anchor on this page (`#sf-member-stream`, `#sf-member-intro`, `#sf-member-friends`, `#sf-member-albums`). The target scrolls into view. The left particles stay mounted. The stream stays mounted. An empty hash means Stream, and that item is current. No `/about`, `/friends`, or `/photos` route.

Off a member URL every one of these particles renders nothing, so they can sit on the site outline beside `page-content`. On a member URL they resolve that handle.

The Member nav view (`/feed/[handle]`) is the outline for those URLs. People and `/feed` stay on page key `feed`, so the member header is not on the People layout. Place `social-header` on the member outline.

`showMemberProfileOnPage` hides only an inline header inside the stream column. Turn it off when the outline already has `social-header`, so the header is not drawn twice. The stream is not behind that flag.

`social-friends` stays the signed-in viewer’s list. `social-albums` stays the cover-tile particle. The member particles are separate ids.

## H1 — Social header and menu

Rename `social-member` to `social-header` (label **Social header**). No seed layout stores the old id. Replace the id in `starforge.modules.json` (`presets.core` and `modules`), point `manifest-index.ts` at the new manifest, and run `npm run modules:generate`. Do not hand-edit `src/generated`.

The particle renders the header only: cover, avatar, name, follow, mutual line, admin edit. Default heading is empty. `aria-label` is `Social header`. Rename `.sf-social-member-particle` to `.sf-social-header-particle`.

`PublicProfile` gains an optional `section` prop: `all` (default, current profile page), `header` (cover and identity, no Details / about / links), `details` (Details, about, links, no cover). The header uses `header`. Profiles still owns that markup.

The menu sits on the bottom edge of the header:

| Item | Target | When it appears |
| --- | --- | --- |
| Stream | `#sf-member-stream` | Always. This is the people view. |
| Personal info | `#sf-member-intro` | H2 particle. Hidden in H1. |
| Friends | `#sf-member-friends` | H3 particle. Hidden in H1. |
| Albums | `#sf-member-albums` | H4 particle `social-member-albums`. |

Albums leave the header block. Until H4 they stay on the member page, between the header and the posts, with `id="sf-member-albums"`. The posts section gets `id="sf-member-stream"`. The Albums menu item scrolls to that page block. It does not hide the posts.

People admin copy: “Header on the member page”. Hint: the stream stays. Albums live in `social-member-albums`. When the flag is off, place Social header in the layout.

**Failure test:** the header module file does not render `AlbumList`. **Success test:** `readSocialHeaderConfig({})` heading is `""`.

## H2 — Personal info

New particle `social-intro`, label **Social intro**. Same route-member rule as the header. It renders `PublicProfile` with `section="details"` inside `#sf-member-intro`. The header menu shows Personal info, and that item scrolls here. The header itself no longer includes the details.

Empty when the path is not a member. Block and ban match the header: a blocked pair still resolves the persona the page would show.

**Success test:** a member path is the handle the page would load. **Failure test:** `/feed/people` is null.

## H3 — This member’s friends

New particle `social-member-friends`, label **Social member friends**. It lists `listAcceptedFriends` for the route member, inside `#sf-member-friends`. It does not replace `social-friends`.

`friendListVisibility` `only_me` shows the list to that member only. `friends` shows it to the member and to an accepted friend. Anyone else gets an empty state. A blocked pair gets nothing.

The header menu shows Friends. The stream and the other left particles stay.

**Failure test:** `only_me` and a stranger → empty. **Success test:** the member sees their own accepted friend ids.

## H4 — This member’s albums

New particle `social-member-albums`, label **Social member albums**. It renders the current album list (titles, cover link, file links, owner create form) inside `#sf-member-albums`, for the route member, with the same `canViewAlbum` rules. It does not replace `social-albums`.

Remove the album block from `SocialMemberFeedPage`. The Albums menu item now scrolls to this particle. The stream is unchanged.

**Failure test:** a non-member path renders nothing. **Success test:** the owner still gets `CreateAlbumForm` data on a member path (the same allow check the page uses today).

## Later

- Work and education blocks, once Profiles stores them. They join the left column the same way as personal info.
- A configured handle for one featured member on a layout that is not a member URL.
- Image tiles for a member’s photos. Today the album block is titles and file links. `social-albums` remains the cover-tile particle.

## Done for a slice

- `npm run lint`
- The slice’s unit file green, and that file is on `test:unit`
- A new particle slice: `npm run modules:generate` and `npm run check:atomic`
- Social README matches the slice
- This file’s order table marks the slice Done
- Live-map open-work row names the next slice, or Done when H4 has landed

## Leave alone

- The posts wall, feed tabs, and composer.
- `social-albums`, and the Media **Albums on** switch.
- The builtin footer particle id `social`.
- A fixed handle in particle config, and per-section particle switches.
- Profiles field schema. Social does not copy the Details list.
- `/feed/people` directory rows.

## Chat

M1:

```text
Build only slice M1 of docs/project-context/docs/social-member-profile-action-plan.md.
```

M2:

```text
Build only slice M2 of docs/project-context/docs/social-member-profile-action-plan.md.
```

M3:

```text
Build only slice M3 of docs/project-context/docs/social-member-profile-action-plan.md.
```

H1:

```text
Build only slice H1 of docs/project-context/docs/social-member-profile-action-plan.md.
```

H2:

```text
Build only slice H2 of docs/project-context/docs/social-member-profile-action-plan.md.
```

H3:

```text
Build only slice H3 of docs/project-context/docs/social-member-profile-action-plan.md.
```

H4:

```text
Build only slice H4 of docs/project-context/docs/social-member-profile-action-plan.md.
```
