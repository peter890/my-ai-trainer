# Prompty trenera AI

- `trainer.md`: rola, obowiązki, priorytety, znaczenie RIR i zasady progresji. Używany w obu zadaniach.
- `workout-analysis.md`: analiza treningu: opis danych i format odpowiedzi.
- `plan-generator.md`: generator planu tygodniowego.

Aplikacja wysyła `trainer.md` razem z plikiem zadania jako instrukcję systemową. Dane treningu dokleja kod w `lib/ai.ts`.

## Przy wprowadzaniu poprawek

- Zmieniaj tylko pliki `.md` w tym katalogu.
- Nie zmieniaj nazw pól z opisu danych. Aplikacja wysyła je pod tymi nazwami.
- Nie zmieniaj kształtu bloku `json` w analizie ani obiektu `days` w planie. Aplikacja je odczytuje i sprawdza.
- Zasady progresji muszą zgadzać się z Podpowiedzią progresji w `lib/workout-summary.ts`.
- Po zmianie uruchom `pnpm test`. Zmiana działa w aplikacji po ponownym wdrożeniu.
