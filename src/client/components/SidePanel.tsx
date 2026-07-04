import RotateCcw from "lucide-react/dist/esm/icons/rotate-ccw";
import Server from "lucide-react/dist/esm/icons/server";
import Users from "lucide-react/dist/esm/icons/users";
import type { AppSnapshot, ConversionProgressPayload, ExportJob } from "../../shared/types.js";
import { api } from "../api.js";
import styles from "../App.module.css";
import { useEffect, useState } from "react";

interface SidePanelProps {
  snapshot: AppSnapshot | null;
  progress: ConversionProgressPayload | null;
  onRestore: (sessionId: string) => void;
}

export function SidePanel({ snapshot, progress, onRestore }: SidePanelProps) {
  const [sessions, setSessions] = useState<Array<{ id: string; title: string; updatedAt: string; isActive: boolean }>>([]);
  const [status, setStatus] = useState<{
    bytesInDataDir: number;
    lanUrls: string[];
    powerpointConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    if (!snapshot?.isPresenter) {
      return;
    }
    void api.getSessions().then((result) => setSessions(result.sessions)).catch(() => setSessions([]));
    void api.getStatus().then(setStatus).catch(() => setStatus(null));
  }, [snapshot?.isPresenter, snapshot?.currentSession?.id, snapshot?.currentDocument?.status]);

  return (
    <aside className={styles.sidePanel}>
      <section className={styles.panelSection}>
        <h2>
          <Users size={16} /> 在线
        </h2>
        <div className={styles.participantList}>
          {(snapshot?.participants ?? []).map((participant) => (
            <div className={styles.participantRow} key={participant.id}>
              <span className={styles.avatarDot} style={{ background: participant.color }} />
              <span>{participant.name}</span>
              {participant.isPresenter ? <small>主持人</small> : null}
            </div>
          ))}
          {!snapshot?.participants.length ? <p className={styles.mutedText}>等待终端连接</p> : null}
        </div>
      </section>

      <section className={styles.panelSection}>
        <h2>
          <Server size={16} /> 转换中
        </h2>
        <div className={styles.progressBlock}>
          <span>{progress?.message ?? documentStatusText(snapshot?.currentDocument?.status)}</span>
          <div className={styles.progressTrack}>
            <div
              className={styles.progressFill}
              style={{
                width: progress?.totalPages ? `${(progress.completedPages / progress.totalPages) * 100}%` : "0%"
              }}
            />
          </div>
        </div>
      </section>

      <section className={styles.panelSection}>
        <h2>导出</h2>
        <ExportJobs jobs={snapshot?.exportJobs ?? []} />
      </section>

      {snapshot?.isPresenter ? (
        <>
          <section className={styles.panelSection}>
            <h2>
              <RotateCcw size={16} /> 历史
            </h2>
            <div className={styles.historyList}>
              {sessions.slice(0, 8).map((session) => (
                <button
                  key={session.id}
                  className={session.isActive ? styles.activeHistoryItem : styles.historyItem}
                  onClick={() => onRestore(session.id)}
                >
                  <span>{session.title}</span>
                  <small>{new Date(session.updatedAt).toLocaleString()}</small>
                </button>
              ))}
              {sessions.length === 0 ? <p className={styles.mutedText}>暂无历史会话</p> : null}
            </div>
          </section>

          <section className={styles.panelSection}>
            <h2>系统</h2>
            <p className={styles.systemLine}>数据目录：{status ? formatBytes(status.bytesInDataDir) : "读取中"}</p>
            <p className={styles.systemLine}>PowerPoint：{status?.powerpointConfigured ? "已检测" : "未检测到"}</p>
            <div className={styles.urlList}>
              {(status?.lanUrls ?? snapshot.server.lanUrls).map((url) => (
                <code key={url}>{url}</code>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </aside>
  );
}

function ExportJobs({ jobs }: { jobs: ExportJob[] }) {
  if (jobs.length === 0) {
    return <p className={styles.mutedText}>尚未生成导出文件</p>;
  }
  return (
    <div className={styles.exportList}>
      {jobs.map((job) => (
        <div className={styles.exportRow} key={job.id}>
          <span>{exportStatusText(job.status)}</span>
          {job.downloadUrl ? <a href={job.downloadUrl}>下载</a> : null}
          {job.error ? <small title={job.error}>生成失败，请查看日志</small> : null}
        </div>
      ))}
    </div>
  );
}

function documentStatusText(status: string | undefined): string {
  if (status === "ready") {
    return "转换完成";
  }
  if (status === "failed") {
    return "转换失败";
  }
  if (status === "processing") {
    return "转换中";
  }
  return "等待文件";
}

function exportStatusText(status: string): string {
  if (status === "ready") {
    return "已生成";
  }
  if (status === "failed") {
    return "失败";
  }
  if (status === "processing") {
    return "生成中";
  }
  return "排队中";
}

function formatBytes(value: number): string {
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  if (value < 1024 * 1024 * 1024) {
    return `${(value / 1024 / 1024).toFixed(1)} MB`;
  }
  return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
