const paths = {
  outreach: "M3 10v5h4l12 5V4L7 10H3Zm4 0v5l2 6h3l-1-4m11-7v4",
  fundraise: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 7l4 6 4-6m-4 6v5m-4-6h8m-8 3h8",
  poll: "M5 4h14v17H5ZM9 3h6v3H9ZM8 15v2m4-5v5m4-8v8",
  advertise: "M2 4h20v13H2ZM8 21l2-4m6 4-2-4M6 8h7m-7 4h12",
  more: "M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4M8 17v4",
  tasks: "M3 6l2 2 4-5m3 3h9M3 13l2 2 4-5m3 3h9M3 20l2 2 4-5m3 3h9",
  policies: "M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15",
  organizations: "M2 9l10-6 10 6H2Zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20",
  evidence: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6M7 10h6m-6-3h4",
  station: "M5 16V6Q5 3 12 3T19 6V16Q19 18 17 18H7Q5 18 5 16ZM5 11H19M12 5V11M8 14.5H9M15 14.5H16M9 18L6 21M15 18L18 21",
  factory: "M2 21V10L9 6V11L16 7V12H22V21ZM18 12L19 3H21L22 12M6 16H7M11 16H12M16 16H17",
  houses: "M2 11L9 5L16 11M4 10V21H14V10M8 21V15H10V21M13 6L16 3L22 9M20 8V19H17M17 12H18",
  hills: "M2 20L10 5L18 20ZM13 10L16 6L23 20H18M7 11L10 13L13 11",
  district: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  speech: "M8 6a4 4 0 1 1 8 0v6a4 4 0 0 1-8 0ZM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-4 0h8",
  recover: "M12 2 3 5v6q1 7 9 11 8-4 9-11V5ZM8 12l3 3 5-6",
  time: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2",
  wallet: "M20 8V5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16v-4M2 7l15-5v3m5 5h-7v5h7ZM18 12.5h.1",
  growth: "M2 18l7-7 4 4 9-10m-7 0h7v7",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.1",
  send: "M2 10 22 2l-8 20-3-9ZM11 13 22 2",
};
export type SymbolName = keyof typeof paths;
export default function Icon({ name }: { name: SymbolName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mayor-icon"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

const landmarks: Record<string, SymbolName> = {
  "station-oldtown": "station",
  "factory-riverside": "factory",
  suburban: "houses",
  hillside: "hills",
};

export function DistrictIcon({ id }: { id: string }) {
  const name = landmarks[id] ?? "district";
  return <span className="district-icon" data-landmark={name} aria-hidden="true"><Icon name={name} /></span>;
}
