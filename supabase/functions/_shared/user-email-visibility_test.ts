import { filterUserEmailsToVisibleProfiles } from "./user-email-visibility.ts";

Deno.test("returns emails only for profiles visible under caller RLS", () => {
  const result = filterUserEmailsToVisibleProfiles(
    [
      { id: "visible-1", email: "one@example.com" },
      { id: "hidden-1", email: "private@example.com" },
      { id: "visible-2", email: null },
    ],
    [{ id: "visible-1" }, { id: "visible-2" }],
  );
  if (result.length !== 2) throw new Error("Expected only two visible users");
  if (result.some((user) => user.id === "hidden-1" || user.email === "private@example.com")) {
    throw new Error("A hidden user's email was disclosed");
  }
  if (result[1].email !== null) throw new Error("Missing email should remain null");
});
