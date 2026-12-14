---
kind: plan
last_verified: 2026-12-14
---
# Social must-have rések

Forrás: [feature-benchmark](../../feature-benchmark.md), a táblázat **must-have** sora. A live map nyer: [architecture-current](./architecture-current.md). Ez a fájl nem írja át a sort. Social polish marad Active. Egy szelet egy chat.

A [social-qa-fix-plan](./social-qa-fix-plan.md) S1–S6 munkája párhuzamos marad. Azt nem építjük újra (megosztás kártya, ismerős gomb, csoportlista, nyelvváltó a Social navon, magyar share és csoportűrlap).

## Már megvan, nincs új szelet

- Regisztráció e-mail-címmel, elfelejtett jelszó és felhasználónév, jelszó minimum 8 karakter: `src/app/(frontend)/(public)/[locale]/register/register-form.tsx`, `src/core/auth/actions.ts`.
- E-mail-megerősítés Site Chrome kapcsoló, alapból kikapcsolva: `src/core/auth/email-verification-policy.ts`.
- Captcha a regisztráción és a jelszó-visszaállítón, ha a Site Settings bekapcsolja a Turnstile-t: `src/core/security/captcha`.
- Profilkép, borító, névjegy (Profiles + Forms), saját idővonal: `/feed/[handle]`, `social-header`.
- Ismerősök, tiltás, hírfolyam, poszt szerkesztés és törlés, komment és válasz, komment szerkesztés, @említés, megosztás, linkelőnézet, posztonkénti láthatóság, kép és videó, albumok.
- Csoport: kategória, `open` / `closed`, csatlakozási kérés, meghívó, owner és admin. A láthatóság típusa: `packages/module-social/src/groups.ts` (`GROUP_VISIBILITIES`).
- Jelentés posztra és történetre, moderációs sor, Social `bannedAt` és Core `sf_users.banned`.
- Fiókadatok letöltése JSON-ban és „Delete my account” (elrejtés, majd megőrzési várakozás): `src/app/api/account/download/route.ts`, `src/core/auth/account-data.ts`, `src/app/(frontend)/(public)/[locale]/account/security/account-security-panel.tsx`. A Social `exportOwnSocialRecord` a purge útvonalon van, a letöltés ma account + profil.
- Cookie-hozzájárulás: `product:consent`. Adatvédelmi URL mező a Site Chrome-ban.
- Admin áttekintő: `/admin`. Képátméretezés: sharp a Media pipeline-ban. Oldal szintű Open Graph: `src/core/content/metadata.ts`.
- Nyelvi gépezet és `locale-switcher` particle megvan. A Social feliratok nagy része még angol literál: azt az S5 viszi, szeletenként egy felület.

## Külön modul, nincs szelet ebben a tervben

- **Chat** (`product:chat`): 1:1 üzenet, valós idejű kézbesítés, ki írhat. Terv: [chat-pack-plan](./chat-pack-plan.md). Scaffold nincs. Amikor a live map leveszi a parkolásról, a „csak ismerős írhat” szabály arra a csomagra kerül (a mai chat-terv `everyone` / `followers` / `nobody`).
- **Notifications** (`product:notifications`): csengő és számláló, közösségi e-mail értesítés, felhasználónkénti választás, hogy mit és melyik csatornán kapjon. A kézbesítés a Core RealtimePort. A csomag a Social és a Chat ajtaját hívja, azok nem tárolnak értesítési sort. Scaffold nincs, amíg a live map nem ad neki helyet. Addig a Social a meglévő Email Manager triggereit tartja (`friend.requested`, `group.invited`, `group.announced`, `challenge.invited`). A regisztráció aktiválási emlékeztetője (A2) fióklevél, az Email Manageren megy, nem ebbe a csomagba.
- Csoport **moderátor** szerep nincs. Az admin kezeli a falat. Harmadik szerep csak külön döntésre.
- GDPR ZIP helyett a meglévő JSON letöltés marad. Egy későbbi, ide nem tartozó szelet teheti bele a Social export blokkot ugyanabba a fájlba.

## Szeletek

```mermaid
flowchart LR
  A1[A1 regisztracio]
  A2[A2 megerosito emlekezteto]
  B1[B1 hirfolyam lapozas]
  B2[B2 poszt Open Graph]
  B3[B3 tag jelentese]
  B4[B4 social kereses]
  B5[B5 csak meghivasos csoport]
  C1[C1 auth feliratok]
  A1 --> A2 --> B1 --> B2 --> B3 --> B4 --> B5 --> C1
```

Beillesztés bármely szelethez (N cseréje):

```
Build only slice N of docs/project-context/docs/social-must-have-plan.md.
Do not start the next slice.
Do not scaffold product:chat or product:notifications.
Add the success-path and failure-path tests named in the slice, and register them in test:unit when they live under src.
Run npm run lint and the checks the slice names.
Stop if a check fails. Do not weaken a check to pass it.
```

### A1 — Regisztráció: jelszó megerősítés, szabályszöveg, ÁSZF

A `src/app/(frontend)/(public)/[locale]/register/register-form.tsx` kap egy második jelszómezőt, a minimum 8 karaktert kiírja, és egy kötelező jelölőt az adatvédelmi oldalra. Az URL a Site Chrome meglévő privacy mezője. Üres URL mellett a jelölő nem jelenik meg, és a regisztráció a mai szabály szerint megy. A Captcha a meglévő Turnstile marad.

- Siker: a két jelszó egyezik, a jelölő be van pipálva, ha van privacy URL, a fiók létrejön.
- Hiba: eltérő jelszó vagy hiányzó pipa nem hoz létre felhasználót.

Ellenőrzés: `npm run lint`, a regisztrációs séma unit tesztje.

### A2 — Aktiválási emlékeztető

Csak ha `authRequireEmailVerification` be van kapcsolva. Egy Core job, az Email Manager triggerén, egyszer emlékeztet a még nem igazolt címekre. Kikapcsolt flag mellett a job nem küld levelet. Nincs második mailer.

- Siker: igazolatlan fiók, flag be, egy trigger.
- Hiba: már igazolt fiók, vagy flag ki: nulla küldés.

Ellenőrzés: `npm run lint`, a policy unit tesztje.

### B1 — Hírfolyam lapozás

A `listHomeFeedPosts` a `packages/module-social/src/feed-store.ts` fájlban ma egy `LIMIT`. Ugyanaz a láthatósági predikátum kap egy „a lista utolsó posztja után” kurzort. A kezdőlap egy tovább gombbal kéri a következő oldalt. A lapméret a meglévő `feedPageSize`.

- Siker: a második oldal a határ utáni, a néző számára látható posztokat adja.
- Hiba: a kurzor nem hoz vissza `only_me` vagy tiltott szerzőjű posztot.

Ellenőrzés: `npm run lint`, `feed-query` tesztek.

### B2 — Nyilvános poszt Open Graph

A `packages/module-social/src/public/SocialPostPermalinkPage.tsx` `generateMetadata` ma fix „Post” címet ad. Nyilvános, a vendég által látható posztnál cím, rövid leírás és kép a posztból, a Core metadata mintájára. Ismerősöknek szóló és csak-én posztnál általános cím, a törzs és a kép kimarad, `noindex`. Az oldalcím egyszer tartalmazza a site nevet.

- Siker: nyilvános poszt meta címe a törzs eleje.
- Hiba: `only_me` meta nem tartalmazza a törzset.

Ellenőrzés: `npm run lint`. Tiszta meta-függvény teszt, React render nélkül.

### B3 — Tag jelentése

A jelentés ma posztot vagy történetet követel (`src/modules/social/README.md`). Additív mező a `sf_social_reports` táblán: a sor vagy poszt, vagy történet, vagy tag. A meglévő `/admin/social/reports` sor kezeli. Nincs `product:reports`. Csoport és oldal jelentése kimarad.

- Siker: egy nyitott sor a jelentett tagra, a második jelzés ugyanazt a sort frissíti.
- Hiba: önjelentés és üres cél elutasítva, írás nélkül.

Ellenőrzés: `npm run lint`, `reports` tesztek, `npm run check:atomic` ha a séma vagy az ajtó változik.

### B4 — Keresés emberekre, csoportokra, posztokra

A Social saját keresője a feeden, a meglévő people, group és post olvasókon. Csak az, amit a néző `canViewPost` és a csoportszabály szerint láthat. A `product:search` továbbra is a közzétett oldalakat keresi. Nincs Elasticsearch és nincs második indexmotor.

- Siker: a néző megtalálja a látható nyilvános posztot és a nyílt csoportot.
- Hiba: az `only_me` poszt és a zárt csoport falának szövege kimarad a találatból.

Ellenőrzés: `npm run lint`, új decide teszt a Social csomagban, regisztrálva a `test:unit`-ban.

### B5 — Csak meghívásos csoport

A táblázat must-have-ja; az összefoglaló a csoportokat nice-to-have-ra tette. A kódban `open` és `closed` van, a meghívó státusz már létezik. Új láthatóság: idegen nem kérhet csatlakozást, csak a meghívó hoz tagot. A `closed` jóváhagyós útja változatlan.

- Siker: meghívott tag belép.
- Hiba: kérés meghívó nélkül elutasítva.

Ellenőrzés: `npm run lint`, `groups` tesztek.

### C1 — Belépési feliratok magyarul és angolul

A regisztráció, a belépés, az elfelejtett jelszó és a „Your data” blokk a Core üzenetcsomagjába kerül, `en` és `hu` párral. A Social felületeket az S5 viszi, azokat ez a szelet nem nyitja meg.

- Siker: `/hu/register` a magyar címkéket mutatja.
- Hiba: hiányzó `hu` kulcs a paritás tesztjén elbukik.

Ellenőrzés: `npm run lint`, üzenet-paritás.

## Kimarad ebből a tervből

A következő kör listája: [social-must-have-next](./social-must-have-next.md). Ez a fájl nem indítja azokat a szeleteket.
