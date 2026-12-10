import InstrukturSessionNew from "@/components/InstrukturSessionNew";

export default function SessionCreatePage({
  params,
}: {
  params: { courseId: string; kelas: string };
}) {
  return (
    <InstrukturSessionNew courseId={params.courseId} kelas={params.kelas} />
  );
}
