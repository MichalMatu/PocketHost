# Checklista S22 ESP test station

Wypełniaj na urządzeniu. PASS tylko na podstawie wyniku, nie deklaracji.

| Etap | Test | Wynik PASS/FAIL | Dowód |
|---|---|---|---|
| 1 | Panel PocketHost `127.0.0.1:8787` odpowiada |  |  |
| 1 | `scripts/01-check-existing.sh` kod 0 |  |  |
| 1 | Zadanie statusowe Local Agenta `done`, `exit_code=0` |  |  |
| 2 | Debian w proot startuje bez GUI |  |  |
| 2 | `scripts/02-debian-check.sh` kod 0 |  |  |
| 3 | Build ESP32-S3 na przypiętym SHA kod 0 |  | SHA commita: |
| 3 | Artefakt istnieje, SHA-256 zapisany |  | SHA-256: |
| 3 | Testy hostowe PASS albo jawny brak |  |  |
| 4 | Drugi Local Agent w Debianie ma osobną tożsamość |  | Host: |
| 4 | Zadanie read-only agenta Debiana `done`, `exit_code=0` |  |  |
| 4 | Agent Debian nie dotyka USB ani sekretów PocketHost |  |  |
| 5 | Termux:API i zgoda USB działają |  |  |
| 5 | `scripts/04-usb-probe.sh` rozpoznaje ESP32-S3 |  | VID/PID: |
| 6 | Checksum pliku zgodny przed zapisem |  |  |
| 6 | Zapis znanego obrazu zakończony |  | Offsety: |
| 6 | Weryfikacja po zapisie PASS |  |  |
| 7 | Log startowy pokazuje wersję/SHA |  |  |
| 7 | Brak bootloopa przez okno testu |  |  |
| 8 | Strona fallback wybiera `.bin` z Downloads |  |  |
| 8 | Strona pokazuje rozmiar i SHA-256 |  |  |
| 8 | Zapis tylko przez backend po logowaniu właściciela |  |  |

Uwaga: ścieżka bez roota nie ma komendy pełnego kasowania całego flasha.
