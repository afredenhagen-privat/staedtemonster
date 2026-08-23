# Städtemonster

**Spielen: https://afredenhagen-privat.github.io/staedtemonster/**

Ein Ratespiel im Stil des [Artenmonsters](https://afredenhagen-privat.github.io/artenmonster/), nur
mit Städten statt Tieren: Du rätst Städte, und das Spiel verrät bei jedem Fehlversuch, welches Gebiet
dein Tipp und die Lösung gemeinsam haben. Aus "Lyon und die Lösung liegen beide in Westeuropa" wird
über mehrere Versuche eine Eingrenzung bis zur Stadt.

Sieben Ebenen tief — Welt, Kontinent, Großregion, Land, Region, Bezirk, Stadt. Deutsch und Englisch,
Tagesrätsel ohne Server, installierbar als PWA.

## Drei Ansichten

Rechts steht wahlweise die **Weltkarte** oder der **Gebietsbaum** in zwei Tiefen.

Auf der Karte erscheint jeder Tipp als Punkt — und um die drei besten ein Ring im Abstand seiner
Luftlinie. Auf jedem Ring liegt die Lösung; wo drei sich schneiden, steht sie. Zusätzlich leuchtet
das Gebiet, das bereits eingegrenzt ist: Weiß man erst "Asien", leuchtet ganz Asien, weiß man
"Japan", nur Japan.

Die Umrisse kommen von [Natural Earth](https://www.naturalearthdata.com/) in der Auflösung
1:110 Millionen, gemeinfrei und als fertiges GeoJSON neben den übrigen Spieldaten. Es sind keine
Kacheln aus dem Netz — die Karte funktioniert offline wie alles andere hier auch. Sieben Kleinstaaten
haben in dieser Auflösung keinen eigenen Umriss (Hongkong, Macau und Singapur gehen im Nachbarn auf);
ihre Städte erscheinen trotzdem als Punkt, nur ihr Land leuchtet nicht mit.

Zu jedem Tipp steht außerdem die **Luftlinie** in Kilometern. Das ist die zweite, unabhängige
Auskunft neben der Gebietsebene — und oft die ehrlichere: Aachen und Görlitz teilen sich
Deutschland und liegen siebenhundert Kilometer auseinander, Aachen und Maastricht treffen sich erst
in Westeuropa und sind dreißig Kilometer voneinander entfernt.

## Der wichtigste Punkt zur Architektur

Es gibt zwei Datensätze, und sie werden getrennt beschafft:

1. **Die Gliederung** muss vollständig und korrekt sein. Sie kommt fertig von
   [GeoNames](https://www.geonames.org/) (CC BY 4.0): Länder, Regionen, Bezirke und Städte samt
   Einwohnerzahlen.
2. **Der Rateraum** muss klein und spielbar sein. Zwei Millionen Orte wären unspielbar, eine
   einzige weltweite Untergrenze aber auch: Bei 150.000 Einwohnern fällt Konstanz heraus, bei 30.000
   kommen zwanzigtausend Kleinstädte herein, die niemand erraten kann.

Deshalb ist die Untergrenze gestaffelt, und zwar ausdrücklich parteiisch — das Spiel wird von hier
aus gespielt:

| Gebiet | ab |
|---|---|
| Deutschland, Österreich, Schweiz | 30.000 Einwohner |
| übriges Europa | 80.000 Einwohner |
| Rest der Welt | 150.000 Einwohner |

Beides wird **zur Bauzeit** einmal zusammengeführt und als statisches JSON ausgeliefert. Zur Laufzeit
fragt die App keine externe Datenquelle mehr an. Deshalb funktioniert sie offline, Tagesrätsel
eingeschlossen: Das Datum ist der Zufallsseed, den rechnet das Gerät selbst aus.

Nur die Stadtbilder kommen live von Wikimedia. Der Service Worker legt jedes einmal geladene Bild
dauerhaft ab, sodass Städte aus vergangenen Runden ihr Foto auch ohne Netz behalten.

## Einstellungen

**Mindestgröße** und **Herkunft** schränken nur ein, welche Stadt gesucht wird. Raten darfst du
weiter den ganzen Pool — genau das ist die Taktik: Wer weiß, dass die Lösung in Bayern liegt, tastet
mit Rosenheim ab, auch wenn Rosenheim selbst nie die Lösung sein könnte.

Das Tagesrätsel ignoriert die Herkunftsauswahl, sonst wäre es nicht für alle dasselbe. Die
Mindestgröße wirkt dort trotzdem: Jede Größenklasse hat ihre eigene Tagesreihe.

## Veröffentlichen

Jeder Push auf `main` baut und veröffentlicht automatisch
([.github/workflows/deploy.yml](.github/workflows/deploy.yml)). Der Workflow lässt vorher die
Tests laufen, und die prüfen auch die erzeugten Spieldaten. Ein kaputter Datenstand kommt damit
gar nicht erst online.

`DEPLOY_TARGET=gh-pages` setzt die Basis-URL auf `/staedtemonster/`, weil GitHub Pages unter dem
Repository-Namen ausliefert. Manifest, Service-Worker-Scope und Precache-Pfade ziehen mit.

## Loslegen

```bash
npm install
```

Die Spieldaten liegen fertig unter `public/data/` im Repo. Zum Spielen reicht deshalb:

```bash
npm run dev
```

## Daten neu bauen

Nur nötig, wenn der Pool wachsen soll oder die Quellen aktualisiert werden. Der erste Durchlauf
dauert etwa eine halbe Stunde, danach greift der Cache unter `data/cache/` und es sind Minuten.

```bash
npm run data:all
```

Die sechs Schritte einzeln:

| Schritt | Befehl | Was passiert |
|---|---|---|
| 1 | `npm run data:geonames` | GeoNames-Dumps laden, Pool nach der gestaffelten Untergrenze schneiden |
| 2 | `npm run data:wikidata` | Deutsche Namen, Wikipedia-Artikel und Bilder zu jedem Ort suchen |
| 3 | `npm run data:enrich` | Steckbriefe bei Wikipedia und Bildnachweise bei Commons holen |
| 4 | `npm run data:tree` | Spielbaum bauen, leere Ebenen wegfalten, Gebietstexte holen |
| 5 | `npm run data:emit` | Spieldateien nach `public/data/` schreiben und prüfen |
| 6 | `npm run data:karte` | Länderumrisse aus Natural Earth als GeoJSON ablegen |

### Warum Schritt 2 zwei Wege geht

Wikidata führt zu vielen Orten die GeoNames-Kennung als Eigenschaft P1566, und darüber ließen sich
deutscher Name, Artikel und Bild in einem Rutsch holen. Zu jeder achten Stadt fehlt die Kennung
allerdings, darunter Köln, Hannover und São Paulo. Für die gibt es einen zweiten Weg über die
Koordinaten: Die Umkreissuche der Wikipedia findet den Artikel, und der Artikel führt zurück auf das
Wikidata-Objekt.

Ein zweiter Fallstrick liegt im Gegenteil: Eine Kennung hängt manchmal an *mehreren* Objekten.
Unter der GeoNames-Nummer von München stehen sowohl München (Q1726) als auch die Kreisfreie Stadt
München (Q32664319). Gemeint ist die Fassung mit den meisten Wikipedia-Sprachversionen — ohne diese
Auswahl hieße die Stadt im Spiel "Kreisfreie Stadt München".

### Warum leere Ebenen wegfallen

Eine Ebene mit nur einem Kind kann nie das kleinste gemeinsame Gebiet zweier verschiedener Städte
sein, dafür bräuchte sie zwei Äste. Sie beantwortet also keine einzige Frage im Spiel, macht den Baum
aber tiefer und die Schrittzahlen unvergleichbar — sonst hinge es davon ab, ob ein Land zufällig
Regierungsbezirke führt. Solche Ebenen werden zusammengefaltet; ihre Namen bleiben erhalten und
stehen im Ergebnisschirm unter "Vollständige Lage".

Kontinent und Land werden nie weggefaltet, auch nicht mit nur einer Stadt darunter: An ihnen hängt
die Auswahl. Fiele Monaco weg, fehlte es auch in der Länderliste.

### Stellschrauben

Alles Wesentliche steht in [`tools/config.ts`](tools/config.ts). Die Untergrenzen des Pools sind
dort Zahlen, keine Codeänderung. Die Zuordnung der Länder zu Großregionen und Kontinenten liegt in
[`tools/regionen.ts`](tools/regionen.ts).

## Aufbau

```
tools/       Datenpipeline. Läuft beim Entwickeln, nie beim Spieler.
src/core/    Baumlogik, Spielzustand, Suche, Tagesseed. Ohne DOM, voll testbar.
src/data/    Laden der JSON-Dateien und Ablage im Browser.
src/ui/      React-Komponenten.
public/data/ Generierte Spieldateien, eingecheckt.
```

Die Trennung zwischen `core/` und `ui/` ist die wichtigste im Projekt: Die Spiellogik ist reine
Baummathematik und wird gegen die echten Daten getestet, ohne dass eine Komponente gerendert werden
muss.

```bash
npm test          # Kerntests und Prüfung der Spieldaten
npm run typecheck
npm run build
```

## Lizenzen der Datenquellen

| Quelle | Lizenz | Wofür |
|---|---|---|
| GeoNames | CC BY 4.0 | Gliederung, Einwohnerzahlen, amtliche Namen |
| Wikidata | CC0 | deutsche und englische Namen, Artikelverweise, Bildverweise |
| Wikipedia | CC BY-SA 4.0 | Steckbriefe und Gebietstexte, Quelle wird im Spiel genannt |
| Wikimedia Commons | je Bild einzeln | Stadtbilder, Urheber und Lizenz werden am Bild angezeigt |
| Natural Earth | gemeinfrei | Länderumrisse der Kartenansicht |

Die Bildrechte sind der einzige Punkt mit echtem Kleingedruckten. Die Pipeline sammelt Urheber und
Lizenz zu jedem Bild ein und lässt ein Bild ohne diese Angaben gar nicht erst durch.
