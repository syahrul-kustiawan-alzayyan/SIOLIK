import { Body, Controller, Get, Put, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { ContentService } from "./content.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

/** Pengelolaan konten halaman publik dan identitas laboratorium (Admin System). */
@Controller("content")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ContentController {
  constructor(private svc: ContentService) {}

  @Get()
  @Roles("ADMIN_SYSTEM")
  getContent() {
    return this.svc.getContent();
  }

  @Put()
  @Roles("ADMIN_SYSTEM")
  saveContent(@Body() body: any, @Req() req: Request) {
    return this.svc.saveContent(body?.content ?? body, (req as any).user);
  }

  @Get("settings")
  @Roles("ADMIN_SYSTEM")
  getSettings() {
    return this.svc.getSettings();
  }

  @Put("settings")
  @Roles("ADMIN_SYSTEM")
  saveSettings(@Body() body: any, @Req() req: Request) {
    return this.svc.saveSettings(body?.settings ?? body, (req as any).user);
  }
}
