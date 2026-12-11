import { expect, it } from "vitest"
import { suggestPythonDataDirectories } from "@/app/projects/python/python-data-directories"

it("suggests distinct directory bindings but never ambiguous paths or SQLite file paths", () => {
  expect(suggestPythonDataDirectories({ layout: "environment", bindings: [
    { environment: "APP_DATA_DIR", path: "db", format: "path" },
    { environment: "STORAGE_DIRECTORY", path: "storage", format: "path" },
    { environment: "OTHER_DIR", path: "db", format: "path" },
    { environment: "DATABASE_URL", path: "db/app.db", format: "sqlite-url" },
    { environment: "FILE_PATH", path: "file.json", format: "path" },
    { environment: "SQLITE_DIR", path: "db/other.db", format: "sqlite-url" },
  ] })).toEqual(["db", "storage"])
  expect(suggestPythonDataDirectories({ layout: "persistent-working-root", paths: ["db.sqlite3", "uploads"] })).toEqual([])
  expect(suggestPythonDataDirectories(undefined)).toEqual([])
})
