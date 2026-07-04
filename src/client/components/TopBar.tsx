import FileText from "lucide-react/dist/esm/icons/file-text";
import LogIn from "lucide-react/dist/esm/icons/log-in";
import Users from "lucide-react/dist/esm/icons/users";
import Wifi from "lucide-react/dist/esm/icons/wifi";
import type { AppSnapshot } from "../../shared/types.js";
import styles from "../App.module.css";

interface TopBarProps {
  snapshot: AppSnapshot | null;
  connected: boolean;
  onLoginClick: () => void;
}

export function TopBar({ snapshot, connected, onLoginClick }: TopBarProps) {
  const documentName = snapshot?.currentDocument?.originalName ?? "未打开文件";
  const page = snapshot?.currentSession?.currentPage ?? 0;
  const total = snapshot?.currentDocument?.pageCount || snapshot?.pages.length || 0;

  return (
    <header className={styles.topBar}>
      <div className={styles.brandBlock}>
        <div className={styles.brandMark}>
          <FileText size={20} strokeWidth={2.4} />
        </div>
        <div>
          <h1>局域网同步讲演</h1>
          <p>{documentName}</p>
        </div>
      </div>
      <div className={styles.statusStrip}>
        <span className={connected ? styles.goodStatus : styles.badStatus}>
          <Wifi size={15} /> {connected ? "已连接" : "离线"}
        </span>
        <span>
          <Users size={15} /> 在线 {snapshot?.participants.length ?? 0}
        </span>
        <span>
          页码 {total ? `${page}/${total}` : "-"}
        </span>
        {snapshot?.isPresenter ? (
          <span className={styles.presenterTag}>主持人</span>
        ) : (
          <button className={styles.linkButton} onClick={onLoginClick}>
            <LogIn size={15} /> 输入 PIN
          </button>
        )}
      </div>
    </header>
  );
}
