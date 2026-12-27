// Object silhouettes unique to each fictional group.
const marks: Record<string, [string, string]> = {
  builders: ["#915423", "M5 36h30M11 35V5h5v30M5 11h31L16 5M11 23l5-6m-5 16 5-6M31 11v11m-3 3a3 3 0 1 0 3-3"],
  care: ["#117466", "M9 35V9h22v26M5 35h30M17 35v-7h6v7M20 13v10m-5-5h10M15 5h10"],
  property: ["#335c93", "M4 35h32M7 35V15l13-9v29m0-19h13v19M12 18h3m-3 6h3m-3 6h3m10-8h3m-3 7h3"],
  industry: [
    "#4c5983",
    "M4 29V10h19v19H14M23 16h7l6 8v5h-2M23 24h13M7 29a4 4 0 1 0 8 0 4 4 0 1 0-8 0M26 29a4 4 0 1 0 8 0 4 4 0 1 0-8 0M5 17h10m-10 5h6",
  ],
  gang: ["#763951", "M20 4 34 10v10q-1 10-14 16Q7 31 6 20V10ZM13 14l14 12m0-12L13 26M20 11l-8 9 8 9 8-9Z"],
  foreign: [
    "#36586a",
    "M5 20a15 15 0 1 0 30 0 15 15 0 1 0-30 0M20 5q-14 15 0 30 14-15 0-30M5 20h30M9 11q11 5 22 0M9 29q11-5 22 0",
  ],
  religious: ["#745090", "M20 29Q5 21 20 6q15 15 0 23ZM20 30Q5 32 4 15l9 4m7 11q15 2 16-15l-9 4M10 35h20"],
  hire: ["#86472d", "M5 13h30v21H5ZM14 13V7h12v6M14 23h12m-6-6v12"],
};
export default function OrganizationMark({ id }: { id: string }) {
  const [color, d] = marks[id] ?? marks.hire!;
  return (
    <svg className="org-mark" aria-hidden="true" viewBox="0 0 40 40" style={{ background: color }}>
      <path d={d} stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}
