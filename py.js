// Start-up of the engine: Verovio (music engraving, WebAssembly) and Pyodide (Python) with Swingset's own code.
import createVerovioModule from "./vendor/verovio/verovio-module.mjs";
import { VerovioToolkit } from "./vendor/verovio/verovio.mjs";
import { loadPyodide } from "./vendor/pyodide/pyodide.mjs";

/** fetch for the start-up files: reads each file whole, tries again when the connection drops half way, and reports
 *  when it gives up. Pyodide needs this: when its download breaks off it never answers, and the start waited forever. */
function steadyFetch(plain, boot, wait = [500, 1500, 4000]) {
  return async (input, init) => {
    for (let k = 0; ; k++) {
      try {
        const r = await plain(input, init);
        if (!r.ok) throw new Error(`${r.status} ${r.url}`);
        const parts = [];
        if (r.body) {
          const reader = r.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value);
            boot.alive();
          }
        } else parts.push(await r.arrayBuffer());
        const type = r.headers.get("content-type") || "application/octet-stream";
        return new Response(new Blob(parts, { type }), { status: r.status, headers: { "content-type": type } });
      } catch (e) {
        if (k >= wait.length) { boot.fail(e); throw e; }
        await new Promise((ok) => setTimeout(ok, wait[k]));
      }
    }
  };
}

/** Loads everything; `progress(fraction, message)` reports along the way. Returns the swingset_web module. */
export async function startEngine(version, progress, boot) {
  progress(0.05, "Loading the music engraver…");
  const vm = await createVerovioModule();
  const tk = new VerovioToolkit(vm);
  globalThis.swingsetVerovio = {
    setOptions: (s) => tk.setOptions(JSON.parse(s)),
    loadData: (s) => tk.loadData(s),
    renderToSVG: (n) => tk.renderToSVG(n),
  };
  progress(0.2, "Loading Python…");
  const plain = globalThis.fetch, steady = steadyFetch(plain.bind(globalThis), boot);
  // only Pyodide's own files: the sounds (70 MB) download at the same time and show their progress themselves
  globalThis.fetch = (input, init) => (String(input.url || input).includes("/vendor/pyodide/") ? steady(input, init) : plain.call(globalThis, input, init));
  let py;
  try {
    py = await loadPyodide({ indexURL: new URL("./vendor/pyodide/", import.meta.url).href });
  } finally {
    globalThis.fetch = plain;
  }
  progress(0.5, "Loading the band…");
  const zip = await (await steady(`py/swingset.zip?v=${version}`)).arrayBuffer();
  py.unpackArchive(zip, "zip", { extractDir: "/home/pyodide" });
  const sw = py.pyimport("swingset_web");
  progress(0.6, "Ready");
  return sw;
}
