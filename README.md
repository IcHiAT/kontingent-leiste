# kontingent-leiste

Eine Mod für Claude Code: eine schmale Leiste über dem Prompt mit

- **Cache warm/kalt**: wie lange der Prompt-Cache der Sitzung noch hält (1 Stunde ab der letzten Antwort), als Countdown und 5 Segmente
- **Kontingent**: wie viel vom knappsten Nutzungsfenster (5 Stunden / 7 Tage) noch übrig ist, mit Zeit bis zum Reset; bei 90 % Verbrauch kommt ein Hinweis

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
