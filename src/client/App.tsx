import type { Socket } from "socket.io-client";
import type { AppSnapshot, AnnotationStroke, ClientTool, ConversionProgressPayload, ExportJob, Participant } from "../shared/types.js";
import { api } from "./api.js";
import styles from "./App.module.css";
import { AnnotationToolbar } from "./components/AnnotationToolbar.js";
import { DocumentStage } from "./components/DocumentStage.js";
import { PresenterControls } from "./components/PresenterControls.js";
import { SidePanel } from "./components/SidePanel.js";
import { TopBar } from "./components/TopBar.js";
import { createAppSocket } from "./socket.js";
import { colorOptions, loadIdentity, participantFromIdentity, saveIdentity, type LocalIdentity } from "./storage.js";
import { useCallback, useEffect, useMemo, useState } from "react";

export function App() {
  const [identity, setIdentity] = useState<LocalIdentity>(() => loadIdentity());
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [progress, setProgress] = useState<ConversionProgressPayload | null>(null);
  const [tool, setTool] = useState<ClientTool>("pen");
  const [color, setColor] = useState(identity.color);
  const [strokeWidth, setStrokeWidth] = useState(5);
  const [zoom, setZoom] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [pin, setPin] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void api.getSnapshot().then(setSnapshot).catch((error) => setMessage(error.message));
  }, []);

  useEffect(() => {
    const nextSocket = createAppSocket(identity);
    setSocket(nextSocket);

    nextSocket.on("connect", () => setConnected(true));
    nextSocket.on("disconnect", () => setConnected(false));
    nextSocket.on("state:snapshot", (next: AppSnapshot) => {
      setSnapshot(next);
      setPageInput(String(next.currentSession?.currentPage ?? 1));
    });
    nextSocket.on("participants:changed", (participants: Participant[]) => {
      setSnapshot((current) => (current ? { ...current, participants } : current));
    });
    nextSocket.on("page:changed", ({ pageNumber }: { pageNumber: number }) => {
      setSnapshot((current) =>
        current?.currentSession
          ? { ...current, currentSession: { ...current.currentSession, currentPage: pageNumber } }
          : current
      );
      setPageInput(String(pageNumber));
    });
    nextSocket.on("conversion:progress", (payload: ConversionProgressPayload) => {
      setProgress(payload);
      if (payload.completedPages > 0 || payload.status === "ready" || payload.status === "failed") {
        void api.getSnapshot().then(setSnapshot).catch(() => undefined);
      }
    });
    nextSocket.on("annotation:created", (stroke: AnnotationStroke) => {
      setSnapshot((current) => {
        if (!current?.currentSession || stroke.sessionId !== current.currentSession.id) {
          return current;
        }
        if (current.annotations.some((item) => item.id === stroke.id)) {
          return current;
        }
        return { ...current, annotations: [...current.annotations, stroke] };
      });
    });
    nextSocket.on("annotation:deleted", ({ annotationId }: { annotationId: string }) => {
      setSnapshot((current) =>
        current ? { ...current, annotations: current.annotations.filter((item) => item.id !== annotationId) } : current
      );
    });
    nextSocket.on("annotation:cleared", ({ deletedIds }: { deletedIds: string[] }) => {
      const deleted = new Set(deletedIds);
      setSnapshot((current) =>
        current ? { ...current, annotations: current.annotations.filter((item) => !deleted.has(item.id)) } : current
      );
    });
    nextSocket.on("annotations:visibility", ({ visible }: { visible: boolean }) => {
      setSnapshot((current) =>
        current?.currentSession
          ? { ...current, currentSession: { ...current.currentSession, annotationsVisible: visible } }
          : current
      );
    });
    nextSocket.on("sourceDownload:changed", ({ enabled }: { enabled: boolean }) => {
      setSnapshot((current) =>
        current?.currentSession
          ? { ...current, currentSession: { ...current.currentSession, sourceDownloadEnabled: enabled } }
          : current
      );
    });
    nextSocket.on("export:updated", (job: ExportJob) => {
      setSnapshot((current) => {
        if (!current) {
          return current;
        }
        const without = current.exportJobs.filter((item) => item.id !== job.id);
        return { ...current, exportJobs: [job, ...without].slice(0, 10) };
      });
    });

    return () => {
      nextSocket.disconnect();
    };
  }, [identity]);

  const currentPage = snapshot?.currentSession?.currentPage ?? 1;
  const totalPages = snapshot?.currentDocument?.pageCount || snapshot?.pages.length || 1;
  const currentPageAsset = useMemo(
    () => snapshot?.pages.find((page) => page.pageNumber === currentPage) ?? null,
    [snapshot?.pages, currentPage]
  );
  const visibleAnnotations = useMemo(
    () => (snapshot?.annotations ?? []).filter((stroke) => stroke.pageNumber === currentPage && !stroke.deletedAt),
    [snapshot?.annotations, currentPage]
  );

  const updateIdentity = (patch: Partial<LocalIdentity>) => {
    const next = { ...identity, ...patch };
    setIdentity(next);
    setColor(next.color);
    saveIdentity(next);
    socket?.emit("participant:update", participantFromIdentity(next));
  };

  const changePage = useCallback(
    (pageNumber: number) => {
      const nextPage = Math.max(1, Math.min(totalPages, pageNumber));
      socket?.emit("page:change", { pageNumber: nextPage }, (response: { ok: boolean; error?: string }) => {
        if (!response?.ok && response?.error) {
          setMessage(response.error);
        }
      });
    },
    [socket, totalPages]
  );

  const handleUpload = async (file: File) => {
    setBusy(true);
    setMessage("正在上传并准备转换");
    try {
      const next = await api.uploadFile(file);
      setSnapshot(next);
      setProgress({ documentId: next.currentDocument?.id ?? "", status: "queued", completedPages: 0, totalPages: 0, message: "转换排队中" });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const loginPresenter = async () => {
    setBusy(true);
    try {
      if (!snapshot?.setupConfigured) {
        await api.setup(pin);
      } else {
        await api.loginPresenter(pin);
      }
      setPin("");
      setShowLogin(false);
      const next = await api.getSnapshot();
      setSnapshot(next);
      socket?.disconnect();
      socket?.connect();
      setMessage("主持人权限已启用");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const clearCurrentPage = () => {
    socket?.emit("annotation:clear", { pageNumber: currentPage }, (response: { ok: boolean; error?: string }) => {
      if (!response?.ok && response?.error) {
        setMessage(response.error);
      }
    });
  };

  const toggleAnnotations = async () => {
    if (!snapshot?.currentSession) {
      return;
    }
    const visible = !snapshot.currentSession.annotationsVisible;
    await api.setAnnotationsVisible(visible).catch((error) => setMessage(error.message));
  };

  const toggleSourceDownload = async () => {
    if (!snapshot?.currentSession) {
      return;
    }
    const enabled = !snapshot.currentSession.sourceDownloadEnabled;
    await api.setSourceDownload(enabled).catch((error) => setMessage(error.message));
  };

  const createExport = async () => {
    setBusy(true);
    try {
      const result = await api.createExport();
      setSnapshot((current) => (current ? { ...current, exportJobs: [result.job, ...current.exportJobs] } : current));
      setMessage("已开始生成带批注 PDF");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const restoreSession = async (sessionId: string) => {
    try {
      setSnapshot(await api.restoreSession(sessionId));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const setupRequired = snapshot && !snapshot.setupConfigured;

  return (
    <div className={styles.appShell}>
      <TopBar snapshot={snapshot} connected={connected} onLoginClick={() => setShowLogin(true)} />
      <PresenterControls
        snapshot={snapshot}
        pageInput={pageInput}
        busy={busy}
        onFileSelected={handleUpload}
        onPrev={() => changePage(currentPage - 1)}
        onNext={() => changePage(currentPage + 1)}
        onPageInputChange={setPageInput}
        onPageSubmit={() => changePage(Number(pageInput))}
        onToggleAnnotations={toggleAnnotations}
        onClearPage={clearCurrentPage}
        onExport={createExport}
        onToggleSourceDownload={toggleSourceDownload}
      />
      <AnnotationToolbar
        tool={tool}
        color={color}
        strokeWidth={strokeWidth}
        zoom={zoom}
        onToolChange={setTool}
        onColorChange={(nextColor) => {
          setColor(nextColor);
          updateIdentity({ color: nextColor });
        }}
        onStrokeWidthChange={setStrokeWidth}
        onUndo={() => socket?.emit("annotation:undo", { authorId: identity.id })}
        onZoomChange={setZoom}
      />
      <div className={styles.workspace}>
        <DocumentStage
          page={currentPageAsset}
          pageNumber={currentPage}
          annotations={visibleAnnotations}
          annotationsVisible={snapshot?.currentSession?.annotationsVisible ?? true}
          tool={tool}
          color={color}
          strokeWidth={strokeWidth}
          zoom={zoom}
          identity={identity}
          socket={socket}
          conversionMessage={progress?.message ?? ""}
        />
        <SidePanel snapshot={snapshot} progress={progress} onRestore={restoreSession} />
      </div>
      <footer className={styles.identityBar}>
        <label>
          昵称
          <input value={identity.name} maxLength={24} onChange={(event) => updateIdentity({ name: event.target.value })} />
        </label>
        <div className={styles.identityColors}>
          {colorOptions.map((option) => (
            <button
              key={option}
              className={identity.color === option ? styles.selectedMiniSwatch : styles.miniSwatch}
              style={{ background: option }}
              aria-label={`身份颜色 ${option}`}
              onClick={() => updateIdentity({ color: option })}
            />
          ))}
        </div>
        {snapshot?.currentDocument && (snapshot.currentSession?.sourceDownloadEnabled || snapshot.isPresenter) ? (
          <a className={styles.sourceLink} href="/api/download/source">
            下载原件
          </a>
        ) : null}
        {message ? <span className={styles.notice}>{message}</span> : null}
      </footer>

      {(setupRequired || showLogin) && (
        <div className={styles.modalBackdrop}>
          <form
            className={styles.modal}
            onSubmit={(event) => {
              event.preventDefault();
              void loginPresenter();
            }}
          >
            <h2>{setupRequired ? "设置主持人 PIN" : "输入主持人 PIN"}</h2>
            <p>{setupRequired ? "首次启动需要设置一个主持人 PIN，用于打开文件、翻页和导出。" : "验证后会显示主持控制。"}</p>
            <input
              type="password"
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              minLength={4}
              autoFocus
              placeholder="至少 4 位"
            />
            <div className={styles.modalActions}>
              {!setupRequired ? (
                <button type="button" onClick={() => setShowLogin(false)}>
                  取消
                </button>
              ) : null}
              <button type="submit" disabled={busy || pin.length < 4}>
                确认
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
