import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { B, bi } from "@/components/rf/portal-ui";
import { PhoneOnlyNote } from "@/components/rf/PhoneOnlyNote";
import { translate } from "./i18n";
import { MSG } from "./portal";
import { actions } from "./store";

afterEach(() => {
  act(() => {
    actions.setLang("en");
  });
});

describe("i18n language separation", () => {
  it("translates admin, agent, and public strings cleanly without English/Hausa clashing", () => {
    const keys = [
      "Agents",
      "Listings",
      "Wards & areas",
      "Audit log",
      "My password",
      "Administrators",
      "Super Admin",
      "Admin sign in",
      "Search by agent name or ID (e.g. RF-001)",
      "My listings",
      "Saved on this phone only",
      "Add at least 1 photo",
    ];
    for (const key of keys) {
      const en = translate("en", key);
      const ha = translate("ha", key);
      expect(en).toBe(key);
      expect(ha).not.toBe(en);
      expect(ha).not.toContain(" / ");
    }
  });

  it("bi() returns only the active language instead of concatenating both", () => {
    expect(bi(MSG.suspended, "en")).toBe(MSG.suspended.en);
    expect(bi(MSG.suspended, "ha")).toBe(MSG.suspended.ha);
    expect(bi(MSG.suspended, "en")).not.toContain(MSG.suspended.ha);
    expect(bi(MSG.suspended, "ha")).not.toContain(MSG.suspended.en);
  });

  it("renders <B /> and <PhoneOnlyNote /> in the selected language only", () => {
    act(() => {
      actions.setLang("en");
    });
    const { rerender } = render(
      <div>
        <B t={{ en: "My listings", ha: "Kadarorina" }} />
        <PhoneOnlyNote />
      </div>,
    );
    expect(screen.getByText("My listings")).toBeInTheDocument();
    expect(screen.queryByText("Kadarorina")).not.toBeInTheDocument();
    expect(screen.getByText("Saved on this phone only")).toBeInTheDocument();

    act(() => {
      actions.setLang("ha");
    });
    rerender(
      <div>
        <B t={{ en: "My listings", ha: "Kadarorina" }} />
        <PhoneOnlyNote />
      </div>,
    );
    expect(screen.getByText("Kadarorina")).toBeInTheDocument();
    expect(screen.queryByText("My listings")).not.toBeInTheDocument();
    expect(screen.getByText("An ajiye a wannan wayar kawai")).toBeInTheDocument();
  });
});
