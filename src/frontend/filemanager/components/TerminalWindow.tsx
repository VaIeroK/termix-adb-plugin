import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, RotateCw } from "lucide-react";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import xtermCss from "@xterm/xterm/css/xterm.css?inline";
import { shellSocketUrl } from "../../app";
import type { SSHHost } from "../host-types";
import { DraggableWindow } from "./DraggableWindow";
import { useWindowManager } from "./WindowManager";
import { useTranslation } from "@termix-ssh/plugin-sdk/frontend";

type TerminalStatus =
  "connecting" | "authorizing" | "ready" | "closed" | "error";

interface TerminalWindowProps {
  windowId: string;
  hostConfig: SSHHost;
  initialPath: string;
  executeCommand?: string;
  onPromoteToTab?: (path?: string) => void;
}

const encoder = new TextEncoder();

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function ensureXtermCss(): void {
  const id = "termix-adb-xterm-css";
  if (document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = xtermCss;
  document.head.appendChild(style);
}

export function TerminalWindow({
  windowId,
  hostConfig,
  initialPath,
  executeCommand,
  onPromoteToTab,
}: TerminalWindowProps) {
  const { t } = useTranslation();
  const { closeWindow, maximizeWindow, focusWindow, windows } =
    useWindowManager();
  const currentWindow = windows.find((window) => window.id === windowId);
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<TerminalStatus>("connecting");
  const [detail, setDetail] = useState("");

  const fit = useCallback(() => {
    const element = containerRef.current;
    if (!element?.clientWidth || !element.clientHeight) return;
    try {
      fitRef.current?.fit();
    } catch {
      // The window can be laid out before xterm is ready.
    }
  }, []);

  useEffect(() => {
    ensureXtermCss();
    const element = containerRef.current;
    if (!element) return;
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
      fontSize: 14,
      scrollback: 5000,
      allowProposedApi: true,
      theme: { background: "#0b0b0c", foreground: "#e4e4e7" },
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(element);
    terminalRef.current = terminal;
    fitRef.current = fitAddon;
    fit();

    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
      terminal.dispose();
      terminalRef.current = null;
      fitRef.current = null;
    };
  }, [fit]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    let cancelled = false;
    let socket: WebSocket | null = null;
    let finished = false;
    let commandSent = false;
    terminal.reset();
    setStatus("connecting");
    setDetail("");

    const data = terminal.onData((input) => {
      if (socket?.readyState === WebSocket.OPEN)
        socket.send(encoder.encode(input));
    });
    const resize = terminal.onResize(({ cols, rows }) => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "resize", cols, rows }));
      }
    });

    void (async () => {
      try {
        fit();
        const target = await shellSocketUrl(
          String(hostConfig.id),
          terminal.cols,
          terminal.rows,
        );
        if (cancelled) return;
        if (!target)
          throw new Error("Could not create an ADB terminal connection");
        socket = new WebSocket(target.url, target.protocols);
        socket.binaryType = "arraybuffer";
        socketRef.current = socket;
        socket.onmessage = (event) => {
          if (typeof event.data !== "string") {
            terminal.write(new Uint8Array(event.data as ArrayBuffer));
            return;
          }
          let message: {
            type?: string;
            phase?: TerminalStatus;
            code?: number;
            message?: string;
          };
          try {
            message = JSON.parse(event.data) as typeof message;
          } catch {
            return;
          }
          if (message.type === "phase" && message.phase) {
            setStatus(message.phase);
            if (message.phase === "ready" && !commandSent) {
              commandSent = true;
              const run = executeCommand
                ? ` && ${shellQuote(executeCommand)}`
                : "";
              socket?.send(
                encoder.encode(
                  `cd ${shellQuote(initialPath)} && clear${run}\n`,
                ),
              );
              terminal.focus();
            }
          } else if (message.type === "exit") {
            finished = true;
            setStatus("closed");
            setDetail(
              message.code
                ? `Process exited with code ${message.code}`
                : "Session ended",
            );
          } else if (message.type === "error") {
            finished = true;
            setStatus("error");
            setDetail(message.message || "ADB connection failed");
          }
        };
        socket.onclose = () => {
          if (cancelled || finished) return;
          setStatus("closed");
          setDetail("Connection closed");
        };
        socket.onerror = () => {
          if (cancelled || finished) return;
          finished = true;
          setStatus("error");
          setDetail("Could not connect to the device");
        };
      } catch (error) {
        if (cancelled) return;
        setStatus("error");
        setDetail(error instanceof Error ? error.message : String(error));
      }
    })();

    return () => {
      cancelled = true;
      data.dispose();
      resize.dispose();
      if (socketRef.current === socket) socketRef.current = null;
      socket?.close();
    };
  }, [attempt, executeCommand, fit, hostConfig.id, initialPath]);

  if (!currentWindow) return null;
  const connected = status === "ready";
  const statusText =
    status === "connecting"
      ? t("adb.connecting")
      : status === "authorizing"
        ? t("adb.authorizing")
        : status === "ready"
          ? t("adb.ready")
          : detail || t("adb.closed");

  return (
    <DraggableWindow
      title={
        executeCommand
          ? `Run: ${executeCommand}`
          : `${hostConfig.name || hostConfig.ip} — ${initialPath}`
      }
      // WindowManager clamps these coordinates to the available viewport.
      // Use its stored values instead of the original offsets, which may put
      // the terminal beyond the screen on a smaller window.
      initialX={currentWindow.x}
      initialY={currentWindow.y}
      initialWidth={800}
      initialHeight={500}
      minWidth={420}
      minHeight={260}
      onClose={() => closeWindow(windowId)}
      onMaximize={() => maximizeWindow(windowId)}
      onFocus={() => focusWindow(windowId)}
      onResize={fit}
      isMaximized={currentWindow.isMaximized}
      zIndex={currentWindow.zIndex}
      titleActions={
        <>
          {!connected && (
            <button
              type="button"
              title={t("adb.reconnect")}
              aria-label={t("adb.reconnect")}
              className="p-1 rounded hover:bg-white/10"
              onClick={() => setAttempt((value) => value + 1)}
            >
              <RotateCw className="size-3.5" />
            </button>
          )}
          {onPromoteToTab && (
            <button
              type="button"
              title="Open in tab"
              aria-label="Open in tab"
              className="p-1 rounded hover:bg-white/10"
              onClick={() => {
                onPromoteToTab(initialPath);
                closeWindow(windowId);
              }}
            >
              <ArrowUpRight className="size-3.5" />
            </button>
          )}
        </>
      }
    >
      <div
        className="h-full flex flex-col bg-[#0b0b0c]"
        onMouseDown={() => terminalRef.current?.focus()}
      >
        <div ref={containerRef} className="min-h-0 flex-1 p-1" />
        {!connected && (
          <div className="absolute inset-x-0 bottom-2 flex justify-center pointer-events-none">
            <div className="rounded bg-black/80 px-2 py-1 text-xs text-zinc-300">
              {statusText}
            </div>
          </div>
        )}
      </div>
    </DraggableWindow>
  );
}
