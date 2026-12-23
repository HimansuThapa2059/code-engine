import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import type { Extension } from "@codemirror/state";

export type Sample = { name: string; code: string };

export type Language = {
  id: string;
  label: string;
  extension: Extension;
  samples: [Sample, ...Sample[]];
};

export const languages: [Language, ...Language[]] = [
  {
    id: "javascript",
    label: "JavaScript",
    extension: javascript(),
    samples: [
      {
        name: "Hello world",
        code: `const names = ["Kathmandu", "Pokhara", "Lalitpur"];

for (const name of names) {
  console.log(\`Hello, \${name}!\`);
}
`,
      },
      {
        name: "Live output",
        code: `let count = 0;

const timer = setInterval(() => {
  count += 1;
  console.log(\`Step \${count} of 5\`);
  if (count === 5) clearInterval(timer);
}, 1000);
`,
      },
      {
        name: "Timeout",
        code: `console.log("This loop never ends...");

while (true) {}
`,
      },
      {
        name: "Out of memory",
        code: `console.log("Filling up the memory...");

const chunks = [];
while (true) {
  chunks.push(Buffer.alloc(10_000_000, 1));
}
`,
      },
    ],
  },
  {
    id: "python",
    label: "Python",
    extension: python(),
    samples: [
      {
        name: "Hello world",
        code: `names = ["Kathmandu", "Pokhara", "Lalitpur"]

for name in names:
    print(f"Hello, {name}!")
`,
      },
      {
        name: "Live output",
        code: `import time

for step in range(1, 6):
    print(f"Step {step} of 5")
    time.sleep(1)
`,
      },
      {
        name: "Timeout",
        code: `print("This loop never ends...")

while True:
    pass
`,
      },
      {
        name: "Out of memory",
        code: `print("Filling up the memory...")

chunks = []
while True:
    chunks.append(bytearray(10_000_000))
`,
      },
    ],
  },
];

export const findLanguage = (id: string | null): Language =>
  languages.find((language) => language.id === id) ?? languages[0];
