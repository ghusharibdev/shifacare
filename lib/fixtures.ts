export const demoAccounts = [
  { id: "reception", name: "Reception", role: "reception" },
  { id: "bilal", name: "Bilal Hassan", role: "patient" },
  { id: "usama", name: "Usama Tariq", role: "patient" },
  { id: "rabia", name: "Rabia Anwar", role: "patient" },
  { id: "hira", name: "Hira Siddiqui", role: "patient" }
] as const;

export const demoAppointments = [
  { patient: "bilal", doctor: "nadia", start: "2026-12-17T11:00:00+05:00" },
  { patient: "usama", doctor: "kashif", start: "2026-12-16T16:00:00+05:00" },
  { patient: "rabia", doctor: "amna", start: "2026-12-17T11:00:00+05:00", reason: "For her child" }
] as const;
