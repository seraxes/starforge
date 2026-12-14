---
kind: plan
last_verified: 2026-12-14
---
# Social must-have — következő kör

Az A1–C1 szeletek listája: [social-must-have-plan](./social-must-have-plan.md). Ez a fájl a kimaradt tételeket őrzi a következő körhöz. Nem mozgatja a [live map](./architecture-current.md) sorát. Egy szelet egy chat.

## Külön modul, prompt nélkül

- **Chat** (`product:chat`): 1:1 üzenet, valós idejű kézbesítés, csak ismerős írhat. Terv: [chat-pack-plan](./chat-pack-plan.md).
- **Notifications** (`product:notifications`): csengő, közösségi e-mail, felhasználónkénti csatorna.

## Szándékosan nincs az A1–C1 sorban

- Csoportmoderátor szerep.
- GDPR letöltés ZIP-ben, benne a Social adatokkal. A JSON letöltés megvan: `src/app/api/account/download/route.ts`.
- Csoport, oldal és esemény jelentése. A tag jelentése a B3.
- Reszponzív mobilnézet.
- Mentés és visszaállítás. A runbook: [backup-restore](../../ops/backup-restore.md).
- Új admin a felhasználókra, csoportokra és eseményekre. A kezelőfelületek megvannak: `/admin`, `/admin/social`, `/admin/events`.

## Benchmark nice-to-have és later

Reakciók, hashtag, szavazás, követés, oldalak, esemény RSVP, piactér, push, PWA, pontok, történetek, hívás, fizetős tagság. Egy részük már a fában van. Ez a kör nem nyitja meg őket.
