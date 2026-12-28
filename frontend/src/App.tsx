import { useRef, useState } from "react";
import { Button } from "./components/Button";
import { CodeEditor } from "./components/CodeEditor";
import { Header } from "./components/Header";
import { PlayIcon, StopIcon } from "./components/icons";
import { Panel } from "./components/Panel";
import { Select } from "./components/Select";
import type { TerminalHandle } from "./components/Terminal";
import { TerminalPanel } from "./components/TerminalPanel";
import { findLanguage, languages, type Language } from "./lib/languages";
import { storage } from "./lib/storage";
import { useCapacity } from "./lib/useCapacity";
import { useSession } from "./lib/useSession";

const MAX_CODE_LENGTH = 10_000;
const RUN_SHORTCUT = navigator.platform.startsWith("Mac") ? "⌘ Enter" : "Ctrl Enter";

const loadCode = (language: Language) =>
  storage.get(`code:${language.id}`) ?? language.samples[0].code;

export function App() {
  const [language, setLanguage] = useState(() =>
    findLanguage(storage.get("language")),
  );
  const [code, setCode] = useState(() => loadCode(language));
  const [replacedCode, setReplacedCode] = useState<string | null>(null);
  const terminal = useRef<TerminalHandle>(null);
  const { session, start, stop, reset, type, resize } = useSession(terminal);
  const capacity = useCapacity(session.status);

  const sampleIndex = language.samples.findIndex((s) => s.code === code);
  const isOpen = ["starting", "waiting", "running"].includes(session.status);
  const isTooLong = code.trim().length > MAX_CODE_LENGTH;
  const canRun = !isOpen && !isTooLong && code.trim() !== "";

  const saveCode = (next: string) => {
    setCode(next);
    storage.set(`code:${language.id}`, next);
  };

  const changeCode = (next: string) => {
    saveCode(next);
    setReplacedCode(null);
  };

  const changeLanguage = (id: string) => {
    const next = findLanguage(id);
    storage.set("language", next.id);
    setLanguage(next);
    setCode(loadCode(next));
    setReplacedCode(null);
    reset();
  };

  const changeSample = (index: number) => {
    const sample = language.samples[index];
    if (!sample) return;
    setReplacedCode(sampleIndex === -1 ? code : null);
    saveCode(sample.code);
    reset();
  };

  const runCode = () => {
    if (canRun) start(language.id, code);
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-5 pb-6 sm:px-8 lg:h-dvh lg:min-h-[36rem]">
      <Header />

      <main className="flex min-h-0 flex-1 flex-col gap-5">
        <div className="flex flex-wrap items-end gap-4">
          <Select
            label="Language"
            value={language.id}
            onChange={(e) => changeLanguage(e.target.value)}
          >
            {languages.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>

          <Select
            label="Sample"
            value={sampleIndex}
            onChange={(e) => changeSample(Number(e.target.value))}
          >
            {sampleIndex === -1 && <option value={-1}>Your code</option>}
            {language.samples.map(({ name }, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </Select>

          {replacedCode !== null && (
            <Button variant="ghost" onClick={() => changeCode(replacedCode)}>
              Restore my code
            </Button>
          )}

          {isOpen ? (
            <Button className="w-full sm:ml-auto sm:w-32" onClick={stop}>
              <StopIcon />
              {session.status === "waiting" ? "Leave line" : "Stop"}
            </Button>
          ) : (
            <Button
              variant="primary"
              className="w-full sm:ml-auto sm:w-32"
              disabled={!canRun}
              onClick={runCode}
            >
              <PlayIcon />
              Run
            </Button>
          )}
        </div>

        <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-2">
          <Panel
            title="Code"
            footer={
              <>
                <span className={isTooLong ? "font-medium text-danger" : ""}>
                  {code.trim().length.toLocaleString("en")} of{" "}
                  {MAX_CODE_LENGTH.toLocaleString("en")} characters
                </span>
                <span className="hidden sm:inline">{RUN_SHORTCUT} to run</span>
              </>
            }
          >
            <CodeEditor
              key={language.id}
              code={code}
              language={language.extension}
              onChange={changeCode}
              onRun={runCode}
            />
          </Panel>

          <TerminalPanel
            terminal={terminal}
            session={session}
            capacity={capacity}
            onType={type}
            onResize={resize}
          />
        </div>
      </main>
    </div>
  );
}
