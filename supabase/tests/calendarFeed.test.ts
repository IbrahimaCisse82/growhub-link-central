import { describe, expect, it } from "vitest";
import { construireIcs, replier } from "../functions/calendar-feed/ics";

describe("Agenda par abonnement (iCalendar)", () => {
  const ics = construireIcs([
    { uid: "interview-1", title: "Entretien : TEST-F Agro, Casamance", starts_at: "2027-01-14T10:00:00Z", ends_at: "2027-01-14T11:00:00Z", all_day: false, location: "GROW HUB; Ngor", url: "https://visio.exemple.test/abc", description: "Ligne 1\nLigne 2" },
    { uid: "task-2", title: "Tâche : rapport", starts_at: "2027-01-20T00:00:00Z", ends_at: "2027-01-21T00:00:00Z", all_day: true },
  ], "GROW HUB", "2026-12-23T00:00:00Z");
  it("structure et fins de ligne CRLF", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });
  it("heures en UTC, journée entière en date, caractères échappés", () => {
    expect(ics).toContain("DTSTART:20270114T100000Z");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270120");
    expect(ics).toContain("DTEND;VALUE=DATE:20270121");
    expect(ics).toContain("SUMMARY:Entretien : TEST-F Agro\\, Casamance");
    expect(ics).toContain("LOCATION:GROW HUB\\; Ngor");
    expect(ics).toContain("UID:interview-1@growhub");
  });
  it("lignes longues repliées à 75 octets", () => {
    const l = replier("DESCRIPTION:" + "é".repeat(80));
    expect(l.split("\r\n").every(x => new TextEncoder().encode(x).length <= 75)).toBe(true);
    expect(l.split("\r\n").slice(1).every(x => x.startsWith(" "))).toBe(true);
  });
});
