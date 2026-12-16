import { render, screen } from "@testing-library/react";
import BrandPage, { metadata } from "./page";

jest.mock("@/components/shapemaker", () => ({
  Shapemaker: () => <div aria-label="Qubi mascot" />
}));

describe("Dooniq brand page", () => {
  it("presents Tailored and Lean with Qubi as the companion", () => {
    const { container } = render(<BrandPage />);
    expect(metadata.title).toContain("Dooniq Brand");
    expect(metadata.description).toContain("Tailored wordmark, Lean emblem");
    expect(metadata.description).toContain("Meet Qubi");
    expect(screen.getByRole("heading", { name: "Meet Qubi." })).toBeInTheDocument();
    expect(screen.getByText("01 / Tailored and Lean")).toBeInTheDocument();
    expect(container.querySelectorAll('use[href*="dooniq-micro.svg"]')).toHaveLength(2);
    expect(container.textContent).not.toMatch(/shapemaker/i);
  });

  it.each([
    ["Tailored wordmark", "dooniq-logo.svg"],
    ["Lean emblem", "dooniq-mark.svg"],
    ["Micro emblem", "dooniq-micro.svg"],
    ["App icon for stores", "app/icon-1024.png"],
    ["Link preview", "social/dooniq-tailored.png"],
    ["Brand guide", "dooniq-brand-guide.pdf"],
    ["Solid", "materials/solid.webp"],
    ["Liquid", "materials/liquid.webp"],
    ["Air", "materials/air.webp"]
  ])("provides the %s asset", (label, file) => {
    render(<BrandPage />);
    const link = screen.getByRole("link", { name: new RegExp(label) });
    expect(link).toHaveAttribute("href", `/brand/${file}`);
    expect(link).toHaveAttribute("download");
  });

  it.each([
    ["Qubi portrait", "shapemaker.png", "qubi.png"],
    ["Qubi: create and celebrate", "shapemaker-create.webm", "qubi-create.webm"],
    ["Editable Qubi Blender scene", "shapemaker.blend", "qubi.blend"],
    ["Flat Qubi mascot", "shapemaker.svg", "qubi.svg"]
  ])("offers a Qubi filename for %s without breaking the existing URL", (label, source, filename) => {
    render(<BrandPage />);
    const link = screen.getByRole("link", { name: new RegExp(label) });
    expect(link).toHaveAttribute("href", `/brand/${source}`);
    expect(link).toHaveAttribute("download", filename);
  });

  it("makes the final social pack downloadable", () => {
    render(<BrandPage />);
    const link = screen.getByRole("link", { name: /Qubi Instagram post pack/ });
    expect(link).toHaveAttribute("href", "/brand/qubi-instagram-posts.zip");
    expect(link).toHaveAttribute("download", "qubi-instagram-posts.zip");
  });
});
