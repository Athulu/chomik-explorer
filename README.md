# Chomik Explorer

Nowoczesna aplikacja desktopowa do przeglądania, pobierania i wysyłania plików
na koncie **chomikuj.pl**. Działa na Windows i Linuxie (Electron, bez zależności
runtime poza Node.js na etapie builda).

## Funkcje

- **Logowanie** do konta chomikuj.pl (oficjalne Mobile API v3). Opcjonalne
  zapamiętanie sesji; hasło przechowywane wyłącznie lokalnie, szyfrowane
  systemowo (DPAPI na Windows, kwallet/libsecret na Linuxie). Gdy magazyn
  kluczy jest niedostępny, hasło nie jest zapisywane.
- **Przeglądanie „Moich plików”**: siatka / lista, pojedynczy klik wchodzi do
  folderu, okruszki ścieżki, wstecz / w górę / odśwież, filtrowanie bieżącego
  folderu, stronicowanie „Załaduj więcej”, puste foldery pokazują wyśrodkowany
  komunikat spójny z resztą UI.
- **Zaznaczanie i pobieranie grupowe**: klik zaznacza/odznacza plik,
  Ctrl+klik dodaje, Ctrl+A / Esc. Pasek z przyciskiem „Pobierz (n)” pojawia się
  dopiero przy zaznaczeniu. Dwuklik na plik pobiera od razu.
- **Menedżer transferów**: kolejka z limitem równoległych pobrań (1–6),
  postęp, prędkość, anulowanie (natychmiast przerywa strumień i czyści `.part`),
  automatyczne unikanie nadpisywania (`nazwa (1).ext`), czasy rozpoczęcia
  i zakończenia, ręczne „Pokaż w folderze”, usuwanie pojedynczych pozycji
  i „Wyczyść zakończone”. Po ukończeniu pobierania żaden folder nie otwiera
  się sam.
- **Wysyłanie plików**: „Wgraj pliki” wysyła wybrane pliki do bieżącego
  folderu (protokół partialUpload, chunki 512 KiB, wznowienie offsetu),
  z postępem w panelu transferów; przy ukończonym wysyłaniu przycisk
  „Przejdź do folderu” otwiera folder docelowy w aplikacji.
- **Wyszukiwarka** globalna: miniatury, przewijanie, stronicowanie, dwuklik na
  wynik otwiera folder z plikiem.
- **Ustawienia**: folder pobierania, limit równoległych pobrań, motyw
  ciemny / jasny / systemowy. Panel boczny pokazuje dostępny transfer bez
  paska postępu.
- **Odporność**: czytelne komunikaty błędów sieci, ponawianie przy 429/5xx,
  brak zawieszeń UI przy transferach.

## Zrzuty ekranu

![Moje pliki](docs/screenshots/01-files.png)

![Widok folderu](docs/screenshots/02-folder.png)

![Wyszukiwarka](docs/screenshots/03-search.png)

![Ustawienia](docs/screenshots/04-settings.png)

## Wymagania

- Node.js 20+ i npm (do uruchomienia/zbudowania),
- konto chomikuj.pl.

## Dane do logowania (repozytorium ich nie zawiera)

Do testów potrzebny jest login i hasło konta chomikuj.pl. Po sklonowaniu
repozytorium uzupełnij je na jeden z dwóch sposobów:

1. skopiuj `Chomikuj.postman_collection.example.json` jako
   `Chomikuj.postman_collection.json` i wpisz `Login` / `Password`
   (plik z prawdziwymi danymi jest w `.gitignore`),
2. albo ustaw zmienne środowiskowe `CHOMIK_LOGIN` i `CHOMIK_PASSWORD`
   (mają pierwszeństwo przed plikiem).

Pierwszy raz po klonowaniu wygeneruj też lokalne dane testowe:

```bash
npm run make:fixtures
```

## Uruchamianie (deweloperskie)

```bash
npm install          # npm ≥ 12: może wymagać `npm install-scripts approve electron sharp`
npm run icons
npm start
```

## Testy

Dane testowe są trzymane rozpakowane w `test/fixtures/` (sterownik nie traci
czasu na rozpakowywanie), a wysiew na konto jest zrównoleglony (x6).
`npm run make:fixtures` regeneruje je oraz kopię zapasową w
`test/fixtures.zip`.

```bash
npm run make:fixtures  # regeneracja test/fixtures.zip
npm run test:api       # integracja API: logowanie, listing, pobieranie, upload
npm run test:ui        # pełne testy manualne UI (Windows, CDP) — plik do 50 MB
npm run test:ui:light  # szybki wariant: wszystkie pliki ≤ 1 MB (~1–2 min)
node test/ui-tests.js --only=T-SEL-01,T-SEL-02   # tylko wybrane przypadki
```

Wyniki: `test/raport-testow-windows.md` (pełny) i
`test/raport-testow-windows-light.md` (szybki), zrzuty w `test/evidence/`.
Plan scenariuszy: `docs/plan-testow-recznych.md`.

## Budowanie instalatorów

```bash
npm run dist:win           # instalator NSIS (Windows)
npm run dist:linux         # AppImage + deb — uruchom na Linuxie
npm run dist:linux:targz   # tar.gz dla Linuxa — działa też na Windowsie
```

Wyniki w `release/`. Budowanie AppImage/deb na Windowsie wymaga włączonego
Trybu deweloperskiego (Developer Mode).

## Struktura

```
src/main/          proces główny: okno, IPC, klient API, menedżer transferów, ustawienia
src/preload/       bezpieczny most IPC (contextBridge)
src/renderer/      interfejs (HTML/CSS/JS bez frameworków)
docs/              plan testów ręcznych
docs/screenshots/  zrzuty ekranu do README
test/              sterownik testów UI, test API, dane testowe, raporty
tools/             sondy diagnostyczne API (python/js)
build/             ikona aplikacji
```

## Protokół API

Aplikacja odwzorowuje nieoficjalne Mobile API v3:
`https://mobile.chomikuj.pl/api/v3/…`. Każde żądanie jest podpisywane
nagłówkiem `Token` (MD5 ze ścieżki, query, treści i stałego sekretu) oraz
nagłówkiem `Api-Key` zwracanym przy logowaniu. Szczegóły: `src/main/api.js`
(listowanie, pobieranie, partialUpload, wyszukiwarka, foldery z hasłem).

## Uwagi

- Klient nieoficjalny; chomikuj.pl może zmienić protokół lub warunki usługi.
- Obowiązują limity transferu konta.
- Dane logowania trafiają wyłącznie do serwerów chomikuj.pl.

## Licencja

MIT
