import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

const programs = [
  {
    language: "typescript",
    code: [
      "enum Level { One = 1 }",
      "const name: string = 'hello';",
      "console.log(name, Level.One);",
    ].join("\n"),
    broken: "const = 1;",
  },
  {
    language: "go",
    code: [
      "package main",
      'import "fmt"',
      'func main() { fmt.Println("hello", 1) }',
    ].join("\n"),
    broken: "package main\nfunc main() { x := 1 }",
  },
  {
    language: "cpp",
    code: [
      "#include <iostream>",
      'int main() { std::cout << "hello " << 1 << std::endl; }',
    ].join("\n"),
    broken: "int main() { return x; }",
  },
  {
    language: "java",
    code: [
      "public class Main {",
      "  public static void main(String[] args) {",
      '    System.out.println("hello " + 1);',
      "  }",
      "}",
    ].join("\n"),
    broken: "public class Main { int x = \"text\"; }",
  },
];

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe.each(programs)("$language runner", ({ language, code, broken }) => {
  it("runs the code", async () => {
    const job = await runJob({ language, code });
    const result = await waitForJob(job.jobId, 25000);

    expect(result.status).toBe("success");
    expect(result.result).toBe("hello 1\n");
    expect(result.exitCode).toBe(0);
  }, 30000);

  it("reports broken code as an error", async () => {
    const job = await runJob({ language, code: broken });
    const result = await waitForJob(job.jobId, 25000);

    expect(result.status).toBe("error");
    expect(result.error.code).toBe("RUNTIME_ERROR");
    expect(result.result).not.toBe("");
  }, 30000);
});
