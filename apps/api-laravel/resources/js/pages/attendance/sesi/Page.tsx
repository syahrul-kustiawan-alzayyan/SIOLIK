import InstrukturSessionNew from "@/components/InstrukturSessionNew";

export default function SessionCreatePage({
  courseId,
  kelas,
}: {
  courseId: string;
  kelas: string;
}) {
  return <InstrukturSessionNew courseId={courseId} kelas={kelas} />;
}
