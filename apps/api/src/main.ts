import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import * as cookieParser from "cookie-parser";
import * as express from "express";
import { join, dirname } from "path";
import * as fs from "fs";
import { ConfigService } from "@nestjs/config";
import { AppModule } from "./app.module";

/**
 * Muat .env dari root proyek (turbo/monorepo) secara eksplisit.
 * @nestjs/config hanya mencari .env dari cwd saat runtime, yang bisa
 * berbeda dengan root monorepo.
 */
function loadEnvFile() {
  const envPath = join(__dirname, "..", "..", "..", ".env");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (match) {
        const key = match[1];
        let val = match[2].trim();
        // Buang kutip ganda tunggal
        if (val.startsWith('"') && val.endsWith('"')) {
          val = val.slice(1, -1);
        } else if (val.startsWith("'") && val.endsWith("'")) {
          val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    }
  }
}
loadEnvFile();

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());
  const config = app.get(ConfigService);
  app.enableCors({ origin: config.get("WEB_ORIGIN") || "http://localhost:3000", credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const uploadDir = join(process.cwd(), "uploads");
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
  app.use("/uploads", express.static(uploadDir));
  const port = config.get("PORT") || 4000;
  await app.listen(port);
  console.log(`API listening on ${port}`);
}
bootstrap();
