import { startServer, TestServer } from "./testServer";

let server: TestServer;

beforeAll(async () => {
  server = await startServer();
});

afterEach(() => server.stopAll(), 15_000);

afterAll(() => server.close());

const programs: Record<string, string> = {
  javascript: `const rl = require("readline").createInterface({ input: process.stdin, output: process.stdout });
rl.question("Name: ", (name) => { console.log("Hello " + name + "!"); rl.close(); });`,
  typescript: `import { createInterface } from "node:readline/promises";
const rl = createInterface({ input: process.stdin, output: process.stdout });
const name: string = await rl.question("Name: ");
console.log(\`Hello \${name}!\`);
rl.close();`,
  python: `name = input("Name: ")
print(f"Hello {name}!")`,
  go: `package main
import ("bufio"; "fmt"; "os"; "strings")
func main() {
  fmt.Print("Name: ")
  name, _ := bufio.NewReader(os.Stdin).ReadString('\\n')
  fmt.Printf("Hello %s!\\n", strings.TrimSpace(name))
}`,
  cpp: `#include <cstdio>
int main() {
  char name[50];
  printf("Name: ");
  scanf("%49s", name);
  printf("Hello %s!\\n", name);
}`,
  java: `import java.util.Scanner;
public class Main {
  public static void main(String[] args) {
    System.out.print("Name: ");
    System.out.println("Hello " + new Scanner(System.in).nextLine() + "!");
  }
}`,
};

describe("Languages", () => {
  it.each(Object.entries(programs))(
    "%s waits for input and answers",
    async (language, code) => {
      const tab = await server.run({ language, code });
      await tab.prints("Name: ");
      expect(tab.get("exit")).toBeUndefined();

      tab.type("Asha\r");
      expect(await tab.exit()).toMatchObject({ status: "success", exitCode: 0 });
      expect(tab.output).toContain("Hello Asha!");
    },
    40_000,
  );
});
