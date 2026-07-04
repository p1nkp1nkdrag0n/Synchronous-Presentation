# 局域网同步讲演

Windows 单机局域网 Web 应用，用于同步展示 PDF/PPT/PPTX，并让所有访问端实时批注。

## 快速开始

1. 确认服务端 Windows 已安装 Microsoft PowerPoint。
2. 运行 `install.bat` 安装 Node 和 Python 依赖。
3. 运行 `start.bat` 构建并启动服务。
4. 在服务端浏览器打开 `http://127.0.0.1:3000`，首次设置主持人 PIN。
5. 局域网其他终端访问启动日志中显示的 `http://服务器IP:3000`。

如果其他主机无法访问，按 `start.bat` 提示用管理员权限手动放行 TCP 3000 端口。

## 数据

所有运行数据都在 `data/`：

- `data/app.sqlite`：会话、文档、批注、导出任务。
- `data/sources/`：上传的原始文件。
- `data/pages/`：转换后的 WebP 页图缓存。
- `data/exports/`：主持人导出的带批注 PDF。
- `data/logs/`：运行日志。

备份或迁移时复制整个 `data/` 目录即可。
