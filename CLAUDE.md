# Hinweise für Claude

**Erster Schritt bei jeder Änderung** (Regel des Nutzers vom 2.1.2027): die Prüfliste durchgehen – `docs/pruefliste.md` im Repo
peBs-ha-assistent. Sind alle festen Regeln in dieser Karte enthalten und richtig umgesetzt, und stimmen die Hilfetexte hinter dem
Fragezeichen noch? Was fehlt oder falsch ist, gleich mit ändern und ihm danach sagen. Schnellprüfung (zeigt nur Abweichungen):
`python werkzeuge/karten_pruefen.py <Repo-Ordner>` im Repo peBs-ha-assistent.

## Versionsnummern und Releases

- Umbenannt am 28.12.2026: Das Repo hieß bis dahin `peBs-ha-youtube-serien`. GitHub leitet alte Adressen weiter; der Marketplace
  behält in Home Assistant Ordner, Domain und Karten-Adresse unverändert – dort heißt also nichts neu.
- Jede Änderung an `custom_components/` bekommt eine neue Nummer `x.y.z` (Fehler → z, Funktion → y, Umstellung → x), gleich in `manifest.json`, `const.py` und `frontend/pebs-youtube-serien-karte.js`.
- Nach dem Push auf `main` legt die Action „Release“ Tag und Release an; die Commit-Texte werden die Release-Notes (Betreff „x.y.z: Was ist neu“). Tags und Releases nicht von Hand anlegen.
- Installieren: auf das Release warten, im Marketplace `update_information` und `download`. Den Neustart nie selbst auslösen, sondern in die Neustart-Zentrale eintragen (`pebs_logs_auswertung.neustart`: vor der Installation `aktion: arbeite`, danach `aktion: wunsch`; Regel seit 29.12.2026).

## Prüfen

- `python -m pytest -q tests` (ohne Home Assistant, Attrappen in `tests/conftest.py`), `node --check` für die Karte.

## Aufbau

- `logik.py`: reine Logik – Links, Folgen, nächste Folge, `Sitzung` (Wiedergabe verfolgen).
- `quellen.py`: YouTube Data API v3. Bewusst nur die offizielle Schnittstelle, kein Auslesen der Webseite und kein Herunterladen von Ton oder Video (YouTube-Bedingungen).
- `texte.py`: Beschreibungen für die Suche in einer eigenen SQLite-Datei; `_texte_nachholen` ergänzt fehlende (50 je Abruf). Untertitel gibt die offizielle Schnittstelle nur dem Besitzer des Videos – deshalb keine Suche im gesprochenen Text.
- `kern.py`: Speicher, Dienste, Start am TV (`androidtv_remote`, `play_media` mit Link und `&t=`), Mitschreiben über die Cast-Entität desselben TV.
- Der TV meldet bei der YouTube-App keine Video-Kennung, nur Titel, Länge und Status. Deshalb `logik.passt` und `_andere_folge`. Springt der TV beim Start nicht zur Stelle, spult `_springen` einmal nach.
- `Sitzung.ziel` schützt die gespeicherte Stelle, solange der TV nach dem Start noch weiter vorn ist.
- `handy.py`: Wiedergabe in der YouTube-App auf Handy und Tablet (ab 1.21). Quelle ist der Sensor „Media session“ der Home-Assistant-App (`playback_position_`, `duration_`, `title_`, `playback_state_` + `com.google.android.youtube`, Zeiten in ms, fehlende Werte als Text „null“, keine Video-Kennung). Am 27.12.2026 am echten Handy geprüft: Die Stelle läuft bei jeder Messung mit, `command_update_sensors` liefert in wenigen Sekunden frische Werte. Solche Befehle zählen laut Doku der App nicht zum Tageslimit für Meldungen.
- `handy.py`, Regeln: Gespeichert wird nur Gemessenes, nie Geschätztes. Nach einem Neustart setzt Home Assistant den alten Wert wieder ein – als Messung zählt daher nur, was sich in Stelle oder Titel geändert hat (`roh`). Läuft dieselbe Folge am TV, gilt der TV. Von Hand Gesetztes gilt (`vergessen`). Mitgeschrieben wird nur von Geräten, die ausdrücklich gewählt sind (`daten["handys"]`), denn auch andere in der Familie haben die App.
- Folgenlisten können Tausende Einträge haben: Während der Wiedergabe geht nur `SIGNAL_STELLE` (laufende Stelle) an die Karte, die ganze Ansicht (`SIGNAL_NEU`) nur bei echten Änderungen.
- `daten` liefert nur die Übersicht, `serie` ein Abo mit Folgen; `nr` zeigt der Karte, ob sie die Folgen neu holen muss. Fertige Ansichten liegen in `_voll`: Wer Folgen, Stand oder Filter eines Abos ändert, muss es dort herausnehmen.
- „Nacheinander“ (`_reihe`, nur im Arbeitsspeicher): `_reihe_pruefen` stellt kurz vor Schluss einen Wecker auf das Ende der Folge. Der TV wird dabei nie eingeschaltet. `Sitzung.vorher` verhindert, dass ein gleich langes voriges Video für die neue Folge gehalten wird.
- „Nacheinander“ auf diesem Gerät ist nur ein Link (`ytReihe`, `watch_videos?video_ids=`, höchstens 50, ohne Startstelle, keine Rückmeldung); für alle Abos liefert `offen_alle` die Folgen. Als `<a>` lassen, damit die YouTube-App aufgeht.
- „Vorherige/Nächste“ (`_d_wechseln`): ohne Reihe der Nachbar in der Liste des Abos (`_nachbar`), in der Reihe über `verlauf`. Die Titel der Nachbarn stehen nur in `ansicht`, nicht in `SIGNAL_STELLE`.
- Ausschalten und Lautstärke ruft die Karte direkt bei `media_player` auf (`tv.start`, `tv.ton`).
- `in_allen` (Haken „Mitspielen“) gilt für die Reihe über alle Abos, die große Zahl in der Übersicht und `alle_gesehen` mit `alle`.
- Automatisch aktualisiert wird im Abstand `daten["minuten"]`, mindestens `_mindestens()` (Tageskontingent). Ohne neue Videos bleiben `_voll` und die gespeicherte Datei unberührt.
- Eigene Listen (`daten["listen"]`) merken sich je Video Abo, Titel, Datum und Länge; der Stand kommt immer aus dem Abo (`_videos`).
- Warteschlange (`daten["schlange"]`): läuft als Reihe mit der Kennung `SCHLANGE` durch dieselbe Technik wie „Nacheinander“. Beim Wechsel auf „gesehen“ nimmt `_stand_setzen` das Video heraus, `schlange_weg` ist der Papierkorb. `_d_abspielen` beendet sie nicht, sondern schiebt das Video dazwischen.
- Videos ohne Abo liegen in `daten["einzeln"]`, aufgebaut wie ein Abo, aber nie in der Übersicht. Wo auch diese gemeint sind: `_quelle` und `_alle` statt `_serie` und `daten["serien"]`.
- Ziehen in der Warteschlange (`_ziehen`): solange `_zieht` gilt, zeichnet die Karte nichts neu.
- Eigene YouTube-Playlists: `konto.py` meldet am Google-Konto an (`youtube.readonly`; Schreibrecht `youtube` erst, wenn man es eigens erlaubt). Client-Typ „Desktopanwendung“, denn Googles persönlicher Modus (ohne 7-Tage-Ablauf) bietet „Fernseher“ nicht an; die Zieladresse mit dem Code kopiert man von Hand in die Karte. Abrufe mit Konto nehmen das Token statt des Schlüssels. Alles dazu geht nur über Websocket-Befehle für Admins, denn es sind auch private Playlists.
- `aufraeumen.py`: Playlists zusammenführen als Auftrag im Hintergrund, der Neustart und leeres Tageskontingent übersteht. Vor jedem Anlauf gleicht er mit YouTube ab. Regeln, die bleiben müssen: Quelle erst löschen, wenn alle ihre Videos im Ziel stehen; vorher Sicherung auf die Platte; beim Umbenennen Beschreibung und Sprache mitschicken (YouTube leert sie sonst).
- `aufraeumen.py`, weitere Aufträge: `loeschen` (mehrere Playlists, je mit Sicherung) und `raus` (gelöschte und private Videos). `raus` nimmt nur heraus, was auch die Gegenprobe über `videos` nicht mehr kennt, und sperrt die Playlists nicht für anderes.
- Auftrag `videos` (angehakte Videos): Schlüssel `Kennung#nr`, weil ein Video mehrmals in einer Playlist stehen kann; `nr` zählt im geladenen Stand und rückt nach. Die Einträge bei YouTube werden nur beim ersten Anlauf bestimmt.
- Kanäle holen beim Aktualisieren nur neue Videos (`neue_folgen`), die ganze Liste etwa alle 1–2 Wochen (`ganz_am`) – schont das Tageskontingent.
- Karte: gemeinsame peBs-Bausteine (Position, Speichern, Aktualisieren, ✕, Markieren) unverändert aus den anderen Karten übernehmen. Neue Funktionen in `_erklaerungen` zugeklappt beschreiben.
- Der YouTube-Schlüssel geht nur über den Websocket-Befehl `schluessel` (Admins) und liegt in einem eigenen Store.

## Funktionen und Versionen

- 1.0 (24.12.2026) Grundgerüst: aus einem Link (Kanal, Playlist oder Video; bei einem Video beginnt die Serie dort) die Folgenliste, Start am TV, Weiterschauen. Gesehen ist eine Folge, wenn höchstens 5 % übrig sind (`fertig_ab`, mindestens 20 s, höchstens 90 s). Die Stelle wird alle `TAKT_SEKUNDEN` gespeichert; meldet der TV keine, wird sie aus der Laufzeit geschätzt und mit „ca.“ gezeigt.
- 1.0 Fernseher (`_tv`): ohne Einstellung der einzige aus „Android TV Remote“ zum Starten und der gleichnamige aus „Google Cast“ zum Lesen der Stelle. Mit der Fernbedienung gestartete Folgen erkennt `_erkennen`.
- 1.0 Nächste Folge (`serie_ansicht`): die zuletzt angefangene, sonst die erste offene nach der zuletzt gesehenen.
- 1.1 Sortieren über der Liste, je Abo gespeichert (`reihenfolge`): „Älteste zuerst“ (`datum`), „Neueste zuerst“ (`datum_neu`), bei Playlists auch deren eigene Reihenfolge; Kanäle kennen nur die nach Datum (`reihenfolge_fuer`). Umsortiert wird ohne neuen Abruf, dafür trägt jede Folge ihren `platz`.
- 1.1 Bei „Neueste zuerst“ ist die nächste Folge die neueste offene. Folgennummern, Serienstart und „bis hier gesehen“ zählen trotzdem immer ab der ältesten.
- 1.1 Je Liste bis zu 20.000 Videos (`MAX_SEITEN`). Vorher war bei 5.000 Schluss, dann fehlten bei großen Kanälen gerade die ältesten.
- 1.2 Übersicht als Einstieg: eine Zeile je Abo mit Bild des neuesten Videos, Suche, Sortierung A–Z (mit Buchstaben-Gruppen, Sonderzeichen am Anfang zählen nicht), neuestes Video, hinzugefügt (`_aboListe`). Ein Abo öffnet sich als eigene Ansicht, seine Einstellungen stehen dort im Zahnrad. „Aktualisieren“ gibt es für alle Abos (`GLEICHZEITIG` nebeneinander) und je Abo; das einzelne wartet nicht auf die anderen (`_eine_holen`).
- 1.2 „Alle als gesehen markieren“ (`alle_gesehen`) mit Rückfrage und `RUECKGAENGIG_MINUTEN` lang „Rückgängig“ (nur im Arbeitsspeicher, Neustart beendet es). 1.4 umgekehrt mit `ungesehen`, bewusst nur je Abo.
- 1.3 Blättern: oben im Abo links das vorherige, rechts das nächste, in der eingestellten Sortierung und Suche (`_nachbarn`). „Alle Abos“ führt an die Stelle der Liste zurück, an der man sie verlassen hat, wahlweise zum zuletzt angesehenen Abo (`_zurueckZurZeile`, Einstellung je Gerät).
- 1.4 Eigene Listen: „+“ neben jedem Video oder „Mehrere auswählen“ (`_auswahl`, `_fensterInhalt`). Nur in Home Assistant, unabhängig von den YouTube-Playlists.
- 1.4 Suche im Abo: Titel sofort in der Karte, Beschreibungen ab 3 Zeichen über den Websocket-Befehl `suche` (`_textSuche`), mit Fundstelle und Treffern unter den anderen Filtern (`_suchKopf`). Keine Suche im gesprochenen Text – der Nutzer ist damit einverstanden; Ersatz ist der Link zur Kanalsuche bei YouTube.
- 1.5 Filter „Alle“ (`_liste`, `_leiste`): Offenes und Gesehenes zusammen in der Sortierung des Abos, ohne Ausgelassenes. Nichtgesehenes trägt dort `.neu` (farbiger Hintergrund, Balken links) und `.marke` („Neu“, mit gespeicherter Stelle „Angefangen“), auch in eigenen Listen (`_zeile`).
- „Ausgelassen“ (`weg` in `logik.serie_ansicht`), Gründe in dieser Rangfolge: „von Hand“, „vor dem Serienstart“, „Short“ (Shorts-Liste des Kanals oder höchstens `SHORT_SEKUNDEN`), „Titelwort“. Zählt nirgends mit. Von Hand aufgenommen (`uebersprungen` = False) schlägt alle anderen Gründe. Seit 1.18.1 in der Karte erklärt; kommt ein Grund dazu, dort ergänzen.
- 1.6 „Nacheinander abspielen“, große Zahl neuer Videos, Abstand in Minuten · 1.7 Abos ohne „Mitspielen“ zählen oben nicht mit · 1.8 Zahl je Abo groß auf farbigem Feld, Zeile hinterlegt (1.10.1 etwas kleiner) · 1.9 Fernbedienung: TV aus, Lautstärke, stumm, vorherige/nächste Folge · 1.10 „Alle als gesehen markieren“ lässt Abos ohne „Mitspielen“ aus, im Abo selbst geht es weiter · 1.11 nacheinander auch auf diesem Gerät.
- Fernbedienung (`_laeuft`, `_ton`): sichtbar, solange der TV an ist. `tv.ton` ist das Gerät für die Lautstärke (Einstellung „Lautstärke regeln über“, leer: der TV selbst), weil der Ton oft aus einer Soundbar kommt. Bewusst nur − und + statt Schieberegler, damit ein Fehltipp nicht laut wird.
- Seit 1.6 außerdem: Dauer und Restdauer je Folge, Zeitpunkt der letzten Aktualisierung, Haken „Mitspielen“ und die Standardansicht: `daten["filter"]` (`FILTER` in `const.py`), gilt für alle Abos und Geräte, ändern nur Administratoren. In der Karte gilt sie, solange `_filterFrei` ist, also bis man im Abo selbst einen Filter antippt.
- Wünsche dazu, die bleiben: Bilder gesehener Folgen nicht abdunkeln – der farbige Hintergrund der neuen reicht. Die ungesehenen Videos in der Übersicht als Anzahl zeigen, nicht als eigenen Reiter.
- 1.12 Warteschlange (Tab „Warteschlange“) und Suche im Fenster „Hinzufügen“ · 1.13 eigene YouTube-Playlists anzeigen, suchen, doppelte finden · 1.14 zusammenführen, umbenennen, löschen, Sicherung · 1.15 mehrere löschen, nicht mehr Verfügbares entfernen · 1.16 einzelne Videos entfernen · 1.17 Zahlen bis zum Eintrag.
- 1.19 Übersicht nach ungesehenen Videos sortieren (`SORT_FOLGE`, `_aboListe`), ersetzt „Neuestes Video“: „Neuestes ungesehen“ (Schlüssel weiter `video`, damit die je Gerät gespeicherte Wahl gilt) und „Ältestes ungesehen“ (`alt`). Grundlage sind `offen_neu` und `offen_alt` aus `logik.serie_ansicht`, ohne Ausgelassenes. Die Zeile zeigt das Video, nach dem sortiert ist. Abos ohne offene Folge stehen am Ende unter „Alles gesehen“, dort das neueste Video zuerst. Gruppen und Reihenfolge seit 1.23 geändert, siehe dort.
- 1.21 Stelle vom Handy (`handy.py`, Karte `_handys` und `_handyWahl`): Auswahl unter Zahnrad → „Handys und Tablets“, Kasten „Läuft gerade auf …“ mit „Am Fernseher weiter“. Jede Minute Nachfrage, solange eine Folge läuft, nach einer Pause alle 5 Minuten, höchstens eine Stunde. Links „Auf diesem Gerät“ tragen `data-handy="Abo|Folge"` und stoßen über den Websocket-Befehl `handy` eine schnelle Suche an.
- 1.22 Startknöpfe (`_startKnoepfe`, auch in der Warteschlange): „Am Fernseher ab …“ und „Auf diesem Gerät ab …“ immer nebeneinander. Welcher vorn steht, gilt je Gerät (`_ort`, Zahnrad → „Abspielen auf“). Anlass: „Weiter ab 0:56“ nannte das Ziel nicht und öffnete den Fernseher.
- 1.23 Übersicht (28.12.2026, vom Nutzer aus Vorschlägen gewählt, weil ihn die reine Sortierung der Abos nicht überzeugte): „Einzelne Videos“ (`_aboSort` = `offen`, Websocket `offene`, höchstens `OFFENE_HOECHSTENS`, Karte `_offeneVideos`) ist bewusst eine Sortierung und kein eigener Reiter; es sind dieselben Videos wie in der großen Zahl. Reihenfolge der Abos in `_aboTeil`: Lieblings-Abos (`stern`), übrige, „Alles gesehen“ (zugeklappt, je Gerät gemerkt, bei Suche offen; Abos mit Fehler bleiben sichtbar). „Ältestes ungesehen“ gruppiert unter 30 Tagen nach Zeitraum statt nach Jahr. Einzeln Abgehaktes lässt sich zurücknehmen (`_einzeln_merken`), überschreibt aber nie ein „Alle als gesehen“. Ist die angetippte Zeile beim Zurückkehren zugeklappt, rückt die nächste an ihre Stelle (`_stelleMerken`).
- 1.24 Reiter „Serien“ neben „Abos“ (28.12.2026, Wunsch des Nutzers: die Gruppe „Serien“ unten in der Liste fand er nicht): `_tab` = `serien` zeigt die Abos ohne `in_allen`, „Abos“ nur noch die mit. `_imReiter` filtert, `_aboReiter(id)` nennt den Reiter eines Abos (beim Umschalten des Hakens wechselt es mit), `_aboSort` liest die Sortierung je Reiter (`_sort`; „Einzelne Videos“ nur bei „Abos“). `_serienChip` ist grau, weil diese Folgen im Menü nicht mitzählen. Mit `serie` in der Kartenkonfiguration gibt es keine Reiter.
- Anlass der Warteschlange: In der YouTube-App verschwindet „Als Nächstes“ beim Antippen eines anderen Videos, gilt nur auf einem Gerät und hält die Reihenfolge nicht zuverlässig. Anlass der Playlists: dort fehlen Suche und Sortierung, dadurch entstehen doppelte.
- Doppelte Playlists (`playlists_doppelt`): Name und Inhalt werden getrennt gruppiert, und beim Inhalt muss die kleinere mindestens halb so groß sein wie die größere. Sonst landen Themenlisten mit großen Sammellisten in einer Gruppe.
- Google-Zugang: „Persönlicher Modus“ nimmt nur ein neues Projekt („personal-mode-app“), nicht das mit dem YouTube-Schlüssel. Dort muss die YouTube Data API v3 eigens aktiviert werden. Kontingent 10.000 Punkte am Tag, jede Änderung kostet 50.

## Offene Ideen

- Eigene Android-App: Der Nutzer will abwarten (28.12.2026), nicht von selbst anfangen. Gedacht als APK nur für den eigenen Gebrauch, nicht im Store, mit Home Assistant als Datenbasis; die Integration bleibt. Bauen über GitHub Actions. Vorher mit einer kleinen Test-App klären, ob im eingebetteten Player trotz Premium Werbung läuft und ob er im Hintergrund spielt – beides vermutet, nicht geprüft.
- Podcast-Betrieb: Seit 1.21 kommt die Stelle vom Handy zurück; gespielt wird weiter in der YouTube-App. Noch nicht im Auto geprüft. Den Ton herunterzuladen ist nach den YouTube-Bedingungen nicht erlaubt.

## Öffentliches Repo

- Keine Schlüssel, Entitäten oder private Angaben des Nutzers in Code, Tests oder Commits.

## Zahlen vom Menü bis zum Eintrag (ab 1.17.0, Regel für alle peBs-Karten)

- Wunsch des Nutzers: Jede Zahl im Menü führt über Tab → Reiter der Karte → Bereich bis zum einzelnen Eintrag; auf jeder
  Ebene ergibt die Summe die Zahl darüber. Keine Zahl neben der Kartenüberschrift. Orange (`.g-zahl`) zählt im Menü mit,
  `.g-zahl.grau` ist nur eine Anzahl. Die Zahl links, am Tab und die Farben setzt „peBs Menü-Zahlen“
  (`www/peBs-menue-zahlen/peBs-menue-zahlen.js` in Home Assistant, Liste PUNKTE) – ändert sich hier, was zählt, dort mitziehen.
- Hier: `_neuChip` am Bereich „Abos“ und an jeder Gruppenüberschrift; die Zahl je Abo ist orange, wenn es mitzählt
  (`in_allen`), sonst grau.

## Weitere zeigen: Ansicht bleibt stehen (ab 1.17.1)

- Jeder Knopf, der Zeilen nachlädt („Weitere zeigen“, „Alle … zeigen“), bekommt das Attribut `data-pebs-weiter` (bei
  Umschaltern nur zugeklappt). `PebsPosition` hält dann fest, was über dem Knopf steht; die neuen Zeilen wachsen nach unten.

## Dubletten (Regel für alle peBs-Integrationen, festgelegt am 27.12.2026)

- Wunsch des Nutzers: Vor jedem automatischen Anlegen oder Übernehmen prüfen, ob es das schon gibt.
  - Sicher doppelt: das neue Exemplar von selbst weg, das ältere bleibt mit allem, was daran hängt. Nur eine Meldung
    „… war eine Dublette“ – keine Aufgabe, zählt nirgends mit –, mit „Zurückholen“, wo es geht.
  - Unsicher: eine Frage „Ist das doppelt?“ mit Ja und Nein und beiden Dokumenten bzw. Einträgen direkt darunter
    (nebeneinander, am Handy untereinander). Nur dann eine Aufgabe.
  - Anderes Datum, anderer Betrag, andere Nummer oder eine andere Person im Haushalt: kein Doppel, keine Frage.
- Dokumente (Paperless, Synology Drive) prüft und löscht nur peBs Assistent; hier geht es um die eigenen Einträge.
  Vorbild: Repo peBs-ha-assistent, `dubletten_logik.py`, `dubletten.py`, in der Karte `_dublettenHtml` und
  `_dubletteFrageHtml` (dort in der CLAUDE.md: „Dubletten ab“).
- Diese Regel ist hier nur festgehalten. Was es in dieser Integration schon gegen Doppeltes gibt, steht oben; bei der
  nächsten passenden Änderung angleichen. Verlangt eine Regel oben ausdrücklich ein OK vor dem Löschen, vorher fragen.

## Aktualisieren-Knopf und „Zuletzt aktualisiert“ (feste Regel für alle peBs-Karten, 27.12.2026)

- Jeder Knopf, der Daten neu holt, nutzt den gemeinsamen Baustein `PebsAktualisieren` (Attribut `data-pebs-ak`, unverändert
  aus den anderen Karten): Solange es läuft, dreht sich das ⟳; danach kurz ✓ (grün) oder rot mit dem Grund. Holt die
  Integration von selbst Daten, setzt die Karte `data-pebs-ak="laeuft"`.
- Beim Knopf steht immer `pebsStand(zeit)`: „Zuletzt aktualisiert: TT.MM.JJJJ, HH:MM Uhr“ – mit Datum, nicht „Stand“,
  „heute“ oder „vor 5 Min.“. `zeit` ist der letzte gelungene Abruf der Integration; lädt der Knopf nur die Ansicht neu,
  der Zeitpunkt dieses Ladens. Nach dem Aktualisieren muss dort die neue Zeit stehen.
- `pebsStand` steht direkt hinter `PebsAktualisieren` und ist in allen peBs-Karten gleich.

## Zugangs-Alarm (ab 1.20.0)

- `sensor.pebs_youtube_serien_naechste_folge` hat immer das Attribut `google_zugang` (`ok`, `abgelaufen`, `nicht eingerichtet`;
  Quelle: `Konto.zugang`). „abgelaufen“ = Client-ID noch gespeichert, aber Google hat das Token abgelehnt (`invalid_grant`).
- Darauf baut in Home Assistant der gemeinsame Zugangs-Alarm: `binary_sensor.pebs_zugang_youtube` → Handy-Meldung, die
  lauter wird, und Karte auf der Startseite. Beschreibung: `www/peBs-zugaenge/README.md` in Home Assistant. Attribut und
  Werte nicht umbenennen, ohne dort mitzuziehen.

## Zeitgeber erst nach dem Start (ab 1.20.1, gemeinsamer Baustein)

- `nach_start.py` ist in allen Integrationen mit diesem Baustein gleich (Änderungen überall mitziehen): `async_call_later`
  und `async_track_time_interval` von dort statt aus `homeassistant.helpers.event` nehmen – `tests/test_nach_start.py`
  prüft das. Die Zeit läuft erst ab dem fertigen Start. Grund: Home Assistant wartet am Ende des Starts auf alle
  angemeldeten Aufgaben, höchstens 5 Minuten; das Einlesen hielt den Start so lange auf. Auch der erste Lauf beim Start
  gehört dahin – kein `hass.async_create_task` in `async_start`.
  Eingebaut in (Stand 27.12.2026): Assistent, Kostenaufstellung, Versicherungen, Strom & Wasser, Gehaltsabrechnungen,
  Kontoauszüge, Krankenkassenleistungen, Diabetes-Live, Hausanalyse, Garantieablaufliste, Google Play, Laborwerte,
  Einkäufe, Update-Überwachung, Grundlast, YouTube-Serien, FRITZ!Box-Infos, BVB-Infos, Geräteverwaltung. Bewusst nicht:
  YourLoops und Medikamente (Alarme und Erinnerungen sollen nach einem Neustart nicht später kommen), Warmwasser und
  Aquarium (Steuerung), Logs-Auswertung (misst den Start selbst); Fahrtenbuch und Dawarich warten schon selbst mit
  `async_at_started`; die übrigen haben beim Start keine solche Aufgabe.

## Veröffentlichung: Lizenz, Haftungsausschluss, keine echten Daten

Das Repo ist öffentlich. Seit 6.12.2026 gilt (so für alle peBs-Repos festgelegt):

- Lizenz MIT (Datei `LICENSE`). Die README endet mit dem Abschnitt „Haftungsausschluss“ (privates Hobbyprojekt,
  kostenlos und ohne Gewähr, Nutzung auf eigene Gefahr, darunter eine englische Zeile) – beim Überarbeiten der
  README stehen lassen.
- Tests, Beispiele und Kommentare nur mit erfundenen Namen und Orten (z. B. „Musterstadt“): keine echten Namen,
  Adressen, Koordinaten, Kennzeichen, Vertrags- oder Versichertennummern, Zugangsdaten oder Messwerte.

## ✕ zum Leeren (gemeinsamer Baustein)

- Regel für alle peBs-Karten (Wunsch des Nutzers vom 8.12.2026): in jedem Eingabe- und Suchfeld ein ✕ zum Löschen des
  Eingetippten. `PebsLeeren` in `custom_components/pebs_youtube_serien/frontend/pebs-youtube-serien-karte.js` steht
  vor „Markieren und kopieren“ und ist in allen peBs-Karten mit Eingabefeldern gleich – Änderungen in allen Karten
  mitziehen; für neue Karten unverändert aus einer bestehenden nehmen. Eingebunden mit
  `PebsLeeren.anbinden(this.shadowRoot)` in `PebsYoutubeSerienKarte`. Neue Felder brauchen nichts: Der Baustein
  kennzeichnet sie selbst (MutationObserver, Attribut `data-pebs-x`).
- Verhalten: Steht etwas im Feld, zeigt es rechts ein ✕ – in Suchfeldern immer (`type="search"` oder „such“, „search“,
  „filter“ in Name, Klasse, Platzhalter bzw. `data-*` → `data-pebs-x="suche"`), in anderen Feldern nur mit Fokus, am
  Rechner auch beim Darüberfahren. Schmale Felder (unter 110 px, `data-pebs-x-eng`) bekommen ein kleineres ✕,
  mehrzeilige eins oben rechts (links vom Rollbalken). Tipp aufs ✕: Feld leer, `input` sofort, `change` beim Verlassen
  des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt war; ein nicht ausgewähltes Suchfeld bekommt dabei
  keinen Fokus (am Handy geht keine Tastatur auf). Strg+Z gleich danach holt den Text zurück.
- Technik: Das ✕ ist ein Hintergrundbild im Feld (kein zusätzliches Element, das Layout bleibt); der Tipp in seinen
  Bereich wird in der Capture-Phase der Wurzel abgefangen (`pointerdown`, `mousedown`, `click`). Felder ohne
  Platzhalter bekommen `placeholder=" "`, damit `:placeholder-shown` „leer“ erkennt. Seit 28.12.2026 (Version 1.22.1)
  prüft auch `mousedown` den Tipp, wenn kein `pointerdown` ankam – am Handy schluckt der Griff zum Vergrößern
  niedriger Textfelder (unten rechts, für Finger rund 30 px groß) sonst die Berührung, nur `mousedown` und `click`
  kommen an.
- Ohne ✕ bleiben Datum und Uhrzeit, Haken, Schieber und Dateiauswahl, schreibgeschützte Felder und Felder mit
  `data-pebs-x="aus"` – für Felder mit eigenem Knopf zum Leeren (hier keins).
- Erklärt zugeklappt unter „Video in einem Abo suchen“ (Punkt „✕ zum Leeren“, seit 1.22.2).

## Gemeinsame Bausteine (Stand 28.12.2026)

- `PebsPosition` ab 1.22.3 (28.12.2026) wieder gleich wie in allen peBs-Karten (aus peBs Einkäufe): fängt `wurzel.innerHTML = …` ab und hält die Höhe der Karte, bis die neue `ha-card` ihren Inhalt zeigt; beim Tippen gelten zuerst Elemente mit `data-…`/`id`, dann erst Klassen.

## Volle Breite (ab 1.25.0)

Regel des Nutzers (30.12.2026) für alle peBs-Karten: Die Karte nutzt immer die ganze Breite (100 %), passend zum Gerät.
Keine feste Höchstbreite (`max-width` in Pixeln) und kein `margin: 0 auto` am äußeren Rahmen der Karte (`:host`, `ha-card`,
äußerster Behälter). Begrenzt werden dürfen nur einzelne Teile im Inneren (Fenster, Hinweiszettel, Fließtext, einzelne Felder).
Im Dashboard steht eine Karte, die allein auf einer Ansicht ist, in einer Ansicht vom Typ `panel` – eine Abschnitts-Ansicht
(`sections`) begrenzt die Breite selbst. In der Karte zugeklappt erklärt („Volle Breite“).

## Fragezeichen und Zahnrad (ab 1.26.0, gemeinsamer Baustein `PebsLeiste`)

- Regel des Nutzers für alle peBs-Karten (30.12.2026, Muster: peBs FRITZ!Box-Infos 1.14.0): Erklärungen stehen nur hinter
  einem Fragezeichen, Einstellungen nur hinter einem Zahnrad – beide rechts außen in einer schmalen Zeile über der Karte.
  Nur die Zeichen öffnen (nicht die Zeile, kein Pfeil nach unten). Der Bereich geht direkt darunter auf: Erklärungen grün
  umrandet, Einstellungen blau (`#1976d2`), Kopf- und Fußzeile in der Rahmenfarbe mit Pfeil nach oben, beide schließen auf
  ganzer Breite. Abschnitte der Erklärungen als kräftige Balken: „Zu den Einstellungen“ (nur solange sie offen sind),
  „Zum Reiter …“ (nur der gerade offene Reiter – nicht überall dieselbe Hilfe), „Allgemein“.
- Baustein `PebsLeiste` (Block „Fragezeichen und Zahnrad (gleich in allen peBs-Karten)“, Vorlage: peBs-ha-update-ueberwachung (ab 1.3.0)) –
  unverändert übernehmen. Er hält Zeile und Bereiche in einem eigenen Knoten (`#pl`) und setzt ihn nach jedem Zeichnen an
  den Anfang des Schattenbaums: `PebsLeiste.zeichnen(this, { hilfe, einst, einstHilfe, geaendert, neu })` direkt nach
  dem Zeichnen, vor dem Anbinden der Klicks. Offen/zu: `PebsLeiste.offen(karte, name)`, `PebsLeiste.oeffnen(…)`.
- peBs Menü-Zahlen (ab 2.14.0): `pebsEinstellungenPlatz()` gibt `PebsLeiste.platz(this)` zurück – bei offenen
  Einstellungen `#pl-mz`, sonst `null`. Dort stehen die Schalter „Im Menü mitzählen“; Menü-Zahlen zeigt für die Karte kein
  eigenes Zahnrad mehr. Hat die Karte keine eigenen Einstellungen, zeigt sie das Zahnrad nur, wenn Menü-Zahlen nachfragt.
- In dieser Karte:
  - Die Ansicht „Einstellungen“ (`_tab === "einstellungen"`) gibt es nicht mehr: `_einstellungen()` steht im blauen Bereich (`_plZeichnen(s)`, `schonen: true`); `data-aktion="tab"` klappt ihn auf und zu, das Zahnrad in der Kopfzeile der Übersicht ist weg (das Zahnrad im Abo bleibt).
  - `_erklaerungen(nur)` liefert nur die Abschnitte mit den genannten Kennungen: je Ansicht (Übersicht: abos, reihe; Abo: alle, ausgelassen, suche, liste; schlange; playlists; listen) und „Allgemein“ (neu, ort, fernbedienung, aktualisieren, tv, geraet, auto).
  - Achtung Namensgleichheit: `PebsLeiste` legt seinen Zustand in `karte._pl` ab – die Playlist-Daten der Karte heißen deshalb seit 1.26.0 `this._ytPl`.
- Auf- und Zuklappen: gemeinsamer Baustein `PebsKlappen` (unverändert aus peBs News 1.10.0), eingebunden mit
  `PebsKlappen.anbinden(shadowRoot)` – Doppelpfeil rechts an jeder aufklappbaren Zeile, ganze Zeile antippbar, Zeile
  „Zuklappen“ am Ende; ausnehmen mit `data-pebs-klapp="aus"`. Keine eigene `summary::after`-Gestaltung in der Karte.
- Neue Erklärungen weiter mit `_hilfe(…)` im betroffenen Reiter schreiben – sie landen von selbst hinter dem Fragezeichen.
  Nicht wieder unten in den Reiter oder als eigenen Reiter „Hilfe“/„Einstellungen“ bauen.
- Geprüft am 30.12.2026 im Test-Browser (echtes Chrome mit nachgebautem Home Assistant: Fragezeichen, Reiterwechsel,
  Zuklappen, Platz für Menü-Zahlen übersteht das Neuzeichnen); im echten Home Assistant vom Nutzer noch nicht angesehen.

### Zeilenfarben im grünen und blauen Bereich (ab 1.26.1, Vorschlag – nur in dieser Karte)

- Im Baustein `PebsLeiste` (Stil): aufklappbare Zeilen (`#pl .pl details > summary`) sind hinterlegt – zugeklappt `--pl-zeile` (grau), aufgeklappt `--pl-zeile-offen` (26 % der Bereichsfarbe: hellgrün bzw. hellblau), dazu die Zeile „Zuklappen“ unten (`details[open]::after`) in derselben Farbe.
- In den Erklärungen reichen beide Zeilen über die ganze Breite des Bereichs (Rand −12 px).
- Stand 31.12.2026: Muster zum Ansehen; die anderen Karten haben noch den Baustein ohne diese Zeilen. Nach dem Urteil überall nachziehen.
- Ab 1.26.2 schmalere Zeilen: `summary` in den Erklärungen 4 px Abstand oben/unten, Zeile „Zuklappen“ 2 px (zusammen 24 px hoch).
- Ab 1.26.3 im blauen Bereich keine Trennlinien zwischen den Abschnitten (`#pl-einst-inhalt section` ohne Rand, `hr` ausgeblendet).
- Ab 1.26.4 Versionsnummer in der Kopfzeile: `PebsLeiste.zeichnen(…, { version: VERSION })` füllt `.pl-version` (links neben dem Pfeil) im grünen und im blauen Bereich; die Zeile „Version …“ am Ende von `_erklaerungen()` ist weg.
- Ab 1.26.5 im blauen Bereich kein Leerraum vor den Überschriften-Balken: `section` ohne Außen- und Innenabstand, `h3`/`h4` nur 6 px nach oben, die erste Überschrift direkt unter der Kopfzeile.

## Bilder groß ansehen (ab 1.27.0, gemeinsame Ansicht im peBs Assistenten)

- Wunsch des Nutzers vom 2.1.2027: auch Vorschaubilder und Kanalbilder mit zwei Fingern vergrößern und drucken. Die Karte tut dafür
  nichts: Der Assistent ab 1.124.0 hört auf allen Dashboards auf zwei Finger auf einem Bild (bzw. Strg + Mausrad) und öffnet es in
  seiner Ansicht; YouTube-Bilder holt er dort in der größten Fassung. Titel = `data-titel`, `alt` oder der fette Text der Zeile.
  Ein einzelner Tipp bleibt, wie er war. Soll ein Bild das nicht können: `data-pebs-kein-zoom`.
- Hier nur die Erklärung in der Hilfe. Videos laufen nicht in der Karte, deshalb gibt es hier keinen Video-Zoom (anders BVB-Infos).

## Aufklappen statt Springen, Doppelpfeil an jeder Zeile (ab 1.28.0)

- Regeln des Nutzers (2.1.2027) für alle peBs-Karten: (1) „So wenig wie möglich rumspringen“ – was er antippt, öffnet sich
  genau dort als aufklappender Bereich; springen darf nur der Weg in den Persönlichen Berater. (2) Jede aufklappbare Zeile
  hat rechts einen Doppelpfeil (kein einfacher Pfeil links – der sieht aus wie ein Haken), reagiert auf ganzer Breite und
  hat unten eine Zeile „Zuklappen“, ebenfalls auf ganzer Breite.
- Baustein `PebsKlappen` (Stand 02.01.2027, gleich in allen Karten) kann das auch für Bereiche mit eigenem Verfahren:
  `${PebsKlappen.kopf(offen)}` in die Zeile oben (`kopf(offen, true)` mit dem Wort „aufklappen“, `kopf(offen, false, true)`,
  wenn der Inhalt in derselben Zeile steckt), `${PebsKlappen.fuss('data-aktion="…"')}` ans Ende mit denselben data-Angaben,
  `${PebsKlappen.kopfKlein(offen)}` an kleine Knöpfe. Keine eigenen `mdi:chevron-up/down` mehr in solche Zeilen.
