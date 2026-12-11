// Start-up of the engine: Verovio (music engraving, WebAssembly) and Pyodide (Python) with Swingset's own code.
import createVerovioModule from "./vendor/verovio/verovio-module.mjs";
import { VerovioToolkit } from "./vendor/verovio/verovio.mjs";
import { loadPyodide } from "./vendor/pyodide/pyodide.mjs";

/** Loads everything; `progress(fraction, message)` reports along the way. Returns the swingset_web module. */
export async function startEngine(version, progress) {
  progress(0.05, "Loading the music engraver…");
  const vm = await createVerovioModule();
  const tk = new VerovioToolkit(vm);
  globalThis.swingsetVerovio = {
    setOptions: (s) => tk.setOptions(JSON.parse(s)),
    loadData: (s) => tk.loadData(s),
    renderToSVG: (n) => tk.renderToSVG(n),
  };
  progress(0.2, "Loading Python…");
  const py = await loadPyodide({ indexURL: new URL("./vendor/pyodide/", import.meta.url).href });
  progress(0.5, "Loading the band…");
  const zip = await (await fetch(`py/swingset.zip?v=${version}`)).arrayBuffer();
  py.unpackArchive(zip, "zip", { extractDir: "/home/pyodide" });
  const sw = py.pyimport("swingset_web");
  progress(0.6, "Ready");
  return sw;
}
