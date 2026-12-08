"use client";

import { useId, useMemo, useState } from "react";
import { Pagination } from "@/components/Pagination";
import { Icon } from "@/components/Icon";

export type CourseStaffClass = {
  id?: string;
  nama: string;
  hari?: number | null;
  jamMulai?: string | null;
  jamSelesai?: string | null;
  lab?: string | null;
};

export type CourseStaffItem = {
  id: string;
  kode: string;
  nama: string;
  kelas: Array<CourseStaffClass | string>;
  instruktur?: any | null;
  asisten: any[];
  labKode?: string | null;
  status?: string | null;
  dosen?: any | null;
};

export type CourseStaffAsisten = any;
export type CourseStaffPerson = any;

type StaffRoleTablesProps = {
  items: CourseStaffItem[];
  emptyTitle?: string;
  emptyText?: string;
  maxRowsPerRole?: number;
  renderInstructorAction?: (instruktur: CourseStaffPerson) => React.ReactNode;
  renderAsistenAction?: (asisten: CourseStaffAsisten) => React.ReactNode;
  renderCourseMeta?: (item: CourseStaffItem) => React.ReactNode;
};

type Role = "instruktur" | "asisten";

type PersonGroup = {
  person: CourseStaffPerson;
  courses: CourseStaffItem[];
};

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function initials(name?: string) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? "" : "";
  return (first + last).toUpperCase();
}

function normalizeClass(kelas: CourseStaffClass | string): CourseStaffClass {
  if (typeof kelas === "string") return { nama: kelas };
  return {
    id: kelas?.id,
    nama: kelas?.nama || "-",
    hari: kelas?.hari ?? null,
    jamMulai: kelas?.jamMulai ?? null,
    jamSelesai: kelas?.jamSelesai ?? null,
    lab: kelas?.lab ?? null,
  };
}

function classDay(kelas: CourseStaffClass) {
  if (typeof kelas.hari === "number" && HARI[kelas.hari]) return HARI[kelas.hari];
  return "";
}

function classTime(kelas: CourseStaffClass) {
  if (kelas.jamMulai && kelas.jamSelesai) return `${kelas.jamMulai}–${kelas.jamSelesai}`;
  return kelas.jamMulai || "";
}

function sortClasses(a: CourseStaffClass, b: CourseStaffClass) {
  const dayA = typeof a.hari === "number" ? a.hari : 99;
  const dayB = typeof b.hari === "number" ? b.hari : 99;
  return (
    dayA - dayB ||
    String(a.jamMulai || "").localeCompare(String(b.jamMulai || "")) ||
    a.nama.localeCompare(b.nama, "id")
  );
}

function personIdentity(person: any, fallbackId: string) {
  if (person?.id !== undefined && person?.id !== null && person?.id !== "") {
    return String(person.id);
  }
  return `${person?.nama ?? "?"}|${fallbackId}`;
}

function groupByPerson(items: CourseStaffItem[], role: Role): PersonGroup[] {
  const map = new Map<string, PersonGroup>();

  for (const item of items) {
    const people =
      role === "instruktur"
        ? item.instruktur
          ? [item.instruktur]
          : []
        : item.asisten || [];

    for (const person of people) {
      const key = personIdentity(person, item.id);
      let group = map.get(key);
      if (!group) {
        group = { person, courses: [] };
        map.set(key, group);
      }
      if (!group.courses.some((course) => course.id === item.id)) {
        group.courses.push(item);
      }
    }
  }

  return Array.from(map.values())
    .map((group) => ({
      ...group,
      courses: [...group.courses].sort(
        (a, b) => a.kode.localeCompare(b.kode, "id") || a.nama.localeCompare(b.nama, "id"),
      ),
    }))
    .sort((a, b) =>
      String(a.person?.nama || "").localeCompare(String(b.person?.nama || ""), "id"),
    );
}

export function StaffRoleTables({
  items,
  emptyTitle = "Belum ada data",
  emptyText = "",
  maxRowsPerRole = 10,
  renderInstructorAction,
  renderAsistenAction,
  renderCourseMeta,
}: StaffRoleTablesProps) {
  const baseId = useId();
  const [instrukturPage, setInstrukturPage] = useState(1);
  const [instrukturPageSize, setInstrukturPageSize] = useState(maxRowsPerRole);
  const [asistenPage, setAsistenPage] = useState(1);
  const [asistenPageSize, setAsistenPageSize] = useState(maxRowsPerRole);

  const [activeRole, setActiveRole] = useState<Role>("instruktur");

  const tabInstrukturId = `staff-tab-instruktur-${baseId}`;
  const tabAsistenId = `staff-tab-asisten-${baseId}`;
  const panelInstrukturId = `staff-panel-instruktur-${baseId}`;
  const panelAsistenId = `staff-panel-asisten-${baseId}`;

  // Satu baris = satu orang. Mata kuliah dan kelasnya dikelompokkan pada baris yang sama.
  const instrukturGroups = useMemo(() => groupByPerson(items, "instruktur"), [items]);
  const asistenGroups = useMemo(() => groupByPerson(items, "asisten"), [items]);

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    );
    if (tabs.length === 0) return;

    const current = Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"),
    );
    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;

    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  }

  if (items.length === 0) {
    return (
      <div className="staff-empty">
        <div className="staff-empty-icon">
          <Icon name="users" size={48} />
        </div>
        {emptyTitle && <h2 className="staff-empty-title">{emptyTitle}</h2>}
        {emptyText && <p className="staff-empty-text">{emptyText}</p>}
      </div>
    );
  }

  function renderPanel(role: Role) {
    const isInstruktur = role === "instruktur";
    const groups = isInstruktur ? instrukturGroups : asistenGroups;
    const page = isInstruktur ? instrukturPage : asistenPage;
    const pageSize = isInstruktur ? instrukturPageSize : asistenPageSize;
    const onPage = isInstruktur
      ? (nextPage: number, nextSize: number) => {
          setInstrukturPage(nextPage);
          setInstrukturPageSize(nextSize);
        }
      : (nextPage: number, nextSize: number) => {
          setAsistenPage(nextPage);
          setAsistenPageSize(nextSize);
        };

    const visible = groups.slice((page - 1) * pageSize, page * pageSize);
    const showAksi = isInstruktur ? !!renderInstructorAction : !!renderAsistenAction;
    const personLabel = isInstruktur ? "Instruktur" : "Asisten dosen";
    const heading = isInstruktur ? "Instruktur" : "Asisten Dosen";
    const note = isInstruktur
      ? "Satu baris per instruktur, diurutkan berdasarkan nama. Kelas dan jadwal setiap mata kuliah tampil pada kolom tersendiri."
      : "Satu baris per asisten dosen, diurutkan berdasarkan nama. Kelas dan jadwal setiap mata kuliah tampil pada kolom tersendiri.";
    const emptyLabel = isInstruktur
      ? "Belum ada instruktur pada mata kuliah yang cocok."
      : "Belum ada asisten dosen pada mata kuliah yang cocok.";

    return (
      <div className="staff-role-panel">
        <div className="staff-panel-head">
          <div>
            <h2 className="staff-panel-heading">{heading}</h2>
            <p className="staff-panel-note">{note}</p>
          </div>
          <span className="staff-panel-count">
            {groups.length} pengajar · {visible.length} tampil
          </span>
        </div>
        <div className="table-wrap staff-table-wrap">
          <table className="table staff-table">
            <thead>
              <tr>
                <th scope="col">{personLabel}</th>
                <th scope="col">Mata kuliah</th>
                <th scope="col">Kelas &amp; jadwal</th>
                {showAksi && <th scope="col">Aksi</th>}
              </tr>
            </thead>
            {visible.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={showAksi ? 4 : 3} className="staff-empty-cell">
                    {emptyLabel}
                  </td>
                </tr>
              </tbody>
            ) : (
              visible.map((group) => {
                const personAction = isInstruktur
                  ? renderInstructorAction?.(group.person)
                  : renderAsistenAction?.(group.person);

                // Setiap kelas menjadi satu baris. Sel pengajar dan mata kuliah
                // memakai rowSpan agar tetap satu blok per orang / mata kuliah.
                const rows = group.courses.flatMap((item, courseIndex) => {
                  const classes = (Array.isArray(item.kelas) ? item.kelas : [])
                    .map(normalizeClass)
                    .sort(sortClasses);
                  const classRows: Array<CourseStaffClass | null> =
                    classes.length > 0 ? classes : [null];
                  return classRows.map((kelas, classIndex) => ({
                    item,
                    courseIndex,
                    kelas,
                    classIndex,
                    courseRowCount: classRows.length,
                    isFirstOfCourse: classIndex === 0,
                  }));
                });
                const totalRows = rows.length;

                return (
                  <tbody
                    className="staff-person-group"
                    key={personIdentity(group.person, group.courses[0]?.id || "")}
                  >
                    {rows.map((row, rowIndex) => {
                      const isFirstOfPerson = rowIndex === 0;
                      const day = row.kelas ? classDay(row.kelas) : "";
                      const time = row.kelas ? classTime(row.kelas) : "";

                      return (
                        <tr
                          key={`${row.item.id}-${row.classIndex}-${row.kelas?.nama ?? "none"}`}
                        >
                          {isFirstOfPerson && (
                            <td
                              rowSpan={totalRows}
                              data-label={personLabel}
                              className="staff-person-cell"
                            >
                              <div className="staff-person">
                                <span className="staff-person-avatar" aria-hidden="true">
                                  {initials(group.person?.nama)}
                                </span>
                                <span className="staff-person-info">
                                  <strong>{group.person?.nama}</strong>
                                  <span className="staff-person-meta">
                                    {group.person?.nim && (
                                      <span className="staff-person-nim-cell">
                                        {group.person.nim}
                                      </span>
                                    )}
                                    <span className="staff-person-course-count">
                                      {group.courses.length} mata kuliah
                                    </span>
                                  </span>
                                </span>
                              </div>
                              {showAksi && (
                                <div className="staff-person-mobile-action table-actions">
                                  {personAction}
                                </div>
                              )}
                            </td>
                          )}
                          {row.isFirstOfCourse && (
                            <td
                              rowSpan={row.courseRowCount}
                              className={`staff-course-cell${
                                row.courseIndex > 0 ? " staff-course-separated" : ""
                              }`}
                            >
                              <div className="staff-course-head">
                                <span className="staff-course-code">{row.item.kode}</span>
                                <strong>{row.item.nama}</strong>
                              </div>
                              {renderCourseMeta && (
                                <div className="staff-course-meta">
                                  {renderCourseMeta(row.item)}
                                </div>
                              )}
                            </td>
                          )}
                          <td className="staff-class-cell">
                            {row.kelas ? (
                              <div className="staff-class-row">
                                <span className="staff-class-name">Kelas {row.kelas.nama}</span>
                                <span className="staff-class-when">
                                  <span className="staff-class-day">
                                    {day || "Hari belum diatur"}
                                  </span>
                                  {time && <span className="staff-class-time">{time}</span>}
                                </span>
                                {row.kelas.lab && (
                                  <span className="staff-class-lab">{row.kelas.lab}</span>
                                )}
                              </div>
                            ) : (
                              <span className="staff-class-empty">Belum ada kelas</span>
                            )}
                          </td>
                          {isFirstOfPerson && showAksi && (
                            <td
                              rowSpan={totalRows}
                              data-label="Aksi"
                              className="staff-action-cell"
                            >
                              <div className="table-actions">{personAction}</div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })
            )}
          </table>
        </div>
        {groups.length > pageSize && (
          <div className="staff-pagination-wrap">
            <Pagination
              total={groups.length}
              page={page}
              pageSize={pageSize}
              onChange={onPage}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="staff-role-tables staff-role-table">
      <div
        className="staff-role-tabs"
        role="tablist"
        aria-label="Pilih peran tim pengajar"
        onKeyDown={handleTabKeyDown}
      >
        <button
          type="button"
          role="tab"
          id={tabInstrukturId}
          aria-selected={activeRole === "instruktur"}
          aria-controls={panelInstrukturId}
          tabIndex={activeRole === "instruktur" ? 0 : -1}
          className={`staff-tab ${activeRole === "instruktur" ? "active" : ""}`}
          onClick={() => setActiveRole("instruktur")}
        >
          <Icon name="staff" size={14} />
          <span>Instruktur</span>
          <span className="staff-tab-count">{instrukturGroups.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          id={tabAsistenId}
          aria-selected={activeRole === "asisten"}
          aria-controls={panelAsistenId}
          tabIndex={activeRole === "asisten" ? 0 : -1}
          className={`staff-tab ${activeRole === "asisten" ? "active" : ""}`}
          onClick={() => setActiveRole("asisten")}
        >
          <Icon name="users" size={14} />
          <span>Asisten Dosen</span>
          <span className="staff-tab-count">{asistenGroups.length}</span>
        </button>
      </div>

      <div
        id={panelInstrukturId}
        role="tabpanel"
        aria-labelledby={tabInstrukturId}
        hidden={activeRole !== "instruktur"}
      >
        {activeRole === "instruktur" ? renderPanel("instruktur") : null}
      </div>

      <div
        id={panelAsistenId}
        role="tabpanel"
        aria-labelledby={tabAsistenId}
        hidden={activeRole !== "asisten"}
      >
        {activeRole === "asisten" ? renderPanel("asisten") : null}
      </div>
    </div>
  );
}
