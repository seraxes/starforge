# StarForge – funkció-összehasonlítás: Facebook és EasySocial

Készült: 2026. december 14. (budapesti idő)

**Cél:** összeszedni, milyen funkciók kellenek igazán egy közösségi (Facebook-szerű) oldalnak, és ezeket összevetni a Facebookkal és az EasySociallal (a StackIdeas Joomla-bővítményével, amely Facebook-klón).

**Jelmagyarázat**
- Facebook / EasySocial: **Igen** = van, **Részben** = csak bővítménnyel, korlátozottan vagy közvetett módon, **Nem** = nincs, **?** = a hivatalos forrásokból nem sikerült egyértelműen megállapítani.
- Hasznosság kis vagy közepes közösségnek: **must-have** = kötelező, **nice-to-have** = jó, ha van, **later** = későbbre halasztható.
- Az EasySocial dokumentációjának egy része csak előfizetőknek érhető el. Ahol ilyen oldalra kellett volna támaszkodni, ott a nyilvános funkciókörút (Tour), a blogbejegyzések vagy az alkalmazásbolt (Apps Directory) alapján döntöttem, és ezt jelzem.

---

## 1. Fiókok és regisztráció (onboarding)

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Regisztráció e-mail-címmel és/vagy felhasználónévvel | Alap regisztráció | Igen | Igen (bejelentkezés e-mail-címmel is) [JED] | must-have |
| E-mail-megerősítés és aktiválási emlékeztető | A cím valódiságának ellenőrzése, emlékeztető küldése a nem aktivált fiókoknak | Igen | Igen (EasySocial 4: automatikus aktiválási emlékeztető) [ES4] | must-have |
| Jelszószabályok, jelszó megerősítése, ÁSZF elfogadása | Biztonságos és jogilag rendben lévő regisztráció | Igen | Részben (Joomla-alapokra épül; ÁSZF mező egyéni mezőkkel megoldható) | must-have |
| Elfelejtett jelszó / felhasználónév | Visszaállító folyamat | Igen | Igen (külön menünézetek) [MV] | must-have |
| Testreszabható regisztrációs folyamat, több profiltípus | Lépésenkénti űrlap, profiltípusonként más mezőkkel | Részben | Igen (drag-and-drop munkafolyamat, 40+ egyéni mező, feltételes mezők) [TOUR] | nice-to-have |
| Közösségi bejelentkezés (Google, Facebook, Apple) | Gyors regisztráció külső fiókkal | Részben | Igen (5 szolgáltató: Facebook, Twitter, LinkedIn, Apple, Google) [ES4] | nice-to-have |
| Kétfaktoros / többfaktoros hitelesítés | Extra védelem a belépéshez | Igen | Igen (a Joomla MFA beállítható a profilszerkesztőből) [ES4011] | nice-to-have |
| Admin jóváhagyása a regisztrációhoz | Zárt közösséghez | Nem | Igen (jóváhagyásra váró felhasználók adminoldal) [DOCS-IDX] | nice-to-have (ha zárt a közösség) |
| Meghívókódos regisztráció | Csak meghívóval lehet belépni | Nem | Részben (Invitation Code alkalmazás) [APP-INV] | later |
| Vezetett első lépések (profilkép, érdeklődés, ismerősök javaslata) | Az új tag gyorsan „berendezkedik” | Igen | Részben (profilkitöltöttség modul/beállítás) [DOCS-IDX] | nice-to-have |

## 2. Profilok

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Profilkép és borítókép | A profil vizuális azonosítói | Igen | Igen (borítókép-kezelés, alapértelmezett borítók) [GDPR221] | must-have |
| Kezdőbetűs alapértelmezett profilkép | Ha nincs feltöltött kép | Nem (sziluett) | Igen (név alapú avatar) [TOUR] | nice-to-have |
| Bemutatkozás / Névjegy fül, egyéni mezők | Adatok a felhasználóról | Igen | Igen (Profile About nézet, egyéni mezők) [MV] | must-have |
| Idővonal a saját posztokkal | A profil posztjai | Igen | Igen [TOUR] | must-have |
| Rövid, beszédes profil-URL (/@nev) | Megosztható profilcím | Igen | Igen (rövid URL-ek) [DOCS-IDX] | nice-to-have |
| Hitelesített (verified) jelvény | Megbízható fiókok jelölése | Igen | Igen [TOUR], [GDPR221] | later |
| Profilkitöltöttség-jelző | Ösztönzi a profil kitöltését | Részben | Igen (Profile Completeness modul) [DOCS-IDX] | nice-to-have |
| Ki nézte meg a profilomat | Látogatásszámláló | Nem | Részben (alkalmazás) [APP-VISIT] | later |
| Profilértékelés / vélemények | Csillagos értékelés profilokról | Nem | Részben (User Reviews alkalmazás) [APP-UR] | later |

## 3. Kapcsolati háló (ismerősök, követés, tiltás)

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Ismerősök (kölcsönös kapcsolat kéréssel) | Ismerősi kérés és elfogadás | Igen | Igen (Friends nézet) [MV], [JED] | must-have |
| Követés (egyirányú) | Ismerősség nélkül is lehet követni valakit | Igen | Igen (Followers nézet) [MV] | nice-to-have |
| Tiltás (block) | A tiltott felhasználó nem lát, nem ír, nem üzen | Igen | ? (a nyilvános oldalakon nem találtam leírást) | must-have |
| Némítás / elrejtés („kevesebbet ebből”) | Posztok elrejtése tiltás nélkül | Igen | ? | nice-to-have |
| Ismerősjavaslatok („Emberek, akiket ismerhetsz”) | Közös ismerősök alapján | Igen | Részben (People Suggest, külső bővítmény) [APPDIR] | nice-to-have |
| Ismerőslisták / csoportosítás | Ismerősök listákba rendezése | Igen | ? | later |

## 4. Hírfolyam és posztok

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Hírfolyam (activity stream) | Az ismerősök, csoportok posztjai egy helyen | Igen | Igen [TOUR] | must-have |
| Poszt szerkesztése és törlése | Saját tartalom javítása | Igen | Igen (feltételezhető; csoportos törlés albumokban dokumentált) [TOUR] | must-have |
| Reakciók (nem csak lájk) | Like, Love, Haha, Wow, Sad, Angry | Igen | Igen (6 reakció: Like, Happy, Love, Angry, Wow, Sad) [TOUR] | nice-to-have |
| Kommentek és válaszok (szálak), komment szerkesztése | Beszélgetés a poszt alatt | Igen | Igen (válaszok, lapozás, vendégeknek is látható) [CMT] | must-have |
| Kép / GIF a kommentben | Gazdagabb kommentek | Igen | Igen (képcsatolás, GIPHY, hangulatjelek a kommentben) [CMT] | nice-to-have |
| @említések | Felhasználó megjelölése posztban vagy kommentben | Igen | Igen [TOUR] | must-have |
| #hashtagek | Témák szerinti kereshetőség | Igen | Igen [TOUR] | nice-to-have |
| Személyek megjelölése (tag) fotón vagy posztban | Értesítést kap a megjelölt | Igen | Igen (Tags, fotócímkézés) [TOUR] | nice-to-have |
| Megosztás / újraközlés (repost) | Poszt továbbadása az eredeti szerző feltüntetésével | Igen | Igen (Repost) [TOUR] | must-have |
| Szavazások (polls) | Kérdés válaszlehetőségekkel | Igen | Igen (interaktív szavazások; csoportokban, oldalakon, eseményeken is) [TOUR] | nice-to-have |
| Kép- és videófeltöltés a poszthoz, több kép, album | Médiatartalom | Igen | Igen (fotóalbumok, videó feltöltés vagy beágyazás) [TOUR] | must-have |
| GIF / emoji / hangulatjelek | Kifejezőbb posztok | Igen | Igen (emoji böngésző „:” beírására, GIF) [TOUR] | nice-to-have |
| Színes háttér szöveges posztokhoz | Látványosabb rövid posztok | Igen | Igen (Custom Backgrounds) [TOUR] | later |
| Linkelőnézet (Open Graph előnézet) | Megosztott link címmel, képpel, leírással | Igen | Igen (linkfeldolgozás, gyorsítótárazás) [LINKS] | must-have |
| Láthatóság posztonként (nyilvános / ismerősök / csak én) | Adatvédelem poszt szinten | Igen | Igen (posztonkénti adatvédelem, admin által beállított alapértékek) [TOUR] | must-have |
| Hírfolyam-szűrők (poszttípus szerint) | Csak fotók, csak videók stb. | Részben | Igen (Curated Stream Filters) [TOUR] | nice-to-have |
| Mentett posztok / könyvjelző | Későbbre elmentés | Igen | Részben (kedvenc albumok) [TOUR] | later |
| Poszt kitűzése a profil tetejére | Fontos poszt kiemelése | Igen | ? | later |
| Poszt fordítása | Más nyelvű poszt lefordítása | Igen | Részben (korábbi, mára elavult Bing fordítás) [BING] | later |
| Posztütemezés, piszkozat | Későbbi közzététel | Igen (oldalakon) | ? | later |
| Helymegjelölés | Hely hozzáadása a poszthoz | Igen | Igen (Google Maps, helyek) [TOUR] | later |

## 5. Csoportok

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Csoportok létrehozása, kategóriák | Közös érdeklődésű közösségek | Igen | Igen [GRP] | must-have |
| Nyílt / zárt / csak meghívással csoport | Láthatóság és csatlakozás szabályozása | Igen | Igen (Open, Closed, Invite Only) [GRP] | must-have |
| Tagság jóváhagyása, csoportadminok, moderátorok | A csoport kezelése | Igen | Igen (Memberships: függő tagok jóváhagyása) [TOUR] | must-have |
| Csoportos beszélgetések / fórum | Témák szerinti beszélgetés | Igen | Igen (Discussions) [TOUR] | nice-to-have |
| Közlemények, fájlmegosztás, csoportesemények | Csoporton belüli eszközök | Igen | Igen (Announcements, Files Sharing, Events) [TOUR] | nice-to-have |
| Feladatdelegálás | Feladatok kiosztása a tagoknak | Nem | Igen (Tasks Delegation) [TOUR] | later |
| E-mail-összefoglaló a csoportból | Napi/heti/havi digest | Részben | Igen (EasySocial 2.2) [GDPR221] | nice-to-have |
| Csoport automatikus jóváhagyása / adminmoderáció | Új csoportok ellenőrzése | Nem | Igen (függő csoportok, jóváhagyás be/ki) [DOCS-IDX] | nice-to-have |

## 6. Oldalak (Pages)

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Oldalak szervezeteknek, márkáknak, projekteknek | Külön „személyiség” a felhasználó mellett | Igen | Igen [TOUR] | nice-to-have |
| Posztolás az oldal nevében | Váltás személyes és oldal fiók között | Igen | Igen (Post Ownership) [TOUR] | nice-to-have |
| Oldalkövetés, vélemények és értékelések, nyitvatartás | Követők, csillagos értékelés | Igen | Igen (vélemények és nyitvatartás külön alkalmazással) [TOUR] | later |

## 7. Események

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Események létrehozása, kategóriák | Közösségi programok | Igen | Igen [EVT] | nice-to-have |
| RSVP (ott leszek / talán / nem) | Résztvevők számontartása | Igen | Igen (RSVP) [TOUR] | nice-to-have |
| Nyílt / zárt / csak meghívásos esemény | Láthatóság | Igen | Igen [EVT] | nice-to-have |
| Helyszín térképen | Térképes megjelenítés | Igen | Igen (Google Maps) [TOUR] | nice-to-have |
| Ismétlődő események | Rendszeres programok | Igen | Igen [JED] | later |
| Naptárba mentés | Export naptárba | Igen | Igen („Links with the user's calendar”) [JED] | later |
| Térképnézet az eseményekhez | Események térképen | Részben | ? (helyszolgáltatások beállításai vannak) [DOCS-IDX] | later |

## 8. Piactér (Marketplace)

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Apróhirdetések, kategóriák, egyéni mezők | Tagok közötti adásvétel | Igen | Igen (EasySocial 4, beépített) [MKT], [ES4] | nice-to-have (ha a projektnek van értelme) |
| Jogosultság kategóriánként | Ki hirdethet | Részben | Igen (ACL) [MKT] | later |
| Hirdetés közzététele a hírfolyamban | Hirdetés megjelenése a folyamban | Igen | Részben (külön megvásárolható alkalmazás) [MKT] | later |
| Üzenet az eladónak, „eladva” jelölés | Kapcsolatfelvétel | Igen | ? | nice-to-have |

## 9. Üzenetek és chat

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Privát üzenetek (1:1) | Személyes levelezés | Igen | Igen (Conversations) [TOUR] | must-have |
| Csoportos beszélgetés | Több résztvevős chat | Igen | Igen [TOUR] | nice-to-have |
| Valós idejű kézbesítés | Azonnali üzenetek | Igen | Igen (Real Time Messaging, ConverseKit) [TOUR] | must-have |
| „Éppen ír…” jelzés, olvasottság | Állapotjelzések | Igen | Részben (gépelés jelzése dokumentált) [CONV] | nice-to-have |
| Csatolmányok, GIF, emoji, helymegosztás | Gazdag üzenetek | Igen | Igen [CONV], [TOUR] | nice-to-have |
| Korlátozás: csak ismerősök írhatnak | Spam elleni védelem | Igen (üzenetkérések) | Igen (Allow Messaging Non Friends) [CONV] | must-have |
| Beszélgetések archiválása | Rendezés | Igen | Igen (Conversation Archives) [MV] | later |
| Tömeges üzenet az adminisztrátortól | Értesítés minden tagnak | Nem | Igen (Sending Mass Conversation) [DOCS-IDX] | later |
| Hang- és videóhívás | Valós idejű hívás | Igen | Nem (nem szerepel a forrásokban) | later |

## 10. Értesítések

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Értesítések az oldalon belül (csengő, számláló) | Azonnali visszajelzés | Igen | Igen (élő értesítések, számlálók) [NOTIF], [JED] | must-have |
| E-mail-értesítések | Ismerősi kérés, komment, esemény stb. | Igen | Igen, testreszabható sablonokkal [TOUR] | must-have |
| Értesítési beállítások felhasználónként | Mit és milyen csatornán kapjon | Igen | Igen (Edit Notifications) [MV] | must-have |
| Push értesítés (böngésző / mobil) | Értesítés akkor is, ha nincs nyitva az oldal | Igen | Részben (Web Push a OneSignal-lal; mobil push a natív apphoz) [APP-PUSH], [ESNAT] | nice-to-have |
| Összevont / összefoglaló e-mailek | Kevesebb levél | Igen | Részben (csoportos digest) [GDPR221] | nice-to-have |
| Admin közlemény (broadcast) | Az admin üzenete minden felhasználónak | Részben | Igen [BCAST] | nice-to-have |
| Régi értesítések automatikus törlése | Karbantartás | ? | Igen [NCLEAN] | later |

## 11. Keresés és felfedezés

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Keresés felhasználókra, csoportokra, posztokra | Alapkereső | Igen | Igen (Search nézet, keresési indexelés) [MV], [DOCS-IDX] | must-have |
| Részletes keresés mezők szerint | Szűrés profilmezők alapján | Részben | Igen (Advanced Search) [MV], [GDPR221] | nice-to-have |
| Hashtag-oldalak, felkapott témák | Trendek | Igen | Igen (#Hashtags) [TOUR] | nice-to-have |
| Felhasználói lista / tagok böngészése | Az összes tag áttekintése | Nem | Igen (Users nézet) [MV] | nice-to-have |
| Teljes szöveges keresőmotor | Gyors, releváns keresés | Igen | Részben (Elasticsearch alkalmazás) [APPDIR] | later |

## 12. Történetek (Stories) és videó

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| 24 órás történetek | Rövid életű tartalom | Igen | Nem (a forrásokban nem szerepel) | later |
| Videók feltöltése és beágyazása (YouTube stb.) | Videómegosztás | Igen | Igen (több szolgáltató, kategóriák) [TOUR] | nice-to-have |
| Rövid videók (Reels) | Függőleges rövid videók | Igen | Nem | later |
| Élő közvetítés | Live videó | Igen | Részben (Twitch beágyazás) [TOUR] | later |
| Hang / zene / lejátszási listák | Audiótartalom | Nem | Igen [TOUR] | later |

## 13. Játékosítás (gamification)

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Pontrendszer | Pontok aktivitásért (akár levonás is) | Nem | Igen (beépített) [TOUR], [PTS] | nice-to-have |
| Jelvények és teljesítmények | Jutalom meghatározott szabályok alapján | Részben | Igen (Achievements, tömeges kiosztás) [ACH], [TOUR] | nice-to-have |
| Ranglista (leaderboard) | A legaktívabb tagok listája | Nem | Igen (Leader Board nézet és modul) [MV] | later |
| Pontok története | Mikor, miért kapott pontot | Nem | Igen (Points History) [MV] | later |
| Profilszint feloldása pontokkal | Jutalom alapú szintlépés | Nem | Részben (Profile Unlocker alkalmazás) [APP-PU] | later |

## 14. Moderáció és biztonság

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Tartalom és felhasználó jelentése | A tagok jelezhetik a problémás tartalmat | Igen | Igen (felhasználó, poszt, csoport, oldal, esemény; vendég is jelenthet) [REP] | must-have |
| Moderációs sor / jelentések kezelése az adminban | A jelentések átnézése, tartalom elrejtése vagy törlése | Igen | Igen (Reports lista, közzététel visszavonása, törlés) [REP] | must-have |
| Frontend moderátorok (adminfelület nélkül) | Moderátorok kijelölése | Részben | Igen (EasySocial 3.0) [ES3] | nice-to-have |
| Captcha / spamvédelem a regisztrációnál | Botok kiszűrése | Igen | Igen (honeypot, reCAPTCHA, láthatatlan reCAPTCHA, CleanTalk, Akismet) [HONEY], [GDPR221], [TOUR] | must-have |
| Posztolási gyakoriság korlátozása | Flood ellen | Igen | Igen [TOUR] | nice-to-have |
| Tiltott szavak szűrése | Sértő kifejezések automatikus szűrése | Igen | ? (nyilvános forrásban nem találtam) | nice-to-have |
| Felhasználó felfüggesztése / kitiltása | Szabályszegők kizárása | Igen | Részben (Joomla felhasználókezelés; a részletek nem ellenőrizhetők) | must-have |
| GDPR: adatok letöltése (ZIP) | A felhasználó lekérheti az adatait | Igen | Igen (2.2 óta ZIP letöltés) [GDPR221] | must-have (EU) |
| GDPR: fiók és adatok törlése | A felhasználó törölheti magát | Igen | Igen [GDPR221] | must-have (EU) |
| Korhatár / korellenőrzés | Minimum életkor, figyelmeztetés | Igen | Részben (Age Verification alkalmazás: tartalomfigyelmeztetés) [APP-AGE] | nice-to-have (kötelező, ha kiskorúak is használhatják) |
| Zárt oldal (csak bejelentkezve látható) | Privát közösség | Nem | ? (van „Lock Down Mode” beállítás, de csak előfizetőknek olvasható) [DOCS-IDX] | later |
| Cookie-hozzájárulás, adatvédelmi tájékoztató | Jogi megfelelés | Igen | Részben (Joomla) | must-have (EU) |

## 15. Adminisztráció és analitika

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Admin áttekintő (dashboard) | A közösség állapotának áttekintése | Igen | Igen (Administrator Perks) [TOUR] | must-have |
| Felhasználók, csoportok, események kezelése | Kezelőfelületek | Igen | Igen [DOCS-IDX] | must-have |
| Tevékenységnapló | Ki mit csinált | Igen | Igen (Activity Logs, Joomla user actions log) [MV], [DOCS-IDX] | nice-to-have |
| E-mail-küldési sor és napló | A kiküldött levelek ellenőrzése | ? | Igen (Email Activities) [EMAIL] | nice-to-have |
| Statisztikák (aktív tagok, posztok, növekedés) | Használati adatok | Igen | Részben (profilstatisztika modul) [DOCS-IDX] | nice-to-have |
| Felhasználók importálása/exportálása (CSV) | Tömeges kezelés | Nem | Igen [DOCS-IDX] | later |
| Mentés és frissítés | Üzemeltetés | – | Igen [DOCS-IDX] | must-have (üzemeltetés) |

## 16. Bevételszerzés (monetizáció)

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Fizetős tagság / profilcsomagok | Előfizetésért több jogosultság | Nem (a felhasználóknak) | Részben (PayPlans integráció: a csomag alapján kap profiltípust a felhasználó) [PAYPLANS] | later |
| Hirdetések a hírfolyamban | Bannerek, AdSense | Igen | Igen (In-Stream Ads; AdSense alkalmazás) [TOUR], [APPDIR] | later |
| Támogatás / adomány | Közösségi finanszírozás | Igen | Részben (jGive integráció) [JED] | later |

## 17. Alkalmazások és bővíthetőség

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Bővítmény- / alkalmazásrendszer | Új funkciók hozzáadása | Igen (fejlesztői platform) | Igen (100+ alkalmazás az Apps Directoryban) [TOUR] | later |
| Integráció más rendszerekkel (blog, fórum, hírlevél) | Összekapcsolás | Részben | Igen (EasyBlog, EasyDiscuss, Kunena, Mailchimp stb.) [JED] | later |
| API külső fejlesztőknek | Saját kliens vagy integráció | Igen | Részben (REST API a natív mobilapphoz) [DOCS-IDX] | later |
| Megosztó gombok külső oldalakra | Tartalom visszahozása | Igen | Igen (Embed Buttons) [TOUR] | later |

## 18. Mobil és PWA

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Reszponzív, mobilbarát felület | Jó megjelenés telefonon | Igen | Igen (Mobile Ready, mobil websablon) [TOUR] | must-have |
| Telepíthető webapp (PWA), offline működés | Appként telepíthető | Részben | Nem (nem szerepel; natív app van) | nice-to-have |
| Natív mobilalkalmazás | iOS/Android app | Igen | Igen (EasySocial Native) [ESNAT] | later |

## 19. Többnyelvűség (i18n)

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Többnyelvű felület, nyelvi csomagok | Magyar és angol felület | Igen | Igen (Multilingual Support, nyelvi csomagok) [TOUR], [DOCS-IDX] | must-have (ha magyar a célközönség) |
| Nyelvváltó a felületen | A felhasználó választhat nyelvet | Igen | Részben (Joomla nyelvváltó) | must-have |
| Tartalom fordítása | Posztok fordítása | Igen | Részben (elavult Bing fordítás) [BING] | later |

## 20. Akadálymentesség

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Billentyűzetes kezelés, képernyőolvasó-támogatás, alt szövegek, kontraszt | WCAG-megfelelés | Igen (részben) | ? (a források nem említik) | nice-to-have |
| Feliratok videókhoz, alt szöveg képekhez | Médiatartalom akadálymentesítése | Igen | ? | later |

## 21. SEO és megosztás

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Open Graph / Twitter Card metaadatok | Szép előnézet, ha megosztják a linket | Igen | Részben (SEO beállítások a csoport-/eseménycímekhez) [DUP] | must-have |
| Beszédes URL-ek, sitemap, robots | Keresőbarát oldal | Igen | Igen (rövid URL-ek, SEO beállítások) [DOCS-IDX] | nice-to-have |
| Megosztás külső közösségi oldalakra | Tartalom terjesztése | Igen | Igen (Social Bookmarking / megosztás, e-mailben is) [SHARE] | nice-to-have |
| Nyilvános oldalak indexelése, privát tartalom kizárása | Adatvédelem és SEO egyensúlya | Igen | ? | nice-to-have |

## 22. Teljesítmény

| Funkció | Leírás | Facebook | EasySocial | Hasznosság |
|---|---|---|---|---|
| Képek átméretezése és optimalizálása | Gyorsabb betöltés | Igen | Igen (képoptimalizálás, átméretezés) [DOCS-IDX], [CMT] | must-have |
| Végtelen görgetés / lapozás a hírfolyamban | Folyamatos betöltés | Igen | Igen (Stream Pagination) [DOCS-IDX] | must-have |
| Hatékony élő frissítés (polling helyett SSE/WebSocket) | Kevesebb szerverterhelés | Igen | Igen (Server-Sent Events) [ES4] | nice-to-have |
| CDN / külső tárhely (S3) | Médiák gyors kiszolgálása | Igen | Igen (Amazon S3, CDN) [TOUR], [DOCS-IDX] | later |
| Linkelőnézetek gyorsítótárazása | Gyorsabb linkposztok | Igen | Igen [LINKS] | nice-to-have |
| Videó tömörítése / átkódolása | Lejátszható, kisebb videók | Igen | Igen (FFMpeg) [DOCS-IDX] | nice-to-have |

---

## Összefoglaló: a legfontosabb hiányok, amelyekre érdemes figyelni

**Must-have (ezek nélkül nem teljes egy közösségi oldal):**
regisztráció e-mail-megerősítéssel, jelszó-visszaállítás, profilkép/borítókép, ismerősök, tiltás, hírfolyam, kommentek válaszokkal, @említések, megosztás, linkelőnézet, posztonkénti láthatóság, poszt szerkesztése/törlése, kép- és videófeltöltés, privát üzenetek valós időben, értesítések az oldalon és e-mailben (beállíthatóan), keresés, jelentés és moderációs sor, captcha/spamvédelem, felfüggesztés, GDPR adatletöltés és -törlés, reszponzív mobil nézet, többnyelvűség nyelvváltóval, Open Graph, képoptimalizálás.

**Nice-to-have:** reakciók, hashtagek, szavazások, csoportok, események RSVP-vel, piactér, oldalak, követés, push értesítések, PWA, pontok és jelvények, akadálymentesség.

**Later:** történetek, Reels, élő közvetítés, hívások, fizetős tagság, hirdetések, natív app, ranglista.

**A StarForge eddigi nyilvános átnézéséből ismert hiányosságok, amelyek ide kapcsolódnak:** a látogatóknak is látszó fejlesztői sáv; belső fejlesztői szövegek a regisztrációs, belépési és jelszó-visszaállító oldalon; nincs nyelvváltó (a /hu oldalon is angol a tartalom); a kezdőlapon sablonszöveg; 404-es hiba egy szkriptre (valószínűleg service worker, ami a PWA-t érinti); a regisztrációnál nincs jelszószabály-tájékoztató, jelszó-megerősítés, ÁSZF-elfogadás és captcha; dupla „Starforge” az oldalcímekben.

---

## Források (EasySocial, StackIdeas)

- [TOUR] Funkciókörút: https://stackideas.com/easysocial/tour
- [JED] Joomla Extension Directory, EasySocial: https://extensions.joomla.org/extension/easysocial/
- [DOCS-IDX] EasySocial dokumentáció, tartalomjegyzék: https://stackideas.com/docs/easysocial
- [MV] Menünézetek (Leader Board, Followers, Friends, Points History stb.): https://stackideas.com/docs/easysocial/administrators/menu-views/menu-views
- [CMT] Kommentbeállítások: https://stackideas.com/docs/easysocial/administrators/configuration/comments-settings
- [CONV] Beszélgetésbeállítások: https://stackideas.com/docs/easysocial/administrators/configuration/conversations-settings
- [LINKS] Linkfeldolgozás a posztokban: https://stackideas.com/docs/easysocial/administrators/configuration/story-links-parsing-behavior
- [NOTIF] Értesítési beállítások: https://stackideas.com/docs/easysocial/administrators/configuration/notification-settings
- [NCLEAN] Értesítések automatikus törlése: https://stackideas.com/docs/easysocial/administrators/configuration/notification-automated-cleanup
- [BCAST] Admin közlemények: https://stackideas.com/docs/easysocial/administrators/configuration/administrator-broadcasting
- [EMAIL] E-mail-küldési sor: https://stackideas.com/docs/easysocial/administrators/email-activities/email-activities
- [REP] Jelentések: https://stackideas.com/docs/easysocial/administrators/reporting/reporting
- [HONEY] Honeypot spamvédelem: https://stackideas.com/docs/easysocial/administrators/configuration/honeypot-antispam
- [GRP] Csoportok: https://stackideas.com/docs/easysocial/administrators/groups/introduction
- [EVT] Események: https://stackideas.com/docs/easysocial/administrators/events/introduction
- [MKT] Piactér: https://stackideas.com/docs/easysocial/administrators/marketplaces/marketplaces és https://stackideas.com/docs/easysocial/administrators/marketplaces/configuration
- [PTS] Pontok: https://stackideas.com/docs/easysocial/administrators/points/points
- [ACH] Teljesítmények: https://stackideas.com/docs/easysocial/administrators/achievements/achievements és https://stackideas.com/docs/easysocial/administrators/achievements/available-achievements
- [BING] Posztfordítás (elavult): https://stackideas.com/docs/easysocial/administrators/social-integrations/bing-translation-configuration
- [SHARE] Megosztás: https://stackideas.com/docs/easysocial/administrators/configuration/social-bookmarking
- [DUP] SEO, csoportcímek: https://stackideas.com/docs/easysocial/administrators/configuration/clusters-duplicate-title
- [GDPR221] EasySocial 2.2.1 (GDPR, digest, reCAPTCHA, verified): https://stackideas.com/blog/easysocial-2-2-1-released
- [ES3] EasySocial 3.0 Beta (frontend moderátorok stb.): https://stackideas.com/blog/easysocial3-beta-released
- [ES4] EasySocial 4.0 Beta (piactér, Google belépés, SSE, aktiválási emlékeztető): https://stackideas.com/blog/easysocial-40-beta-released
- [ES4011] EasySocial 4.0.11 (többfaktoros hitelesítés): https://stackideas.com/blog/easysocial-4-0-11-released
- [PAYPLANS] Tagsági klub EasySocial + PayPlans: https://stackideas.com/blog/create-your-own-membership-club-with-easysocial-payplans
- [ESNAT] Natív mobilapp, push: https://stackideas.com/docs/esnative/administrators/welcome/installing-mobile-push-notifications-app
- [APPDIR] Alkalmazásbolt: https://stackideas.com/apps
- [APP-PU] Profile Unlocker: https://stackideas.com/apps/item/3364-profile-unlocker
- [APP-PUSH] Web Push Notifications: https://stackideas.com/apps/item/3355-web-push-notifications
- [APP-INV] Invitation Code: https://stackideas.com/apps/item/3449-invitation-code
- [APP-AGE] Age Verification: https://stackideas.com/apps/item/3414-age-verification
- [APP-VISIT] Who Visited My Profile: https://stackideas.com/apps/item/1986-who-visited-my-profile
- [APP-UR] User Reviews: https://stackideas.com/apps/item/3459-user-reviews

A Facebook-oszlop a Facebook általánosan ismert funkciói alapján készült, külön forrás nélkül.
