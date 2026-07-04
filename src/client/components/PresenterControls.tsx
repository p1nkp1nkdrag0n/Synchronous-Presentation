import ChevronLeft from "lucide-react/dist/esm/icons/chevron-left";
import ChevronRight from "lucide-react/dist/esm/icons/chevron-right";
import Download from "lucide-react/dist/esm/icons/download";
import EyeOff from "lucide-react/dist/esm/icons/eye-off";
import FileDown from "lucide-react/dist/esm/icons/file-down";
import FolderOpen from "lucide-react/dist/esm/icons/folder-open";
import Trash2 from "lucide-react/dist/esm/icons/trash-2";
import type { AppSnapshot } from "../../shared/types.js";
import { IconButton } from "./IconButton.js";
import styles from "../App.module.css";

interface PresenterControlsProps {
  snapshot: AppSnapshot | null;
  pageInput: string;
  busy: boolean;
  onFileSelected: (file: File) => void;
  onPrev: () => void;
  onNext: () => void;
  onPageInputChange: (value: string) => void;
  onPageSubmit: () => void;
  onToggleAnnotations: () => void;
  onClearPage: () => void;
  onExport: () => void;
  onToggleSourceDownload: () => void;
}

export function PresenterControls({
  snapshot,
  pageInput,
  busy,
  onFileSelected,
  onPrev,
  onNext,
  onPageInputChange,
  onPageSubmit,
  onToggleAnnotations,
  onClearPage,
  onExport,
  onToggleSourceDownload
}: PresenterControlsProps) {
  const isPresenter = Boolean(snapshot?.isPresenter);
  const hasSession = Boolean(snapshot?.currentSession);
  const sourceEnabled = Boolean(snapshot?.currentSession?.sourceDownloadEnabled);

  return (
    <section className={styles.presenterBar} aria-label="主持控制">
      <label className={[styles.iconButton, !isPresenter ? styles.disabledButton : ""].join(" ")}>
        <FolderOpen size={16} strokeWidth={2.2} />
        <span>打开文件</span>
        <input
          type="file"
          accept=".pdf,.ppt,.pptx,application/pdf"
          hidden
          disabled={!isPresenter || busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) {
              onFileSelected(file);
            }
          }}
        />
      </label>
      <IconButton icon={ChevronLeft} label="上一页" disabled={!isPresenter || !hasSession} onClick={onPrev} />
      <IconButton icon={ChevronRight} label="下一页" disabled={!isPresenter || !hasSession} onClick={onNext} />
      <form
        className={styles.pageForm}
        onSubmit={(event) => {
          event.preventDefault();
          onPageSubmit();
        }}
      >
        <span>页码</span>
        <input
          value={pageInput}
          onChange={(event) => onPageInputChange(event.target.value)}
          disabled={!isPresenter || !hasSession}
          inputMode="numeric"
        />
      </form>
      <IconButton
        icon={EyeOff}
        label={snapshot?.currentSession?.annotationsVisible ? "隐藏批注" : "显示批注"}
        disabled={!isPresenter || !hasSession}
        active={!snapshot?.currentSession?.annotationsVisible}
        onClick={onToggleAnnotations}
      />
      <IconButton icon={Trash2} label="清空本页" disabled={!isPresenter || !hasSession} onClick={onClearPage} />
      <IconButton icon={FileDown} label="导出PDF" disabled={!isPresenter || !hasSession || busy} onClick={onExport} />
      <IconButton
        icon={Download}
        label={sourceEnabled ? "关闭原件" : "开放原件"}
        disabled={!isPresenter || !hasSession}
        active={sourceEnabled}
        onClick={onToggleSourceDownload}
      />
    </section>
  );
}
