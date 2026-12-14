const $ = (id) => document.getElementById(id);
let busy = false;
const mode = () => document.querySelector('input[name="mode"]:checked').value;
const services = [
  ["frontend_http", "Frontend", "localhost:7000"],
  ["api_http", "API", "localhost:8000"],
  ["postgres_tcp", "PostgreSQL", "localhost:5432"],
  ["redis_tcp", "Redis", "localhost:6379"],
  ["minio_http", "Media storage", "MinIO / local files"],
  ["worker", "Worker", "Celery processing"],
  ["beat", "Scheduler", "Celery beat"]
];
function message(text, error) {
  $("message").textContent = text;
  $("message").className = error ? "error" : "";
}
function lock(value) {
  busy = value;
  ["install","start","stop","refresh","loadLogs","chooseProject"].forEach((id) => { $(id).disabled = value; });
}
function renderHealth(data) {
  const state = data && data.services ? data.services : {};
  $("services").innerHTML = services.map(([key, label, detail]) => {
    const item = state[key];
    const localStorage = key === "minio_http" && mode() === "native";
    const healthy = localStorage || item === true || (item && item.running === true);
    const known = item !== undefined || localStorage;
    const status = localStorage ? "Local file storage" : (healthy ? "Running" : (known ? "Stopped / unavailable" : "Not reported"));
    const description = localStorage ? "Project storage directory" : detail;
    const cls = healthy ? "good" : (known ? "bad" : "muted");
    return '<article class="service"><span class="dot ' + cls + '"></span><b>' + label +
      '</b><small>' + description + '</small><strong>' + status + '</strong></article>';
  }).join("");
  $("connection").textContent = data && data.ok ? "Healthy" : "Services need attention";
  $("connection").className = "pill " + (data && data.ok ? "good" : "bad");
}
async function call(action, service) {
  if (busy) return;
  lock(true);
  message(action.charAt(0).toUpperCase() + action.slice(1) + " in " + mode() + " mode…", false);
  try {
    const result = await window.ramaControl.run(action, mode(), service);
    if (action === "status" || action === "start" || action === "restart") {
      renderHealth(result.health || result);
    }
    if (action === "stop") {
      const status = await window.ramaControl.run("status", mode(), "api");
      renderHealth(status.health || status);
    }
    if (action === "logs") $("logs").textContent = result.log || result.message || "No log output.";
    message(action + " completed.", false);
    return result;
  } catch (error) {
    message(error.message || String(error), true);
  } finally {
    lock(false);
  }
}
async function refresh() { await call("status"); }
$("chooseProject").addEventListener("click", async () => {
  try {
    const result = await window.ramaControl.chooseProject();
    if (!result.canceled) {
      $("projectPath").textContent = result.projectRoot;
      message("Project folder connected.", false);
      await refresh();
    }
  } catch (error) { message(error.message, true); }
});
$("install").addEventListener("click", () => call("install"));
$("start").addEventListener("click", () => call("start"));
$("stop").addEventListener("click", () => call("stop"));
$("refresh").addEventListener("click", refresh);
$("loadLogs").addEventListener("click", () => call("logs", $("logService").value));
document.querySelectorAll("[data-url]").forEach((button) => button.addEventListener("click", async () => {
  try { await window.ramaControl.openLocal(button.dataset.url); }
  catch (error) { message(error.message, true); }
}));
(async () => {
  const result = await window.ramaControl.getProject();
  if (result.projectRoot) {
    $("projectPath").textContent = result.projectRoot;
    await refresh();
  }
})();
