import { render, screen } from "@testing-library/react";
import BrandPage, { metadata } from "./page";

jest.mock("@/components/shapemaker", () => ({
  Shapemaker: () => <div aria-label="Qubi mascot" />
}));

describe("Qubi brand page", () => {
  it("uses the chosen name in visible copy and search metadata", () => {
    const { container } = render(<BrandPage />);
    expect(metadata.title).toBe("Dooniq Brand | Meet Qubi");
    expect(metadata.description).toContain("Meet Qubi");
    expect(screen.getByText(/Meet Qubi\. Soft velvet/)).toBeInTheDocument();
    expect(screen.getByText("01 / Qubi")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/shapemaker/i);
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
