import { request } from "./client";
import type { Device, ExportJob, Usage } from "../types";

export interface AccountActivity { id: number; action: string; created_at: string; }

export const settingsApi = {
  activity: (limit = 50) => request<{ items: AccountActivity[] }>("/account/activity", { query: { limit } }),
  usage: () => request<Usage>("/storage/usage"),

  deleteTranscodes: () =>
    request<{ removed: number; freed_bytes: number }>("/storage/transcodes", { method: "DELETE" }),

  startExport: () => request<ExportJob>("/storage/export", { method: "POST" }),

  exportStatus: (jobId: string) => request<ExportJob>(`/storage/export/${jobId}`),

  devices: () => request<Device[]>("/devices"),

  signOutDevice: (deviceId: string) => request<void>(`/devices/${deviceId}`, { method: "DELETE" }),

  signOutEverywhere: () => request<void>("/devices/sign-out-all", { method: "POST" }),

  deleteAccount: (password: string, code?: string) =>
    request<{ status: string }>("/account", { method: "DELETE", json: { password, code } }),
};
