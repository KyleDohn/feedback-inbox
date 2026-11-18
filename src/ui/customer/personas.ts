/**
 * Sample customers for the demo's acting-as picker. They're people in `seed/snapshot.json`, so
 * picking one shows that person's seeded submissions. All data is synthetic.
 */
export type Persona = { email: string; name: string; company: string | null };

export const PERSONAS: Persona[] = [
  { email: "marcus.lee@northwind.example", name: "Marcus Lee", company: "Northwind Freight" },
  { email: "hannah.cho@quillmart.example", name: "Hannah Cho", company: "Quillmart" },
  { email: "priya.natarajan@bluepeak.example", name: "Priya Natarajan", company: "Bluepeak Retail" },
  { email: "luis@cobalt-couriers.example", name: "Luis Fernandez", company: "Cobalt Couriers" },
  { email: "elena.rossi@harborpine.example", name: "Elena Rossi", company: "Harbor & Pine Co." },
  { email: "olivia.grant.freight@gmail.com", name: "Olivia Grant", company: null },
];

export function findPersona(email: string): Persona | undefined {
  return PERSONAS.find((p) => p.email === email.toLowerCase());
}
