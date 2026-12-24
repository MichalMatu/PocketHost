# PocketHost hosting demos

These owner-reviewable, dependency-free projects use no credentials or shared data.
Pin the repository commit before selecting a directory. Do not mount real project
data or enable public access for this acceptance.

| Directory  | Runtime | Use                                              |
| ---------- | ------- | ------------------------------------------------ |
| `pomodoro` | Node.js | 25-minute focus and 5-minute break timer         |
| `koszyk`   | Python  | Shopping list; entries stay in the local browser |
| `kostka`   | Static  | Random short activity suggestions                |

Node uses the assigned `PORT` and the standard PocketHost readiness route.
Python uses `server.py`, `requirements.txt`, `HOST`, `PORT`, and `/health`.
The Python project needs no guest packages, initialization or data bindings.
Static can be imported as a folder or ZIP containing `index.html`.
