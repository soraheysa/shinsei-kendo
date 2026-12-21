import type { DojoData } from "@/lib/data";
import type { ProfileValues } from "./ProfileForm";

/** Form values for a member's profile, from loaded dojo data. */
export function profileValues(d: DojoData, memberId: string): ProfileValues {
  const m = d.members.find((x) => x.id === memberId)!;
  const det = d.details.find((x) => x.memberId === memberId);
  const body = d.bodyMetrics.filter((b) => b.memberId === memberId);
  const last = (k: string) => [...body].reverse().find((b) => b.metrics[k] != null)?.metrics[k];
  const s = (x: unknown) => (x == null ? "" : String(x));
  return {
    displayName: m.name, pronouns: s(m.pronouns), fullName: s(det?.fullName), phone: s(det?.phone), dateOfBirth: s(det?.dateOfBirth), studentId: s(det?.studentId),
    kendoSince: s(m.kendoSince).slice(0, 7), grade: s(m.grade), gradeVerified: Boolean(m.gradeVerified), gradeIssuedOn: s(det?.gradeIssuedOn), gradeIssuedPlace: s(det?.gradeIssuedPlace), hasCertificate: Boolean(det?.certificatePath), vkfNumber: s(det?.vkfNumber), style: s(m.style), previousDojo: s(det?.previousDojo),
    heightCm: s(last("height_cm")), weightKg: s(last("weight_kg")), reachCm: s(last("reach_cm")), leftHanded: s(last("left_handed")),
    emergencyName: s(det?.emergencyName), emergencyPhone: s(det?.emergencyPhone), medicalNotes: s(det?.medicalNotes),
  };
}
