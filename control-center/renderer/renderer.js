const $ = (id) => document.getElementById(id);
const MODES = ["hybrid", "native", "docker"];
const SERVICE_CARDS = [
  { key: "frontend_http", label: "Frontend", detail: "127.0.0.1:7000", resource: "web" },
  { key: "api_http", label: "API", detail: "127.0.0.1:8000/health", resource: "api" },
  { key: "postgres_tcp", fallback: "postgres", label: "PostgreSQL", detail: "Database service", resource: "postgres" },
  { key: "redis_tcp", fallback: "redis", label: "Redis", detail: "Queue and cache", resource: "redis" },
  { key: "minio_http", fallback: "minio", label: "Media storage", detail: "Private object storage", resource: "minio" },
  { key: "worker", label: "Worker", detail: "Video processing jobs", resource: "worker" },
  { key: "beat", label: "Scheduler", detail: "Scheduled maintenance jobs", resource: "beat" }
];
let busy = false;
let projectRoot = "";
let preferredMode = "hybrid";
let activeMode = null;
let latestHealth = null;
const cpuHistory = [];
const memoryHistory = [];

function selectedMode() {
  return document.querySelector('input[name="mode"]:checked')?.value || preferredMode;
}

function operationMode(action) {
  if (["stop", "restart", "backup", "restore"].includes(action) && activeMode) return activeMode;
  return selectedMode();
}

function message(text, isError = false) {
  $("message").textContent = text;
  $("message").className = isError ? "error" : "";
}

function lock(value) {
  busy = value;
  ["install", "configure", "start", "restart", "stop", "refresh", "loadLogs",
    "createBackup", "restoreBackup", "openBackups"].forEach((id) => {
    $(id).disabled = value || !projectRoot;
  });
  $("chooseProject").disabled = value;
  document.querySelectorAll('input[name="mode"]').forEach((radio) => { radio.disabled = value; });
  $("logService").disabled = value;
  $("autoRefresh").disabled = value;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

function formatDate(timestamp) {
  if (!timestamp) return "Unknown time";
  return new Date(timestamp * 1000).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function resolveStatus(health, service) {
  const state = health?.services || {};
  if (service.key === "minio_http" && health?.mode === "native") {
    return { known: true, healthy: true, text: "Local file storage" };
  }
  let value = state[service.key];
  if (value === undefined && service.fallback) value = state[service.fallback];
  const known = value !== undefined;
  const healthy = value === true || Boolean(value && value.running === true);
  const text = healthy
    ? (value && value.status ? value.status : "Running")
    : (known ? (value && value.status ? value.status : "Unavailable") : "Not reported");
  return { known, healthy, text };
}

function resourceFor(serviceName, stats) {
  const candidates = serviceName === "api"
    ? ["api", "api-1"]
    : [serviceName, `${serviceName}-1`];
  return (stats?.resources || []).find((item) =>
    candidates.includes(item.service) || candidates.includes(item.name)
  );
}

function createServiceCard(service, health, stats) {
  const result = resolveStatus(health, service);
  const card = document.createElement("article");
  card.className = `service-card ${result.healthy ? "status-good" : (result.known ? "status-bad" : "")}`;

  const dot = document.createElement("span");
  dot.className = "dot";
  dot.setAttribute("aria-hidden", "true");
  const name = document.createElement("strong");
  name.className = "service-name";
  name.textContent = service.label;
  const detail = document.createElement("small");
  detail.className = "service-detail";
  detail.textContent = service.detail;
  const state = document.createElement("div");
  state.className = "service-state";
  const status = document.createElement("strong");
  status.textContent = result.text;
  const actions = document.createElement("div");
  actions.className = "service-actions";
  const logButton = document.createElement("button");
  logButton.type = "button";
  logButton.className = "secondary compact";
  logButton.textContent = "Logs";
  logButton.setAttribute("aria-label", `Load ${service.label} logs`);
  logButton.addEventListener("click", () => {
    const option = [...$("logService").options].find((item) => item.value === service.resource);
    if (option && !option.disabled) {
      $("logService").value = service.resource;
      call("logs", service.resource);
    } else {
      message(`Logs for ${service.label} are not available in ${health?.mode || selectedMode()} mode.`, true);
    }
  });
  const restartButton = document.createElement("button");
  restartButton.type = "button";
  restartButton.className = "secondary compact";
  restartButton.textContent = "Restart";
  restartButton.disabled = !result.healthy || (health?.mode === "native" && service.resource === "minio");
  restartButton.setAttribute("aria-label", `Restart ${service.label}`);
  restartButton.addEventListener("click", () => call("restart-service", service.resource));
  actions.append(logButton, restartButton);
  state.append(status, actions);

  const metric = resourceFor(service.resource, stats);
  const metrics = document.createElement("small");
  metrics.className = "service-metrics";
  metrics.textContent = metric
    ? `${metric.cpu_percent.toFixed(1)}% CPU · ${formatBytes(metric.memory_used_bytes)} memory`
    : (result.healthy ? "Resource sample not reported" : "No active resource sample");

  card.append(dot, name, detail, state, metrics);
  return card;
}

function renderServices(health, stats) {
  const container = $("services");
  container.replaceChildren(...SERVICE_CARDS.map((service) => createServiceCard(service, health, stats)));
}

function statusChecks(health) {
  return SERVICE_CARDS.map((service) => resolveStatus(health, service));
}

function drawChart(canvasId, samples, color, formatter) {
  const canvas = $(canvasId);
  const context = canvas.getContext("2d");
  if (!context) return;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(canvas.clientWidth, 1);
  const height = Math.max(canvas.clientHeight, 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  context.strokeStyle = "rgba(132, 154, 174, .16)";
  context.lineWidth = 1;
  for (let row = 1; row <= 3; row += 1) {
    const y = Math.round((height - 10) * row / 4) + .5;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  if (!samples.length) return;

  const max = Math.max(...samples, 1) * 1.15;
  const plotHeight = height - 14;
  const points = samples.map((value, index) => ({
    x: samples.length === 1 ? width / 2 : 2 + index * (width - 4) / (samples.length - 1),
    y: plotHeight - Math.min(value / max, 1) * (plotHeight - 4) + 2
  }));
  context.beginPath();
  points.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.lineWidth = 2;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.strokeStyle = color;
  context.stroke();
  const fill = context.createLinearGradient(0, 0, 0, height);
  fill.addColorStop(0, `${color}30`);
  fill.addColorStop(1, `${color}00`);
  context.lineTo(points.at(-1).x, height);
  context.lineTo(points[0].x, height);
  context.closePath();
  context.fillStyle = fill;
  context.fill();
  context.fillStyle = color;
  const last = points.at(-1);
  context.beginPath();
  context.arc(last.x, last.y, 3, 0, Math.PI * 2);
  context.fill();
  canvas.setAttribute("aria-label", `Recent ${canvasId === "cpuChart" ? "CPU" : "memory"} usage: ${formatter(samples.at(-1))}`);
}

function renderStats(stats, health) {
  const checks = statusChecks(health);
  const healthy = checks.filter((item) => item.healthy).length;
  const resources = stats?.resources || [];
  $("healthyCount").textContent = `${healthy}/${checks.length}`;
  $("healthCaption").textContent = health?.ok ? "All required checks are healthy" : "One or more checks need attention";
  $("runningCount").textContent = String(resources.length);
  $("runningCaption").textContent = `Live process/container samples · ${health?.mode || selectedMode()}`;

  const cpu = resources.reduce((total, item) => total + (Number(item.cpu_percent) || 0), 0);
  const memory = resources.reduce((total, item) => total + (Number(item.memory_used_bytes) || 0), 0);
  $("cpuValue").textContent = resources.length ? `${cpu.toFixed(1)}%` : "—";
  $("cpuChartValue").textContent = resources.length ? `${cpu.toFixed(1)}%` : "No sample yet";
  $("memoryValue").textContent = resources.length ? formatBytes(memory) : "No sample yet";
  $("memoryLimit").textContent = resources.length
    ? `${resources.length} active service${resources.length === 1 ? "" : "s"} · ${stats.source}`
    : "Across active services";
  $("resourceCaption").textContent = stats?.source || "Live sample from runtime";
  $("resourceSource").textContent = stats?.source
    ? `Live metrics · ${stats.source}`
    : "Resource data is collected locally.";

  const disk = stats?.host_disk;
  $("diskValue").textContent = disk ? formatBytes(disk.free_bytes) : "—";
  $("diskCaption").textContent = disk
    ? `${disk.used_percent}% used · ${formatBytes(disk.total_bytes)} total`
    : "Host volume capacity unavailable";
  $("resourceNotice").hidden = !stats?.unavailable_reason;
  $("resourceNotice").textContent = stats?.unavailable_reason || "";

  if (resources.length) {
    cpuHistory.push(cpu);
    memoryHistory.push(memory);
    if (cpuHistory.length > 60) cpuHistory.shift();
    if (memoryHistory.length > 60) memoryHistory.shift();
  }
  drawChart("cpuChart", cpuHistory, "#b99af5", (value) => `${value.toFixed(1)}%`);
  drawChart("memoryChart", memoryHistory, "#71c9ad", formatBytes);
  $("updatedAt").textContent = stats?.updated_at
    ? `Updated ${new Date(stats.updated_at * 1000).toLocaleTimeString()}`
    : "Not updated yet";
  renderServices(health, stats);
}

function renderBackups(backups, directory) {
  const encrypted = (backups || []).filter((backup) => backup.encrypted);
  $("backupCount").textContent = String(encrypted.length);
  const latest = encrypted[0];
  $("latestBackup").textContent = latest ? latest.name : "No encrypted project backups found";
  $("backupLocation").textContent = directory || "Project backup folder";
  const list = $("backupList");
  list.replaceChildren();
  encrypted.slice(0, 3).forEach((backup) => {
    const row = document.createElement("div");
    row.className = "backup-row";
    const name = document.createElement("span");
    name.textContent = backup.name;
    const metadata = document.createElement("span");
    metadata.textContent = `${formatBytes(backup.size_bytes)} · ${formatDate(backup.modified_at)}`;
    row.append(name, metadata);
    list.append(row);
  });
}

function renderOverview(data) {
  const health = data?.health || {};
  latestHealth = health;
  activeMode = MODES.includes(data?.active_mode) ? data.active_mode : null;
  $("activeMode").textContent = activeMode
    ? `Running · ${activeMode}`
    : `Stopped · ${selectedMode()} selected`;
  $("activeMode").className = `mode-badge ${activeMode ? "mode-active" : "mode-stopped"}`;
  const isHealthy = Boolean(health.ok);
  $("connection").textContent = activeMode ? (isHealthy ? "Healthy" : "Needs attention") : "Stopped";
  $("connection").className = `pill ${activeMode ? (isHealthy ? "good" : "bad") : "muted"}`;
  renderStats(data?.stats || {}, health);
  renderBackups(data?.backups, data?.backup_directory);
  updateModeOptions();
}

function updateModeOptions() {
  const effective = activeMode || selectedMode();
  $("restoreBackup").disabled = busy || !projectRoot || effective === "native";
  $("createBackup").disabled = busy || !projectRoot || effective === "native";
  document.querySelectorAll("#logService option").forEach((option) => {
    option.disabled = effective === "native" && ["postgres", "redis", "minio"].includes(option.value);
  });
}

async function call(action, service) {
  if (busy) return;
  if (!projectRoot) {
    message("Choose the RamaMeTube project folder first.", true);
    return;
  }
  lock(true);
  const targetMode = operationMode(action);
  message(`${action.charAt(0).toUpperCase()}${action.slice(1)} · ${targetMode} mode…`);
  let completed = false;
  let result;
  const shouldRefresh = action !== "logs" && action !== "overview";
  try {
    result = await window.ramaControl.run(action, targetMode, service);
    if (result?.canceled) {
      message("Operation cancelled.");
      return result;
    }
    completed = true;
    if (action === "logs") {
      $("logs").textContent = result.log || result.message || "No log output.";
      message(`Loaded recent ${service} logs.`);
    } else if (action === "backup") {
      message(result.message || "Encrypted backup completed.");
    } else if (["install", "configure"].includes(action)) {
      message(action === "install" ? "Prerequisite check completed." : "Workspace configuration completed.");
    } else if (action === "overview") {
      renderOverview(result);
      message("Workspace status refreshed.");
    } else if (action === "restart-service") {
      message(`${service} restarted.`);
    } else if (action !== "overview") {
      message(`${action.charAt(0).toUpperCase()}${action.slice(1)} completed.`);
    }
  } catch (error) {
    message(error.message || String(error), true);
    completed = true;
  } finally {
    lock(false);
    updateModeOptions();
  }
  if (completed && shouldRefresh) {
    try { await refreshOverview(); }
    catch (error) { message(error.message || String(error), true); }
  }
  return result;
}

async function refreshOverview() {
  if (!projectRoot || busy) return;
  const result = await window.ramaControl.run("overview", selectedMode(), "api");
  renderOverview(result);
}

async function refresh() {
  await call("overview");
}

async function restoreBackup() {
  if (busy || !projectRoot) return;
  lock(true);
  message("Choose an encrypted backup. Restore requires a validated archive and will keep a rollback database.");
  let completed = false;
  try {
    const result = await window.ramaControl.restoreBackup(operationMode("restore"));
    if (result.canceled) {
      message("Restore cancelled.");
      return;
    }
    completed = true;
    message(result.message || "Database restore completed.");
  } catch (error) {
    message(error.message || String(error), true);
    completed = true;
  } finally {
    lock(false);
    updateModeOptions();
  }
  if (completed) {
    try { await refreshOverview(); }
    catch (error) { message(error.message || String(error), true); }
  }
}

function setPreferredMode(value) {
  if (!MODES.includes(value)) return;
  preferredMode = value;
  $("activeMode").textContent = activeMode ? `Running · ${activeMode}` : `Stopped · ${value} selected`;
  updateModeOptions();
  window.ramaControl.setPreferredMode(value)
    .then(() => refreshOverview())
    .catch((error) => message(error.message || String(error), true));
}

$("chooseProject").addEventListener("click", async () => {
  try {
    const result = await window.ramaControl.chooseProject();
    if (!result.canceled) {
      projectRoot = result.projectRoot;
      $("projectPath").textContent = projectRoot;
      message("Workspace connected.");
      lock(false);
      await refreshOverview();
    }
  } catch (error) {
    message(error.message || String(error), true);
  }
});
$("install").addEventListener("click", () => call("install"));
$("configure").addEventListener("click", () => call("configure"));
$("start").addEventListener("click", () => call("start"));
$("restart").addEventListener("click", () => call("restart"));
$("stop").addEventListener("click", () => call("stop"));
$("refresh").addEventListener("click", refresh);
$("loadLogs").addEventListener("click", () => call("logs", $("logService").value));
$("createBackup").addEventListener("click", () => call("backup"));
$("restoreBackup").addEventListener("click", restoreBackup);
$("openBackups").addEventListener("click", async () => {
  try {
    await window.ramaControl.openBackupFolder();
    message("Opened the project backup folder.");
  } catch (error) {
    message(error.message || String(error), true);
  }
});
document.querySelectorAll('input[name="mode"]').forEach((radio) => {
  radio.addEventListener("change", () => setPreferredMode(radio.value));
});
document.querySelectorAll("[data-url]").forEach((button) => {
  button.addEventListener("click", async () => {
    try {
      await window.ramaControl.openLocal(button.dataset.url);
    } catch (error) {
      message(error.message || String(error), true);
    }
  });
});
window.addEventListener("resize", () => {
  drawChart("cpuChart", cpuHistory, "#b99af5", (value) => `${value.toFixed(1)}%`);
  drawChart("memoryChart", memoryHistory, "#71c9ad", formatBytes);
});

(async () => {
  try {
    const settings = await window.ramaControl.getProject();
    projectRoot = settings.projectRoot || "";
    preferredMode = MODES.includes(settings.preferredMode) ? settings.preferredMode : "hybrid";
    const selected = document.querySelector(`input[name="mode"][value="${preferredMode}"]`);
    if (selected) selected.checked = true;
    $("projectPath").textContent = projectRoot || "No project folder selected";
    lock(false);
    updateModeOptions();
    if (projectRoot) {
      await refreshOverview();
      message("Live workspace monitoring is ready.");
    } else {
      message("Choose the RamaMeTube project folder to begin.");
    }
  } catch (error) {
    message(error.message || String(error), true);
  }
})();

setInterval(() => {
  if ($("autoRefresh").checked && !busy && projectRoot) {
    refresh().catch((error) => message(error.message || String(error), true));
  }
}, 15000);
