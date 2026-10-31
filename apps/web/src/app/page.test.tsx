import { act, render, screen } from "@testing-library/react";
import Home from "./page";

jest.mock("@/components/feed-card", () => ({
  FeedCard: () => <div data-testid="feed-card" />
}));

jest.mock("@/components/shapemaker", () => ({
  Shapemaker: () => (
    <div data-testid="shapemaker"><button type="button">Play Shapemaker activity</button></div>
  )
}));

jest.mock("@/lib/catalog", () => ({
  fetchCategories: jest.fn().mockResolvedValue([]),
  fetchDesigns: jest.fn().mockResolvedValue([]),
  toTile: jest.fn(),
  creditsFor: jest.fn(() => 99)
}));

describe("home page", () => {
  const originalResizeObserver = global.ResizeObserver;

  beforeAll(() => {
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterAll(() => {
    global.ResizeObserver = originalResizeObserver;
  });

  it("renders the hero CTAs", async () => {
    await act(async () => { render(<Home />); });
    expect(screen.getAllByText(/See it\. Remix it\./).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Shop the drop" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Remix with AI" }).length).toBeGreaterThan(0);
  });

  it("keeps the Studio link separate from the mascot's playback controls", async () => {
    await act(async () => { render(<Home />); });
    const banner = screen.getByText("Open Studio").closest("a");
    const mascot = screen.getByTestId("shapemaker");
    expect(banner).toHaveAttribute("href", "/studio");
    expect(banner).not.toContainElement(mascot);
    expect(screen.getByRole("button", { name: "Play Shapemaker activity" }).closest("a")).toBeNull();
    expect(screen.getByText("Inspire. Customize. Own.")).toBeInTheDocument();
  });
});
