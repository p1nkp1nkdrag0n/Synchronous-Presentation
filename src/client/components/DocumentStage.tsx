import type { Socket } from "socket.io-client";
import type { AnnotationStroke, ClientTool, PageAsset, Point } from "../../shared/types.js";
import type { LocalIdentity } from "../storage.js";
import styles from "../App.module.css";
import { useCallback, useEffect, useRef, type PointerEvent } from "react";

interface DocumentStageProps {
  page: PageAsset | null;
  pageNumber: number;
  annotations: AnnotationStroke[];
  annotationsVisible: boolean;
  tool: ClientTool;
  color: string;
  strokeWidth: number;
  zoom: number;
  identity: LocalIdentity;
  socket: Socket | null;
  conversionMessage: string;
}

interface DraftStroke {
  tool: "pen" | "highlighter";
  color: string;
  width: number;
  points: Point[];
}

export function DocumentStage({
  page,
  pageNumber,
  annotations,
  annotationsVisible,
  tool,
  color,
  strokeWidth,
  zoom,
  identity,
  socket,
  conversionMessage
}: DocumentStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef<DraftStroke | null>(null);
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image) {
      return;
    }
    const layoutWidth = image.offsetWidth;
    const layoutHeight = image.offsetHeight;
    if (layoutWidth <= 0 || layoutHeight <= 0) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${layoutWidth}px`;
    canvas.style.height = `${layoutHeight}px`;
    canvas.width = Math.max(1, Math.round(layoutWidth * dpr));
    canvas.height = Math.max(1, Math.round(layoutHeight * dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(dpr, dpr);
    if (annotationsVisible) {
      for (const stroke of annotations) {
        drawStroke(ctx, stroke, layoutWidth, layoutHeight);
      }
      if (draftRef.current) {
        drawStroke(ctx, draftRef.current, layoutWidth, layoutHeight);
      }
    }
    ctx.restore();
  }, [annotations, annotationsVisible]);

  useEffect(() => {
    redraw();
  }, [redraw, page?.imageUrl, zoom]);

  useEffect(() => {
    const onResize = () => redraw();
    window.addEventListener("resize", onResize);
    const observer = new ResizeObserver(onResize);
    if (imageRef.current) {
      observer.observe(imageRef.current);
    }
    return () => {
      window.removeEventListener("resize", onResize);
      observer.disconnect();
    };
  }, [redraw, page?.imageUrl]);

  const eventToPoint = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
      t: Date.now(),
      p: event.pressure || 0.5
    };
  };

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!page || !socket) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === "pan") {
      const scroll = scrollRef.current;
      if (scroll) {
        panRef.current = {
          x: event.clientX,
          y: event.clientY,
          left: scroll.scrollLeft,
          top: scroll.scrollTop
        };
      }
      return;
    }
    if (tool === "eraser") {
      const rect = event.currentTarget.getBoundingClientRect();
      const hit = findHitAnnotation(eventToPoint(event), annotations, rect.width, rect.height);
      if (hit) {
        socket.emit("annotation:delete", { annotationId: hit.id });
      }
      return;
    }
    draftRef.current = {
      tool,
      color,
      width: strokeWidth,
      points: [eventToPoint(event)]
    };
    redraw();
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const pan = panRef.current;
    if (pan && tool === "pan") {
      const scroll = scrollRef.current;
      if (scroll) {
        scroll.scrollLeft = pan.left - (event.clientX - pan.x);
        scroll.scrollTop = pan.top - (event.clientY - pan.y);
      }
      return;
    }
    if (!draftRef.current) {
      return;
    }
    draftRef.current.points.push(eventToPoint(event));
    redraw();
  };

  const finishStroke = () => {
    const draft = draftRef.current;
    draftRef.current = null;
    panRef.current = null;
    redraw();
    if (!draft || draft.points.length < 2 || !socket) {
      return;
    }
    socket.emit("annotation:create", {
      pageNumber,
      authorId: identity.id,
      authorName: identity.name,
      authorColor: identity.color,
      tool: draft.tool,
      color: draft.color,
      width: draft.width,
      points: simplifyPoints(draft.points)
    });
  };

  return (
    <main className={styles.stageShell}>
      <div className={styles.stageViewport} ref={scrollRef}>
        {page ? (
          <div className={styles.pageFrame} style={{ transform: `scale(${zoom})` }}>
            <img
              ref={imageRef}
              src={page.imageUrl}
              alt={`第 ${pageNumber} 页`}
              className={styles.pageImage}
              onLoad={redraw}
              draggable={false}
            />
            <canvas
              ref={canvasRef}
              className={styles.annotationCanvas}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
            />
          </div>
        ) : (
          <div className={styles.emptyStage}>
            <strong>{conversionMessage || "等待打开 PDF/PPT 文件"}</strong>
            <span>主持人打开文件后，所有局域网终端会自动同步到当前页。</span>
          </div>
        )}
      </div>
    </main>
  );
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Pick<AnnotationStroke, "tool" | "color" | "width" | "points">,
  width: number,
  height: number
) {
  const points = stroke.points;
  if (points.length < 2) {
    return;
  }
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = stroke.tool === "highlighter" ? 0.42 : 1;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = Math.max(1.5, stroke.width * (width / 1920));
  ctx.beginPath();
  ctx.moveTo(points[0].x * width, points[0].y * height);
  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1];
    const current = points[index];
    const midX = ((previous.x + current.x) / 2) * width;
    const midY = ((previous.y + current.y) / 2) * height;
    ctx.quadraticCurveTo(previous.x * width, previous.y * height, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x * width, last.y * height);
  ctx.stroke();
  ctx.restore();
}

function findHitAnnotation(point: Point, annotations: AnnotationStroke[], width: number, height: number): AnnotationStroke | null {
  for (let index = annotations.length - 1; index >= 0; index--) {
    const stroke = annotations[index];
    const threshold = Math.max(10, stroke.width * (width / 1920) + 8);
    for (let pointIndex = 1; pointIndex < stroke.points.length; pointIndex++) {
      const a = stroke.points[pointIndex - 1];
      const b = stroke.points[pointIndex];
      const distance = distanceToSegment(
        point.x * width,
        point.y * height,
        a.x * width,
        a.y * height,
        b.x * width,
        b.y * height
      );
      if (distance <= threshold) {
        return stroke;
      }
    }
  }
  return null;
}

function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function simplifyPoints(points: Point[]): Point[] {
  if (points.length <= 600) {
    return points;
  }
  const step = Math.ceil(points.length / 600);
  return points.filter((_, index) => index % step === 0 || index === points.length - 1);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
