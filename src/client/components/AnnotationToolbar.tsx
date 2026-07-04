import Eraser from "lucide-react/dist/esm/icons/eraser";
import Hand from "lucide-react/dist/esm/icons/hand";
import Highlighter from "lucide-react/dist/esm/icons/highlighter";
import Pencil from "lucide-react/dist/esm/icons/pencil";
import Undo2 from "lucide-react/dist/esm/icons/undo-2";
import ZoomIn from "lucide-react/dist/esm/icons/zoom-in";
import ZoomOut from "lucide-react/dist/esm/icons/zoom-out";
import type { ClientTool } from "../../shared/types.js";
import { colorOptions } from "../storage.js";
import { IconButton } from "./IconButton.js";
import styles from "../App.module.css";

interface AnnotationToolbarProps {
  tool: ClientTool;
  color: string;
  strokeWidth: number;
  zoom: number;
  onToolChange: (tool: ClientTool) => void;
  onColorChange: (color: string) => void;
  onStrokeWidthChange: (size: number) => void;
  onUndo: () => void;
  onZoomChange: (next: number) => void;
}

export function AnnotationToolbar({
  tool,
  color,
  strokeWidth,
  zoom,
  onToolChange,
  onColorChange,
  onStrokeWidthChange,
  onUndo,
  onZoomChange
}: AnnotationToolbarProps) {
  return (
    <section className={styles.annotationBar} aria-label="批注工具">
      <IconButton icon={Pencil} label="画笔" active={tool === "pen"} onClick={() => onToolChange("pen")} />
      <IconButton icon={Highlighter} label="荧光笔" active={tool === "highlighter"} onClick={() => onToolChange("highlighter")} />
      <IconButton icon={Eraser} label="橡皮" active={tool === "eraser"} onClick={() => onToolChange("eraser")} />
      <IconButton icon={Hand} label="平移" active={tool === "pan"} onClick={() => onToolChange("pan")} />
      <IconButton icon={Undo2} label="撤销" onClick={onUndo} />
      <div className={styles.swatches} aria-label="颜色">
        {colorOptions.map((option) => (
          <button
            key={option}
            className={option === color ? styles.selectedSwatch : styles.swatch}
            style={{ background: option }}
            aria-label={`颜色 ${option}`}
            onClick={() => onColorChange(option)}
          />
        ))}
      </div>
      <label className={styles.sliderField}>
        <span>粗细</span>
        <input
          type="range"
          min={2}
          max={18}
          value={strokeWidth}
          onChange={(event) => onStrokeWidthChange(Number(event.target.value))}
        />
      </label>
      <div className={styles.zoomGroup}>
        <IconButton icon={ZoomOut} label="缩小" compact onClick={() => onZoomChange(Math.max(0.7, zoom - 0.1))} />
        <span>{Math.round(zoom * 100)}%</span>
        <IconButton icon={ZoomIn} label="放大" compact onClick={() => onZoomChange(Math.min(2.2, zoom + 0.1))} />
      </div>
    </section>
  );
}
