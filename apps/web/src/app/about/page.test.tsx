import { render, screen } from "@testing-library/react";
import AboutPage, { metadata } from "./page";
import CompanyAboutPage from "../company/about/page";

describe("About pages", () => {
  it("gives Dooniq visitors three distinct ways to use the product", () => {
    const { container } = render(<AboutPage />);
    expect(metadata.title).toBe("About Dooniq");
    expect(container.textContent).not.toMatch(/ProductDesignOS|role-aware|MVP/i);
    expect(new Set(Array.from(container.querySelectorAll("h2 + p"), p => p.textContent)).size).toBe(3);
    expect(screen.getByRole("link", { name: "Open Studio" })).toHaveAttribute("href", "/studio");
    expect(screen.getByRole("link", { name: "Explore designs" })).toHaveAttribute("href", "/explore");
    expect(screen.getByRole("link", { name: "Become a provider" })).toHaveAttribute("href", "/provider/onboard");
  });

  it("retains the ProductDesignOS company story", () => {
    render(<CompanyAboutPage />);
    expect(screen.getByText("About ProductDesignOS")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore Dooniq" })).toHaveAttribute("href", "https://dooniq.com");
  });
});
