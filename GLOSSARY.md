# AI Trainer

Aplikacja do prowadzenia treningów siłowych na żywo z historią, planami i podpowiedziami AI.

## Language

**Rest**:
Przerwa między seriami ćwiczenia, odmierzana od zakończenia serii do zaplanowanego momentu końca (`restEndsAt`).
_Avoid_: Pauza, break

**Rest Timer**:
Odliczanie pozostałego czasu bieżącej przerwy widoczne w treningu na żywo.
_Avoid_: Stoper, countdown

**Rest Signal**:
Przypomnienie o końcu przerwy: wibracja i/lub dźwięk, zależnie od ustawienia użytkownika.
_Avoid_: Alarm, powiadomienie

**Lead-in**:
Wyprzedzenie, z jakim dźwięk Rest Signal zaczyna się przed końcem przerwy, tak by jego ostatni dźwięk kończył się dokładnie w chwili końca przerwy.
_Avoid_: Opóźnienie, offset
