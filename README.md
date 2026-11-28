# kontingent-leiste

Eine Mod für Claude Code: eine schmale Leiste über dem Prompt mit Cache-Restzeit und übrigem Kontingent.

[![Installieren](https://img.shields.io/badge/Installieren-Claude%20Code%20Plugin-e07a5f?style=for-the-badge)](#installieren)

![Die Leiste über dem Prompt: Cache warm mit Countdown, Kontingent und Gesamt mit Balken und Reset-Zeit](bilder/leiste.png)

Die Leiste zeigt

- **Cache warm/kalt**: wie lange der Prompt-Cache der Sitzung noch hält (1 Stunde ab der letzten Antwort), als Countdown und 5 Segmente
- **Kontingent**: wie viel vom knappsten Nutzungsfenster (5 Stunden / 7 Tage) noch übrig ist, mit Zeit bis zum Reset; bei 90 % Verbrauch kommt ein Hinweis
- **Gesamt**: wie viel vom 7-Tage-Fenster noch übrig ist, mit eigenem Balken und Zeit bis zum Reset; erscheint nur, wenn das 7-Tage-Fenster nicht ohnehin schon das knappste ist

Kontingent und Gesamt gibt es nur mit einem Claude-Abo (Pro/Max). Mit einem API-Schlüssel zeigt die Leiste nur den Cache.

## Installieren

Am Prompt einer Terminal-Sitzung:

```
/plugin install kontingent-leiste --marketplace IcHiAT/kontingent-leiste
```

`y` zum Hinzufügen des Marketplace, dann den Bereich „user“ wählen (Enter), damit die Leiste in jeder Sitzung erscheint.

Aus einer Shell:

```
claude plugin install kontingent-leiste --marketplace IcHiAT/kontingent-leiste
```

In der Desktop-App, wo `/plugin` nicht läuft: auf + neben dem Prompt-Feld klicken, dann Plugins, Add marketplace mit `IcHiAT/kontingent-leiste`, dann Add plugin.
