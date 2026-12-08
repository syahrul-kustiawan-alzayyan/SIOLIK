import { Controller, Get } from "@nestjs/common";
import { ContentService } from "./content.service";

/** Endpoint publik: konten dan identitas lab untuk halaman informasi. */
@Controller("public")
export class ContentPublicController {
  constructor(private svc: ContentService) {}

  @Get("content")
  content() {
    return this.svc.getContent();
  }

  @Get("settings")
  settings() {
    return this.svc.getSettings();
  }
}
