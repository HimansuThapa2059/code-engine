import { useTheme } from "../lib/useTheme";
import { Button } from "./Button";
import { MoonIcon, SunIcon } from "./icons";

const REPO_URL =
  "https://github.com/HimansuThapa2059/code-engine/tree/interactive";

export function Header() {
  const { theme, toggleTheme } = useTheme();
  const nextTheme = theme === "dark" ? "light" : "dark";

  return (
    <header className="flex items-center justify-between gap-4 py-5">
      <div className="flex items-center gap-3">
        <img src="/favicon.svg" alt="" className="size-8" />
        <h1 className="font-serif text-2xl font-semibold tracking-tight">
          Code Engine{" "}
          <span className="font-normal text-muted">Interactive</span>
        </h1>
      </div>
      <nav className="-mr-3 flex items-center gap-1">
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 items-center rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:bg-sunken hover:text-ink"
        >
          GitHub
        </a>
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          aria-label={`Switch to ${nextTheme} mode`}
          title={`Switch to ${nextTheme} mode`}
        >
          {theme === "dark" ? (
            <SunIcon className="size-5" />
          ) : (
            <MoonIcon className="size-5" />
          )}
        </Button>
      </nav>
    </header>
  );
}
