import "@xterm/xterm/css/xterm.css";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal as XTerm, type ITheme } from "@xterm/xterm";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

export type TerminalHandle = {
  write(data: string): void;
  clear(): void;
  focus(): void;
  size(): { cols: number; rows: number };
};

type TerminalProps = {
  ref: Ref<TerminalHandle>;
  isActive: boolean;
  onType: (data: string) => void;
  onResize: (size: { cols: number; rows: number }) => void;
};

const MAX_INPUT_LENGTH = 16_000;

function readTheme(): ITheme {
  const styles = getComputedStyle(document.documentElement);
  const color = (name: string) => styles.getPropertyValue(`--${name}`).trim();

  return {
    background: color("surface"),
    foreground: color("ink"),
    cursor: color("accent"),
    cursorAccent: color("surface"),
    selectionBackground: color("accent-soft"),
    red: color("danger"),
    brightRed: color("danger"),
    green: color("success"),
    brightGreen: color("success"),
    yellow: color("warning"),
    brightYellow: color("warning"),
    blue: color("accent"),
    brightBlue: color("accent"),
    magenta: color("code-function"),
    brightMagenta: color("code-function"),
    cyan: color("accent"),
    brightCyan: color("accent"),
    white: color("muted"),
    brightWhite: color("ink"),
  };
}

export function Terminal({ ref, isActive, onType, onResize }: TerminalProps) {
  const container = useRef<HTMLDivElement>(null);
  const terminal = useRef<XTerm | null>(null);
  const handlers = useRef({ onType, onResize });
  handlers.current = { onType, onResize };

  useImperativeHandle(ref, () => ({
    write: (data) => terminal.current?.write(data),
    clear: () => terminal.current?.reset(),
    focus: () => terminal.current?.focus(),
    size: () => ({
      cols: terminal.current?.cols ?? 80,
      rows: terminal.current?.rows ?? 24,
    }),
  }));

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    const term = new XTerm({
      fontFamily: '"JetBrains Mono Variable", ui-monospace, Menlo, monospace',
      fontSize: 14,
      lineHeight: 1.4,
      scrollback: 5000,
      minimumContrastRatio: 4.5,
      disableStdin: true,
      theme: readTheme(),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(element);
    terminal.current = term;

    term.onData((data) => {
      for (let i = 0; i < data.length; i += MAX_INPUT_LENGTH) {
        handlers.current.onType(data.slice(i, i + MAX_INPUT_LENGTH));
      }
    });
    term.onResize(({ cols, rows }) => handlers.current.onResize({ cols, rows }));

    const resizing = new ResizeObserver(() => fit.fit());
    resizing.observe(element);
    void document.fonts.load('14px "JetBrains Mono Variable"').then(() => {
      if (terminal.current !== term) return;
      term.options.fontFamily = `${term.options.fontFamily}, monospace`;
      fit.fit();
    });

    const themeChange = new MutationObserver(() => {
      term.options.theme = readTheme();
    });
    themeChange.observe(document.documentElement, {
      attributeFilter: ["data-theme"],
    });

    return () => {
      resizing.disconnect();
      themeChange.disconnect();
      terminal.current = null;
      term.dispose();
    };
  }, []);

  useEffect(() => {
    const term = terminal.current;
    if (!term) return;
    term.options.disableStdin = !isActive;
    term.options.cursorBlink = isActive;
    term.write(isActive ? "\x1b[?25h" : "\x1b[?25l"); // shows or hides the cursor
  }, [isActive]);

  return <div ref={container} className="h-full" />;
}
