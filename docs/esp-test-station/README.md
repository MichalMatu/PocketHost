# S22 jako stacja testowa ESP — pakiet uruchomieniowy

Status: **przygotowane do przeglądu, jeszcze niepotwierdzone na urządzeniu**.
Kroki na telefonie i wgrywanie firmware wykonujesz Ty. Stacja będzie uznana za działającą dopiero po Twoich wynikach PASS/FAIL z każdego etapu.

## Zasady bezpieczeństwa

- Jedna wskazana płytka ESP32-S3, jeden kabel danych USB-C/OTG, stabilne zasilanie. Przy słabym zasilaniu użyj aktywnego huba USB.
- Przed zapisem sprawdź VID/PID i, jeśli dostępny, numer seryjny płytki. Przy niejednoznaczności STOP.
- Zapisuj tylko znany obraz testowy albo komplet bootloader + tablica partycji + aplikacja pod właściwymi offsetami.
- **Ścieżka bez roota nie ma komendy pełnego kasowania całego flasha.** Nie próbuj jej zastępować ręcznym kasowaniem. Wgraj kompletny obraz pod właściwymi offsetami; kasowanie zakresu zapisu następuje tylko dla bajtów nadpisywanych.
- Po zapisie zawsze wykonaj weryfikację i zapisz log. Sam komunikat o zakończeniu zapisu nie jest PASS.

## Etap 1 — obecny PocketHost, Local Agent, GitHub i Termux

**Prawdopodobny bloker:** panel albo agent nie działa po restarcie telefonu, sesja właściciela wygasła, transport GitHub nie odpowiada.

Wykonaj na S22:

1. Otwórz panel lokalny PocketHost: `http://127.0.0.1:8787/`.
2. Zaloguj się jako właściciel. W LAN używaj portu `18878` i logowania właściciela.
3. W Termux uruchom `scripts/01-check-existing.sh`.
4. Wyślij jedno zadanie statusowe do istniejącego Local Agenta PocketHost i poczekaj na plik wyniku, nie tylko na commit zadania.

**PASS:** panel odpowiada, skrypt kończy się kodem 0, zadanie statusowe ma `status=done` i `exit_code=0`.
**FAIL:** którykolwiek element nie odpowiada. Zatrzymaj się tutaj; nie instaluj Debiana ani narzędzi USB na niestabilnej bazie.

## Etap 2 — Debian bez GUI w proot

**Prawdopodobny bloker:** mało miejsca, przerwane pobieranie rootfs, niezgodność pakietów Debiana, ubijanie Termuxa przez Androida.

W Termux:

```sh
pkg update
pkg install proot-distro
proot-distro install debian
proot-distro login debian
```

W Debianie:

```sh
apt update
apt install -y git python3 python3-pip python3-venv build-essential curl ca-certificates
```

Potem uruchom `scripts/02-debian-check.sh` wewnątrz Debiana.

**PASS:** Debian startuje bez GUI, `uname -m` pokazuje `aarch64`, git i Python działają, skrypt kończy się kodem 0.
**FAIL:** rootfs nie wstaje albo pakiety się nie instalują. Zapisz dokładny błąd i wersję Debiana; nie przechodź do toolchaina.

## Etap 3 — kompilacja i testy w Debianie

**Prawdopodobny bloker:** toolchain ESP wymaga glibc i kilku GB miejsca; pierwszy build pobiera pakiety i może długo trwać albo przegrzać telefon.

W Debianie utwórz osobne środowisko PlatformIO:

```sh
python3 -m venv ~/.venv/platformio
~/.venv/platformio/bin/pip install --upgrade platformio
~/.venv/platformio/bin/pio --version
```

Test właściwy wykonaj na przypiętym commicie projektu, w czystym checkoutcie:

```sh
git rev-parse HEAD
~/.venv/platformio/bin/pio run -e <środowisko-esp32s3>
sha256sum .pio/build/<środowisko-esp32s3>/firmware.bin
```

Uruchom też hostowe testy projektu, jeśli projekt je ma. Zapisz czas buildu, SHA commita, rozmiar artefaktu i SHA-256.

**PASS:** build kończy się kodem 0, artefakt istnieje, checksum jest zapisany, testy hostowe przechodzą albo ich brak jest jawnie odnotowany.
**FAIL:** build lub test pada. Nie wgrywaj artefaktu z nieudanego albo nieprzypiętego buildu.

## Etap 4 — drugi Local Agent w Debianie

**Prawdopodobny bloker:** pomieszanie tożsamości hostów, ten sam transport co agent PocketHost, token o za szerokim zakresie, agent Debiana próbujący dotykać USB.

Zasady:

- Agent PocketHost w natywnym Termux zostaje właścicielem USB i wgrywania.
- Agent Debian ma osobną tożsamość hosta i osobny transport albo osobny katalog hosta.
- Agent Debian robi checkout, build i testy. Nie ma sekretów PocketHost i nie dotyka USB.
- Token GitHub ogranicz do jednego repozytorium transportowego i minimalnych uprawnień zapisu wyników.

Test: wyślij do agenta Debiana zadanie tylko-do-odczytu, które zwraca `uname -a`, wersję Pythona i wersję PlatformIO. Potem zadanie builda na przypiętym SHA.

**PASS:** wynik wraca z właściwego hosta Debiana, `status=done`, `exit_code=0`, artefakt i checksum są w wyniku albo we współdzielonym katalogu.
**FAIL:** wynik wraca z agenta PocketHost, zadanie wisi bez pliku wyniku albo agent Debiana ma dostęp do sekretów/USB. Popraw separację przed dalszymi krokami.

## Etap 5 — USB bez roota i probe płytki

**Prawdopodobny bloker:** brak aplikacji Termux:API z F-Droid, kabel tylko do ładowania, brak zgody Androida na USB, słabe zasilanie, płytka wymagająca ręcznego BOOT.

W natywnym Termux, nie w Debianie:

```sh
pkg update
pkg install python termux-api libusb
pip install nrflash
```

Zainstaluj też aplikację Termux:API z F-Droid. Podłącz jedną płytkę ESP32-S3 i uruchom:

```sh
scripts/04-usb-probe.sh
```

Zaakceptuj zgodę USB na telefonie.

**PASS:** probe rozpoznaje ESP32-S3, zgoda USB działa, wynik jest powtarzalny po odłączeniu i ponownym podłączeniu.
**FAIL:** brak urządzenia, brak odpowiedzi bootloadera albo losowe rozłączenia. Sprawdź kabel danych, zasilanie, BOOT/RESET i zgodę USB. Nie zapisuj firmware.

## Etap 6 — wgrywanie znanego obrazu testowego

**Prawdopodobny bloker:** zły offset, obraz tylko aplikacji zamiast kompletnego zestawu, niestabilne OTG, weryfikacja niezgodna po zapisie.

Najpierw policz checksum pliku i porównaj z wynikiem buildu. Dla kompletnego zestawu ESP32-S3 typowe offsety to:

```text
0x0      bootloader.bin
0x8000   partitions.bin
0x10000  app.bin
```

Dla jednego scalonego obrazu factory offset to zwykle `0x0`. Nie zgaduj: użyj offsetów z buildu projektu.

Skrypt `scripts/05-flash-guarded.sh` domyślnie tylko pokazuje plan. Zapis wymaga jawnego `CONFIRM_FLASH=YES`, wskazania chipa `esp32s3` i par `OFFSET:PLIK`.

Przykład planu bez zapisu:

```sh
scripts/05-flash-guarded.sh 0x0:bootloader.bin 0x8000:partitions.bin 0x10000:app.bin
```

Przykład zapisu po Twojej decyzji:

```sh
CONFIRM_FLASH=YES scripts/05-flash-guarded.sh 0x0:bootloader.bin 0x8000:partitions.bin 0x10000:app.bin
```

**PASS:** zapis kończy się sukcesem, weryfikacja MD5/checksum przechodzi, płytka wstaje do znanego logu startowego.
**FAIL:** zapis przerwany, weryfikacja niezgodna albo brak logu. Nie uznawaj płytki za sprawną; powtórz probe, sprawdź zasilanie i kabel, wgraj kompletny znany obraz.

## Etap 7 — monitor i dowód działania

**Prawdopodobny bloker:** logi znikają po resecie, płytka wstaje w tryb bootloadera, firmware działa, ale nie raportuje wersji.

Po wgraniu zresetuj płytkę i zapisz co najmniej 60 sekund logu albo do pierwszego stabilnego komunikatu aplikacji. Log ma zawierać wersję firmware albo SHA buildu, powód resetu i brak pętli restartów.

**PASS:** log pokazuje oczekiwany start, wersję/SHA i stabilną pracę przez okno testu.
**FAIL:** bootloop, brak logu, zła wersja albo reset od zasilania. Wynik stacji to FAIL do czasu usunięcia przyczyny.

## Etap 8 — strona w przeglądarce i pliki z Downloads jako fallback

**Prawdopodobny bloker:** przeglądarka na Androidzie nie daje Web Serial, więc strona sama nie flashuje. Strona może tylko wybrać plik, policzyć checksum i przekazać zadanie backendowi PocketHost w natywnym Termux.

Przygotowana strona `fallback/flash.html`:

- działa jako statyczna strona hostowana przez PocketHost,
- pozwala wybrać `.bin` z Downloads,
- pokazuje rozmiar i SHA-256 wybranego pliku,
- nie udaje, że zapisuje firmware z przeglądarki,
- wymaga podpięcia backendu PocketHost, który po logowaniu właściciela wywoła tę samą ścieżkę USB co etap 6.

**PASS fallbacku:** strona otwiera się z PocketHost, wybór pliku z Downloads pokazuje poprawny rozmiar i SHA-256, a zapis odbywa się wyłącznie przez backend po potwierdzeniu płytki i pliku.
**FAIL fallbacku:** strona próbuje flashować bezpośrednio z przeglądarki, checksum się nie zgadza albo backend działa bez logowania właściciela.

## Wynik końcowy

Stacja jest gotowa dopiero, gdy wszystkie etapy 1–7 mają PASS na S22 i fizycznej płytce ESP32-S3, a fallback z etapu 8 ma co najmniej PASS wyboru pliku i checksum. Do tego czasu status brzmi: **pakiet przygotowany, urządzenie niezweryfikowane**.
