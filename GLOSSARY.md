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

**Rekord**:
Większy ciężar lub wyższy szacowany 1RM (wzór Epleya) w ćwiczeniu niż we wszystkich wcześniejszych treningach. Pierwsze wykonanie ćwiczenia nie jest Rekordem.
_Avoid_: PR jako liczba wyliczana z objętości

**Czas treningu**:
Czas od rozpoczęcia do zakończenia treningu bez pauz.
_Avoid_: Czas sesji z pauzami

**Podpowiedź progresji**:
Sugestia większego ciężaru, gdy wszystkie zaplanowane serie ćwiczenia osiągnęły górę zakresu powtórzeń przy RIR co najmniej 1.
_Avoid_: Rekomendacja AI

**Zalecenie AI**:
Propozycja ciężaru, liczby powtórzeń lub wskazówka dla ćwiczenia na następny trening, pochodząca z analizy AI i sprawdzona przez aplikację. Niczego nie zmienia sama i może różnić się od Podpowiedzi progresji.
_Avoid_: Podpowiedź progresji, rekomendacja
