import { act, fireEvent, render, screen } from "@testing-library/react";
import { DooniqLogo } from "./dooniq-logo";
import { Shapemaker } from "./shapemaker";
import { SiteNav } from "./site-nav";
import { SiteFooter } from "./site-footer";

jest.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: null, logout: jest.fn() })
}));

const originalMatchMedia = window.matchMedia;
const originalIntersectionObserver = global.IntersectionObserver;
const originalFrameRequest = HTMLVideoElement.prototype.requestVideoFrameCallback;
const originalFrameCancel = HTMLVideoElement.prototype.cancelVideoFrameCallback;

let reveal: ((ratio?: number) => void) | undefined;
let presentFrame: VideoFrameRequestCallback | undefined;
let playMedia: jest.SpyInstance<Promise<void>, []>;
let pauseMedia: jest.SpyInstance<void, []>;
let loadMedia: jest.SpyInstance<void, []>;
let media: {
  matches: boolean;
  addEventListener: jest.Mock;
  removeEventListener: jest.Mock;
};
const disconnect = jest.fn();
const pixel = jest.fn();

beforeEach(() => {
  reveal = undefined;
  presentFrame = undefined;
  disconnect.mockClear();
  pixel.mockReset().mockReturnValue({ data: new Uint8ClampedArray([0, 0, 0, 0]) });
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(jest.fn().mockReturnValue({
    drawImage: jest.fn(),
    getImageData: pixel
  }));
  HTMLVideoElement.prototype.requestVideoFrameCallback = jest.fn((callback) => {
    presentFrame = callback;
    return 1;
  });
  HTMLVideoElement.prototype.cancelVideoFrameCallback = jest.fn();
  playMedia = jest.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  pauseMedia = jest.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  loadMedia = jest.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  media = {
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn()
  };
  window.matchMedia = jest.fn().mockReturnValue(media);
  global.IntersectionObserver = jest.fn((callback: IntersectionObserverCallback) => {
    const observer: IntersectionObserver = {
      root: null,
      rootMargin: "0px",
      thresholds: [0.35],
      observe: (target) => {
        reveal = (ratio = 1) => {
          const bounds = target.getBoundingClientRect();
          callback([{
            target,
            time: 0,
            isIntersecting: ratio > 0,
            intersectionRatio: ratio,
            boundingClientRect: bounds,
            intersectionRect: bounds,
            rootBounds: null
          }], observer);
        };
      },
      unobserve: jest.fn(),
      disconnect,
      takeRecords: () => []
    };
    return observer;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  window.matchMedia = originalMatchMedia;
  global.IntersectionObserver = originalIntersectionObserver;
  HTMLVideoElement.prototype.requestVideoFrameCallback = originalFrameRequest;
  HTMLVideoElement.prototype.cancelVideoFrameCallback = originalFrameCancel;
});

async function enterViewport(ratio = 1) {
  await act(async () => {
    if (!reveal) throw new Error("Qubi did not register a visibility observer.");
    reveal(ratio);
  });
  if (presentFrame && scene().getAttribute("data-playback") === "playing") {
    act(() => presentFrame?.(0, {
      expectedDisplayTime: 0, width: 768, height: 768, mediaTime: 0,
      presentationTime: 0, presentedFrames: 1
    }));
  }
}

function player() {
  const element = screen.getByLabelText(/Qubi inspects a blank tile/);
  if (!(element instanceof HTMLVideoElement)) throw new Error("Missing Qubi video.");
  return element;
}

function scene() {
  const element = player().closest("[data-playback]");
  if (!element) throw new Error("Missing Qubi scene.");
  return element;
}

describe("Dooniq logo", () => {
  it.each([
    ["mark", "dooniq-mark.svg", "0 0 208 100"],
    ["micro", "dooniq-micro.svg", "0 0 219 100"]
  ] as const)("uses the %s source artwork", (variant, file, viewBox) => {
    render(<DooniqLogo variant={variant} />);
    const logo = screen.getByRole("img", { name: "Dooniq" });
    expect(logo).toHaveAttribute("viewBox", viewBox);
    expect(logo).toHaveAttribute("color", "#5B4BFF");
    expect(logo.querySelector("use")).toHaveAttribute("href", `/brand/${file}?tailored#artwork`);
  });

  it("links to the separate company domain", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "ProductDesignOS" })).toHaveAttribute("href", "https://productdesignos.com");
  });

  it("does not repeat an accessible name inside an already labelled link", () => {
    render(<a href="/" aria-label="Dooniq home"><DooniqLogo decorative /></a>);
    expect(screen.getByRole("link", { name: "Dooniq home" })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("uses the Tailored wordmark in charcoal above the minimum width in both links", () => {
    render(<><SiteNav /><SiteFooter /></>);
    const homeLinks = screen.getAllByRole("link", { name: "Dooniq home" });
    expect(homeLinks).toHaveLength(2);
    expect(homeLinks[0].querySelector("svg")).toHaveClass("h-[42px]", "w-auto", "lg:h-[46px]");
    expect(homeLinks[1].querySelector("svg")).toHaveClass("w-36");
    for (const link of homeLinks) {
      const svg = link.querySelector("svg")!;
      expect(svg).toHaveClass("text-[#1d1d1f]");
      expect(svg).toHaveAttribute("viewBox", "0 0 575.3 174");
      expect(svg.querySelectorAll("path")).toHaveLength(6);
      expect(svg.querySelector("use, image")).toBeNull();
    }
  });
});

describe("Qubi motion", () => {
  it("shows a rendered portrait and defers the muted, looping video", () => {
    render(<Shapemaker />);
    expect(screen.getByRole("img", { name: /Qubi, Dooniq's soft velvet/ })).toHaveProperty("src", new URL("/brand/shapemaker.png", window.location.href).href);
    expect(player()).toHaveAttribute("src", "/brand/shapemaker-create.webm");
    expect(player()).toHaveAttribute("preload", "none");
    expect(player()).toHaveProperty("muted", true);
    expect(player()).toHaveProperty("playsInline", true);
    expect(player()).toHaveProperty("loop", true);
    expect(scene()).toHaveAttribute("data-playback", "idle");
    expect(playMedia).not.toHaveBeenCalled();
  });

  it("starts the looping video at 35% visibility without repeated autoplay requests", async () => {
    render(<Shapemaker />);
    await enterViewport(0.2);
    expect(playMedia).not.toHaveBeenCalled();
    await enterViewport(0.35);
    expect(playMedia).toHaveBeenCalledTimes(1);
    expect(scene()).toHaveAttribute("data-playback", "playing");
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(player()).toHaveProperty("loop", true);
    await enterViewport();
    expect(scene()).toHaveAttribute("data-playback", "playing");
    expect(playMedia).toHaveBeenCalledTimes(1);
  });

  it("pauses, resumes from the same frame, and replays from the beginning", async () => {
    render(<Shapemaker />);
    await enterViewport();
    player().currentTime = 3;
    fireEvent.click(screen.getByRole("button", { name: "Pause Qubi activity" }));
    expect(pauseMedia).toHaveBeenCalled();
    expect(scene()).toHaveAttribute("data-playback", "paused");
    await enterViewport();
    expect(scene()).toHaveAttribute("data-playback", "paused");
    expect(playMedia).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Resume Qubi activity" })); });
    expect(player().currentTime).toBe(3);
    expect(scene()).toHaveAttribute("data-playback", "playing");
    fireEvent.ended(player());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Replay Qubi activity" })); });
    expect(player().currentTime).toBe(0);
  });

  it("returns to the sculpted portrait when stopped", async () => {
    render(<Shapemaker />);
    await enterViewport();
    player().currentTime = 4;
    fireEvent.click(screen.getByRole("button", { name: "Stop activity and show Qubi portrait" }));
    expect(scene()).toHaveAttribute("data-playback", "idle");
    expect(player().currentTime).toBe(0);
    expect(player()).not.toBeVisible();
    expect(screen.getByRole("img", { name: /Qubi, Dooniq's soft velvet/ })).toBeVisible();
  });

  it("stays static when reduced motion is requested", () => {
    media.matches = true;
    render(<Shapemaker />);
    expect(scene()).toHaveAttribute("data-playback", "reduced");
    expect(global.IntersectionObserver).not.toHaveBeenCalled();
    expect(playMedia).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Activity off for reduced motion" })).toBeDisabled();
  });

  it("cancels pending playback when reduced motion changes and ignores a late play result", async () => {
    let resolvePlay: (() => void) | undefined;
    playMedia.mockImplementation(() => new Promise<void>((resolve) => { resolvePlay = resolve; }));
    const { unmount } = render(<Shapemaker />);
    await enterViewport();
    expect(scene()).toHaveAttribute("data-playback", "loading");
    const listener = media.addEventListener.mock.calls[0][1];
    act(() => {
      media.matches = true;
      listener();
    });
    await act(async () => {
      if (!resolvePlay) throw new Error("No pending playback request.");
      resolvePlay();
    });
    fireEvent.ended(player());
    expect(scene()).toHaveAttribute("data-playback", "reduced");
    expect(screen.getByRole("button", { name: "Activity off for reduced motion" })).toBeDisabled();
    expect(pauseMedia).toHaveBeenCalled();
    act(() => {
      media.matches = false;
      listener();
    });
    expect(scene()).toHaveAttribute("data-playback", "idle");
    unmount();
    expect(media.removeEventListener).toHaveBeenCalledWith("change", listener);
    expect(disconnect).toHaveBeenCalled();
  });

  it("does not restart a manually started activity when a visibility callback arrives", async () => {
    render(<Shapemaker />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Play Qubi activity" })); });
    await enterViewport();
    expect(playMedia).toHaveBeenCalledTimes(1);
  });

  it("reports playback failures and provides a retry instead of silently showing success", async () => {
    playMedia.mockRejectedValueOnce(new Error("Decoder failed"));
    render(<Shapemaker />);
    await enterViewport();
    expect(scene()).toHaveAttribute("data-playback", "error");
    expect(screen.getByRole("alert")).toHaveTextContent("The activity could not play");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Retry Qubi activity" })); });
    expect(loadMedia).toHaveBeenCalledTimes(1);
    expect(scene()).toHaveAttribute("data-playback", "playing");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains blocked autoplay while leaving manual playback available", async () => {
    playMedia.mockRejectedValueOnce(new DOMException("Blocked", "NotAllowedError"));
    render(<Shapemaker />);
    await enterViewport();
    expect(scene()).toHaveAttribute("data-playback", "idle");
    expect(screen.getByRole("status")).toHaveTextContent("Autoplay was blocked");
    expect(screen.getByRole("button", { name: "Play Qubi activity" })).toBeEnabled();
  });

  it("surfaces media loading errors and stops the player", async () => {
    render(<Shapemaker />);
    await enterViewport();
    fireEvent.error(player());
    expect(scene()).toHaveAttribute("data-playback", "error");
    expect(screen.getByRole("alert")).toHaveTextContent("The activity video could not be loaded");
    expect(pauseMedia).toHaveBeenCalled();
  });

  it("reflects a browser-initiated pause", async () => {
    render(<Shapemaker />);
    await enterViewport();
    fireEvent.pause(player());
    expect(scene()).toHaveAttribute("data-playback", "paused");
  });

  it("verifies decoded transparency before revealing the video", async () => {
    render(<Shapemaker />);
    expect(player()).toHaveAttribute("data-alpha-ready", "false");
    await enterViewport();
    expect(pixel).toHaveBeenCalledWith(0, 0, 1, 1);
    expect(player()).toHaveAttribute("data-alpha-ready", "true");
  });

  it("never shows an opaque video when a browser drops its alpha channel", async () => {
    pixel.mockReturnValue({ data: new Uint8ClampedArray([0, 0, 0, 255]) });
    render(<Shapemaker />);
    await enterViewport();
    expect(scene()).toHaveAttribute("data-playback", "error");
    expect(player()).not.toBeVisible();
    expect(screen.getByRole("img", { name: /Qubi, Dooniq's soft velvet/ })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("cannot show the transparent animation");
    expect(screen.getByRole("button", { name: "Transparent animation unavailable in this browser" })).toBeDisabled();
  });

  it("reports a failed transparency check rather than exposing unverified media", async () => {
    pixel.mockImplementation(() => { throw new DOMException("Canvas access failed"); });
    render(<Shapemaker />);
    await enterViewport();
    expect(player()).not.toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("transparency could not be verified");
    expect(screen.getByRole("button", { name: "Retry Qubi activity" })).toBeEnabled();
  });
});
