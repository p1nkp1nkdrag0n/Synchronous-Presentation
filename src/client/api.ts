import type { AppSnapshot, ExportJob } from "../shared/types.js";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    headers: init?.body instanceof FormData ? undefined : { "Content-Type": "application/json" },
    ...init
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `请求失败：${response.status}`);
  }
  return (await response.json()) as T;
}

export const api = {
  getSnapshot: () => request<AppSnapshot>("/api/session/current"),
  setup: (pin: string) => request<{ ok: true }>("/api/setup", { method: "POST", body: JSON.stringify({ pin }) }),
  loginPresenter: (pin: string) =>
    request<{ ok: true }>("/api/auth/presenter", { method: "POST", body: JSON.stringify({ pin }) }),
  uploadFile: (file: File) => {
    const data = new FormData();
    data.append("file", file);
    return request<AppSnapshot>("/api/files/upload", { method: "POST", body: data });
  },
  setPage: (pageNumber: number) =>
    request("/api/session/current/page", { method: "POST", body: JSON.stringify({ pageNumber }) }),
  setAnnotationsVisible: (visible: boolean) =>
    request("/api/session/current/annotations-visible", {
      method: "POST",
      body: JSON.stringify({ visible })
    }),
  setSourceDownload: (enabled: boolean) =>
    request("/api/session/current/source-download", { method: "POST", body: JSON.stringify({ enabled }) }),
  createExport: () => request<{ job: ExportJob }>("/api/export", { method: "POST" }),
  getSessions: () =>
    request<{
      sessions: Array<{
        id: string;
        title: string;
        currentPage: number;
        isActive: boolean;
        documentName: string;
        documentStatus: string;
        updatedAt: string;
      }>;
    }>("/api/sessions"),
  restoreSession: (id: string) => request<AppSnapshot>(`/api/sessions/${id}/restore`, { method: "POST" }),
  getStatus: () =>
    request<{
      sessions: number;
      documents: number;
      annotations: number;
      bytesInDataDir: number;
      lanUrls: string[];
      dataDir: string;
      powerpointConfigured: boolean;
    }>("/api/status")
};
