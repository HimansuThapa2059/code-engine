import dotenv from "dotenv";
import path from "path";

if (process.env["NODE_ENV"] === "test") {
  dotenv.config({
    path: [".env.test", ".env"].map((file) => path.resolve(process.cwd(), file)),
  });
} else {
  dotenv.config();
}
