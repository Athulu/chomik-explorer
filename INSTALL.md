# INSTALL — uruchomienie aplikacji od zera (instrukcja dla AI)

Katalog roboczy: katalog główny projektu (`package.json`).

## 1. Wymagania

- Node.js 20+ z npm (weryfikacja: `node --version`, `npm --version`),
- system Windows lub Linux z dostępem do sieci,
- dla testów: login i hasło konta testowego — przez plik
  `Chomikuj.postman_collection.json` (skopiuj
  `Chomikuj.postman_collection.example.json` i uzupełnij) albo przez zmienne
  środowiskowe `CHOMIK_LOGIN` / `CHOMIK_PASSWORD`; na koncie musi istnieć
  folder `Test`.

## 2. Instalacja zależności

```bash
npm install
```

Npm ≥ 12 może zablokować skrypty instalacyjne `electron` i `sharp`
(pobieranie binariów). Wtedy:

```bash
npm install-scripts approve electron sharp
npm rebuild electron sharp
```

## 3. Ikony i uruchomienie

```bash
npm run icons
npm start          # okno aplikacji (na Windows wymaga podniesienia uprawnień)
```

## 4. Weryfikacja API i testy

```bash
npm run test:api         # login, listing, pobieranie, upload (używa postman collection)
npm run make:fixtures    # tylko gdy brakuje test/fixtures/ (generuje też fixtures.zip)
npm run test:ui:light    # szybkie testy UI (~1–2 min, okno klika samo)
npm run test:ui          # pełne testy UI (plik 50 MB)
node test/ui-tests.js --only=T-SEL-01,T-SEL-03  # podzbiór przypadków
```

## 5. Budowanie paczek

```bash
npm run dist:win           # instalator NSIS
npm run dist:linux:targz   # tar.gz dla Linuxa
npm run dist:linux         # AppImage+deb (na Linuxie)
```

Wyniki: `release/`.

## Pułapki (sprawdzone w praktyce)

1. **Sieć w sandboxie**: pobrania npm i testy wymagają eskalacji uprawnień.
2. **electron-builder 25** na Windowsie potrafi utknąć na rozpakowywaniu
   `winCodeSign` (dowiązania symboliczne) — używaj **electron-builder ≥ 26**
   (`npm install -D electron-builder@^26`).
3. **AppImage/deb na Windowsie** wymagają Developer Mode (dowiązania
   symboliczne); `tar.gz` buduje się bez tego.
4. **Pojedyncza instancja**: przed uruchomieniem testów zabij działającą
   aplikację (`taskkill /F /IM "Chomik Explorer.exe"`), inaczej sterownik nie
   wystartuje.
5. **Sterownik testów UI** używa CDP:
   - `CHOMIK_CDP_PORT` włącza `remote-debugging-port` w aplikacji,
   - `CHOMIK_TEST_UPLOAD_DIR` omija natywny dialog wyboru plików (test seam),
   - `dev:offline` (tylko tryb testowy) symuluje brak sieci.
6. **Konto testowe**: testy wysiewają ~60 plików do folderu `Test` i usuwają
   je po przebiegu; przy przerwaniu przebiegu można posprzątać:
   `node tools/cleanup_test_files.js 4`.
7. **Zapamiętany widok**: aplikacja pamięta widok siatka/lista w
   `localStorage` — sterownik wymusza siatkę po zalogowaniu.
8. **Anulowanie transferów**: zaimplementowane na natywnych
   `http(s).request` + `destroy()` (AbortController/undici nie przerywa
   strumienia odpowiedzi w Node 20 z Electrona) — nie zmieniaj tego bez testu
   T-POB-04 / T-UP-05.
