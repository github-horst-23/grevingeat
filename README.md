# GrevingEat

Rezepte sammeln, gemeinsam kochen und benötigte Zutaten direkt auf die Einkaufsliste setzen. GrevingEat ist eine installierbare Web-App (PWA) für Smartphone, Tablet und Computer.

**[GrevingEat öffnen](https://github-horst-23.github.io/grevingeat/)** · **[GrevingShop öffnen](https://github-horst-23.github.io/grevingshop/)**

## Funktionen

- **Gemeinsame Rezeptsammlung:** Alle vier freigeschalteten Konten verwenden dieselben Rezepte und Favoriten. Jedes dieser Konten kann sämtliche gemeinsamen Rezepte hinzufügen, bearbeiten und löschen.
- **Kategorien und Suche:** Rezepte werden nach Kategorien gruppiert und innerhalb der Kategorien alphabetisch angezeigt. Suche und Kategorieauswahl helfen beim Finden.
- **Rezepte importieren:** Rezepte manuell erfassen, von einem Link übernehmen oder aus Fotos und Scans importieren. Importierte Angaben lassen sich vor dem Speichern prüfen und bearbeiten.
- **Portionen anpassen:** Numerische Zutatenmengen werden auf die gewählte Portionszahl umgerechnet. Freitext wie „nach Geschmack“ bleibt erhalten.
- **Kochmodus:** Zutaten beim Kochen abhaken und das Display nach Möglichkeit eingeschaltet lassen.
- **An GrevingShop übertragen:** Im Rezept gezielt Zutaten auswählen und mit den angezeigten Mengen zu einer zugänglichen Einkaufsliste hinzufügen.
- **Persönliche Darstellung:** Neun Farbschemata, helles oder dunkles Design, Schriftgröße, Darstellungsdichte und Startbereich wählen.
- **Mobile Bedienung:** Die Darstellung berücksichtigt schmale Bildschirme, lange Rezeptnamen und größere Schrift, insbesondere auf dem Samsung Galaxy S24 FE.

## Anmeldung und Synchronisierung

Die Anmeldung erfolgt unter **Settings** mit einem bereits freigeschalteten Konto. Sie bleibt ab dem Login für **30 Tage auf dem jeweiligen Gerät** gespeichert. Abmelden, eine widerrufene Sitzung oder der Ablauf dieser Frist erfordern eine erneute Anmeldung.

Beim App-Start wird die gemeinsame Rezeptsammlung automatisch synchronisiert. Über den **Sync-Button in der Kopfzeile** können Änderungen anderer Konten erneut geladen werden. Bei gleichzeitiger Bearbeitung desselben Rezepts gilt der zuletzt gespeicherte Stand.

Das Kontokästchen oben links zeigt den **Anfangsbuchstaben des Vornamens**. Der Name stammt aus den Kontodaten oder dem eigenen GrevingFit-Profil, niemals aus der E-Mail-Adresse. Fehlt der Vorname, lässt er sich unter Settings für dieses Konto auf dem Gerät hinterlegen. Ohne Anmeldung erscheint **„?“**. Hintergrund und Schriftfarbe des Kästchens folgen dem gewählten Farbschema.

### Farbschema auf mehreren Geräten

Nach **„Einstellungen übernehmen“** wird das Farbschema für das angemeldete Konto gespeichert. Andere Instanzen desselben Kontos übernehmen es beim Start, beim manuellen Sync, bei Rückkehr zur App und bei sichtbarer App durch einen Abgleich alle 30 Sekunden.

Offline gewählte Farben bleiben kontogebunden vorgemerkt und werden bei erneuter Verbindung übertragen. Bei konkurrierenden Änderungen gilt die zuletzt am Server angekommene Auswahl. Die übrigen Darstellungseinstellungen bleiben gerätebezogen.

### Nutzung ohne Anmeldung

Ohne Anmeldung bleibt die Rezeptsammlung lokal in diesem Browserprofil. Lokale Rezepte werden beim Anmelden nicht automatisch in die gemeinsame Sammlung kopiert. Nach vollständigem Laden der App lässt sich die lokale Sammlung auch offline verwenden.

Cloud-Rezepte werden derzeit nicht dauerhaft offline gespeichert. Onlineimporte und die Übertragung an GrevingShop benötigen eine Verbindung und eine Anmeldung mit den passenden Zugriffsrechten.

## Zutaten an GrevingShop übertragen

1. Ein Rezept öffnen und die gewünschte Portionszahl einstellen.
2. **„Zutaten nach GrevingShop übertragen“** wählen.
3. Die tatsächlich benötigten Zutaten markieren. Die Koch-Häkchen sind davon unabhängig.
4. Eine aktive, für das Konto zugängliche Einkaufsliste auswählen und **„Übertragen“** bestätigen.
5. GrevingShop öffnen und die gewählte Liste bei Bedarf synchronisieren.

Die Zutaten werden als neue offene Artikel mit Menge und Rezeptverweis angelegt. Bereits vorhandene Artikel werden weder verändert noch automatisch zusammengeführt. Private Listen bleiben durch die bestehenden GrevingShop-Zugriffsregeln geschützt.

## Als App installieren

Die [App-Adresse](https://github-horst-23.github.io/grevingeat/) im Browser öffnen und dessen Funktion **„App installieren“** oder **„Zum Home-Bildschirm“** verwenden. Die angebotene Bezeichnung hängt vom Browser und Gerät ab.

Der Kochmodus kann das Display nur eingeschaltet halten, soweit Browser, Betriebssystem und Energiespareinstellungen dies zulassen.

## App-Updates

Neue Versionen werden über ein **Banner am oberen Rand unter der Kopfzeile** angeboten:

- **Jetzt aktualisieren:** Die neue Version laden. Bei einem offenen Rezeptformular wird vorher das Verwerfen ungespeicherter Eingaben bestätigt.
- **Später:** Weiterarbeiten und das Update später über die Schaltfläche im Kopfbereich öffnen.

Die App wird dabei nicht abgedunkelt. Während Speichern, Import oder Einkaufsübertragung läuft, muss die Aktion zunächst abgeschlossen werden.

## Hosting und Einrichtung

**GitHub Pages** liefert die statischen App-Dateien aus. **Supabase** übernimmt Anmeldung, die gemeinsame Cloud-Sammlung und die Edge Function `grevingeat-import` für Onlineimporte.

Für eine neue Installation werden benötigt:

1. Die öffentlichen Verbindungsangaben in `supabase-config.js`.
2. Die GrevingEat-Tabellen und Zugriffsregeln aus `supabase-setup.sql` sowie die Freischaltung der vier vorhandenen Konten.
3. Die Edge Function `grevingeat-import` mit ihren serverseitigen Einstellungen. Fotoimporte und Rezeptseiten ohne verwertbare strukturierte Daten benötigen einen serverseitigen Gemini-API-Schlüssel.
4. GitHub Pages mit Veröffentlichung aus dem Repository-Stamm.

SQL, Funktionsquellen und die ausführliche Einrichtungsanleitung `DEPLOYMENT.md` liegen im vollständigen Entwicklungsordner und gehören nicht zum App-Upload-Paket. Ein bereits eingerichtetes Projekt benötigt für normale App-Updates kein erneutes SQL-Setup. Für Farbschema-Synchronisierung und GrevingShop-Übertragung ist kein zusätzliches SQL erforderlich.

Änderungen am gemeinsam mit GrevingFit und GrevingShop verwendeten Supabase-Projekt erfolgen nur nach ausdrücklicher Freigabe. Private Schlüssel, Passwörter, Tokens und echte Benutzerdaten gehören nicht ins Repository. Der für den Browser vorgesehene Publishable Key ersetzt keine Zugriffskontrolle: Die gemeinsame Sammlung wird durch Anmeldung, Mitgliedschaft und Row Level Security geschützt.

## GitHub-Version aktualisieren

1. `GrevingEat.zip` entpacken.
2. Alle enthaltenen Dateien direkt in den **Stamm dieses Repositorys** hochladen beziehungsweise ersetzen – einschließlich neuer JavaScript-Module und `sw.js` aus demselben Paket.
3. Die bestehende GitHub-Pages-Konfiguration beibehalten. Für den direkten Upload ist als Veröffentlichungsquelle der Branch `main` mit Ordner `/(root)` vorgesehen.
4. Nach der Veröffentlichung das Update in der App bestätigen.

Das ZIP enthält ausschließlich die benötigten App-Dateien, ohne umschließenden Ordner. Weder das ZIP selbst noch ein zusätzlicher `public`-Ordner wird als Website hochgeladen. Diese `README.md` kann separat im Repository-Stamm abgelegt werden.

## Lokale Entwicklung

Diese Schritte beziehen sich auf den vollständigen Quellordner, nicht auf das entpackte App-Upload-ZIP.

Mit Python 3.10 oder neuer starten:

```sh
python3 server.py
```

Anschließend [die lokale Vorschau öffnen](http://127.0.0.1:8765). Ein anderer Port lässt sich beispielsweise mit `python3 server.py --port 8766` wählen.

Die vorhandenen JavaScript- und Datenbanktests mit Deno ausführen:

```sh
deno test --allow-read tests/
```

Nach jeder Änderung das Upload-Paket neu erstellen und prüfen:

```sh
python3 build-release.py
```

Das Build-Skript prüft die Dateiliste, die Manifest-ID `/grevingeat/`, erkennbare private Schlüssel sowie ZIP-Inhalt und Integrität. Änderungen an App-Dateien erzeugen automatisch eine neue Service-Worker-Version. SQL, Tests, PDFs, Dokumentation und Entwicklungsskripte bleiben außerhalb des ZIP.
