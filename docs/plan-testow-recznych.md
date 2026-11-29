# Plan testów ręcznych — Chomik Explorer

Data: 2026-11-28 · Wersja aplikacji: 1.0.0

## 1. Przygotowanie środowiska

| Lp. | Warunek | Windows | Linux |
| --- | --- | --- | --- |
| 1 | Aplikacja uruchomiona (`Chomik Explorer.exe` lub `chomik-explorer`) | ☐ | ☐ |
| 2 | Konto testowe chomikuj.pl z aktywnym transferem | ☐ | ☐ |
| 3 | Folder testowy na koncie (np. `Test`) — pusty na start | ☐ | ☐ |
| 4 | Pliki lokalne do testów: mały (< 1 MB), średni (10–100 MB), z polskimi znakami i spacjami w nazwie (np. `Zdjęcie wakacje 2026.jpg`), duplikat nazwy istniejącego pliku | ☐ | ☐ |
| 5 | Folder z hasłem na koncie (np. `Prywatne`) | ☐ | ☐ |

Zapis wyników: przy każdym teście zaznacz ☐ PASS / ☐ FAIL i dopisz uwagę, jeśli coś odbiega od oczekiwania.

## 2. Uruchamianie i logowanie

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-LOG-01 | Uruchom aplikację bez zapisanych danych | Pokazuje się ekran logowania: logo, pola Login/Hasło, checkbox „Zapamiętaj mnie”, przycisk „Zaloguj się” | ☐ PASS ☐ FAIL |
| T-LOG-02 | Podaj złe hasło → Zaloguj się | Czytelny komunikat błędu, aplikacja zostaje na ekranie logowania | ☐ PASS ☐ FAIL |
| T-LOG-03 | Podaj poprawne dane (bez „Zapamiętaj”) → Zaloguj się | Wchodzi do widoku „Moje pliki”, w panelu bocznym widać nazwę konta i dostępny transfer | ☐ PASS ☐ FAIL |
| T-LOG-04 | Zrestartuj aplikację po T-LOG-03 | Znów ekran logowania, login pusty lub tylko login (bez hasła) | ☐ PASS ☐ FAIL |
| T-LOG-05 | Zaloguj się z zaznaczonym „Zapamiętaj mnie”, zrestartuj aplikację | Automatyczne logowanie, od razu widok plików | ☐ PASS ☐ FAIL |
| T-LOG-06 | Kliknij „Wyloguj” w panelu bocznym | Powrót do ekranu logowania; po restarcie brak auto-logowania | ☐ PASS ☐ FAIL |
| T-LOG-07 | Ustawienia → „Wyloguj i usuń zapisane dane” | Jak wyżej, a zapisane hasło jest usunięte | ☐ PASS ☐ FAIL |

## 3. Przeglądanie „Moich plików”

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-PLK-01 | Wejdź do widoku „Moje pliki” | Lista folderów i plików; foldery z ikoną folderu, pliki z ikoną typu; brak zbędnych napisów/liczników | ☐ PASS ☐ FAIL |
| T-PLK-02 | Kliknij folder pojedynczym kliknięciem | Natychmiastowe wejście do folderu, okruszki u góry pokazują „Mój chomik / Nazwa” | ☐ PASS ☐ FAIL |
| T-PLK-03 | Kliknij w okruszek wyższego poziomu | Powrót do wskazanego folderu | ☐ PASS ☐ FAIL |
| T-PLK-04 | Przyciski Wstecz / W górę / Odśwież | Poprawna nawigacja w historii, odświeżenie zawartości; przyciski wyszarzone, gdy brak historii | ☐ PASS ☐ FAIL |
| T-PLK-05 | Kliknij folder z hasłem | Pojawia się okno „Folder chroniony”; złe hasło → błąd, dobre hasło → wchodzi do folderu | ☐ PASS ☐ FAIL |
| T-PLK-06 | Folder z wieloma plikami (> 50 pozycji) | Działa „Załaduj więcej”, po doładowaniu widoczne kolejne pozycje | ☐ PASS ☐ FAIL |
| T-PLK-07 | Filtruj: wpisz fragment nazwy | Lista zawęża się na żywo; „Brak wyników dla tego filtru”, gdy nic nie pasuje | ☐ PASS ☐ FAIL |
| T-PLK-08 | Przełącz widok siatka / lista | Zmiana układu, widok zapamiętywany po restarcie | ☐ PASS ☐ FAIL |
| T-PLK-09 | Zmień rozmiar okna (minimum ↔ pełny ekran) | Siatka dopasowuje liczbę kolumn, brak uciętych elementów, nic nie nachodzi | ☐ PASS ☐ FAIL |
| T-PLK-10 | Otwórz pusty folder (np. `Prywatne`) | Komunikat „Ten folder jest pusty” z ikoną wyśrodkowany (siatka i lista), spójny z pustym stanem Transferów | ☐ PASS ☐ FAIL |

## 4. Zaznaczanie i pobieranie grupowe

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-SEL-01 | Bez zaznaczenia | Ikona „Pobierz” w pasku narzędzi jest wyszarzona (obok ikony „Wgraj pliki”) | ☐ PASS ☐ FAIL |
| T-SEL-02 | Kliknij plik | Plik się podświetla, „Pobierz” robi się zielone z licznikiem (1) | ☐ PASS ☐ FAIL |
| T-SEL-03 | Kliknij ten sam plik drugi raz | Plik odznacza się, „Pobierz” wraca do szarości | ☐ PASS ☐ FAIL |
| T-SEL-04 | Zaznacz plik A, potem plik B (bez Ctrl) | Zaznaczenie przenosi się — tylko B pozostaje zaznaczony | ☐ PASS ☐ FAIL |
| T-SEL-05 | Zaznacz pliki z Ctrl | Zaznaczają się oba; licznik rośnie | ☐ PASS ☐ FAIL |
| T-SEL-06 | Ctrl+A, potem Esc | Zaznacza wszystkie pliki (nie foldery), Esc czyści zaznaczenie | ☐ PASS ☐ FAIL |
| T-SEL-08 | Zaznacz 2+ pliki → „Pobierz” | Wszystkie trafiają do kolejki, panel transferów pokazuje postęp | ☐ PASS ☐ FAIL |
| T-SEL-09 | Dwuklik na plik | Pobiera od razu (szybka akcja) | ☐ PASS ☐ FAIL |

## 5. Pobieranie

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-POB-01 | Pobierz 1 mały plik | Postęp 0→100%, prędkość, na końcu status „Ukończono” | ☐ PASS ☐ FAIL |
| T-POB-02 | Plik trafia do katalogu domyślnego | `Pobrane\Chomik` (lub wybrany w ustawieniach) | ☐ PASS ☐ FAIL |
| T-POB-03 | Pobierz duży plik (≥ 50 MB) | Postęp płynny, prędkość i transfer aktualizowane; brak zawieszenia UI | ☐ PASS ☐ FAIL |
| T-POB-04 | Anuluj aktywne pobieranie | Plik `.part` usunięty, pozycja ma status „Anulowano” | ☐ PASS ☐ FAIL |
| T-POB-05 | Pobierz plik o nazwie już istniejącej lokalnie | Zapis jako `nazwa (1).ext`, bez nadpisywania | ☐ PASS ☐ FAIL |
| T-POB-06 | Kolejka: zaznacz 5 plików z limitem 2 równoległych | Startują 2, pozostałe „W kolejce”, kolejne startują po zakończeniu | ☐ PASS ☐ FAIL |
| T-POB-07 | Ikona „Pokaż w folderze” przy ukończonym pobraniu (ręcznie) | Otwiera Eksplorator z zaznaczonym plikiem; samo pobranie NIE otwiera żadnego folderu | ☐ PASS ☐ FAIL |
| T-POB-08 | Pobierz plik większy niż dostępny transfer | Czytelny błąd o braku transferu (jeśli serwis go zwróci) | ☐ PASS ☐ FAIL |
| T-POB-09 | Transfer w panelu bocznym po pobraniu | Wartość dostępnego transferu maleje / odświeża się | ☐ PASS ☐ FAIL |

## 6. Wysyłanie (upload)

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-UP-01 | Wejdź do folderu `Test` → „Wgraj pliki” → wybierz 1 plik | Okno wyboru plików, plik trafia do kolejki jako wysyłanie | ☐ PASS ☐ FAIL |
| T-UP-02 | Poczekaj na zakończenie | Status „Wysłano”; plik pojawia się w bieżącym folderze po odświeżeniu | ☐ PASS ☐ FAIL |
| T-UP-03 | Wgraj plik z polskimi znakami i spacjami | Nazwa zapisana poprawnie, plik widoczny na koncie | ☐ PASS ☐ FAIL |
| T-UP-04 | Wgraj kilka plików naraz | Wszystkie w kolejce, postęp każdego widoczny | ☐ PASS ☐ FAIL |
| T-UP-05 | Anuluj wysyłanie w trakcie | Status „Anulowano”, plik nie pojawia się na koncie | ☐ PASS ☐ FAIL |
| T-UP-06 | Wgraj duży plik (≥ 100 MB) | Wysyłanie w chunkach, postęp rośnie, kończy się sukcesem | ☐ PASS ☐ FAIL |
| T-UP-07 | Wgraj plik o nazwie istniejącej na koncie | Błąd o istniejącej nazwie (serwis może sam zmienić nazwę) | ☐ PASS ☐ FAIL |
| T-UP-08 | Przy ukończonym wysyłaniu ikona „Przejdź do folderu” | Przenosi do folderu na chomiku, w którym jest plik | ☐ PASS ☐ FAIL |

## 7. Wyszukiwarka

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-SZ-01 | Wpisz < 2 znaki | Brak zapytań do API; na środku ikona lupy z podpisem | ☐ PASS ☐ FAIL |
| T-SZ-02 | Wpisz zapytanie z wieloma wynikami | Wyniki z miniaturami; lista się przewija (kółko i suwak) | ☐ PASS ☐ FAIL |
| T-SZ-03 | „Załaduj więcej” | Dokleja kolejną stronę, licznik rośnie; przycisk znika po ostatniej stronie | ☐ PASS ☐ FAIL |
| T-SZ-04 | Dwuklik na wynik | Przechodzi do folderu z tym plikiem w „Moich plikach” | ☐ PASS ☐ FAIL |
| T-SZ-05 | Wyniki bez miniatur | Ikona zastępcza zamiast obrazka, bez błędów | ☐ PASS ☐ FAIL |
| T-SZ-06 | Zapytanie bez wyników | Komunikat „Nic nie znaleziono” | ☐ PASS ☐ FAIL |
| T-SZ-07 | Zmień zapytanie w trakcie ładowania | Pokazuje wyniki najnowszego zapytania (brak „przeskoku” starych wyników) | ☐ PASS ☐ FAIL |

## 8. Transfery (widok pełny)

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-TR-01 | Otwórz „Transfery” przy pustej historii | Na środku ikona z napisem „Brak transferów” | ☐ PASS ☐ FAIL |
| T-TR-02 | Przy aktywnych transferach | Paski postępu, prędkość, przycisk anulowania | ☐ PASS ☐ FAIL |
| T-TR-03 | Przy ukończonych | Data rozpoczęcia i zakończenia, pełna szerokość wiersza, nazwa nie ucięta przy szerokim oknie | ☐ PASS ☐ FAIL |
| T-TR-04 | Nazwa dłuższa niż okno | Przycięta z wielokropkiem; pełna nazwa w dymku po najechaniu | ☐ PASS ☐ FAIL |
| T-TR-05 | Usuń pojedynczą pozycję (X) | Znika z listy; pozostałe zostają | ☐ PASS ☐ FAIL |
| T-TR-06 | „Wyczyść zakończone” | Usuwa wszystkie zakończone/błędne/anulowane, aktywne zostają | ☐ PASS ☐ FAIL |
| T-TR-07 | Pełny ekran | Lista zajmuje całą szerokość — bez pustego miejsca z prawej | ☐ PASS ☐ FAIL |

## 9. Ustawienia

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-UST-01 | Zmień folder pobierania | Wybór zapisuje się, nowe pobrania trafiają do nowej lokalizacji | ☐ PASS ☐ FAIL |
| T-UST-02 | Zmień liczbę równoległych pobrań (1–6) | Wartości poza zakresem przycinane; kolejka respektuje limit | ☐ PASS ☐ FAIL |
| T-UST-03 | Motyw ciemny → jasny → systemowy | Natychmiastowa zmiana; ustawienie trwałe po restarcie | ☐ PASS ☐ FAIL |

## 10. Odporność na błędy

| ID | Kroki | Oczekiwany wynik | Wynik |
| --- | --- | --- | --- |
| T-ERR-01 | Wyłącz sieć → odśwież folder | Czytelny błąd połączenia, aplikacja nie zawiesza się | ☐ PASS ☐ FAIL |
| T-ERR-02 | Wyłącz sieć w trakcie pobierania | Pozycja przechodzi w „Błąd”, plik `.part` posprzątany | ☐ PASS ☐ FAIL |
| T-ERR-03 | Serwer zwróci 5xx (symulacja przez odcięcie sieci) | Komunikat błędu, możliwość ponowienia | ☐ PASS ☐ FAIL |
| T-ERR-04 | Zaznacz i pobierz przy zerowym transferze | Komunikat o braku transferu zamiast cichego zawieszenia | ☐ PASS ☐ FAIL |
| T-ERR-05 | Szybkie przełączanie widoków podczas pobierania | UI płynne, postępy aktualne | ☐ PASS ☐ FAIL |

## 11. Podsumowanie

| Obszar | PASS / FAIL | Uwagi |
| --- | --- | --- |
| Logowanie | ☐ | |
| Przeglądanie | ☐ | |
| Zaznaczanie / pobieranie | ☐ | |
| Upload | ☐ | |
| Wyszukiwarka | ☐ | |
| Transfery | ☐ | |
| Ustawienia | ☐ | |
| Odporność | ☐ | |

Zgłoszenia błędów: przy każdym FAIL opisz kroki, oczekiwanie, stan faktyczny i (jeśli masz) zrzut ekranu.
