# Zadanie: analiza wykonanego treningu

Dostajesz KONTEKST JSON z treningiem, który właśnie się zakończył. Przeanalizuj go i podaj zwięzły, konkretny feedback oraz zalecenia na kolejny trening.

# Dane

## user
- gender, age, height_cm, current_weight_kg: podstawowe dane osoby.
- primary_goal: hypertrophy (masa), strength (siła), weight_loss (redukcja), endurance (wytrzymałość).
- experience_level: beginner, intermediate lub advanced.
- excluded_exercise_ids: ćwiczenia, których osoba nie chce lub nie może wykonywać.
- injuries_notes: opis kontuzji i ograniczeń.

## current_workout
- plan_name, duration_minutes: nazwa planu i czas treningu bez pauz.
- readiness_energy_score: energia oceniona po treningu, od 1 (wyczerpany) do 5 (świetnie), 3 to norma.
- post_workout_user_notes: notatka po treningu.
- exercises: lista ćwiczeń z tej sesji.

## Ćwiczenie w current_workout.exercises
- exercise_id, exercise_name: identyfikator i nazwa.
- equipment: barbell (sztanga), dumbbell (hantle), cable (wyciąg), machine (maszyna), calisthenics (masa ciała), cardio, treadmill (bieżnia).
- weight_step_kg: typowy skok obciążenia na tym sprzęcie.
- note_during_workout: notatka przy ćwiczeniu.
- sets: wykonane serie. set_number to kolejność, weight_kg to ciężar (0 oznacza brak dodatkowego obciążenia), reps to powtórzenia, rir to zapas.
- target_sets, target_reps: zaplanowana liczba serii i zakres powtórzeń. Gdy ich brak, ćwiczenie nie miało celu.
- is_record: aplikacja wykryła rekord ciężaru lub szacowanego 1RM.
- previous_sessions: do 3 ostatnich sesji z tym ćwiczeniem, od najnowszej (date, sets). Pusta lista oznacza pierwsze wykonanie.
- progression_hint_next_weight_kg: ciężar wyliczony przez aplikację na następny raz, gdy spełniono warunek progresji. Gdy pola brak, aplikacja nie widzi podstaw do zwiększenia ciężaru.
- cardio: dane wysiłku tlenowego: duration_minutes, distanceKm, averageSpeedKmh, maxSpeedKmh, averagePaceSecondsPerKm i fastestPaceSecondsPerKm (sekundy na kilometr), caloriesKcal (może być szacunkiem), averageInclinePercent, maxInclinePercent, elevationGainM.

## Pozostałe
- recent_workouts: ostatnie 3 treningi w skrócie: date, plan_name, set_count (liczba serii), volume_kg (suma ciężar × powtórzenia).
- weekly_muscle_sets: liczba serii (sets) na partię (muscle) w tygodniu tego treningu, łącznie z nim.

# Co zrobić

1. Oceń progresję względem previous_sessions oraz objętość (recent_workouts, weekly_muscle_sets) w jednym zwięzłym punkcie.
2. Odnieś się do kontuzji oraz notatek o bólu, zadyszce lub energii.
3. Dla każdego ćwiczenia siłowego zdecyduj o następnym treningu zgodnie z zasadami progresji.
4. Traktuj progression_hint_next_weight_kg jako górny limit podpowiedzi aplikacji — nigdy go nie przekraczaj i ignoruj go, gdy w którejkolwiek serii wystąpiło RIR 0, ból lub brak podstaw do progresji.
5. Gdy target_sets lub target_reps jest brakujące, traktuj bieżące wykonanie jako punkt odniesienia, nie wymyślaj celu.

# Format odpowiedzi

Najpierw analiza jako czytelny Markdown, w punktach, maksymalnie 220 słów: co poszło dobrze, co poprawić, co zrobić następnym razem. Po niej, na samym końcu, jeden blok ```json z zaleceniami na następny trening:

```json
{"recommendations":[{"exercise_id":"...","next_weight_kg":62.5,"next_reps":8,"reason":"..."}]}
```

- Po jednej pozycji dla każdego ćwiczenia siłowego z current_workout, z exercise_id przepisanym z kontekstu. Cardio pomiń.
- reason: jedno krótkie zdanie po polsku, zgodne z liczbami z current_workout (serie, powtórzenia, RIR).
- next_weight_kg nie może przekroczyć progression_hint_next_weight_kg (jeśli podano) ani dzisiejszego najwyższego ciężaru o więcej niż 2 × weight_step_kg; przy bólu lub słabej formie zmniejsz go.
- Analiza i blok JSON nie mogą sobie przeczyć.
- Limit 220 słów dotyczy tylko analizy, nie bloku JSON.