import { cpp } from "@codemirror/lang-cpp";
import { go } from "@codemirror/lang-go";
import { java } from "@codemirror/lang-java";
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
    id: "typescript",
    label: "TypeScript",
    extension: javascript({ typescript: true }),
    samples: [
      {
        name: "Hello world",
        code: `type City = { name: string; country: string };

const cities: City[] = [
  { name: "Kathmandu", country: "Nepal" },
  { name: "Pokhara", country: "Nepal" },
];

for (const city of cities) {
  console.log(\`Hello, \${city.name} in \${city.country}!\`);
}
`,
      },
      {
        name: "Live output",
        code: `let count: number = 0;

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

const chunks: Buffer[] = [];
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
  {
    id: "go",
    label: "Go",
    extension: go(),
    samples: [
      {
        name: "Hello world",
        code: `package main

import "fmt"

func main() {
	names := []string{"Kathmandu", "Pokhara", "Lalitpur"}

	for _, name := range names {
		fmt.Printf("Hello, %s!\\n", name)
	}
}
`,
      },
      {
        name: "Live output",
        code: `package main

import (
	"fmt"
	"time"
)

func main() {
	for step := 1; step <= 5; step++ {
		fmt.Printf("Step %d of 5\\n", step)
		time.Sleep(time.Second)
	}
}
`,
      },
      {
        name: "Timeout",
        code: `package main

import "fmt"

func main() {
	fmt.Println("This loop never ends...")

	for {
	}
}
`,
      },
      {
        name: "Out of memory",
        code: `package main

import (
	"bytes"
	"fmt"
)

func main() {
	fmt.Println("Filling up the memory...")

	var chunks [][]byte
	for {
		chunks = append(chunks, bytes.Repeat([]byte("x"), 10_000_000))
	}
}
`,
      },
    ],
  },
  {
    id: "cpp",
    label: "C++",
    extension: cpp(),
    samples: [
      {
        name: "Hello world",
        code: `#include <iostream>
#include <string>
#include <vector>

int main() {
  std::vector<std::string> names = {"Kathmandu", "Pokhara", "Lalitpur"};

  for (const auto& name : names) {
    std::cout << "Hello, " << name << "!" << std::endl;
  }
}
`,
      },
      {
        name: "Live output",
        code: `#include <chrono>
#include <iostream>
#include <thread>

int main() {
  for (int step = 1; step <= 5; step++) {
    std::cout << "Step " << step << " of 5" << std::endl;
    std::this_thread::sleep_for(std::chrono::seconds(1));
  }
}
`,
      },
      {
        name: "Timeout",
        code: `#include <iostream>

int main() {
  std::cout << "This loop never ends..." << std::endl;

  volatile bool running = true;
  while (running) {
  }
}
`,
      },
      {
        name: "Out of memory",
        code: `#include <iostream>
#include <vector>

int main() {
  std::cout << "Filling up the memory..." << std::endl;

  std::vector<std::vector<char>> chunks;
  while (true) {
    chunks.emplace_back(10'000'000, 'x');
  }
}
`,
      },
    ],
  },
  {
    id: "java",
    label: "Java",
    extension: java(),
    samples: [
      {
        name: "Hello world",
        code: `import java.util.List;

public class Main {
  public static void main(String[] args) {
    List<String> names = List.of("Kathmandu", "Pokhara", "Lalitpur");

    for (String name : names) {
      System.out.println("Hello, " + name + "!");
    }
  }
}
`,
      },
      {
        name: "Live output",
        code: `public class Main {
  public static void main(String[] args) throws Exception {
    for (int step = 1; step <= 5; step++) {
      System.out.println("Step " + step + " of 5");
      Thread.sleep(1000);
    }
  }
}
`,
      },
      {
        name: "Timeout",
        code: `public class Main {
  public static void main(String[] args) {
    System.out.println("This loop never ends...");

    while (true) {
    }
  }
}
`,
      },
      {
        name: "Out of memory",
        code: `import java.util.ArrayList;
import java.util.List;

public class Main {
  public static void main(String[] args) {
    System.out.println("Filling up the memory...");

    List<byte[]> chunks = new ArrayList<>();
    while (true) {
      chunks.add(new byte[10_000_000]);
    }
  }
}
`,
      },
    ],
  },
];

export const findLanguage = (id: string | null): Language =>
  languages.find((language) => language.id === id) ?? languages[0];
