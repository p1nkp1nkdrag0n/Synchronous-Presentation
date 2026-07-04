import type { ButtonHTMLAttributes, ComponentType } from "react";
import type { LucideProps } from "lucide-react";
import styles from "../App.module.css";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ComponentType<LucideProps>;
  label: string;
  active?: boolean;
  compact?: boolean;
}

export function IconButton({ icon: Icon, label, active, compact, className, ...props }: IconButtonProps) {
  return (
    <button
      {...props}
      className={[styles.iconButton, active ? styles.activeButton : "", compact ? styles.compactButton : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
      title={label}
      aria-label={label}
    >
      <Icon size={16} strokeWidth={2.2} />
      <span>{label}</span>
    </button>
  );
}
