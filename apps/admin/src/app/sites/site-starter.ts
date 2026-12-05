import { starterHtml, multiFileStarterHtml, maxStarterHtml, encodeBase64, StaticSiteInputRejected } from "./site-client"

export type StarterKind = "html" | "html-css" | "html-css-js"
export type StarterFilename = "index.html" | "style.css" | "script.js"
export type StarterFile = { name: StarterFilename; content: string }

const demoCss = `body {
  font: 18px system-ui, sans-serif;
  max-width: 720px;
  margin: 10vh auto;
  padding: 1.5rem;
  background: #f0f7f5;
  color: #173a32;
}
h1 { color: #156f60; }
button {
  font: inherit;
  padding: 0.6rem 1rem;
  border: 0;
  border-radius: 0.5rem;
  background: #156f60;
  color: white;
  cursor: pointer;
}
button:hover { background: #104f45; }
`

const demoJs = `const button = document.querySelector("#counter");
let count = 0;

button.addEventListener("click", () => {
  count += 1;
  button.textContent = "Clicks: " + count;
});
`

/** Samples are served as real static files, not executed inside the admin panel. */
export function createStarterFiles(kind: StarterKind): StarterFile[] {
  const html = kind === "html" ? starterHtml.replace(/  <style>[\\s\\S]*?<\\/style>\\n/, "") :
    kind === "html-css-js" ? multiFileStarterHtml.replace(
      "</body>", '  <button id="counter" type="button">Clicks: 0</button>\\n  <script src="script.js"></script>\\n</body>',
    ) : multiFileStarterHtml
  return [
    { name: "index.html", content: html },
    ...(kind !== "html" ? [{ name: "style.css" as const, content: demoCss }] : []),
    ...(kind === "html-css-js" ? [{ name: "script.js" as const, content: demoJs }] : []),
  ]
}

export function encodeStarterFiles(files: readonly StarterFile[]): string {
  if (!files.find(file => file.name === "index.html")?.content.trim())
    throw new StaticSiteInputRejected("Initial index.html cannot be empty.")
  return JSON.stringify({ files: files.map(file => {
    const bytes = new TextEncoder().encode(file.content)
    if (bytes.length > maxStarterHtml)
      throw new StaticSiteInputRejected(
        (file.name === "index.html" ? "Initial HTML" : file.name) +
        " is larger than 32 KiB. Use ZIP or folder import instead.",
      )
    return { name: file.name, base64: encodeBase64(bytes) }
  }) })
}
