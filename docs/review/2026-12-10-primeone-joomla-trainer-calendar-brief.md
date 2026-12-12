---
kind: handoff
audience: PrimeOne Joomla agent (com_primeone_drivers)
source: Starforge decision 2026-12-10-onboarding-trainer-identity
last_verified: 2026-12-10
---

# Brief — PrimeOne Joomla: oktatófutár naptár + event kötés

Másold ezt **egészben** a Joomla PrimeOne agentnek. Ugyanez a modell Starforge Onboardingban is készül (`product:onboarding`). A Joomla a jelenlegi élő rendszer; Starforge a célarchitektúra. **Ne** a publikus Events / ticket naptárt használd. **Ne** a Fleet műszaknaptárba tedd a betanulót.

---

## Cél (egy mondat)

A **mi sofőrjeink** közül akik `is_trainer`, azokra rá lehet osztani betanulót egy **Trainer Manager naptárban**; a beosztás a **driver event** (ride-along / training day / hasonló) megerősítéséhez kötődik. Külső oktató (nem a mi sofőrünk) csak az eventen név+telefon, **nincs** naptársor.

---

## Fogalmak

| Fogalom | Jelentés |
| --- | --- |
| **Mi oktatófutárunk** | Aktív / saját sofőr, `#__primeone_driver_profile.is_trainer = 1` (vagy ekvivalens). Core/Joomla user id. |
| **Betanuló** | A személy, akin az event van (driver event `user_id`). |
| **Trainer calendar** | Site Trainer Manager: oktató × nap × max 3 slot. |
| **Training reports** | Betanítási jelentések listája (külön nézet). |
| **Külső oktató** | Nem a mi sofőrünk — csak event courier name/phone. |

---

## Igazság (ne legyen duplikáció)

1. **Belső oktató igazsága** = sofőr profil `is_trainer` + Joomla user id.  
   **Ne** tarts párhuzamos „trainer people” sort a mi sofőreinkről (name/phone + optional link), ha már van fiókjuk. A `#__primeone_trainer_people` / instructors katalógus **ne** legyen a naptár forrása a belső oktatókra.
2. **Naptár sor** = `#__primeone_trainer_assignments` (vagy meglévő TrainerManager slot tábla): `instructor_user_id`, dátum, slot index 1–3, trainee, hely, `trainee_user_id`, kind, status.  
   Slotot **csak** `is_trainer` sofőrre szabad írni.
3. **Event** = `#__primeone_driver_events` (vagy meglévő event tábla):
   - **Belső:** tárold az `instructor_user_id`-t (új oszlop, ha nincs). Név/telefon a confirm mailhez a user + profilból jön — **ne** másold be courier mezőkbe.
   - **Külső:** `instructor_user_id` üres; marad a meglévő courier name / phone (és cím/hely az eventen). Nincs assignment sor.
4. **Kötés:** assignment ↔ event. Adj `event_id`-t az assignmentre (és/vagy `assignment_id` az eventre). Egy aktív event → legfeljebb egy aktív slot. Event törlés / külsőre váltás → slot cancel + unlink.

---

## UX

1. **Trainer Manager naptár** és **Training reports** = **két külön nézet** (most nem kötelező side-by-side dashboard).
2. **Kötelező oda-vissza link** a két nézet között (Reports → Calendar, Calendar → Reports).
3. Naptárban csak a `is_trainer` sofőrök jelennek meg oszlopként / listaként.
4. Event kártyán (drivers person / event confirm):
   - Választó: **Our trainer** (is_trainer sofőrök) **vagy** **External** (szabad név + telefon).
   - Internal + dátum mentéskor → create/update assignment a naptárban.
   - External mentéskor → nincs assignment; korábbi kötött slot cancel/unlink.
5. **Következő külön lépés (ne ebben a slice-ban kötelező):** a **betekintő / ride-along** event típus legyen **kikapcsolható** (catalog deactivate), anélkül hogy a meglévő kártyákat törölnéd. Starforge-ban ez a következő drivers/onboarding lépés.

---

## Viselkedési szabályok

| Művelet | Elvárt |
| --- | --- |
| Slot create/update nem-trainer instructorral | **Refuse** |
| Event internal instructor + event_date | Sync assignment (trainee = event user, date/time/location az eventből) |
| Event internal, de nincs dátum | Ne hozz létre slotot; ha volt kötött slot → clear/cancel |
| Event external | Clear kötött slot; courier name/phone megmarad |
| Event delete | Clear/cancel kötött slot |
| Oktató napján már 3 slot | Refuse új slot (max 3) |
| Confirm mail | Internal: trainer name/phone user+profile-ból. External: courier mezőkből |

---

## Joomla érintett felületek (inventory)

- Trainer Manager calendar: `tmpl/trainermanager/`, `TrainerManagerService`, `#__primeone_trainer_assignments`
- Instructors / trainer people: `#__primeone_instructors`, `#__primeone_trainer_people` — **demote** belső igazságként
- `is_trainer`: `#__primeone_driver_profile.is_trainer` (Active Drivers / profile save)
- Driver events: `#__primeone_driver_events` + confirm mails (`ridealong_email_*`, stb.)
- Training reports: `#__primeone_driver_training` — külön lista, link a naptárhoz

---

## Explicit non-goals

- Nem OS Events / nem publikus jegyelt naptár
- Nem Fleet shift cellába rakni a betanulót
- Nem új „training” komponens — marad `com_primeone_drivers` Training / Trainer Manager
- Nem másold a sofőr nevét/telefonját második „trainer people” fiókká, ha van user id

---

## Done when (Joomla)

1. Active Drivers / profil: `is_trainer` bekapcsolt sofőr megjelenik a Trainer Manager naptár oktatói között.
2. Eventen internal trainer + dátum → assignment a naptárban, `event_id` kötéssel.
3. Eventen external name/phone → nincs naptársor; továbbra is menthető / kiválasztható.
4. Reports és Calendar külön nézet + kölcsönös link.
5. Non-trainer instructorra slot/event internal assign **elutasítva**.
6. (Későbbi ticket:) ride-along / betekintő típus deactivate a katalógusban.

---

## Starforge párhuzam (referencia, ne keverd a Joomla kódba)

- Decision: `docs/project-context/docs/decisions/2026-12-10-onboarding-trainer-identity.md`
- Tables: `sf_onboarding_identity_facts.trainer`, `sf_onboarding_events.instructor_user_id`, `sf_onboarding_trainer_slots.event_id`
- Admin: `/admin/onboarding/training` (reports) + calendar subview, cross-links
- Pack: `product:onboarding` — nem Fleet, nem `product:events`
