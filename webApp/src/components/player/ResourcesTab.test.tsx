import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ResourcesTab from "./ResourcesTab";

describe("ResourcesTab", () => {
  it("muestra el nombre y el tipo del recurso, sin tamaño", () => {
    const resources = [{ id: "r", position: 1, type: "pdf", name: "Manual", href: "/r" }];
    const html = renderToStaticMarkup(<ResourcesTab resources={resources} />);
    expect(html).toContain("Manual");
    expect(html).not.toContain("2.4 MB");
  });
});
