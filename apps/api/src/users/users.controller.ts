import { Body, Controller, Get, Post, Put, Patch, Param, Query, UseGuards, Req } from "@nestjs/common";
import { Request } from "express";
import { UsersService } from "./users.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { UsersPeriodeSyncService } from "./users-periode-sync.service";

@Controller("users")
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(
    private users: UsersService,
    private usersSync: UsersPeriodeSyncService,
  ) {}

  @Get()
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "KAPRODI")
  async findAll(@Query() q: any) {
    // Pastikan status akun per-periode sudah sesuai periode sebelum ditampilkan.
    await this.usersSync.sinkronOtomatis();
    return this.users.findAll(q);
  }

  // Rute statis harus dideklarasikan sebelum ":id" agar tidak tertangkap sebagai id.
  @Get("dosen")
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "KAPRODI")
  findDosen(@Query() q: any, @Req() req: Request) {
    const user = (req as any).user;
    return this.users.findDosen(q, { id: user.sub, role: user.role, prodiId: user.prodiId });
  }

  @Get(":id")
  @Roles("ADMIN_SYSTEM", "COORDINATOR", "KAPRODI")
  findOne(@Param("id") id: string) { return this.users.findOne(id); }

  @Post()
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  create(@Body() body: any, @Req() req: Request) {
    const user = (req as any).user;
    return this.users.create(body, { id: user.sub, role: user.role });
  }

  @Put(":id")
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  update(@Param("id") id: string, @Body() body: any, @Req() req: Request) {
    const user = (req as any).user;
    return this.users.update(id, body, { id: user.sub, role: user.role });
  }

  @Patch(":id/deactivate")
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  deactivate(@Param("id") id: string, @Req() req: Request) {
    const user = (req as any).user;
    return this.users.deactivate(id, { id: user.sub, role: user.role });
  }

  @Patch(":id/activate")
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  activate(@Param("id") id: string, @Body() body: any, @Req() req: Request) {
    const user = (req as any).user;
    return this.users.activate(id, { periodeId: body?.periodeId }, { id: user.sub, role: user.role });
  }

  @Patch(":id/reset-password")
  @Roles("ADMIN_SYSTEM", "COORDINATOR")
  resetPassword(@Param("id") id: string, @Body() body: { password: string }, @Req() req: Request) {
    const user = (req as any).user;
    return this.users.resetPassword(id, body.password, { id: user.sub, role: user.role });
  }

  @Post("import")
  @Roles("ADMIN_SYSTEM")
  importCsv(@Body() body: { rows: any[] }, @Req() req: Request) {
    return this.users.importCsv(body.rows, (req as any).user?.sub);
  }

  /**
   * Jalankan rekonsiliasi kelompok per-periode sekarang (dipakai tombol
   * "Segarkan status periode" di halaman pengguna dan setelah uji manual).
   */
  @Post("periode-sync")
  @Roles("ADMIN_SYSTEM")
  syncPeriode(@Req() req: Request) {
    return this.usersSync.sinkronSemuaPeriode("manual");
  }
}
