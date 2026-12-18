import { Body, Controller, Delete, Get, Patch, Post, Param, Query, UseGuards, Req } from "@nestjs/common";
import { Request } from "express";
import { SystemBugService } from "./system-bug.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("system-bugs")
@UseGuards(JwtAuthGuard, RolesGuard)
export class SystemBugController {
  constructor(private svc: SystemBugService) {}

  @Get()
  @Roles("ADMIN_SYSTEM")
  findAll(@Query() q: any) {
    return this.svc.findAll(q);
  }

  @Get("stats")
  @Roles("ADMIN_SYSTEM")
  stats() {
    return Promise.all([this.svc.countByStatus(), this.svc.countBySeverity()]);
  }

  @Get(":id")
  @Roles("ADMIN_SYSTEM")
  findOne(@Param("id") id: string) {
    return this.svc.findOne(id);
  }

  @Post()
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "INSTRUKTUR")
  create(@Body() body: any, @Req() req: Request) {
    return this.svc.create(body, (req as any).user?.sub);
  }

  @Patch(":id/status")
  @Roles("ADMIN_SYSTEM")
  updateStatus(@Param("id") id: string, @Body() body: { status: string }, @Req() req: Request) {
    return this.svc.updateStatus(id, body.status, (req as any).user.sub);
  }

  @Patch(":id/resolve")
  @Roles("ADMIN_SYSTEM")
  resolve(@Param("id") id: string, @Body() body: { note: string }, @Req() req: Request) {
    return this.svc.addResolutionNote(id, body.note, (req as any).user.sub);
  }

  @Delete(":id")
  @Roles("ADMIN_SYSTEM")
  remove(@Param("id") id: string, @Req() req: Request) {
    return this.svc.remove(id, (req as any).user.sub);
  }
}
