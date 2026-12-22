import InstrukturClassAttendance from "@/components/InstrukturClassAttendance";

export default function ClassAttendancePage({
  courseId,
  kelas,
}: {
  courseId: string;
  kelas: string;
}) {
  return <InstrukturClassAttendance courseId={courseId} kelas={kelas} />;
}
